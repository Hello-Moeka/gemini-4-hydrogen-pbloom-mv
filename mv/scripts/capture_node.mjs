/**
 * 零依赖 Node CDP 离线截帧与确定性验证脚本
 * 调用本机 Chrome --headless=new + ANGLE D3D11 RTX 3090 硬件 WebGL2
 * 用法：
 *   node scripts/capture_node.mjs --w 3840 --h 2160 --out "<dir>" --shots "act1:18,act2:56,act3:106,act4:142,act5:174"
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createMVServer } from './serve.mjs';

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

function parseArgs(argv) {
  const args = {
    w: 3840,
    h: 2160,
    out: path.resolve('shots_out'),
    shots: 'act1_singularity:18,act2_lattice:58,act3_collapse:105,act3_bridge:121,act4_supernova:136,act5_dawn:175',
    data: null,
    lyrics: null,
    fps: 30,
    determinism: true,
    debug: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--w') args.w = Number(argv[++i]);
    else if (k === '--h') args.h = Number(argv[++i]);
    else if (k === '--out') args.out = path.resolve(argv[++i]);
    else if (k === '--shots') args.shots = argv[++i];
    else if (k === '--data') args.data = path.resolve(argv[++i]);
    else if (k === '--lyrics') args.lyrics = path.resolve(argv[++i]);
    else if (k === '--fps') args.fps = Number(argv[++i]);
    else if (k === '--no-det') args.determinism = false;
    else if (k === '--debug') args.debug = true;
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
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt);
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
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`JS Eval Error: ${JSON.stringify(res.exceptionDetails)}`);
    }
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
  throw new Error(`等待 CDP 端点超时: ${url}`);
}

async function main() {
  const args = parseArgs(process.argv);
  fs.mkdirSync(args.out, { recursive: true });

  const srv = createMVServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const httpPort = srv.address().port;

  const dbgPort = 9222 + Math.floor((process.pid % 1000));
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-chrome-cap-'));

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
      `--window-size=${Math.min(args.w, 1920)},${Math.min(args.h, 1080)}`,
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

    const url = `http://127.0.0.1:${httpPort}/index.html?w=${args.w}&h=${args.h}`;
    await cdp.send('Page.navigate', { url });

    // 等待 window.__MV__.ready
    const readyStart = Date.now();
    while (Date.now() - readyStart < 45000) {
      const state = await cdp.eval(`(() => ({ ready: Boolean(window.__MV__ && window.__MV__.ready), err: window.__MV__ && window.__MV__.initError }))()`);
      if (state?.err) throw new Error(`引擎初始化失败: ${state.err}`);
      if (state?.ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    if (args.data && fs.existsSync(args.data)) {
      const jsonStr = fs.readFileSync(args.data, 'utf8');
      await cdp.eval(`window.__MV__.setDataSource(${jsonStr})`);
    }
    if (args.lyrics && fs.existsSync(args.lyrics)) {
      const lyrStr = fs.readFileSync(args.lyrics, 'utf8');
      await cdp.eval(`window.__MV__.setDataSource(${lyrStr})`);
    }
    await cdp.eval(`window.__MV__.setSize(${args.w}, ${args.h}); window.__MV__.setDebugOverlay(${args.debug});`);

    const shots = args.shots.split(',').map((s) => {
      const [name, sec] = s.split(':');
      return { name: name.trim(), t: Number(sec) };
    });

    const report = {
      width: args.w,
      height: args.h,
      fps: args.fps,
      shots: [],
      determinismPass: null,
      stats: null,
      cdpErrors: [],
    };

    for (const sh of shots) {
      const fIdx = Math.round(sh.t * args.fps);
      const t0 = Date.now();
      const meta = await cdp.eval(`window.__MV__.renderFrame(${sh.t}, ${fIdx})`);
      const dataUrl = await cdp.eval(`window.__MV__.getFramePNGDataUrl()`);
      const base64 = dataUrl.slice('data:image/png;base64,'.length);
      const buf = Buffer.from(base64, 'base64');
      const outPath = path.join(args.out, `${sh.name}_${args.w}x${args.h}.png`);
      fs.writeFileSync(outPath, buf);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      const wallMs = Date.now() - t0;
      console.log(`[capture] ${sh.name} @ t=${sh.t}s f=${fIdx} -> ${outPath} (${(buf.length / 1024 / 1024).toFixed(2)} MB, ${wallMs}ms, render=${meta.renderMs}ms, act=${meta.actId}, matte=${meta.letterboxAspect.toFixed(2)}:1)`);
      report.shots.push({ ...sh, frameIndex: fIdx, path: outPath, bytes: buf.length, sha256, wallMs, meta });
    }

    // 确定性复现检查：重新跳转并渲染第一帧对比 gl.readPixels 原始像素（绕开 PNG zlib 差异）
    if (args.determinism && shots.length > 0) {
      const s0 = shots[0];
      const f0 = Math.round(s0.t * args.fps);
      const detInfo = await cdp.eval(`(() => {
        const gl = document.getElementById('mv-canvas').getContext('webgl2');
        const w = ${args.w}, h = ${args.h};
        const a = new Uint8Array(w * h * 4);
        const b = new Uint8Array(w * h * 4);
        window.__MV__.renderFrame(${s0.t}, ${f0});
        gl.finish();
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
        window.__MV__.renderFrame(175, 5250);
        gl.finish();
        window.__MV__.renderFrame(${s0.t}, ${f0});
        gl.finish();
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
        let diffPx = 0, maxDiff = 0;
        for (let i = 0; i < a.length; i++) {
          const d = Math.abs(a[i] - b[i]);
          if (d > 0) { diffPx++; if (d > maxDiff) maxDiff = d; }
        }
        return { diffPx, maxDiff, totalBytes: a.length };
      })()`);
      report.determinismPass = detInfo.diffPx === 0;
      report.determinismDetail = detInfo;
      console.log(`[determinism] ${s0.name} pixel diff = ${detInfo.diffPx} / ${detInfo.totalBytes} (maxDiff=${detInfo.maxDiff}) -> pass=${report.determinismPass}`);
    }

    report.stats = await cdp.eval(`window.__MV__.getStats()`);
    report.cdpErrors = cdp.consoleErrors;
    fs.writeFileSync(path.join(args.out, 'capture_report.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log(`[stats] GPU=${report.stats.gpuInfo} | shaderErr=${report.stats.shaderErrors.length} | consoleErr=${report.stats.consoleErrors.length} | cdpErr=${cdp.consoleErrors.length} | fonts=${report.stats.loadedFonts.join(', ')}`);
    if (report.stats.shaderErrors.length > 0) {
      console.error('SHADER ERRORS:', report.stats.shaderErrors);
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
