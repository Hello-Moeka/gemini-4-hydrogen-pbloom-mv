/**
 * 全片 4,701 帧 4K30 HDR10 + SDR 单路顺序分段无死锁断点续渲总控脚本
 * （已实测根治双路并发 NVENC 互锁：先完成全 16 段 HDR10 -> 封装 HDR10 母版，再完成全 16 段 SDR -> 封装 SDR 母版！）
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { injectHdr10SeiIntoAnnexB } from './inject_hdr10_sei.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RENDER_DUAL = path.join(__dirname, 'render_hdr10_dual.mjs');
const WORKSPACE = path.resolve(__dirname, '..', '..');

const W = 3840;
const H = 2160;
const FPS = 30;
const TOTAL_FRAMES = 4701; // 156.700s（音频 156.680s，终混 -t 156.680）
const CHUNK_FRAMES = 300;  // 10.000s / 段，共 16 段

const DATA_JSON = path.join(WORKSPACE, 'data', 'audio_features_final.json');
const LYRICS_JSON = path.join(WORKSPACE, 'data', 'lyrics_timed.json');
const SHOT_LIST_JSON = path.join(WORKSPACE, 'data', 'shot_list_v2.json');
const AUDIO_WAV = path.join(WORKSPACE, 'assets', 'audio', 'final', 'final_master_48k.wav');
const FINAL_DIR = path.join(WORKSPACE, 'renders', 'final');
const SEG_DIR = path.join(FINAL_DIR, 'segments');
const OUT_HDR = path.join(FINAL_DIR, 'Gemini_4_Hydrogen_Pbloom_4K30_HDR10.mp4');
const OUT_SDR = path.join(FINAL_DIR, 'Gemini_4_Hydrogen_Pbloom_4K30_SDR.mp4');
const FINAL_REPORT = path.join(FINAL_DIR, 'final_render_report.json');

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

function runSegmentChild(args, label, timeoutMs = 420_000) {
  return new Promise((resolve, reject) => {
    const proc = spawn('node', [RENDER_DUAL, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let lastOut = '';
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
      lastOut += s;
      for (const line of s.split(/\r?\n/)) {
        if (line && (line.includes('完成') || line.includes('75/') || line.includes('150/') || line.includes('225/') || line.includes('300/') || line.includes('201/') || line.includes('GPU='))) {
          console.log(`  [${label}] ${line}`);
        }
      }
    });
    proc.stderr.on('data', (c) => {
      lastActivity = Date.now();
      lastOut += c.toString();
    });
    proc.on('close', (code) => {
      clearInterval(timer);
      if (code === 0) resolve(lastOut);
      else reject(new Error(`[${label}] exit ${code}\n${lastOut.slice(-1200)}`));
    });
  });
}

function runFfmpeg(args, label) {
  const res = spawnSync('ffmpeg', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) {
    throw new Error(`[${label}] ffmpeg exit ${res.status}:\n${(res.stderr || '').slice(-1500)}`);
  }
}

async function runPass(mode, segments, tAllStart) {
  let maxCLL = 0;
  let maxFALL = 0;
  let p999 = 0;
  const shaderErrors = [];
  const consoleErrors = [];

  for (const seg of segments) {
    const outPath = mode === 'hdr10' ? seg.hdrPath : seg.sdrPath;
    const rptPath = mode === 'hdr10' ? seg.hdrRpt : seg.sdrRpt;
    const existing = probeFrameCount(outPath);

    if (existing === seg.count && fs.existsSync(rptPath)) {
      console.log(`[${mode}] 段 ${seg.tag}/${segments.length - 1} 已就绪跳过 (${seg.startSec.toFixed(1)}–${(seg.startSec + seg.durSec).toFixed(1)}s)`);
    } else {
      console.log(`[${mode}] ▶ 段 ${seg.tag}/${segments.length - 1} (${seg.startSec.toFixed(2)}s → ${(seg.startSec + seg.durSec).toFixed(2)}s, ${seg.count} 帧)`);
      const childArgs = [
        '--mode', mode,
        '--w', String(W),
        '--h', String(H),
        '--fps', String(FPS),
        '--start', seg.startSec.toFixed(6),
        '--duration', seg.durSec.toFixed(6),
        '--data', DATA_JSON,
        '--lyrics', LYRICS_JSON,
        '--shot-list', SHOT_LIST_JSON,
        '--report', rptPath,
      ];
      if (mode === 'hdr10') childArgs.push('--out-hdr', outPath, '--skip-sei');
      else childArgs.push('--out-sdr', outPath);

      let done = false;
      for (let attempt = 1; attempt <= 2 && !done; attempt++) {
        try {
          await runSegmentChild(childArgs, `${mode}_${seg.tag}#${attempt}`);
          done = true;
        } catch (err) {
          console.error(`[${mode}] 段 ${seg.tag} 第 ${attempt} 次失败:`, err.message);
          try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch {}
          if (attempt === 2) throw err;
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
      const cnt = probeFrameCount(outPath);
      if (cnt !== seg.count) throw new Error(`[${mode}] 段 ${seg.tag} 帧数校验失败: got=${cnt}, expect=${seg.count}`);
    }

    const rpt = JSON.parse(fs.readFileSync(rptPath, 'utf8'));
    if ((rpt.maxCLL || 0) > maxCLL) maxCLL = rpt.maxCLL;
    if ((rpt.maxFALL || 0) > maxFALL) maxFALL = rpt.maxFALL;
    if ((rpt.p999Nits || 0) > p999) p999 = rpt.p999Nits;
    shaderErrors.push(...(rpt.shaderErrors || []));
    consoleErrors.push(...(rpt.consoleErrors || []));

    const szMB = (fs.statSync(outPath).size / 1048576).toFixed(1);
    const min = ((Date.now() - tAllStart) / 60000).toFixed(1);
    console.log(`[${mode}] ✓ 段 ${seg.tag} (${szMB} MB) | 累计 ${min} min${mode === 'hdr10' ? ` | globalMaxCLL=${maxCLL} P99.9=${p999} MaxFALL=${maxFALL}` : ''}`);
  }

  return { maxCLL, maxFALL, p999, shaderErrors, consoleErrors };
}

async function main() {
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

  console.log(`[full-render] 单路顺序无死锁模式 | 共 ${segments.length} 段 / ${TOTAL_FRAMES} 帧 (${(TOTAL_FRAMES / FPS).toFixed(3)}s) @ ${W}x${H} ${FPS}fps`);

  // ========== PASS 1: HDR10 全 16 段 + 全局真实 ST 2086/CLLI SEI 注入 + 48kHz AAC 320k 封装 ==========
  const hdrRes = await runPass('hdr10', segments, tAllStart);

  console.log('[full-render] ★ HDR10 全 16 段完成！开始拼接 + 全局真实 SEI 注入 + AAC 320k 混流...');
  const hdrListPath = path.join(SEG_DIR, 'concat_hdr10.txt');
  fs.writeFileSync(hdrListPath, segments.map((s) => `file '${s.hdrPath.replace(/\\/g, '/')}'`).join('\n'), 'utf8');
  const joinedHdrMp4 = path.join(SEG_DIR, 'joined_hdr10_noaudio.mp4');
  runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', hdrListPath, '-c', 'copy', joinedHdrMp4], 'concat-hdr10');

  const rawJoinedHevc = path.join(SEG_DIR, 'joined_hdr10.hevc');
  runFfmpeg(['-y', '-i', joinedHdrMp4, '-c:v', 'copy', '-bsf:v', 'hevc_mp4toannexb', '-f', 'hevc', rawJoinedHevc], 'to-annexb');

  const rawSize = fs.statSync(rawJoinedHevc).size;
  console.log(`[full-render] Annex-B 大小 ${(rawSize / 1048576).toFixed(1)} MB -> 注入全局 MaxCLL=${hdrRes.maxCLL}, MaxFALL=${hdrRes.maxFALL}`);
  const rawBuf = fs.readFileSync(rawJoinedHevc);
  const { buffer: patchedBuf, injectedCount } = injectHdr10SeiIntoAnnexB(rawBuf, {
    maxLuminanceNits: 1200,
    minLuminanceNits: 0.005,
    maxCLL: Math.max(1, Math.round(hdrRes.maxCLL)),
    maxFALL: Math.max(1, Math.round(hdrRes.maxFALL)),
  });
  const seiJoinedHevc = path.join(SEG_DIR, 'joined_hdr10_sei.hevc');
  fs.writeFileSync(seiJoinedHevc, patchedBuf);

  // 两步安全混流（规避 FFmpeg 9.1 直接对裸 Annex-B + -shortest 丢音轨 bug）
  const videoOnlyHdrMp4 = path.join(SEG_DIR, 'joined_hdr10_videoonly.mp4');
  runFfmpeg([
    '-y',
    '-fflags', '+genpts',
    '-r', String(FPS),
    '-i', seiJoinedHevc,
    '-c:v', 'copy',
    '-tag:v', 'hvc1',
    '-video_track_timescale', '30000',
    videoOnlyHdrMp4,
  ], 'wrap-hdr10-videoonly');

  runFfmpeg([
    '-y',
    '-i', videoOnlyHdrMp4,
    '-i', AUDIO_WAV,
    '-map', '0:v:0',
    '-map', '1:a:0',
    '-c:v', 'copy',
    '-tag:v', 'hvc1',
    '-c:a', 'aac',
    '-b:a', '320k',
    '-ar', '48000',
    '-t', '156.680',
    '-movflags', '+faststart',
    OUT_HDR,
  ], 'final-mux-hdr10');

  // 立即清理巨大中间 annexb 节省盘空间
  for (const tmp of [joinedHdrMp4, rawJoinedHevc, seiJoinedHevc, videoOnlyHdrMp4]) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
  }
  console.log(`[full-render] ★★★ HDR10 正式母版已就绪: ${OUT_HDR} (${(fs.statSync(OUT_HDR).size / 1048576).toFixed(2)} MB, 帧=${probeFrameCount(OUT_HDR)}, SEI=${injectedCount} 处)`);

  // ========== PASS 2: SDR 全 16 段 + 48kHz AAC 320k 封装 ==========
  const sdrRes = await runPass('sdr', segments, tAllStart);

  console.log('[full-render] ★ SDR 全 16 段完成！开始拼接 + AAC 320k 混流...');
  const sdrListPath = path.join(SEG_DIR, 'concat_sdr.txt');
  fs.writeFileSync(sdrListPath, segments.map((s) => `file '${s.sdrPath.replace(/\\/g, '/')}'`).join('\n'), 'utf8');
  runFfmpeg([
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', sdrListPath,
    '-i', AUDIO_WAV,
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '320k',
    '-ar', '48000',
    '-t', '156.680',
    '-movflags', '+faststart',
    OUT_SDR,
  ], 'final-mux-sdr');

  const totalMin = (Date.now() - tAllStart) / 60000;
  const report = {
    totalFrames: TOTAL_FRAMES,
    fps: FPS,
    durationTargetSec: 156.680,
    segments: segments.length,
    totalElapsedMin: Number(totalMin.toFixed(2)),
    maxCLL: Math.round(hdrRes.maxCLL),
    maxFALL: Math.round(hdrRes.maxFALL),
    p999Nits: hdrRes.p999,
    seiInjectedIRAPCount: injectedCount,
    hdr10: {
      path: OUT_HDR,
      sizeMB: Number((fs.statSync(OUT_HDR).size / 1048576).toFixed(2)),
      frames: probeFrameCount(OUT_HDR),
    },
    sdr: {
      path: OUT_SDR,
      sizeMB: Number((fs.statSync(OUT_SDR).size / 1048576).toFixed(2)),
      frames: probeFrameCount(OUT_SDR),
    },
    shaderErrors: [...hdrRes.shaderErrors, ...sdrRes.shaderErrors],
    consoleErrors: [...hdrRes.consoleErrors, ...sdrRes.consoleErrors],
  };
  fs.writeFileSync(FINAL_REPORT, JSON.stringify(report, null, 2), 'utf8');
  console.log(`[full-render] ★★★ 双母版全部完成！总耗时 ${totalMin.toFixed(2)} min | Report -> ${FINAL_REPORT}`);
}

main().catch((err) => {
  console.error('[full-render] FATAL:', err);
  process.exit(1);
});
