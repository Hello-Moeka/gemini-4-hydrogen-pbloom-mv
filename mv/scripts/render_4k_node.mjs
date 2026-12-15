/**
 * 4K 30fps 10-bit hevc_nvenc 零临时文件管道渲染器（Zero-Temp Raw RGBA Pipe）
 * 通过本机环回 POST /__frame__ 传输 WebGL2 Raw RGBA（绕开 Base64 与 PNG 编码 CPU 瓶颈），
 * 直通 ffmpeg hevc_nvenc (p010le/yuv420p10le, main10, BT.709 显式标签)
 *
 * 用法：
 *   node scripts/render_4k_node.mjs --w 3840 --h 2160 --fps 30 --start 134 --duration 3 --out "../renders/smoke_4k30.mp4"
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createMVServer } from './serve.mjs';

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

function parseArgs(argv) {
  const args = {
    w: 3840,
    h: 2160,
    fps: 30,
    start: 0,
    duration: 3,
    out: path.resolve('smoke_4k30.mp4'),
    qp: 16,
    audio: null,
    data: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--w') args.w = Number(argv[++i]);
    else if (k === '--h') args.h = Number(argv[++i]);
    else if (k === '--fps') args.fps = Number(argv[++i]);
    else if (k === '--start') args.start = Number(argv[++i]);
    else if (k === '--duration') args.duration = Number(argv[++i]);
    else if (k === '--out') args.out = path.resolve(argv[++i]);
    else if (k === '--qp') args.qp = Number(argv[++i]);
    else if (k === '--audio') args.audio = path.resolve(argv[++i]);
    else if (k === '--data') args.data = path.resolve(argv[++i]);
  }
  return args;
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(msg.params?.exceptionDetails?.text || 'exceptionThrown');
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(`JS Eval Error: ${JSON.stringify(res.exceptionDetails)}`);
    return res.result?.value;
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function waitForJSON(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`等待 CDP 超时: ${url}`);
}

async function main() {
  const args = parseArgs(process.argv);
  fs.mkdirSync(path.dirname(args.out), { recursive: true });

  const totalFrames = Math.max(1, Math.round(args.duration * args.fps));
  const ffArgs = [
    '-y',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-s', `${args.w}x${args.h}`,
    '-r', String(args.fps),
    '-i', 'pipe:0',
  ];
  if (args.audio && fs.existsSync(args.audio)) {
    ffArgs.push('-ss', String(args.start), '-t', String(args.duration), '-i', args.audio);
  }
  ffArgs.push(
    '-vf', 'vflip,format=yuv420p10le',
    '-c:v', 'hevc_nvenc',
    '-profile:v', 'main10',
    '-preset', 'p6',
    '-tune', 'hq',
    '-rc', 'constqp',
    '-qp', String(args.qp),
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-tag:v', 'hvc1',
    '-movflags', '+faststart'
  );
  if (args.audio && fs.existsSync(args.audio)) {
    ffArgs.push('-c:a', 'aac', '-b:a', '320k', '-shortest');
  }
  ffArgs.push(args.out);

  const ffmpeg = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffStderr = '';
  ffmpeg.stderr.on('data', (chunk) => { ffStderr += chunk.toString(); });
  const ffDone = new Promise((resolve, reject) => {
    ffmpeg.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exit ${code}:\n${ffStderr.slice(-1500)}`));
    });
  });

  // 串行帧写入，防止内存堆积
  let frameWriteChain = Promise.resolve();
  let framesReceived = 0;

  const srv = createMVServer({
    onFramePost(req, res) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        frameWriteChain = frameWriteChain.then(
          () =>
            new Promise((resolve, reject) => {
              const ok = ffmpeg.stdin.write(buf);
              framesReceived++;
              if (ok) resolve();
              else ffmpeg.stdin.once('drain', resolve);
              ffmpeg.stdin.once('error', reject);
            })
        );
        frameWriteChain
          .then(() => {
            res.writeHead(200);
            res.end('ok');
          })
          .catch((e) => {
            res.writeHead(500);
            res.end(String(e));
          });
      });
    },
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const httpPort = srv.address().port;

  const dbgPort = 9333 + (process.pid % 1000);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-chrome-rnd-'));
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu-sandbox',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=d3d11',
      `--remote-debugging-port=${dbgPort}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    const targets = await waitForJSON(`http://127.0.0.1:${dbgPort}/json/list`);
    const page = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CDPClient(page.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?w=${args.w}&h=${args.h}` });

    const readyStart = Date.now();
    while (Date.now() - readyStart < 45000) {
      const s = await cdp.eval(`(() => ({ ready: Boolean(window.__MV__ && window.__MV__.ready), err: window.__MV__ && window.__MV__.initError }))()`);
      if (s?.err) throw new Error(s.err);
      if (s?.ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    if (args.data && fs.existsSync(args.data)) {
      const jsonStr = fs.readFileSync(args.data, 'utf8');
      await cdp.eval(`window.__MV__.setDataSource(${jsonStr})`);
    }
    await cdp.eval(`
      window.__MV__.setSize(${args.w}, ${args.h});
      window.__MV__.setDebugOverlay(false);
      window.__MV_READ_BUF__ = new Uint8Array(${args.w} * ${args.h} * 4);
      window.__MV_GL__ = document.getElementById('mv-canvas').getContext('webgl2');
      true;
    `);

    const tBegin = Date.now();
    const startFrame = Math.round(args.start * args.fps);
    console.log(`[render_4k] 开始渲染 ${totalFrames} 帧 (${args.w}x${args.h}@${args.fps}fps, start=${args.start}s) -> ${args.out}`);

    for (let i = 0; i < totalFrames; i++) {
      const fIdx = startFrame + i;
      const tSec = args.start + i / args.fps;
      const ok = await cdp.eval(`(async () => {
        window.__MV__.renderFrame(${tSec.toFixed(6)}, ${fIdx});
        const gl = window.__MV_GL__;
        const buf = window.__MV_READ_BUF__;
        gl.finish();
        gl.readPixels(0, 0, ${args.w}, ${args.h}, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        const r = await fetch('/__frame__', { method: 'POST', body: buf });
        return r.ok;
      })()`);
      if (!ok) throw new Error(`帧写入失败: f=${fIdx}`);
      if ((i + 1) % 15 === 0 || i === totalFrames - 1) {
        const elapsed = (Date.now() - tBegin) / 1000;
        const speed = (i + 1) / Math.max(elapsed, 0.01);
        console.log(`[render_4k] ${i + 1}/${totalFrames} 帧 | ${elapsed.toFixed(1)}s | ${speed.toFixed(2)} fps (${(1000 / speed).toFixed(0)} ms/帧)`);
      }
    }

    await frameWriteChain;
    ffmpeg.stdin.end();
    await ffDone;

    const totalSec = (Date.now() - tBegin) / 1000;
    const stats = await cdp.eval(`window.__MV__.getStats()`);
    const fileSize = fs.statSync(args.out).size;
    console.log(`[render_4k] 完成! 帧数=${framesReceived} | 用时=${totalSec.toFixed(2)}s | 平均=${(framesReceived / totalSec).toFixed(2)} fps | 体积=${(fileSize / 1024 / 1024).toFixed(2)} MB | shaderErr=${stats.shaderErrors.length}`);
    if (stats.shaderErrors.length > 0) {
      console.error('SHADER ERRORS:', stats.shaderErrors);
      process.exitCode = 1;
    }
  } finally {
    cdp?.close();
    chrome.kill('SIGTERM');
    srv.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
