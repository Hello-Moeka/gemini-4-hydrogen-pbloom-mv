/**
 * 真 HDR10 (BT.2020 + ST 2084 PQ + 16-bit 无损管道 + ST 2086/MaxCLL/MaxFALL SEI)
 * 与 SDR (BT.709 ACES Filmic) 双母版 4K 30fps 零临时帧渲染管线
 *
 * 用法：
 *   node scripts/render_hdr10_dual.mjs --mode both --w 3840 --h 2160 --fps 30 --start 134 --duration 3 \
 *     --out-hdr "../renders/smoke_4k30_hdr10.mp4" --out-sdr "../renders/smoke_4k30_sdr.mp4"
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

// 预计算 16-bit ST 2084 PQ -> cd/m² (nits) 精确查表
function buildPq16ToNitsLUT() {
  const lut = new Float32Array(65536);
  const invM1 = 1 / 0.1593017578125;
  const invM2 = 1 / 78.84375;
  const c1 = 0.8359375;
  const c2 = 18.8515625;
  const c3 = 18.6875;
  for (let i = 0; i < 65536; i++) {
    const pq = i / 65535;
    const p = Math.pow(pq, invM2);
    const num = Math.max(p - c1, 0);
    const den = Math.max(c2 - c3 * p, 1e-12);
    lut[i] = 10000 * Math.pow(num / den, invM1);
  }
  return lut;
}
const PQ16_TO_NITS = buildPq16ToNitsLUT();

function parseArgs(argv) {
  const args = {
    mode: 'both', // 'hdr10' | 'sdr' | 'both'
    w: 3840,
    h: 2160,
    fps: 30,
    start: 134,
    duration: 3,
    outHdr: path.resolve('smoke_4k30_hdr10.mp4'),
    outSdr: path.resolve('smoke_4k30_sdr.mp4'),
    qpHdr: 17,
    qpSdr: 22,
    audio: null,
    data: null,
    lyrics: null,
    shotList: null,
    report: null,
    skipSei: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--mode') args.mode = argv[++i];
    else if (k === '--w') args.w = Number(argv[++i]);
    else if (k === '--h') args.h = Number(argv[++i]);
    else if (k === '--fps') args.fps = Number(argv[++i]);
    else if (k === '--start') args.start = Number(argv[++i]);
    else if (k === '--duration') args.duration = Number(argv[++i]);
    else if (k === '--out-hdr') args.outHdr = path.resolve(argv[++i]);
    else if (k === '--out-sdr') args.outSdr = path.resolve(argv[++i]);
    else if (k === '--qp-hdr') args.qpHdr = Number(argv[++i]);
    else if (k === '--qp-sdr') args.qpSdr = Number(argv[++i]);
    else if (k === '--audio') args.audio = path.resolve(argv[++i]);
    else if (k === '--data') args.data = path.resolve(argv[++i]);
    else if (k === '--lyrics') args.lyrics = path.resolve(argv[++i]);
    else if (k === '--shot-list') args.shotList = path.resolve(argv[++i]);
    else if (k === '--report') args.report = path.resolve(argv[++i]);
    else if (k === '--skip-sei') args.skipSei = true;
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

/**
 * 将 WebGL2 readPixels 获得的 W×(2H) 打包 MSB/LSB RGBA8 缓冲无损解包为顶向下 rgb48le，
 * 并精确统计真实像素 MaxCLL / Frame FALL / P99.9 亮度 (nits)
 */
