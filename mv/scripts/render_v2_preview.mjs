/**
 * V2 燃系三段动态样片极速渲染器（render_v2_preview.mjs）
 * 产出于 <workspace>\renders\v2_preview\:
 *   1. v2_c1_1080p.mp4        (15.0 -> 38.0s, 23s, 1080p30 BT.709, AAC 320k)
 *   2. v2_climax_1080p.mp4    (106.5 -> 146.5s, 40s, 1080p30 BT.709, AAC 320k)
 *   3. v2_drop_4k_hdr10.mp4   (122.0 -> 132.0s, 10s, 原生 4K30 真 HDR10 BT.2020 ST 2084, ST 2086/CLLI SEI, AAC 320k)
 *
 * 复用系统 Chrome headless=new + RTX 3090 D3D11 + 无损 pipe + 自动加载 /__data__/shot_list_v2.json
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createMVServer, WORKSPACE_ROOT } from './serve.mjs';
import { injectHdr10SeiIntoAnnexB } from './inject_hdr10_sei.mjs';

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const AUDIO_PATH = path.join(WORKSPACE_ROOT, 'assets', 'audio', 'final', 'final_master_48k.wav');
const OUT_DIR = path.join(WORKSPACE_ROOT, 'renders', 'v2_preview');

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

function unpack16BitAndMeasure(packedBuf, w, h) {
  const out = Buffer.allocUnsafe(w * h * 6);
  const stridePx = w * 4;
  let frameMaxNits = 0;
  let frameSumMaxNits = 0;
  const histHi = new Uint32Array(1201); // 0..1200 nits
  const histLo = new Uint32Array(1001); // 0.000..1.000 nits 精细暗部统计
  let dst = 0;

  for (let y = 0; y < h; y++) {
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

      const max16 = r16 > g16 ? (r16 > b16 ? r16 : b16) : (g16 > b16 ? g16 : b16);
      const nits = PQ16_TO_NITS[max16];
      if (nits > frameMaxNits) frameMaxNits = nits;
      frameSumMaxNits += nits;
      if ((x & 3) === 0 && (y & 3) === 0) {
        histHi[nits >= 1200 ? 1200 : Math.floor(nits)]++;
        histLo[nits >= 1.0 ? 1000 : Math.floor(nits * 1000)]++;
      }
      msbIdx += 4;
      lsbIdx += 4;
      dst += 6;
    }
  }

  const totalSamples = Math.ceil(w / 4) * Math.ceil(h / 4);
  const t999 = Math.floor(totalSamples * 0.999);
  let p999 = 0;
  let acc = 0;
  for (let b = 0; b <= 1200; b++) {
    acc += histHi[b];
    if (acc >= t999) { p999 = b; break; }
  }
  const t05 = Math.floor(totalSamples * 0.05);
  let p05 = 1.0;
  acc = 0;
  for (let b = 0; b <= 1000; b++) {
    acc += histLo[b];
    if (acc >= t05) { p05 = b / 1000; break; }
  }

  return {
    rgb48le: out,
    frameMaxNits,
    frameFallNits: frameSumMaxNits / (w * h),
    frameP999Nits: p999,
    frameP05Nits: p05,
  };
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
  close() { try { this.ws.close(); } catch {} }
}

async function waitForJSON(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`等待 CDP 超时: ${url}`);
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
      else reject(new Error(`[${label}] exit ${code}:\n${errBuf.slice(-1500)}`));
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

async function renderClip(spec) {
  const { name, mode, w, h, fps = 30, start, duration, outFile } = spec;
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const startFrame = Math.round(start * fps);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-v2prev-'));
  const rawHevc = path.join(tmpDir, 'raw.hevc');
  const seiHevc = path.join(tmpDir, 'sei.hevc');

  let ff = null;
  if (mode === 'hdr10') {
    ff = spawnFfmpegPromise(
      [
        '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', `${w}x${h}`, '-r', String(fps),
        '-color_primaries', 'bt2020', '-color_trc', 'smpte2084', '-colorspace', 'bt2020nc',
        '-i', 'pipe:0',
        '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt2020:out_color_matrix=bt2020,format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc:range=tv',
        '-c:v', 'hevc_nvenc', '-profile:v', 'main10', '-preset', 'p6', '-tune', 'hq',
        '-rc', 'constqp', '-qp', '17', '-bf', '0', '-fps_mode', 'cfr', '-r', String(fps),
        '-color_range', 'tv', '-colorspace', 'bt2020nc', '-color_primaries', 'bt2020', '-color_trc', 'smpte2084',
        '-bsf:v', `hevc_metadata=colour_primaries=9:transfer_characteristics=16:matrix_coefficients=9:tick_rate=${fps}:num_ticks_poc_diff_one=1`,
        '-f', 'hevc', rawHevc,
      ],
      `${name}-hdr10`
    );
  } else {
    ff = spawnFfmpegPromise(
      [
        '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(fps),
        '-i', 'pipe:0',
        '-ss', String(start), '-t', String(duration), '-i', AUDIO_PATH,
        '-vf', 'vflip,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
        '-c:v', 'h264_nvenc', '-profile:v', 'high', '-preset', 'p6', '-tune', 'hq',
        '-rc', 'vbr', '-cq', '19', '-b:v', '0', '-maxrate', '35M', '-bufsize', '70M',
        '-bf', '0', '-fps_mode', 'cfr',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest',
        '-movflags', '+faststart', outFile,
      ],
      `${name}-sdr`
    );
  }

  let writeChain = Promise.resolve();
  let maxCll = 0;
  let maxFall = 0;
  let peakP999 = 0;
  let minP05 = 99;
  let prevFall = null;
  let maxJerk = 0;

  const srv = createMVServer({
    onFramePost(req, res) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        writeChain = writeChain.then(async () => {
          if (mode === 'hdr10') {
            const m = unpack16BitAndMeasure(buf, w, h);
            if (m.frameMaxNits > maxCll) maxCll = m.frameMaxNits;
            if (m.frameFallNits > maxFall) maxFall = m.frameFallNits;
            if (m.frameP999Nits > peakP999) peakP999 = m.frameP999Nits;
            if (m.frameP05Nits < minP05) minP05 = m.frameP05Nits;
            if (prevFall !== null) {
              const j = Math.abs(m.frameFallNits - prevFall) / Math.max(prevFall, 8);
              if (j > maxJerk) maxJerk = j;
            }
            prevFall = m.frameFallNits;
            await writePipe(ff, m.rgb48le);
          } else {
            await writePipe(ff, buf);
          }
        });
        writeChain.then(() => { res.writeHead(200); res.end('ok'); }).catch((e) => { res.writeHead(500); res.end(String(e)); });
      });
    },
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const httpPort = srv.address().port;
  const dbgPort = 9550 + (Math.floor(Math.random() * 400));
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-chrome-v2-'));
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new', '--no-first-run', '--no-default-browser-check',
      '--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist',
      '--use-gl=angle', '--use-angle=d3d11',
      `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${userDataDir}`,
      '--window-size=1280,720', 'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  let shaderErrors = [];
  let statsSnap = null;
  const t0 = Date.now();

  try {
    const targets = await waitForJSON(`http://127.0.0.1:${dbgPort}/json/list`);
    const page = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CDPClient(page.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html?w=${w}&h=${h}` });

    const readyStart = Date.now();
    while (Date.now() - readyStart < 45000) {
      const s = await cdp.eval(`(() => ({ ready: Boolean(window.__MV__ && window.__MV__.ready), err: window.__MV__ && window.__MV__.initError }))()`);
      if (s?.err) throw new Error(s.err);
      if (s?.ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    // 显式注入真实 audio_features_final.json（shot_list_v2.json 已由 engine auto-fetch）
    const audioFeatPath = path.join(WORKSPACE_ROOT, 'data', 'audio_features_final.json');
    if (fs.existsSync(audioFeatPath)) {
      const featJson = fs.readFileSync(audioFeatPath, 'utf8');
      await cdp.eval(`window.__MV__.setDataSource(${featJson})`);
    }
    const shotPath = path.join(WORKSPACE_ROOT, 'data', 'shot_list_v2.json');
    if (fs.existsSync(shotPath)) {
      const shotJson = fs.readFileSync(shotPath, 'utf8');
      await cdp.eval(`window.__MV__.setShotList(${shotJson})`);
    }

    await cdp.eval(`
      window.__MV__.setSize(${w}, ${h});
      window.__MV__.setDebugOverlay(false);
      window.__MV__.setHdrMode('${mode}');
      window.__MV_GL__ = document.getElementById('mv-canvas').getContext('webgl2');
      window.__MV_BUF__ = new Uint8Array(${mode === 'hdr10' ? w * h * 2 * 4 : w * h * 4});
      true;
    `);

    statsSnap = await cdp.eval(`window.__MV__.getStats()`);
    console.log(`[v2-preview] 开始 ${name} | ${w}x${h}@${fps} (${totalFrames} 帧, ${start}→${start + duration}s, shotSource=${statsSnap?.shotSource}, shots=${statsSnap?.shotCount})`);

    for (let i = 0; i < totalFrames; i++) {
      const fIdx = startFrame + i;
      const tSec = start + i / fps;
      await cdp.eval(`(async () => {
        window.__MV__.renderFrame(${tSec.toFixed(6)}, ${fIdx});
        const gl = window.__MV_GL__;
        ${mode === 'hdr10'
          ? `window.__MV__.readHdr10Packed(window.__MV_BUF__);`
          : `gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.finish(); gl.readPixels(0, 0, ${w}, ${h}, gl.RGBA, gl.UNSIGNED_BYTE, window.__MV_BUF__);`
        }
        const r = await fetch('/__frame__', { method: 'POST', body: window.__MV_BUF__ });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return true;
      })()`);
      if ((i + 1) % 30 === 0 || i === totalFrames - 1) {
        const dt = ((Date.now() - t0) / 1000).toFixed(1);
        const fpsReal = ((i + 1) / ((Date.now() - t0) / 1000)).toFixed(2);
        console.log(`  [${name}] ${i + 1}/${totalFrames} 帧 (${tSec.toFixed(2)}s) | ${fpsReal} fps | ${dt}s`);
      }
    }

    const finalStats = await cdp.eval(`window.__MV__.getStats()`);
    shaderErrors = finalStats?.shaderErrors || [];
    console.log(`  [${name}] 全部 ${totalFrames} 帧回传完毕，等待 ffmpeg 刷新编码...`);
    await writeChain;
    ff.proc.stdin.end();
    await ff.done;

    let seiCount = 0;
    if (mode === 'hdr10') {
      const maxCllInt = Math.min(1200, Math.round(maxCll));
      const maxFallInt = Math.min(1000, Math.round(maxFall));
      const rawBuf = fs.readFileSync(rawHevc);
      const { buffer: seiBuf, injectedCount } = injectHdr10SeiIntoAnnexB(rawBuf, {
        maxCLL: maxCllInt,
        maxFALL: maxFallInt,
        maxLuminanceNits: 1200,
        minLuminanceNits: 0.005,
      });
      fs.writeFileSync(seiHevc, seiBuf);
      seiCount = injectedCount;
      console.log(`  [${name}] SEI 注入完成 (${seiCount} IRAPs, MaxCLL=${maxCllInt}, MaxFALL=${maxFallInt})，开始无损封装...`);
      await runCmd(
        'ffmpeg',
        [
          '-y', '-fflags', '+genpts', '-r', String(fps), '-i', seiHevc,
          '-ss', String(start), '-t', String(duration), '-i', AUDIO_PATH,
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'copy', '-video_track_timescale', String(fps * 1000),
          '-tag:v', 'hvc1', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000',
          '-t', String(duration), '-movflags', '+faststart', outFile,
        ],
        `${name}-hdr10-mux`
      );
    }

    const sizeMB = Number((fs.statSync(outFile).size / 1048576).toFixed(2));
    const report = {
      name, mode, w, h, fps, start, duration, frames: totalFrames, sizeMB,
      elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
      shotSource: statsSnap?.shotSource,
      shotCount: statsSnap?.shotCount,
      shaderErrors,
      consoleErrors: cdp.consoleErrors,
      ...(mode === 'hdr10' ? {
        maxCLL: Math.round(maxCll),
        maxFALL: Math.round(maxFall),
        p999Nits: peakP999,
        minP05Nits: Number(minP05.toFixed(4)),
        maxFallJerk: Number(maxJerk.toFixed(3)),
        seiInjectedIRAPCount: seiCount,
      } : {}),
    };
    console.log(`[v2-preview] 完成 ${name}:`, JSON.stringify(report));
    return report;
  } finally {
    cdp?.close();
    try { chrome.kill('SIGKILL'); } catch {}
    srv.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const only = process.argv[2] || 'all';
  const specs = [
    { name: 'v2_c1_1080p', mode: 'sdr', w: 1920, h: 1080, fps: 30, start: 15.0, duration: 23.0, outFile: path.join(OUT_DIR, 'v2_c1_1080p.mp4') },
    { name: 'v2_climax_1080p', mode: 'sdr', w: 1920, h: 1080, fps: 30, start: 106.5, duration: 40.0, outFile: path.join(OUT_DIR, 'v2_climax_1080p.mp4') },
    { name: 'v2_drop_4k_hdr10', mode: 'hdr10', w: 3840, h: 2160, fps: 30, start: 122.0, duration: 10.0, outFile: path.join(OUT_DIR, 'v2_drop_4k_hdr10.mp4') },
  ];
  const selected = only === 'all' ? specs : specs.filter((s) => s.name.includes(only));
  const results = [];
  for (const spec of selected) {
    results.push(await renderClip(spec));
  }
  const repPath = path.join(OUT_DIR, 'preview_report.json');
  fs.writeFileSync(repPath, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
  console.log('[v2-preview] 全部样片完成! 报告:', repPath);
}

main().catch((e) => {
  console.error('[v2-preview] 失败:', e);
  process.exit(1);
});
