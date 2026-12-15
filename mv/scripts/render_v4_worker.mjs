/**
 * V4 极速单段渲染 Worker（GPU 直出 BT.2020 P010LE 24.88MB/帧 或 BT.709 NV12 12.44MB/帧）
 * 零 JS 像素解包、零 CPU swscale、零 vflip、GPU 全像素 100% 精确 CTA-861.3 MaxCLL/MaxFALL 归约！
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createMVServer } from './serve.mjs';
import { injectHdr10SeiIntoAnnexB } from './inject_hdr10_sei.mjs';

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

function parseArgs(argv) {
  const args = {
    mode: 'hdr10', // 'hdr10' | 'sdr'
    w: 3840,
    h: 2160,
    fps: 30,
    start: 0,
    duration: 10,
    out: null,
    qpHdr: 17,
    cqSdr: 20,
    audio: null,
    data: null,
    lyrics: null,
    shotList: null,
    report: null,
    skipSei: false,
    portOffset: 0,
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--mode') args.mode = argv[++i];
    else if (k === '--w') args.w = Number(argv[++i]);
    else if (k === '--h') args.h = Number(argv[++i]);
    else if (k === '--fps') args.fps = Number(argv[++i]);
    else if (k === '--start') args.start = Number(argv[++i]);
    else if (k === '--duration') args.duration = Number(argv[++i]);
    else if (k === '--out') args.out = path.resolve(argv[++i]);
    else if (k === '--qp-hdr') args.qpHdr = Number(argv[++i]);
    else if (k === '--cq-sdr') args.cqSdr = Number(argv[++i]);
    else if (k === '--audio') args.audio = path.resolve(argv[++i]);
    else if (k === '--data') args.data = path.resolve(argv[++i]);
    else if (k === '--lyrics') args.lyrics = path.resolve(argv[++i]);
    else if (k === '--shot-list') args.shotList = path.resolve(argv[++i]);
    else if (k === '--report') args.report = path.resolve(argv[++i]);
    else if (k === '--skip-sei') args.skipSei = true;
    else if (k === '--port-offset') args.portOffset = Number(argv[++i]);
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
        this.consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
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

async function waitForJSON(url, timeoutMs = 20000) {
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

function spawnFfmpegPromise(ffArgs, label) {
  const proc = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
  let errBuf = '';
  let stdinErr = null;
  proc.stderr.on('data', (c) => { errBuf += c.toString(); });
  proc.stdin.on('error', (e) => { stdinErr = e; });
  const done = new Promise((resolve, reject) => {
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`[${label}] ffmpeg exit ${code}:\n${errBuf.slice(-1500)}`));
    });
  });
  return { proc, done, getStdinErr: () => stdinErr };
}

function writePipe(ffObj, buf) {
  const err = ffObj.getStdinErr();
  if (err) return Promise.reject(err);
  return new Promise((resolve) => {
    const ok = ffObj.proc.stdin.write(buf);
    if (ok) resolve();
    else ffObj.proc.stdin.once('drain', resolve);
  });
}

async function runCmd(bin, args, label) {
  await new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (c) => { err += c.toString(); });
    p.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`[${label}] exit ${code}:\n${err.slice(-1200)}`));
    });
  });
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.out) throw new Error('必须指定 --out');
  const isHdr = args.mode === 'hdr10';
  const totalFrames = Math.max(1, Math.round(args.duration * args.fps));
  const startFrame = Math.round(args.start * args.fps);
  fs.mkdirSync(path.dirname(args.out), { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-v4-wrk-'));
  const rawHevcPath = path.join(tmpDir, 'raw_hdr10.hevc');
  const seiHevcPath = path.join(tmpDir, 'sei_hdr10.hevc');

  const ff = isHdr
    ? spawnFfmpegPromise(
        [
          '-y',
          '-f', 'rawvideo',
          '-pix_fmt', 'p010le',
          '-s', `${args.w}x${args.h}`,
          '-r', String(args.fps),
          '-color_primaries', 'bt2020',
          '-color_trc', 'smpte2084',
          '-colorspace', 'bt2020nc',
          '-color_range', 'tv',
          '-i', 'pipe:0',
          '-vf', 'setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc:range=tv',
          '-c:v', 'hevc_nvenc',
          '-profile:v', 'main10',
          '-preset', 'p6',
          '-tune', 'hq',
          '-rc', 'constqp',
          '-qp', String(args.qpHdr),
          '-bf', '0',
          '-fps_mode', 'cfr',
          '-r', String(args.fps),
          '-color_range', 'tv',
          '-colorspace', 'bt2020nc',
          '-color_primaries', 'bt2020',
          '-color_trc', 'smpte2084',
          '-bsf:v', `hevc_metadata=colour_primaries=9:transfer_characteristics=16:matrix_coefficients=9:tick_rate=${args.fps}:num_ticks_poc_diff_one=1`,
          '-f', 'hevc',
          rawHevcPath,
        ],
        'V4-HDR10-p010le'
      )
    : spawnFfmpegPromise(
        [
          '-y',
          '-f', 'rawvideo',
          '-pix_fmt', 'nv12',
          '-s', `${args.w}x${args.h}`,
          '-r', String(args.fps),
          '-color_primaries', 'bt709',
          '-color_trc', 'bt709',
          '-colorspace', 'bt709',
          '-color_range', 'tv',
          '-i', 'pipe:0',
          ...(args.audio && fs.existsSync(args.audio) ? ['-ss', String(args.start), '-t', String(args.duration), '-i', args.audio] : []),
          '-vf', 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
          '-c:v', 'h264_nvenc',
          '-profile:v', 'high',
          '-preset', 'p6',
          '-tune', 'hq',
          '-rc', 'vbr',
          '-cq', String(args.cqSdr),
          '-b:v', '0',
          '-maxrate', '60M',
          '-bufsize', '120M',
          '-bf', '0',
          '-fps_mode', 'cfr',
          '-colorspace', 'bt709',
          '-color_primaries', 'bt709',
          '-color_trc', 'bt709',
          '-color_range', 'tv',
          '-movflags', '+faststart',
          ...(args.audio && fs.existsSync(args.audio) ? ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest'] : []),
          args.out,
        ],
        'V4-SDR-nv12'
      );

  let writeChain = Promise.resolve();
  let globalMaxCll = 0;
  let globalMaxFall = 0;
  let globalPeakP999 = 0;
  let framesWritten = 0;

  const expectedBytes = Math.floor((args.w * args.h * 3) / 2) * (isHdr ? 2 : 1);

  const srv = createMVServer({
    onFramePost(req, res) {
      const mx = Number(req.headers['x-mv-max'] || 0);
      const mn = Number(req.headers['x-mv-fall'] || 0);
      const p9 = Number(req.headers['x-mv-p999'] || 0);
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (buf.length !== expectedBytes) {
          res.writeHead(400);
          res.end(`bad frame size ${buf.length} != ${expectedBytes}`);
          return;
        }
        writeChain = writeChain.then(async () => {
          if (isHdr) {
            if (mx > globalMaxCll) globalMaxCll = mx;
            if (mn > globalMaxFall) globalMaxFall = mn;
            if (p9 > globalPeakP999) globalPeakP999 = p9;
          }
          await writePipe(ff, buf);
          framesWritten++;
        });
        writeChain
          .then(() => { res.writeHead(200); res.end('ok'); })
          .catch((e) => { res.writeHead(500); res.end(String(e)); });
      });
    },
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const httpPort = srv.address().port;

  const dbgPort = 9600 + ((args.portOffset * 23 + process.pid) % 4000);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-v4-chr-'));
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
  let shaderErrors = [];
  let gpuName = '';
  const tBegin = Date.now();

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
      const str = fs.readFileSync(args.data, 'utf8');
      await cdp.eval(`window.__MV__.setDataSource(${str})`);
    }
    if (args.lyrics && fs.existsSync(args.lyrics)) {
      const str = fs.readFileSync(args.lyrics, 'utf8');
      await cdp.eval(`window.__MV__.setDataSource(${str})`);
    }
    if (args.shotList && fs.existsSync(args.shotList)) {
      const str = fs.readFileSync(args.shotList, 'utf8');
      await cdp.eval(`window.__MV__.setShotList(${str})`);
    }

    gpuName = await cdp.eval(`(() => {
      window.__MV__.setSize(${args.w}, ${args.h});
      window.__MV__.setDebugOverlay(false);
      window.__MV__.setHdrMode('${isHdr ? 'hdr10' : 'sdr'}');
      window.__MV__.setFastPackMode('${isHdr ? 'p010' : 'nv12'}');
      window.__MV_FAST_BUF__ = new Uint8Array(${expectedBytes});
      const gl = document.getElementById('mv-canvas').getContext('webgl2');
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    })()`);

    console.log(`[v4-worker] mode=${args.mode} GPU=${gpuName} | ${totalFrames}fr start=${args.start.toFixed(2)}s`);

    for (let i = 0; i < totalFrames; i++) {
      const fIdx = startFrame + i;
      const tSec = args.start + i / args.fps;
      const ok = await cdp.eval(
        isHdr
          ? `(async () => {
              window.__MV__.renderFrame(${tSec.toFixed(6)}, ${fIdx});
              const st = window.__MV__.readHdr10P010(window.__MV_FAST_BUF__);
              const r = await fetch('/__frame__', {
                method: 'POST',
                headers: {
                  'x-mv-max': String(st.frameMaxNits.toFixed(3)),
                  'x-mv-fall': String(st.frameFallNits.toFixed(3)),
                  'x-mv-p999': String(st.frameP999Nits.toFixed(3)),
                },
                body: window.__MV_FAST_BUF__,
              });
              return r.ok;
            })()`
          : `(async () => {
              window.__MV__.renderFrame(${tSec.toFixed(6)}, ${fIdx});
              window.__MV__.readSdrNv12(window.__MV_FAST_BUF__);
              const r = await fetch('/__frame__', { method: 'POST', body: window.__MV_FAST_BUF__ });
              return r.ok;
            })()`
      );
      if (!ok) throw new Error(`帧发送失败 f=${fIdx}`);

      if ((i + 1) % 75 === 0 || i === totalFrames - 1) {
        const el = (Date.now() - tBegin) / 1000;
        const fps = (i + 1) / Math.max(el, 0.001);
        console.log(`[v4-worker] ${i + 1}/${totalFrames} | ${el.toFixed(1)}s (${fps.toFixed(2)} fps)${isHdr ? ` | MaxCLL=${globalMaxCll.toFixed(1)} MaxFALL=${globalMaxFall.toFixed(1)}` : ''}`);
      }
    }

    await writeChain;
    ff.proc.stdin.end();
    await ff.done;

    let injectedCount = 0;
    if (isHdr) {
      let srcHevc = rawHevcPath;
      if (!args.skipSei) {
        const rawBuf = fs.readFileSync(rawHevcPath);
        const { buffer: patched, injectedCount: cnt } = injectHdr10SeiIntoAnnexB(rawBuf, {
          maxLuminanceNits: 1200,
          minLuminanceNits: 0.005,
          maxCLL: Math.max(1, Math.round(globalMaxCll)),
          maxFALL: Math.max(1, Math.round(globalMaxFall)),
        });
        fs.writeFileSync(seiHevcPath, patched);
        srcHevc = seiHevcPath;
        injectedCount = cnt;
      }

      const videoOnlyPath = args.audio && fs.existsSync(args.audio) ? path.join(tmpDir, 'video_only.mp4') : args.out;
      await runCmd(
        'ffmpeg',
        ['-y', '-fflags', '+genpts', '-r', String(args.fps), '-i', srcHevc, '-c:v', 'copy', '-tag:v', 'hvc1', '-video_track_timescale', '30000', '-movflags', '+faststart', videoOnlyPath],
        'wrap-hdr10'
      );
      if (args.audio && fs.existsSync(args.audio)) {
        await runCmd(
          'ffmpeg',
          ['-y', '-i', videoOnlyPath, '-ss', String(args.start), '-t', String(args.duration), '-i', args.audio, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-tag:v', 'hvc1', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-t', String(args.duration), '-movflags', '+faststart', args.out],
          'mux-hdr10-audio'
        );
      }
    }

    const st = await cdp.eval(`window.__MV__.getStats()`);
    shaderErrors = st?.shaderErrors || [];
    const elapsedSec = (Date.now() - tBegin) / 1000;
    const report = {
      mode: args.mode,
      w: args.w,
      h: args.h,
      fps: args.fps,
      startSec: args.start,
      durationSec: args.duration,
      frames: framesWritten,
      elapsedSec: Number(elapsedSec.toFixed(2)),
      renderFps: Number((framesWritten / Math.max(elapsedSec, 0.001)).toFixed(2)),
      gpu: gpuName,
      maxCLL: Number(globalMaxCll.toFixed(2)),
      maxFALL: Number(globalMaxFall.toFixed(2)),
      p999Nits: Number(globalPeakP999.toFixed(2)),
      seiInjectedCount: injectedCount,
      shaderErrors,
      consoleErrors: cdp.consoleErrors,
    };
    if (args.report) {
      fs.mkdirSync(path.dirname(args.report), { recursive: true });
      fs.writeFileSync(args.report, JSON.stringify(report, null, 2), 'utf8');
    }
    console.log(`[v4-worker] 完成 ${args.out} (${framesWritten}fr, ${elapsedSec.toFixed(1)}s, ${report.renderFps} fps)`);
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch {}
    srv.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[v4-worker] FATAL:', err);
  process.exit(1);
});