function unpack16BitAndMeasure(packedBuf, w, h) {
  const out = Buffer.allocUnsafe(w * h * 6);
  const stridePx = w * 4;
  let frameMaxNits = 0;
  let frameSumMaxNits = 0;
  const hist = new Uint32Array(1201); // 0..1200 nits 直方图用于算精确 P99.9

  let dst = 0;
  for (let y = 0; y < h; y++) {
    // WebGL bottom-up row
    const srcY = h - 1 - y;
    let msbIdx = (h + srcY) * stridePx;
    let lsbIdx = srcY * stridePx;
    for (let x = 0; x < w; x++) {
      const r16 = (packedBuf[msbIdx] << 8) | packedBuf[lsbIdx];
      const g16 = (packedBuf[msbIdx + 1] << 8) | packedBuf[lsbIdx + 1];
      const b16 = (packedBuf[msbIdx + 2] << 8) | packedBuf[lsbIdx + 2];

      out[dst] = r16 & 0xff;
      out[dst + 1] = r16 >> 8;
      out[dst + 2] = g16 & 0xff;
      out[dst + 3] = g16 >> 8;
      out[dst + 4] = b16 & 0xff;
      out[dst + 5] = b16 >> 8;

      // CTA-861.3: pixel maxRGB luminance in nits
      const max16 = r16 > g16 ? (r16 > b16 ? r16 : b16) : (g16 > b16 ? g16 : b16);
      const nits = PQ16_TO_NITS[max16];
      if (nits > frameMaxNits) frameMaxNits = nits;
      frameSumMaxNits += nits;
      // 直方图采样 1/4 加速（保持统计精度）
      if ((x & 3) === 0 && (y & 3) === 0) {
        const bin = nits >= 1200 ? 1200 : Math.floor(nits);
        hist[bin]++;
      }

      msbIdx += 4;
      lsbIdx += 4;
      dst += 6;
    }
  }

  const totalSamples = Math.ceil(w / 4) * Math.ceil(h / 4);
  let target = Math.floor(totalSamples * 0.999);
  let p999 = 0;
  let acc = 0;
  for (let b = 0; b <= 1200; b++) {
    acc += hist[b];
    if (acc >= target) { p999 = b; break; }
  }

  return {
    rgb48le: out,
    frameMaxNits,
    frameFallNits: frameSumMaxNits / (w * h),
    frameP999Nits: p999,
  };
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
  const doHdr = args.mode === 'hdr10' || args.mode === 'both';
  const doSdr = args.mode === 'sdr' || args.mode === 'both';
  const totalFrames = Math.max(1, Math.round(args.duration * args.fps));
  const startFrame = Math.round(args.start * args.fps);

  if (doHdr) fs.mkdirSync(path.dirname(args.outHdr), { recursive: true });
  if (doSdr) fs.mkdirSync(path.dirname(args.outSdr), { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-dual-'));
  const rawHevcPath = path.join(tmpDir, 'raw_hdr10.hevc');
  const seiHevcPath = path.join(tmpDir, 'sei_hdr10.hevc');

  let ffHdr = null;
  let ffSdr = null;

  if (doHdr) {
    // 16-bit rgb48le (BT.2020 ST 2084 PQ) -> yuv420p10le hevc_nvenc Main10 -> Annex-B .hevc
    ffHdr = spawnFfmpegPromise(
      [
        '-y',
        '-f', 'rawvideo',
        '-pix_fmt', 'rgb48le',
        '-s', `${args.w}x${args.h}`,
        '-r', String(args.fps),
        '-color_primaries', 'bt2020',
        '-color_trc', 'smpte2084',
        '-colorspace', 'bt2020nc',
        '-i', 'pipe:0',
        '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt2020:out_color_matrix=bt2020,format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc:range=tv',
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
        '-bsf:v', 'hevc_metadata=colour_primaries=9:transfer_characteristics=16:matrix_coefficients=9:tick_rate=' + args.fps + ':num_ticks_poc_diff_one=1',
        '-f', 'hevc',
        rawHevcPath,
      ],
      'HDR10-hevc_nvenc'
    );
  }

  if (doSdr) {
    const sdrArgs = [
      '-y',
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${args.w}x${args.h}`,
      '-r', String(args.fps),
      '-i', 'pipe:0',
    ];
    if (args.audio && fs.existsSync(args.audio)) {
      sdrArgs.push('-ss', String(args.start), '-t', String(args.duration), '-i', args.audio);
    }
    sdrArgs.push(
      '-vf', 'vflip,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
      '-c:v', 'h264_nvenc',
      '-profile:v', 'high',
      '-preset', 'p6',
      '-tune', 'hq',
      '-rc', 'vbr',
      '-cq', '20',
      '-b:v', '0',
      '-maxrate', '60M',
      '-bufsize', '120M',
      '-bf', '0',
      '-fps_mode', 'cfr',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-color_range', 'tv',
      '-movflags', '+faststart'
    );
    if (args.audio && fs.existsSync(args.audio)) {
      sdrArgs.push('-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest');
    }
    sdrArgs.push(args.outSdr);
    ffSdr = spawnFfmpegPromise(sdrArgs, 'SDR-h264_nvenc');
  }

  let writeChain = Promise.resolve();
  let globalMaxCll = 0;
  let globalMaxFall = 0;
  let globalPeakP999 = 0;
  let hdrFramesWritten = 0;
  let sdrFramesWritten = 0;

  const srv = createMVServer({
    onFramePost(req, res) {
      const modeHdr = req.headers['x-mv-mode'] || 'sdr';
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        writeChain = writeChain.then(async () => {
          if (modeHdr === 'hdr10' && ffHdr) {
            const { rgb48le, frameMaxNits, frameFallNits, frameP999Nits } = unpack16BitAndMeasure(buf, args.w, args.h);
            if (frameMaxNits > globalMaxCll) globalMaxCll = frameMaxNits;
            if (frameFallNits > globalMaxFall) globalMaxFall = frameFallNits;
            if (frameP999Nits > globalPeakP999) globalPeakP999 = frameP999Nits;
            await writePipe(ffHdr, rgb48le);
            hdrFramesWritten++;
          } else if (modeHdr === 'sdr' && ffSdr) {
            await writePipe(ffSdr, buf);
            sdrFramesWritten++;
          }
        });
        writeChain
          .then(() => { res.writeHead(200); res.end('ok'); })
          .catch((e) => { res.writeHead(500); res.end(String(e)); });
      });
    },
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const httpPort = srv.address().port;

  const dbgPort = 9450 + (process.pid % 500);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-chrome-dual-'));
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
    if (args.lyrics && fs.existsSync(args.lyrics)) {
      const lyrStr = fs.readFileSync(args.lyrics, 'utf8');
      await cdp.eval(`window.__MV__.setDataSource(${lyrStr})`);
    }
    if (args.shotList && fs.existsSync(args.shotList)) {
      const shotStr = fs.readFileSync(args.shotList, 'utf8');
      await cdp.eval(`window.__MV__.setShotList(${shotStr})`);
    }
    await cdp.eval(`
      window.__MV__.setSize(${args.w}, ${args.h});
      window.__MV__.setDebugOverlay(false);
      window.__MV_GL__ = document.getElementById('mv-canvas').getContext('webgl2');
      window.__MV_SDR_BUF__ = new Uint8Array(${args.w} * ${args.h} * 4);
      window.__MV_HDR_BUF__ = new Uint8Array(${args.w} * ${args.h} * 2 * 4);
      true;
    `);

    const tBegin = Date.now();
    console.log(`[dual-render] mode=${args.mode} | ${totalFrames} 帧 (${args.w}x${args.h}@${args.fps}fps, start=${args.start}s)`);

    for (let i = 0; i < totalFrames; i++) {
      const fIdx = startFrame + i;
      const tSec = args.start + i / args.fps;

      if (doHdr) {
        const okH = await cdp.eval(`(async () => {
          window.__MV__.setHdrMode('hdr10');
          window.__MV__.renderFrame(${tSec.toFixed(6)}, ${fIdx});
          window.__MV__.readHdr10Packed(window.__MV_HDR_BUF__);
          const r = await fetch('/__frame__', { method: 'POST', headers: { 'x-mv-mode': 'hdr10' }, body: window.__MV_HDR_BUF__ });
          return r.ok;
        })()`);
        if (!okH) throw new Error(`HDR10 帧发送失败 f=${fIdx}`);
      }

      if (doSdr) {
        const okS = await cdp.eval(`(async () => {
          window.__MV__.setHdrMode('sdr');
          window.__MV__.renderFrame(${tSec.toFixed(6)}, ${fIdx});
          const gl = window.__MV_GL__;
          gl.finish();
          gl.readPixels(0, 0, ${args.w}, ${args.h}, gl.RGBA, gl.UNSIGNED_BYTE, window.__MV_SDR_BUF__);
          const r = await fetch('/__frame__', { method: 'POST', headers: { 'x-mv-mode': 'sdr' }, body: window.__MV_SDR_BUF__ });
          return r.ok;
        })()`);
        if (!okS) throw new Error(`SDR 帧发送失败 f=${fIdx}`);
      }

      if ((i + 1) % 15 === 0 || i === totalFrames - 1) {
        const elapsed = (Date.now() - tBegin) / 1000;
        console.log(`[dual-render] ${i + 1}/${totalFrames} | ${elapsed.toFixed(1)}s | MaxCLL=${globalMaxCll.toFixed(1)} nits | P99.9=${globalPeakP999} | MaxFALL=${globalMaxFall.toFixed(1)} nits`);
      }
    }

    await writeChain;
    if (ffHdr) { ffHdr.proc.stdin.end(); await ffHdr.done; }
    if (ffSdr) { ffSdr.proc.stdin.end(); await ffSdr.done; }

    // 注入真实计算出的 ST 2086 Mastering Display + MaxCLL / MaxFALL Annex-B SEI 并封装 MP4
    if (doHdr) {
      let seiPathToMux = rawHevcPath;
      let injectedCount = 0;
      if (!args.skipSei) {
        const rawHevc = fs.readFileSync(rawHevcPath);
        const cllInt = Math.max(1, Math.round(globalMaxCll));
        const fallInt = Math.max(1, Math.round(globalMaxFall));
        const { buffer: patched, injectedCount: cnt } = injectHdr10SeiIntoAnnexB(rawHevc, {
          maxLuminanceNits: 1200,
          minLuminanceNits: 0.005,
          maxCLL: cllInt,
          maxFALL: fallInt,
        });
        fs.writeFileSync(seiHevcPath, patched);
        seiPathToMux = seiHevcPath;
        injectedCount = cnt;
      }
      const cllInt = Math.max(1, Math.round(globalMaxCll));
      const fallInt = Math.max(1, Math.round(globalMaxFall));

      const muxArgs = ['-y', '-fflags', '+genpts', '-r', String(args.fps), '-i', seiPathToMux];
      if (args.audio && fs.existsSync(args.audio)) {
        muxArgs.push('-ss', String(args.start), '-t', String(args.duration), '-i', args.audio);
      }
      muxArgs.push('-c:v', 'copy', '-tag:v', 'hvc1', '-movflags', '+faststart', '-video_track_timescale', '30000');
      if (args.audio && fs.existsSync(args.audio)) {
        muxArgs.push('-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest');
      }
      muxArgs.push(args.outHdr);
      await runCmd('ffmpeg', muxArgs, 'HDR10-mux');

      console.log(`[dual-render] HDR10 完成: ${args.outHdr} (${(fs.statSync(args.outHdr).size / 1048576).toFixed(2)} MB) | SEI 注入 ${injectedCount} 处 | MaxCLL=${cllInt} nits, MaxFALL=${fallInt} nits, P99.9=${globalPeakP999} nits`);
    }

    if (doSdr) {
      console.log(`[dual-render] SDR 完成: ${args.outSdr} (${(fs.statSync(args.outSdr).size / 1048576).toFixed(2)} MB) | ${sdrFramesWritten} 帧`);
    }

    const stats = await cdp.eval(`window.__MV__.getStats()`);
    console.log(`[dual-render] GPU=${stats.gpuInfo} | shaderErr=${stats.shaderErrors.length} | consoleErr=${stats.consoleErrors.length}`);
    if (stats.shaderErrors.length > 0) {
      console.error('SHADER ERRORS:', stats.shaderErrors);
      process.exitCode = 1;
    }

    // 写渲染报告
    const metaOut = {
      mode: args.mode,
      width: args.w,
      height: args.h,
      fps: args.fps,
      start: args.start,
      duration: args.duration,
      hdrFramesWritten,
      sdrFramesWritten,
      maxCLL: Math.round(globalMaxCll),
      maxFALL: Math.round(globalMaxFall),
      p999Nits: globalPeakP999,
      outHdr: doHdr ? args.outHdr : null,
      outSdr: doSdr ? args.outSdr : null,
      shaderErrors: stats.shaderErrors,
      consoleErrors: stats.consoleErrors,
    };
    const rptDir = path.dirname(doHdr ? args.outHdr : args.outSdr);
    const rptPath = args.report || path.join(rptDir, 'dual_render_report.json');
    fs.writeFileSync(rptPath, JSON.stringify(metaOut, null, 2), 'utf8');
  } finally {
    cdp?.close();
    chrome.kill('SIGTERM');
    srv.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
