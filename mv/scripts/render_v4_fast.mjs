/**
 * V4 极速多进程并行全片 4K30 HDR10 + SDR 双母版总控调度器
 * - GPU 直出 BT.2020 P010LE (24.88MB/fr) / BT.709 NV12 (12.44MB/fr)，零 CPU 色彩转换
 * - 默认 3 路独立 Chrome + 独立 hevc_nvenc/h264_nvenc 并发跑分段（支持断点续渲）
 * - 全局真实 CTA-861.3 MaxCLL / MaxFALL + ST 2086 SEI 注入 + 两步安全 MP4 混流
 *
 * 用法：
 *   node mv/scripts/render_v4_fast.mjs --workers 3 --mode both
 *   node mv/scripts/render_v4_fast.mjs --workers 3 --mode hdr10
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { injectHdr10SeiIntoAnnexB } from './inject_hdr10_sei.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(__dirname, 'render_v4_worker.mjs');
const WORKSPACE = path.resolve(__dirname, '..', '..');

const W = 3840;
const H = 2160;
const FPS = 30;
const TOTAL_FRAMES = 4701; // 156.700s -> 混流 -t 156.680
const CHUNK_FRAMES = 300;  // 10.000s/段，共 16 段

const DATA_JSON = path.join(WORKSPACE, 'data', 'audio_features_final.json');
const LYRICS_JSON = path.join(WORKSPACE, 'data', 'lyrics_timed.json');
const SHOT_LIST_JSON = path.join(WORKSPACE, 'data', 'shot_list_v2.json');
const AUDIO_WAV = path.join(WORKSPACE, 'assets', 'audio', 'final', 'final_master_48k.wav');

const FINAL_DIR = path.join(WORKSPACE, 'renders', 'final_v4');
const SEG_DIR = path.join(FINAL_DIR, 'segments_v4_1');
const OUT_HDR = path.join(FINAL_DIR, 'Gemini_4_Hydrogen_Pbloom_V4_1_4K30_HDR10.mp4');
const OUT_SDR = path.join(FINAL_DIR, 'Gemini_4_Hydrogen_Pbloom_V4_1_4K30_SDR.mp4');
const REPORT_PATH = path.join(FINAL_DIR, 'final_v4_1_render_report.json');

function parseArgs(argv) {
  const args = { workers: 3, mode: 'both', cleanSegs: false };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--workers') args.workers = Math.max(1, Math.min(4, Number(argv[++i])));
    else if (argv[i] === '--mode') args.mode = argv[++i];
    else if (argv[i] === '--clean-segs') args.cleanSegs = true;
  }
  return args;
}

function probeFrameCount(filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size < 1024) return 0;
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames', '-of', 'default=nw=1:nk=1', filePath],
    { encoding: 'utf8' }
  );
  if (res.status !== 0) return 0;
  const n = Number(res.stdout.trim());
  return Number.isFinite(n) ? n : 0;
}

function runFfmpeg(args, label) {
  const res = spawnSync('ffmpeg', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) {
    throw new Error(`[${label}] ffmpeg exit ${res.status}:\n${(res.stderr || '').slice(-1500)}`);
  }
}

function runWorker(childArgs, label, timeoutMs = 420_000) {
  return new Promise((resolve, reject) => {
    const proc = spawn('node', [WORKER_SCRIPT, ...childArgs], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let lastActivity = Date.now();
    const startTs = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - lastActivity > 120_000 || Date.now() - startTs > timeoutMs) {
        clearInterval(timer);
        try { proc.kill('SIGKILL'); } catch {}
        reject(new Error(`[${label}] 超时中止`));
      }
    }, 5000);
    proc.stdout.on('data', (c) => {
      lastActivity = Date.now();
      const s = c.toString();
      out += s;
      for (const line of s.split(/\r?\n/)) {
        if (line && (line.includes('GPU=') || line.includes('完成') || line.includes('300/300') || line.includes('201/201'))) {
          console.log(`  [${label}] ${line}`);
        }
      }
    });
    proc.stderr.on('data', (c) => {
      lastActivity = Date.now();
      out += c.toString();
    });
    proc.on('close', (code) => {
      clearInterval(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`[${label}] exit ${code}\n${out.slice(-1200)}`));
    });
  });
}

async function runPassParallel(mode, segments, workers, tAllStart) {
  const pending = [];
  for (const seg of segments) {
    const outPath = mode === 'hdr10' ? seg.hdrPath : seg.sdrPath;
    const rptPath = mode === 'hdr10' ? seg.hdrRpt : seg.sdrRpt;
    if (probeFrameCount(outPath) === seg.count && fs.existsSync(rptPath)) {
      console.log(`[${mode}] 段 ${seg.tag} 已就绪跳过`);
    } else {
      pending.push(seg);
    }
  }

  let cursor = 0;
  let completed = segments.length - pending.length;
  const passStart = Date.now();

  async function workerLoop(slot) {
    while (cursor < pending.length) {
      const idx = cursor++;
      const seg = pending[idx];
      const outPath = mode === 'hdr10' ? seg.hdrPath : seg.sdrPath;
      const rptPath = mode === 'hdr10' ? seg.hdrRpt : seg.sdrRpt;
      const childArgs = [
        '--mode', mode,
        '--w', String(W),
        '--h', String(H),
        '--fps', String(FPS),
        '--start', seg.startSec.toFixed(6),
        '--duration', seg.durSec.toFixed(6),
        '--out', outPath,
        '--data', DATA_JSON,
        '--lyrics', LYRICS_JSON,
        '--shot-list', SHOT_LIST_JSON,
        '--report', rptPath,
        '--port-offset', String(slot * 10 + seg.idx),
      ];
      if (mode === 'hdr10') childArgs.push('--skip-sei');

      console.log(`[${mode}][W${slot}] ▶ 段 ${seg.tag}/${segments.length - 1} (${seg.startSec.toFixed(1)}–${(seg.startSec + seg.durSec).toFixed(1)}s, ${seg.count}fr)`);
      let ok = false;
      for (let attempt = 1; attempt <= 2 && !ok; attempt++) {
        try {
          await runWorker(childArgs, `${mode}_s${seg.tag}_w${slot}#${attempt}`);
          const cnt = probeFrameCount(outPath);
          if (cnt !== seg.count) throw new Error(`帧数校验失败 got=${cnt} expect=${seg.count}`);
          ok = true;
        } catch (err) {
          console.error(`[${mode}][W${slot}] 段 ${seg.tag} 第 ${attempt} 次失败:`, err.message);
          try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch {}
          if (attempt === 2) throw err;
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
      completed++;
      const min = ((Date.now() - tAllStart) / 60000).toFixed(2);
      const szMB = (fs.statSync(outPath).size / 1048576).toFixed(1);
      console.log(`[${mode}] ✓ 段 ${seg.tag} (${szMB} MB) | 进度 ${completed}/${segments.length} | 累计 ${min} min`);
    }
  }

  const pool = [];
  for (let w = 0; w < Math.min(workers, Math.max(1, pending.length)); w++) {
    pool.push(workerLoop(w));
  }
  await Promise.all(pool);

  let maxCLL = 0;
  let maxFALL = 0;
  let p999 = 0;
  const shaderErrors = [];
  const consoleErrors = [];
  for (const seg of segments) {
    const rpt = JSON.parse(fs.readFileSync(mode === 'hdr10' ? seg.hdrRpt : seg.sdrRpt, 'utf8'));
    if ((rpt.maxCLL || 0) > maxCLL) maxCLL = rpt.maxCLL;
    if ((rpt.maxFALL || 0) > maxFALL) maxFALL = rpt.maxFALL;
    if ((rpt.p999Nits || 0) > p999) p999 = rpt.p999Nits;
    shaderErrors.push(...(rpt.shaderErrors || []));
    consoleErrors.push(...(rpt.consoleErrors || []));
  }
  const passSec = (Date.now() - passStart) / 1000;
  console.log(`[${mode}] 全部 ${segments.length} 段并行完成！耗时 ${passSec.toFixed(1)}s | 综合吞吐 ${(TOTAL_FRAMES / Math.max(passSec, 0.1)).toFixed(2)} fps`);
  return { maxCLL, maxFALL, p999, passSec, effectiveFps: Number((TOTAL_FRAMES / Math.max(passSec, 0.1)).toFixed(2)), shaderErrors, consoleErrors };
}

async function main() {
  const args = parseArgs(process.argv);
  fs.mkdirSync(SEG_DIR, { recursive: true });
  const tAllStart = Date.now();

  const segments = [];
  for (let f = 0; f < TOTAL_FRAMES; f += CHUNK_FRAMES) {
    const count = Math.min(CHUNK_FRAMES, TOTAL_FRAMES - f);
    const idx = segments.length;
    const tag = String(idx).padStart(2, '0');
    segments.push({
      idx,
      tag,
      startFrame: f,
      count,
      startSec: f / FPS,
      durSec: count / FPS,
      hdrPath: path.join(SEG_DIR, `seg_${tag}_hdr10.mp4`),
      sdrPath: path.join(SEG_DIR, `seg_${tag}_sdr.mp4`),
      hdrRpt: path.join(SEG_DIR, `seg_${tag}_hdr_report.json`),
      sdrRpt: path.join(SEG_DIR, `seg_${tag}_sdr_report.json`),
    });
  }

  console.log(`[v4-fast] workers=${args.workers} | mode=${args.mode} | ${segments.length} 段 / ${TOTAL_FRAMES}fr @ ${W}x${H}@${FPS}fps`);

  let hdrRes = null;
  let injectedCount = 0;
  if (args.mode === 'hdr10' || args.mode === 'both') {
    hdrRes = await runPassParallel('hdr10', segments, args.workers, tAllStart);

    console.log('[v4-fast] ★ HDR10 全 16 段完成！拼接 + 注入全片真实 ST 2086/CLLI SEI + 两步安全混流...');
    const hdrListPath = path.join(SEG_DIR, 'concat_hdr10.txt');
    fs.writeFileSync(hdrListPath, segments.map((s) => `file '${s.hdrPath.replace(/\\/g, '/')}'`).join('\n'), 'utf8');
    const joinedHdrMp4 = path.join(SEG_DIR, 'joined_hdr10_noaudio.mp4');
    runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', hdrListPath, '-c', 'copy', joinedHdrMp4], 'concat-hdr10');

    const rawJoinedHevc = path.join(SEG_DIR, 'joined_hdr10.hevc');
    runFfmpeg(['-y', '-i', joinedHdrMp4, '-c:v', 'copy', '-bsf:v', 'hevc_mp4toannexb', '-f', 'hevc', rawJoinedHevc], 'to-annexb');

    const rawBuf = fs.readFileSync(rawJoinedHevc);
    const { buffer: patchedBuf, injectedCount: cnt } = injectHdr10SeiIntoAnnexB(rawBuf, {
      maxLuminanceNits: 1200,
      minLuminanceNits: 0.005,
      maxCLL: Math.max(1, Math.round(hdrRes.maxCLL)),
      maxFALL: Math.max(1, Math.round(hdrRes.maxFALL)),
    });
    injectedCount = cnt;
    const seiJoinedHevc = path.join(SEG_DIR, 'joined_hdr10_sei.hevc');
    fs.writeFileSync(seiJoinedHevc, patchedBuf);

    // 两步安全 MP4 混流（规避 FFmpeg 9.1 直接对裸 Annex-B + -shortest 丢音轨 bug）
    const videoOnlyHdrMp4 = path.join(SEG_DIR, 'joined_hdr10_videoonly.mp4');
    runFfmpeg(['-y', '-fflags', '+genpts', '-r', String(FPS), '-i', seiJoinedHevc, '-c:v', 'copy', '-tag:v', 'hvc1', '-video_track_timescale', '30000', videoOnlyHdrMp4], 'wrap-hdr10-videoonly');
    runFfmpeg([
      '-y', '-i', videoOnlyHdrMp4, '-i', AUDIO_WAV,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-tag:v', 'hvc1',
      '-c:a', 'aac', '-b:a', '320k', '-ar', '48000',
      '-t', '156.680', '-movflags', '+faststart',
      OUT_HDR,
    ], 'final-mux-hdr10');

    for (const tmp of [joinedHdrMp4, rawJoinedHevc, seiJoinedHevc, videoOnlyHdrMp4]) {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    }
    console.log(`[v4-fast] ★★★ HDR10 正式母版就绪: ${OUT_HDR} (${(fs.statSync(OUT_HDR).size / 1048576).toFixed(2)} MB, fr=${probeFrameCount(OUT_HDR)}, MaxCLL=${Math.round(hdrRes.maxCLL)}, MaxFALL=${Math.round(hdrRes.maxFALL)}, SEI=${injectedCount})`);
  }

  let sdrRes = null;
  if (args.mode === 'sdr' || args.mode === 'both') {
    sdrRes = await runPassParallel('sdr', segments, args.workers, tAllStart);

    console.log('[v4-fast] ★ SDR 全 16 段完成！拼接 + AAC 320k 混流...');
    const sdrListPath = path.join(SEG_DIR, 'concat_sdr.txt');
    fs.writeFileSync(sdrListPath, segments.map((s) => `file '${s.sdrPath.replace(/\\/g, '/')}'`).join('\n'), 'utf8');
    const joinedSdrMp4 = path.join(SEG_DIR, 'joined_sdr_videoonly.mp4');
    runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', sdrListPath, '-c', 'copy', joinedSdrMp4], 'concat-sdr');
    runFfmpeg([
      '-y', '-i', joinedSdrMp4, '-i', AUDIO_WAV,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '320k', '-ar', '48000',
      '-t', '156.680', '-movflags', '+faststart',
      OUT_SDR,
    ], 'final-mux-sdr');
    try { if (fs.existsSync(joinedSdrMp4)) fs.unlinkSync(joinedSdrMp4); } catch {}
    console.log(`[v4-fast] ★★★ SDR 正式母版就绪: ${OUT_SDR} (${(fs.statSync(OUT_SDR).size / 1048576).toFixed(2)} MB, fr=${probeFrameCount(OUT_SDR)})`);
  }

  const totalMin = (Date.now() - tAllStart) / 60000;
  const report = {
    pipeline: 'V4 GPU P010LE/NV12 Direct Pack + Parallel Multi-Chrome',
    workers: args.workers,
    totalFrames: TOTAL_FRAMES,
    fps: FPS,
    durationTargetSec: 156.680,
    segments: segments.length,
    totalElapsedMin: Number(totalMin.toFixed(2)),
    hdr10: hdrRes ? {
      path: OUT_HDR,
      sizeMB: Number((fs.statSync(OUT_HDR).size / 1048576).toFixed(2)),
      frames: probeFrameCount(OUT_HDR),
      passSec: Number(hdrRes.passSec.toFixed(1)),
      effectiveFps: hdrRes.effectiveFps,
      maxCLL: Math.round(hdrRes.maxCLL),
      maxFALL: Math.round(hdrRes.maxFALL),
      p999BlockNits: Math.round(hdrRes.p999),
      seiInjectedIRAPCount: injectedCount,
      shaderErrors: hdrRes.shaderErrors,
      consoleErrors: hdrRes.consoleErrors,
    } : null,
    sdr: sdrRes ? {
      path: OUT_SDR,
      sizeMB: Number((fs.statSync(OUT_SDR).size / 1048576).toFixed(2)),
      frames: probeFrameCount(OUT_SDR),
      passSec: Number(sdrRes.passSec.toFixed(1)),
      effectiveFps: sdrRes.effectiveFps,
      shaderErrors: sdrRes.shaderErrors,
      consoleErrors: sdrRes.consoleErrors,
    } : null,
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
  console.log(`[v4-fast] ★★★ 报告写入 ${REPORT_PATH} | 总耗时 ${totalMin.toFixed(2)} min`);
  if (args.cleanSegs) {
    try { fs.rmSync(SEG_DIR, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[v4-fast] FATAL:', err);
  process.exit(1);
});
