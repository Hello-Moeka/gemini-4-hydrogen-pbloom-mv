/**
 * 确定性音频特征驱动器与 Speed-Ramp 物理时间积分表
 * 兼容：
 *   1) mock_timeline.js: { duration, bpm, beats, sections, lyrics, getAudioFrame(t) }
 *   2) analyze_track.py 输出的 audio_features.json（逐帧/100Hz 数组）
 */

import { clamp, lerp, smoothstep } from './math_easing.js';

function sampleArray(arr, sampleRateHz, t, fallback = 0) {
  if (!arr || arr.length === 0) return fallback;
  const f = clamp(t * sampleRateHz, 0, arr.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(i0 + 1, arr.length - 1);
  const frac = f - i0;
  const v = lerp(arr[i0], arr[i1], frac);
  return Number.isFinite(v) ? clamp(v, 0, 1) : fallback;
}

export class AudioDriver {
  constructor() {
    this.data = null;
    this.duration = 186.0;
    this.bpm = 128;
    this.beats = [];
    this.downbeats = [];
    this.simTimeTable = null;
    this.simRate = 100;
  }

  setDataSource(data) {
    this.data = data || {};
    this.duration = Number(data.duration || data.durationSec || 186.0);
    this.bpm = Number(data.bpm || 128);
    this.beats = Array.isArray(data.beats)
      ? data.beats
      : Array.isArray(data.downbeatsSec)
      ? data.downbeatsSec
      : [];
    this.downbeats = Array.isArray(data.downbeats) ? data.downbeats : Array.isArray(data.downbeatsSec) ? data.downbeatsSec : [];
    this.actBoundaries = Array.isArray(data.actBoundaries) ? data.actBoundaries : null;
    this._buildSimTimeTable();
  }

  // 预积分确定性 Speed Ramp（动态读取真实 act4 Drop 起点，Pre-drop 减速蓄力 0.38× -> Drop 瞬间冲击 1.95×）
  _buildSimTimeTable() {
    const n = Math.max(2, Math.ceil(this.duration * this.simRate) + 1);
    const tbl = new Float32Array(n);
    let dropRatio = 0.68;
    if (this.actBoundaries) {
      const act4 = this.actBoundaries.find((b) => b.id === 'act4_supernova' || b.act === 4);
      if (act4) {
        dropRatio = act4.startRatio ?? (act4.start !== undefined ? act4.start / Math.max(this.duration, 1) : 0.68);
      }
    }
    const dropT = this.duration * dropRatio;
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const t = i / this.simRate;
      const dt = 1 / this.simRate;
      // 仅在 Drop 前 1.8s 凝滞蓄力、Drop 后 1.1s 爆发提速，保证绝不卡顿失真
      const preSlow = smoothstep(dropT - 1.9, dropT - 0.15, t) * (1 - smoothstep(dropT - 0.15, dropT, t));
      const postFast = smoothstep(dropT, dropT + 0.12, t) * (1 - smoothstep(dropT + 0.18, dropT + 1.35, t));
      const speed = 1.0 - preSlow * 0.62 + postFast * 0.95;
      tbl[i] = acc;
      acc += dt * speed;
    }
    this.simTimeTable = tbl;
  }

  getSimTime(t) {
    if (!this.simTimeTable || this.simTimeTable.length === 0) return t;
    const f = clamp(t * this.simRate, 0, this.simTimeTable.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(i0 + 1, this.simTimeTable.length - 1);
    return lerp(this.simTimeTable[i0], this.simTimeTable[i1], f - i0);
  }

  _sampleRaw(safeT) {
    const d = this.data || {};
    if (typeof d.getAudioFrame === 'function') {
      return d.getAudioFrame(safeT) || {};
    }
    if (Array.isArray(d.kick) || Array.isArray(d.rms) || Array.isArray(d.vocalRms)) {
      const sr = Number(d.sampleRateHz || d.featureRateHz || 100);
      const kick = sampleArray(d.kick, sr, safeT, 0);
      const snare = sampleArray(d.snare, sr, safeT, 0);
      const hihat = sampleArray(d.hihat, sr, safeT, 0);
      const vocalRms = sampleArray(d.vocalRms || d.vocal_rms, sr, safeT, 0);
      const bass = sampleArray(d.bass, sr, safeT, kick * 0.8);
      const mid = sampleArray(d.mid, sr, safeT, vocalRms * 0.85);
      const high = sampleArray(d.high, sr, safeT, hihat * 0.75);
      const spectralCentroid = sampleArray(d.spectralCentroid || d.spectral_centroid, sr, safeT, 0.5);
      const tension = sampleArray(d.tension, sr, safeT, 0.3);
      const energy = sampleArray(d.energy || d.rms, sr, safeT, Math.min(1, kick * 0.4 + vocalRms * 0.4 + mid * 0.2));
      return { kick, snare, hihat, vocalRms, bass, mid, high, spectralCentroid, tension, energy };
    }
    const beatDur = 60 / this.bpm;
    const bPhase = (safeT % beatDur) / beatDur;
    const barPhase = (safeT % (beatDur * 4)) / (beatDur * 4);
    const kick = Math.exp(-bPhase * 4.5);
    const snare = Math.exp(-((bPhase + 0.5) % 1) * 5.2) * (Math.floor(safeT / beatDur) % 2 === 1 ? 0.82 : 0.22);
    const hihat = Math.exp(-((bPhase * 2) % 1) * 7.5) * 0.40;
    const tNorm = safeT / Math.max(this.duration, 1);
    const energy = clamp(0.18 + 0.5 * Math.sin(tNorm * Math.PI) + 0.18 * Math.sin(barPhase * Math.PI * 2), 0.1, 1);
    return {
      kick,
      snare,
      hihat,
      vocalRms: clamp(0.32 + 0.4 * Math.abs(Math.sin(safeT * 2.1)) * energy, 0, 1),
      bass: kick * 0.85,
      mid: energy * 0.72,
      high: hihat * 0.8,
      spectralCentroid: clamp(0.35 + 0.45 * tNorm + 0.1 * Math.sin(safeT * 0.8), 0, 1),
      tension: clamp(smoothstep(0.38, 0.67, tNorm), 0, 1),
      energy,
    };
  }

  sample(t) {
    const safeT = clamp(t, 0, this.duration);
    // 确定性因果低通平滑窗（7 点非对称 Attack/Release 加权），彻底消除 30fps 下单帧瞬态陡峰闪烁！
    const offsets = [-0.14, -0.10, -0.065, -0.035, -0.015, 0.0, 0.015];
    const weights = [0.06, 0.10, 0.15, 0.20, 0.22, 0.20, 0.07];
    let kick = 0, snare = 0, hihat = 0, vocalRms = 0, bass = 0, mid = 0, high = 0, spectralCentroid = 0, tension = 0, energy = 0;
    for (let i = 0; i < offsets.length; i++) {
      const w = weights[i];
      const r = this._sampleRaw(clamp(safeT + offsets[i], 0, this.duration));
      const rk = clamp(r.kick ?? 0, 0, 1);
      const rs = clamp(r.snare ?? 0, 0, 1);
      const rh = clamp(r.hihat ?? 0, 0, 1);
      const rv = clamp(r.vocalRms ?? r.vocal_rms ?? 0, 0, 1);
      kick += rk * w;
      snare += rs * w;
      hihat += rh * w;
      vocalRms += rv * w;
      bass += clamp(r.bass ?? rk * 0.8, 0, 1) * w;
      mid += clamp(r.mid ?? rv * 0.75, 0, 1) * w;
      high += clamp(r.high ?? rh * 0.7, 0, 1) * w;
      spectralCentroid += clamp(r.spectralCentroid ?? r.spectral_centroid ?? 0.5, 0, 1) * w;
      tension += clamp(r.tension ?? 0.25, 0, 1) * w;
      energy += clamp(r.energy ?? (rk * 0.35 + rv * 0.35 + rs * 0.2 + rh * 0.1), 0, 1) * w;
    }

    const beatDuration = 60 / Math.max(this.bpm, 1);
    const beatFloat = safeT / beatDuration;
    const beatIndex = Math.floor(beatFloat);
    const beatPhase = beatFloat - beatIndex;
    const barIndex = Math.floor(beatIndex / 4);
    const barPhase = (beatIndex % 4 + beatPhase) / 4;
    const isDownbeat = beatIndex % 4 === 0 && beatPhase < 0.16;
    const beatPulse = clamp(Math.max(kick, Math.sin(clamp(1 - beatPhase * 1.15, 0, 1) * Math.PI * 0.5) * 0.58), 0, 1);

    return {
      beatDuration,
      beatIndex,
      beatPhase,
      barIndex,
      barPhase,
      isDownbeat,
      beatPulse,
      audio: {
        kick: clamp(kick, 0, 1),
        snare: clamp(snare, 0, 1),
        hihat: clamp(hihat, 0, 1),
        vocalRms: clamp(vocalRms, 0, 1),
        bass: clamp(bass, 0, 1),
        mid: clamp(mid, 0, 1),
        high: clamp(high, 0, 1),
        spectralCentroid: clamp(spectralCentroid, 0, 1),
        tension: clamp(tension, 0, 1),
        energy: clamp(energy, 0, 1),
        beatPulse,
      },
    };
  }
}
