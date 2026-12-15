/**
 * V2 燃系分镜导演引擎（ShotDirector）
 * 严格遵循 docs/v2_director_cut.md 与 data/shot_list_v2.json 契约：
 * - 12 种电影级机位 Archetype
 * - 6 种转场枚举（hard_cut / whip_pan / zoom_punch / flash_cut / prism_dive / fade_clean）
 * - 6 种排版模式 typoMode
 * - 单调预积分变速相位 phaseCurve（Hit-Stop 0.12× -> 暴冲 6.5×，数学零瞬移撕裂！）
 * - 事件驱动临界阻尼鼓点脉冲（Kick / Snare / Impact Frame / Whip Pan）
 */

import { clamp, lerp, smoothstep, ignitionSnap } from './math_easing.js';

export const ARCHETYPE_IDS = [
  'EXTREME_MACRO',
  'LOW_ANGLE_HERO',
  'TOP_DOWN_VORTEX',
  'PRISM_FLYTHROUGH',
  'DUTCH_WHIP',
  'ORBIT_STRIKE',
  'SILHOUETTE_RIM',
  'TYPO_TAKEOVER',
  'HUD_OSCILLOSCOPE',
  'STUTTER_STROBE',
  'PULLBACK_REVEAL',
  'GALLERY_FINALE',
];

export const TRANSITION_V2_IDS = [
  'hard_cut',
  'whip_pan',
  'zoom_punch',
  'flash_cut',
  'prism_dive',
  'fade_clean',
];

export const TYPO_MODE_IDS = [
  'center_poster',
  'left_kinetic',
  'right_kinetic',
  'full_takeover',
  'behind_prism',
  'clean_sub',
];

// 与 docs/v2_director_cut.md §5 精确对齐的 58 镜内置回退表（data/shot_list_v2.json 加载后自动全量覆盖！）
export const FALLBACK_SHOTS_V2 = [
  { id: 'S01', start: 0.0, end: 1.34, act: 1, archetype: 'EXTREME_MACRO', transition: 'hard_cut', fovStart: 18, fovEnd: 22, typoMode: 'clean_sub', hdrPeakTarget: 480, energy: 0.25, baseSpeed: 0.55 },
  { id: 'S02', start: 1.34, end: 4.61, act: 1, archetype: 'SILHOUETTE_RIM', transition: 'zoom_punch', fovStart: 34, fovEnd: 40, typoMode: 'behind_prism', hdrPeakTarget: 680, energy: 0.35, baseSpeed: 0.72 },
  { id: 'S03', start: 4.61, end: 8.16, act: 1, archetype: 'PULLBACK_REVEAL', transition: 'whip_pan', fovStart: 24, fovEnd: 52, typoMode: 'left_kinetic', hdrPeakTarget: 720, energy: 0.42, baseSpeed: 0.9 },
  { id: 'S04', start: 8.16, end: 11.83, act: 1, archetype: 'HUD_OSCILLOSCOPE', transition: 'hard_cut', fovStart: 32, fovEnd: 44, typoMode: 'right_kinetic', hdrPeakTarget: 780, energy: 0.52, baseSpeed: 1.1 },
  { id: 'S05', start: 11.83, end: 13.45, act: 1, archetype: 'DUTCH_WHIP', transition: 'hard_cut', fovStart: 48, fovEnd: 46, dutch: -18, typoMode: 'left_kinetic', hdrPeakTarget: 820, energy: 0.62, baseSpeed: 1.4 },
  { id: 'S06', start: 13.45, end: 15.10, act: 1, archetype: 'ORBIT_STRIKE', transition: 'flash_cut', fovStart: 44, fovEnd: 26, typoMode: 'center_poster', hdrPeakTarget: 960, energy: 0.75, baseSpeed: 1.75 },

  { id: 'S07', start: 15.10, end: 18.85, act: 2, archetype: 'LOW_ANGLE_HERO', transition: 'prism_dive', fovStart: 64, fovEnd: 56, typoMode: 'behind_prism', hdrPeakTarget: 750, energy: 0.65, baseSpeed: 1.45 },
  { id: 'S08', start: 18.85, end: 22.85, act: 2, archetype: 'PRISM_FLYTHROUGH', transition: 'flash_cut', fovStart: 68, fovEnd: 82, typoMode: 'center_poster', hdrPeakTarget: 920, energy: 0.82, baseSpeed: 2.35 },
  { id: 'S09', start: 22.85, end: 25.36, act: 2, archetype: 'TYPO_TAKEOVER', transition: 'hard_cut', fovStart: 50, fovEnd: 46, typoMode: 'full_takeover', hdrPeakTarget: 1050, energy: 0.90, baseSpeed: 2.6, takeoverWord: 'P(doom)' },
  { id: 'S10', start: 25.36, end: 27.58, act: 2, archetype: 'STUTTER_STROBE', transition: 'flash_cut', fovStart: 58, fovEnd: 74, typoMode: 'full_takeover', hdrPeakTarget: 1150, energy: 0.98, baseSpeed: 3.1, takeoverWord: 'FOOM!', strobeTone: 'gold' },
  { id: 'S11', start: 27.58, end: 30.23, act: 2, archetype: 'PRISM_FLYTHROUGH', transition: 'whip_pan', fovStart: 72, fovEnd: 78, typoMode: 'left_kinetic', hdrPeakTarget: 840, energy: 0.85, baseSpeed: 2.7 },
  { id: 'S12', start: 30.23, end: 31.95, act: 2, archetype: 'EXTREME_MACRO', transition: 'hard_cut', fovStart: 20, fovEnd: 28, typoMode: 'right_kinetic', hdrPeakTarget: 960, energy: 0.86, baseSpeed: 2.2 },
  { id: 'S13', start: 31.95, end: 34.45, act: 2, archetype: 'ORBIT_STRIKE', transition: 'whip_pan', fovStart: 40, fovEnd: 46, dutch: 20, typoMode: 'left_kinetic', hdrPeakTarget: 880, energy: 0.84, baseSpeed: 2.3 },
  { id: 'S14', start: 34.45, end: 37.31, act: 2, archetype: 'PULLBACK_REVEAL', transition: 'flash_cut', fovStart: 22, fovEnd: 68, typoMode: 'behind_prism', hdrPeakTarget: 1100, energy: 0.94, baseSpeed: 2.8 },
  { id: 'S15', start: 37.31, end: 38.15, act: 2, archetype: 'STUTTER_STROBE', transition: 'hard_cut', fovStart: 30, fovEnd: 42, typoMode: 'clean_sub', hdrPeakTarget: 620, energy: 0.65, baseSpeed: 1.9, strobeTone: 'cyan' },
  { id: 'S16', start: 38.15, end: 41.39, act: 2, archetype: 'EXTREME_MACRO', transition: 'hard_cut', fovStart: 18, fovEnd: 24, typoMode: 'left_kinetic', hdrPeakTarget: 700, energy: 0.55, baseSpeed: 1.15 },
  { id: 'S17', start: 41.39, end: 45.32, act: 2, archetype: 'LOW_ANGLE_HERO', transition: 'zoom_punch', fovStart: 66, fovEnd: 58, typoMode: 'right_kinetic', hdrPeakTarget: 860, energy: 0.68, baseSpeed: 1.5 },
  { id: 'S18', start: 45.32, end: 49.56, act: 2, archetype: 'HUD_OSCILLOSCOPE', transition: 'whip_pan', fovStart: 38, fovEnd: 50, typoMode: 'full_takeover', hdrPeakTarget: 940, energy: 0.78, baseSpeed: 1.9, takeoverWord: 'XHIGH' },
  { id: 'S19', start: 49.56, end: 53.15, act: 2, archetype: 'DUTCH_WHIP', transition: 'hard_cut', fovStart: 46, fovEnd: 52, dutch: -22, typoMode: 'left_kinetic', hdrPeakTarget: 980, energy: 0.82, baseSpeed: 2.1 },
  { id: 'S20', start: 53.15, end: 56.20, act: 2, archetype: 'TOP_DOWN_VORTEX', transition: 'prism_dive', fovStart: 54, fovEnd: 38, typoMode: 'right_kinetic', hdrPeakTarget: 760, energy: 0.68, baseSpeed: 1.6 },
  { id: 'S21', start: 56.20, end: 59.35, act: 2, archetype: 'LOW_ANGLE_HERO', transition: 'flash_cut', fovStart: 68, fovEnd: 78, typoMode: 'center_poster', hdrPeakTarget: 980, energy: 0.88, baseSpeed: 2.45 },
  { id: 'S22', start: 59.35, end: 61.40, act: 2, archetype: 'ORBIT_STRIKE', transition: 'hard_cut', fovStart: 42, fovEnd: 36, typoMode: 'center_poster', hdrPeakTarget: 960, energy: 0.88, baseSpeed: 2.5 },
  { id: 'S23', start: 61.40, end: 63.67, act: 2, archetype: 'TOP_DOWN_VORTEX', transition: 'flash_cut', fovStart: 50, fovEnd: 76, typoMode: 'full_takeover', hdrPeakTarget: 1140, energy: 0.96, baseSpeed: 3.1, takeoverWord: 'BOOM' },
  { id: 'S24', start: 63.67, end: 65.89, act: 2, archetype: 'LOW_ANGLE_HERO', transition: 'whip_pan', fovStart: 64, fovEnd: 72, typoMode: 'left_kinetic', hdrPeakTarget: 1020, energy: 0.92, baseSpeed: 2.9 },
  { id: 'S25', start: 65.89, end: 68.66, act: 2, archetype: 'SILHOUETTE_RIM', transition: 'hard_cut', fovStart: 36, fovEnd: 42, typoMode: 'right_kinetic', hdrPeakTarget: 980, energy: 0.86, baseSpeed: 2.4 },
  { id: 'S26', start: 68.66, end: 71.25, act: 2, archetype: 'PRISM_FLYTHROUGH', transition: 'whip_pan', fovStart: 78, fovEnd: 84, typoMode: 'full_takeover', hdrPeakTarget: 1080, energy: 0.96, baseSpeed: 3.8, takeoverWord: '1,000,000' },
  { id: 'S27', start: 71.25, end: 73.20, act: 2, archetype: 'DUTCH_WHIP', transition: 'hard_cut', fovStart: 50, fovEnd: 56, dutch: 24, typoMode: 'left_kinetic', hdrPeakTarget: 920, energy: 0.88, baseSpeed: 2.6 },
  { id: 'S28', start: 73.20, end: 74.15, act: 2, archetype: 'EXTREME_MACRO', transition: 'prism_dive', fovStart: 18, fovEnd: 80, typoMode: 'center_poster', hdrPeakTarget: 1020, energy: 0.92, baseSpeed: 3.0 },

  { id: 'S29', start: 74.15, end: 78.51, act: 3, archetype: 'ORBIT_STRIKE', transition: 'hard_cut', fovStart: 40, fovEnd: 48, typoMode: 'center_poster', hdrPeakTarget: 960, energy: 0.84, baseSpeed: 2.3 },
  { id: 'S30', start: 78.51, end: 82.04, act: 3, archetype: 'HUD_OSCILLOSCOPE', transition: 'whip_pan', fovStart: 36, fovEnd: 44, typoMode: 'left_kinetic', hdrPeakTarget: 900, energy: 0.78, baseSpeed: 2.0 },
  { id: 'S31', start: 82.04, end: 85.57, act: 3, archetype: 'DUTCH_WHIP', transition: 'whip_pan', fovStart: 52, fovEnd: 48, dutch: -30, typoMode: 'right_kinetic', hdrPeakTarget: 1060, energy: 0.90, baseSpeed: 2.8 },
  { id: 'S32', start: 85.57, end: 89.48, act: 3, archetype: 'EXTREME_MACRO', transition: 'hard_cut', fovStart: 20, fovEnd: 24, typoMode: 'left_kinetic', hdrPeakTarget: 840, energy: 0.70, baseSpeed: 1.6 },
  { id: 'S33', start: 89.48, end: 93.10, act: 3, archetype: 'SILHOUETTE_RIM', transition: 'fade_clean', fovStart: 30, fovEnd: 26, typoMode: 'clean_sub', hdrPeakTarget: 420, energy: 0.25, baseSpeed: 0.55 },
  { id: 'S34', start: 93.10, end: 96.80, act: 3, archetype: 'EXTREME_MACRO', transition: 'hard_cut', fovStart: 18, fovEnd: 24, typoMode: 'behind_prism', hdrPeakTarget: 640, energy: 0.42, baseSpeed: 0.85 },
  { id: 'S35', start: 96.80, end: 98.70, act: 3, archetype: 'HUD_OSCILLOSCOPE', transition: 'hard_cut', fovStart: 42, fovEnd: 48, typoMode: 'full_takeover', hdrPeakTarget: 1040, energy: 0.88, baseSpeed: 2.4 },
  { id: 'S36', start: 98.70, end: 100.69, act: 3, archetype: 'DUTCH_WHIP', transition: 'whip_pan', fovStart: 48, fovEnd: 54, dutch: 24, typoMode: 'right_kinetic', hdrPeakTarget: 920, energy: 0.84, baseSpeed: 2.5 },
  { id: 'S37', start: 100.69, end: 102.86, act: 3, archetype: 'TYPO_TAKEOVER', transition: 'hard_cut', fovStart: 46, fovEnd: 42, typoMode: 'left_kinetic', hdrPeakTarget: 880, energy: 0.82, baseSpeed: 2.2, takeoverWord: 'PTO' },
  { id: 'S38', start: 102.86, end: 104.76, act: 3, archetype: 'LOW_ANGLE_HERO', transition: 'zoom_punch', fovStart: 68, fovEnd: 76, typoMode: 'right_kinetic', hdrPeakTarget: 980, energy: 0.90, baseSpeed: 2.7 },
  { id: 'S39', start: 104.76, end: 107.08, act: 3, archetype: 'ORBIT_STRIKE', transition: 'whip_pan', fovStart: 44, fovEnd: 38, typoMode: 'left_kinetic', hdrPeakTarget: 1040, energy: 0.92, baseSpeed: 2.9 },
  { id: 'S40', start: 107.08, end: 109.82, act: 3, archetype: 'TOP_DOWN_VORTEX', transition: 'flash_cut', fovStart: 52, fovEnd: 64, typoMode: 'center_poster', hdrPeakTarget: 1120, energy: 0.95, baseSpeed: 3.1 },

  { id: 'S41', start: 109.82, end: 110.22, act: 3, archetype: 'STUTTER_STROBE', transition: 'hard_cut', fovStart: 62, fovEnd: 62, dutch: -24, typoMode: 'full_takeover', hdrPeakTarget: 1160, energy: 1.0, baseSpeed: 3.6, takeoverWord: 'JUST', strobeTone: 'white_crimson' },
  { id: 'S42', start: 110.22, end: 110.62, act: 3, archetype: 'STUTTER_STROBE', transition: 'hard_cut', fovStart: 20, fovEnd: 20, dutch: 28, typoMode: 'full_takeover', hdrPeakTarget: 1160, energy: 1.0, baseSpeed: 3.6, takeoverWord: 'JUST', strobeTone: 'crimson_invert' },
  { id: 'S43', start: 110.62, end: 111.02, act: 3, archetype: 'STUTTER_STROBE', transition: 'hard_cut', fovStart: 72, fovEnd: 72, dutch: -18, typoMode: 'full_takeover', hdrPeakTarget: 1160, energy: 1.0, baseSpeed: 3.6, takeoverWord: 'JUST', strobeTone: 'cyan_invert' },
  { id: 'S44', start: 111.02, end: 112.94, act: 3, archetype: 'LOW_ANGLE_HERO', transition: 'flash_cut', fovStart: 46, fovEnd: 66, typoMode: 'center_poster', hdrPeakTarget: 1040, energy: 0.92, baseSpeed: 2.8 },
  { id: 'S45', start: 112.94, end: 117.72, act: 3, archetype: 'PRISM_FLYTHROUGH', transition: 'whip_pan', fovStart: 74, fovEnd: 62, typoMode: 'left_kinetic', hdrPeakTarget: 1020, energy: 0.90, baseSpeed: 3.2 },
  { id: 'S46', start: 117.72, end: 121.29, act: 3, archetype: 'SILHOUETTE_RIM', transition: 'zoom_punch', fovStart: 38, fovEnd: 70, typoMode: 'center_poster', hdrPeakTarget: 1080, energy: 0.92, baseSpeed: 2.5 },
  { id: 'S47', start: 121.29, end: 125.05, act: 3, archetype: 'EXTREME_MACRO', transition: 'hard_cut', fovStart: 28, fovEnd: 16, typoMode: 'clean_sub', hdrPeakTarget: 380, energy: 0.14, baseSpeed: 0.25 },

  { id: 'S48', start: 125.05, end: 127.18, act: 4, archetype: 'LOW_ANGLE_HERO', transition: 'flash_cut', fovStart: 76, fovEnd: 60, typoMode: 'full_takeover', hdrPeakTarget: 1180, energy: 1.0, baseSpeed: 4.3, takeoverWord: 'P(doom)' },
  { id: 'S49', start: 127.18, end: 129.38, act: 4, archetype: 'TYPO_TAKEOVER', transition: 'flash_cut', fovStart: 64, fovEnd: 52, typoMode: 'full_takeover', hdrPeakTarget: 1180, energy: 1.0, baseSpeed: 4.1, takeoverWord: 'P(bloom)!' },
  { id: 'S50', start: 129.38, end: 131.53, act: 4, archetype: 'SILHOUETTE_RIM', transition: 'whip_pan', fovStart: 40, fovEnd: 68, typoMode: 'left_kinetic', hdrPeakTarget: 1100, energy: 0.95, baseSpeed: 3.6 },
  { id: 'S51', start: 131.53, end: 134.18, act: 4, archetype: 'PRISM_FLYTHROUGH', transition: 'prism_dive', fovStart: 82, fovEnd: 78, typoMode: 'right_kinetic', hdrPeakTarget: 1120, energy: 0.98, baseSpeed: 4.4 },
  { id: 'S52', start: 134.18, end: 137.48, act: 4, archetype: 'LOW_ANGLE_HERO', transition: 'zoom_punch', fovStart: 68, fovEnd: 54, typoMode: 'center_poster', hdrPeakTarget: 1150, energy: 0.96, baseSpeed: 3.4 },
  { id: 'S53', start: 137.48, end: 140.40, act: 4, archetype: 'PULLBACK_REVEAL', transition: 'flash_cut', fovStart: 32, fovEnd: 78, typoMode: 'full_takeover', hdrPeakTarget: 1160, energy: 1.0, baseSpeed: 3.8, takeoverWord: 'NEVER JUST FOR SHOW!' },

  { id: 'S54', start: 140.40, end: 145.60, act: 5, archetype: 'STUTTER_STROBE', transition: 'hard_cut', fovStart: 58, fovEnd: 24, typoMode: 'behind_prism', hdrPeakTarget: 1120, energy: 0.94, baseSpeed: 3.2, strobeTone: 'balmer_cycle' },
  { id: 'S55', start: 145.60, end: 149.80, act: 5, archetype: 'ORBIT_STRIKE', transition: 'whip_pan', fovStart: 46, fovEnd: 32, typoMode: 'clean_sub', hdrPeakTarget: 980, energy: 0.72, baseSpeed: 1.9 },
  { id: 'S56', start: 149.80, end: 151.90, act: 5, archetype: 'GALLERY_FINALE', transition: 'fade_clean', fovStart: 20, fovEnd: 24, typoMode: 'clean_sub', hdrPeakTarget: 820, energy: 0.35, baseSpeed: 0.65 },
  { id: 'S57', start: 151.90, end: 153.80, act: 5, archetype: 'GALLERY_FINALE', transition: 'hard_cut', fovStart: 30, fovEnd: 30, typoMode: 'clean_sub', hdrPeakTarget: 860, energy: 0.32, baseSpeed: 0.50 },
  { id: 'S58', start: 153.80, end: 156.68, act: 5, archetype: 'GALLERY_FINALE', transition: 'fade_clean', fovStart: 34, fovEnd: 32, typoMode: 'clean_sub', hdrPeakTarget: 680, energy: 0.22, baseSpeed: 0.35 },
];

function normalizeEventList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((e) => {
      if (typeof e === 'number') return { t: e, strength: 0.9 };
      return {
        t: Number(e.t ?? e.time ?? e.sec ?? 0),
        strength: clamp(Number(e.strength ?? e.intensity ?? e.amp ?? 0.9), 0, 1.5),
        word: e.word || e.label || '',
        tone: e.tone || e.color || '',
        mode: e.mode || '',
        frames: Number(e.frames || 2),
      };
    })
    .filter((e) => Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t);
}

// 确定性查找最近已触发事件（t >= e.t）及衰变响应
function sampleRecentEvent(events, t, maxWindowSec = 0.6) {
  if (!events || events.length === 0) return { dt: 99, strength: 0, event: null, index: -1 };
  let lo = 0;
  let hi = events.length - 1;
  let hit = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].t <= t) {
      hit = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (hit < 0) return { dt: 99, strength: 0, event: null, index: -1 };
  const ev = events[hit];
  const dt = t - ev.t;
  if (dt > maxWindowSec) return { dt, strength: 0, event: ev, index: hit };
  return { dt, strength: ev.strength, event: ev, index: hit };
}

// 确定性临界阻尼冲击脉冲（ピーク ~1.5 帧，8–12 帧干脆归零，彻底消除 sin(47.3t) 混叠抽搐！）
export function criticallyDampedPulse(dt, riseTau = 0.042) {
  if (dt < 0 || dt > 0.65) return 0;
  const x = dt / Math.max(riseTau, 0.01);
  return x * Math.exp(1.0 - x);
}

export function fastDecayPulse(dt, decayTau = 0.09) {
  if (dt < 0 || dt > 0.8) return 0;
  return Math.exp(-dt / Math.max(decayTau, 0.01));
}

export class ShotDirector {
  constructor() {
    this.duration = 156.68;
    this.fps = 30;
    this.shots = FALLBACK_SHOTS_V2.slice();
    this.kicks = [];
    this.snares = [];
    this.keywordHits = [];
    this.impactFrames = [];
    this.speedCurve = null;
    this.phaseCurve = null;
    this.hihats = null;
    this.dropBreaks = [];
    this.hasExternalData = false;
    this._fallbackSpeedCurve = null;
    this._fallbackPhaseCurve = null;
    this._buildFallbackCurves();
  }

  _buildFallbackCurves() {
    const fps = this.fps;
    const total = Math.max(2, Math.ceil(this.duration * fps) + 1);
    const speed = new Float32Array(total);
    const phase = new Float32Array(total);
    const beatDur = 60 / 129.2;
    let acc = 0;

    for (let i = 0; i < total; i++) {
      const t = i / fps;
      const shot = this._findShot(t);
      const base = shot.baseSpeed ?? 1.2;
      const bPhase = (t % beatDur) / beatDur;
      const kickPulse = Math.exp(-bPhase / 0.28) * (shot.energy ?? 0.5);
      // O-6 极限屏息 Hit-Stop (124.25 -> 125.00)
      const hitStop = t > 124.25 && t < 125.00 ? 0.12 : 1.0;
      const spd = clamp((base + kickPulse * 2.2) * hitStop, 0.10, 6.50);
      speed[i] = spd;
      phase[i] = acc;
      acc += spd / fps;
    }
    this._fallbackSpeedCurve = speed;
    this._fallbackPhaseCurve = phase;
  }

  setShotList(json) {
    if (!json || typeof json !== 'object') return;
    const meta = json.metadata || {};
    if (Number(json.duration || json.durationSec || meta.durationSec)) {
      this.duration = Number(json.duration || json.durationSec || meta.durationSec);
    }
    if (Number(json.fps || meta.fps)) {
      this.fps = Number(json.fps || meta.fps);
    }
    if (Number(json.bpm || meta.bpm)) {
      this.bpm = Number(json.bpm || meta.bpm);
    }
    if (Array.isArray(json.shots) && json.shots.length > 0) {
      this.shots = json.shots
        .map((s, idx) => ({
          ...s,
          id: s.id || `S${String(idx + 1).padStart(2, '0')}`,
          start: Number(s.start ?? s.startSec ?? 0),
          end: Number(s.end ?? s.endSec ?? this.duration),
          act: Number(s.act ?? 1),
          archetype: ARCHETYPE_IDS.includes(s.archetype) ? s.archetype : 'LOW_ANGLE_HERO',
          transition: TRANSITION_V2_IDS.includes(s.transition) ? s.transition : 'hard_cut',
          typoMode: TYPO_MODE_IDS.includes(s.typoMode) ? s.typoMode : 'center_poster',
          fovStart: Number(s.fovStart ?? 42),
          fovEnd: Number(s.fovEnd ?? s.fovStart ?? 42),
          hdrPeakTarget: Number(s.hdrPeakTarget ?? 900),
          aspect: s.aspect !== undefined ? Number(s.aspect) : null,
          camPreset: s.camPreset || '',
          energy: clamp(Number(s.energy ?? 0.75), 0.05, 1.0),
          baseSpeed: Number(s.baseSpeed ?? (0.7 + (s.energy ?? 0.6) * 2.6)),
        }))
        .sort((a, b) => a.start - b.start);
    }

    this.kicks = normalizeEventList(json.kicks);
    this.snares = normalizeEventList(json.snares);
    this.keywordHits = normalizeEventList(json.keywordHits || json.keyword_hits);
    this.dropBreaks = Array.isArray(json.dropBreaks || json.drop_breaks) ? (json.dropBreaks || json.drop_breaks) : [];

    // 解析 show-oh-oh 尾奏切片精确时刻（main + sub）
    const rawChops = json.outroVocalChops || {};
    this.outroChopsMain = normalizeEventList(rawChops.main);
    this.outroChopsSub = normalizeEventList(rawChops.sub);

    // 兼容真实 data/shot_list_v2.json 字段：{startFrame, endFrame, startTime, endTime, tag, style, colorHex, hdrPeakNits}
    if (Array.isArray(json.impactFrames)) {
      if (json.impactFrames.length > 0 && typeof json.impactFrames[0] === 'object') {
        this.impactFrames = json.impactFrames
          .map((f) => {
            const fStart = f.startFrame !== undefined
              ? Number(f.startFrame)
              : f.frame !== undefined
              ? Number(f.frame)
              : Math.round(Number(f.startTime ?? f.t ?? 0) * this.fps);
            const fEnd = f.endFrame !== undefined
              ? Number(f.endFrame)
              : fStart + Number(f.frames ?? f.durationFrames ?? 2);
            return {
              t: Number(f.startTime ?? f.t ?? fStart / this.fps),
              frame: fStart,
              endFrame: Math.max(fStart + 1, fEnd),
              frames: Math.max(1, Math.min(fEnd - fStart, 14)),
              mode: f.style || f.mode || f.tone || 'gold_invert',
              colorHex: f.colorHex || '',
              tag: f.tag || f.label || f.word || '',
              strength: clamp(Number(f.strength ?? 1.0), 0.2, 1.2),
              hdrPeakNits: Number(f.hdrPeakNits || 1100),
            };
          })
          .sort((a, b) => a.frame - b.frame);
      } else {
        this.impactFrames = [];
      }
    }

    if (Array.isArray(json.speedCurve) && json.speedCurve.length > 10) {
      this.speedCurve = Float32Array.from(json.speedCurve);
    }
    if (Array.isArray(json.phaseCurve) && json.phaseCurve.length > 10) {
      this.phaseCurve = Float32Array.from(json.phaseCurve);
    }
    if (Array.isArray(json.hihats) && json.hihats.length > 10) {
      this.hihats = Float32Array.from(json.hihats);
    }
    this.hasExternalData = true;
    this._buildFallbackCurves();
  }

  _findShotIndex(t) {
    const list = this.shots;
    if (!list.length) return 0;
    for (let i = 0; i < list.length; i++) {
      if (t >= list[i].start && (t < list[i].end || i === list.length - 1)) {
        return i;
      }
    }
    return t < list[0].start ? 0 : list.length - 1;
  }

  _findShot(t) {
    return this.shots[this._findShotIndex(t)] || FALLBACK_SHOTS_V2[0];
  }

  _sampleCurve(curve, t, fallback = 0) {
    if (!curve || curve.length === 0) return fallback;
    const f = clamp(t * this.fps, 0, curve.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(i0 + 1, curve.length - 1);
    return lerp(curve[i0], curve[i1], f - i0);
  }

  evaluate(t, frameIndex, fallbackAudio) {
    const idx = this._findShotIndex(t);
    const shot = this.shots[idx];
    const prevShot = idx > 0 ? this.shots[idx - 1] : null;
    const nextShot = idx < this.shots.length - 1 ? this.shots[idx + 1] : null;
    const dur = Math.max(shot.end - shot.start, 0.04);
    const localTime = clamp(t - shot.start, 0, dur);
    const localNorm = clamp(localTime / dur, 0, 1);

    // 单调积分相位（缩放 0.52 匹配真实 shot_list_v2 phaseCurve 0..502，保持 0.12×~6.5× 拳拳到肉暴冲与零瞬移！）
    const activePhase = this.phaseCurve || this._fallbackPhaseCurve;
    const activeSpeed = this.speedCurve || this._fallbackSpeedCurve;
    const energyPhase = this._sampleCurve(activePhase, t, t) * (this.phaseCurve ? 0.52 : 1.0);
    const speedMult = this._sampleCurve(activeSpeed, t, 1.0);

    // 真实 Kick / Snare 事件触发临界阻尼冲击（无实测数据时回退到音频驱动近似拍点）
    let kickStrike = 0;
    let kickDecay = 0;
    let kickEventDt = 99;
    if (this.kicks.length > 0) {
      const ev = sampleRecentEvent(this.kicks, t, 0.55);
      kickEventDt = ev.dt;
      kickStrike = criticallyDampedPulse(ev.dt, 0.044) * ev.strength;
      kickDecay = fastDecayPulse(ev.dt, 0.095) * ev.strength;
    } else {
      const beatDur = 60 / 129.2;
      const bDt = t % beatDur;
      kickStrike = criticallyDampedPulse(bDt, 0.044) * (fallbackAudio?.kick ?? 0.5) * 1.15;
      kickDecay = fastDecayPulse(bDt, 0.095) * (fallbackAudio?.kick ?? 0.5);
      kickEventDt = bDt;
    }

    let snareStrike = 0;
    let snareDir = 1;
    if (this.snares.length > 0) {
      const ev = sampleRecentEvent(this.snares, t, 0.50);
      snareStrike = criticallyDampedPulse(ev.dt, 0.036) * ev.strength;
      snareDir = ev.index % 2 === 0 ? 1 : -1;
    } else {
      const beatDur = 60 / 129.2;
      const bIdx = Math.floor(t / beatDur);
      const sDt = t - bIdx * beatDur;
      if (bIdx % 2 === 1) {
        snareStrike = criticallyDampedPulse(sDt, 0.036) * (fallbackAudio?.snare ?? 0.45);
      }
      snareDir = Math.floor(bIdx / 2) % 2 === 0 ? 1 : -1;
    }

    let keywordStrike = 0;
    let activeKeyword = null;
    if (this.keywordHits.length > 0) {
      const ev = sampleRecentEvent(this.keywordHits, t, 0.70);
      if (ev.dt >= 0 && ev.dt <= 0.70) {
        keywordStrike = fastDecayPulse(ev.dt, 0.14) * ev.strength;
        activeKeyword = ev.event;
      }
    }

    // 1. 切镜过渡特效包络（whip_pan / zoom_punch / flash_cut / prism_dive / fade_clean）
    const tr = shot.transition || 'hard_cut';
    let whipBlur = 0;
    let whipDir = [1, 0];
    let zoomPunch = 0;
    let flashCut = 0;
    let prismDive = 0;
    let speedLines = 0;

    if (tr === 'whip_pan') {
      const durWhip = 0.17; // ~5 帧高速甩镜
      if (localTime < durWhip) {
        const k = 1 - localTime / durWhip;
        whipBlur = k * k;
        const sign = idx % 2 === 0 ? 1 : -1;
        const tilt = Math.abs(shot.dutch || 0) > 10 ? 0.35 * Math.sign(shot.dutch || 1) : 0.08 * sign;
        const l = Math.hypot(sign, tilt) || 1;
        whipDir = [sign / l, tilt / l];
      }
    } else if (tr === 'zoom_punch') {
      const durZp = 0.16; // ~4.8 帧冲穿
      if (localTime < durZp) {
        zoomPunch = Math.pow(1 - localTime / durZp, 1.8);
      }
    } else if (tr === 'flash_cut') {
      // 严格控制 <= 2 帧（~0.066s）高能闪切！
      if (localTime < 0.072) {
        flashCut = localTime < 0.036 ? 1.0 : 0.48 * (1 - (localTime - 0.036) / 0.036);
      }
    } else if (tr === 'prism_dive') {
      const durPd = 0.36;
      if (localTime < durPd) {
        prismDive = Math.sin((localTime / durPd) * Math.PI);
      }
    }

    // PRISM_FLYTHROUGH & PULLBACK_REVEAL 强径向速度线
    if (shot.archetype === 'PRISM_FLYTHROUGH') {
      speedLines = clamp(0.62 + kickDecay * 0.38, 0.35, 1.0);
    } else if (shot.archetype === 'PULLBACK_REVEAL') {
      speedLines = clamp(0.28 + (1 - localNorm) * 0.45 + kickDecay * 0.25, 0, 0.92);
    } else if (shot.archetype === 'LOW_ANGLE_HERO' && shot.id === 'S24') {
      // TPU pods to the moon 发射速度线
      speedLines = 0.48;
    } else {
      speedLines = clamp(kickDecay * 0.22 * (shot.energy || 0.5), 0, 0.35);
    }

    // 2. Impact Frame / STUTTER_STROBE 判定（优先读取外部精确 impactFrames 表）
    // mode: 0=none, 1=obsidian_white, 2=crimson_invert (H-α), 3=cyan_invert (H-β), 4=gold_blast (Fusion)
    let impactMode = 0;
    let impactAmt = 0;
    let impactLabel = '';
    let impactMeta = { active: false, tag: '', style: '', colorHex: '', hdrPeakNits: 0, progress: 0 };

    for (let i = 0; i < this.impactFrames.length; i++) {
      const imp = this.impactFrames[i];
      const fStart = imp.frame;
      const fEnd = imp.endFrame ?? (fStart + Math.max(1, Math.min(imp.frames || 2, 14)));
      if (frameIndex >= fStart && frameIndex < fEnd) {
        const prog = (frameIndex - fStart) / Math.max(fEnd - fStart, 1);
        const k = 1 - prog;
        const m = String(imp.mode || imp.style || imp.tone || '').toLowerCase();
        impactMode = m.includes('crimson') || m.includes('red') || m.includes('alpha')
          ? 2
          : m.includes('cyan') || m.includes('blue') || m.includes('beta')
          ? 3
          : m.includes('gold') || m.includes('amber') || m.includes('bloom')
          ? 4
          : 1;
        const isBlackWhite = m.includes('black') || m.includes('white') || m.includes('edge');
        impactAmt = clamp(imp.strength * (isBlackWhite ? 0.88 : 0.94) * (0.72 + 0.28 * k), 0, 1.0);
        impactLabel = imp.tag || imp.label || '';
        impactMeta = {
          active: true,
          tag: impactLabel,
          style: imp.mode || '',
          colorHex: imp.colorHex || '',
          hdrPeakNits: imp.hdrPeakNits || 1100,
          progress: prog,
        };
        break;
      }
    }

    // show-oh-oh 尾奏切片精确匹配 outroVocalChops（main + sub）触发四色巴耳末激光切镜！
    let chopIndex = -1;
    if (this.outroChopsMain?.length && shot.act === 5 && shot.archetype !== 'GALLERY_FINALE') {
      const evMain = sampleRecentEvent(this.outroChopsMain, t, 0.35);
      if (evMain.index >= 0) {
        chopIndex = evMain.index;
        if (impactMode === 0 && evMain.dt >= 0 && evMain.dt < 0.09) {
          impactMode = [2, 3, 4, 1][evMain.index % 4];
          impactAmt = (1 - evMain.dt / 0.09) * 0.72;
        }
      }
    }

    // 无外部精确 impactFrames 命中时，由关键 STUTTER_STROBE 分镜提供安全确定性冲击帧
    if (impactMode === 0 && shot.archetype === 'STUTTER_STROBE') {
      if (shot.id === 'S10' || shot.id === 'S48') {
        if (localTime < 0.068) {
          impactMode = localTime < 0.035 ? 4 : 1;
          impactAmt = localTime < 0.035 ? 0.96 : 0.72;
        }
      } else if (shot.id === 'S41') {
        impactMode = 1; impactAmt = 0.88 * (1 - localNorm * 0.25);
      } else if (shot.id === 'S42') {
        impactMode = 2; impactAmt = 0.94 * (1 - localNorm * 0.20);
      } else if (shot.id === 'S43') {
        impactMode = 3; impactAmt = 0.92 * (1 - localNorm * 0.20);
      } else if (shot.id === 'S54' && !this.outroChopsMain?.length) {
        const slicePeriod = 60 / (this.bpm || 129.2);
        const sliceIdx = Math.floor(localTime / slicePeriod);
        const slicePhase = (localTime % slicePeriod) / slicePeriod;
        if (slicePhase < 0.22) {
          impactMode = [2, 3, 4, 1][sliceIdx % 4];
          impactAmt = (1 - slicePhase / 0.22) * 0.68;
        }
      } else if (shot.id === 'S15') {
        impactMode = 3;
        impactAmt = Math.max(0, 1 - localNorm * 2.2) * 0.55;
      }
    }

    // S48 Final Drop 之前 1 帧极限真空黑场（自动跟随真实 shot_list_v2 S47.end！）
    let dropVacuum = 0;
    if (shot.id === 'S47' && shot.end - t < 0.045) {
      dropVacuum = 0.98;
    }

    // 3. 确定性计算 12 Archetype 目标机位参数（确保相邻镜头偏航跳变 >= 40° 或焦距跳变 >= 1.8×）
    const cameraPreset = this._computeArchetypeCamera(shot, idx, localNorm, localTime, energyPhase, kickStrike, snareStrike, snareDir, chopIndex);

    // 4. 关键分镜 HDR 峰值增益（暗底极黑 + 高光 Laser 冲破 950–1180 nits！）
    const hdrPeakTarget = shot.hdrPeakTarget || 900;
    const hdrPeakNorm = clamp((hdrPeakTarget - 360) / 820, 0, 1);

    // 5. 遮幅比：优先尊重 shot_list_v2.json 的 shot.aspect（但 S48 Drop 交由 LetterboxController 弹性 2.76→16:9 瞬弹！）
    let targetAspect = null;
    if (shot.id === 'S48') {
      targetAspect = null; // 交由 Act IV 弹性弹开动画执行！
    } else if (shot.aspect && Number.isFinite(shot.aspect)) {
      targetAspect = shot.aspect;
    } else if (shot.id === 'S47') {
      targetAspect = lerp(2.39, 2.76, smoothstep(0.0, 0.55, localNorm));
    } else if (shot.id === 'S33' || shot.id === 'S34') {
      targetAspect = lerp(2.39, 2.55, smoothstep(0.0, 0.35, localNorm));
    }

    // 6. 隧道/逆光日冕纯代码特效驱动
    let tunnelAmount = 0;
    if (shot.archetype === 'PRISM_FLYTHROUGH') {
      tunnelAmount = clamp(0.75 + kickDecay * 0.25, 0, 1);
    } else if (prismDive > 0.01) {
      tunnelAmount = prismDive * 0.9;
    }
    const rimBacklight = shot.archetype === 'SILHOUETTE_RIM'
      ? clamp(0.72 + (shot.id === 'S46' ? 0.28 : 0.0) + kickDecay * 0.25, 0, 1.2)
      : shot.archetype === 'STUTTER_STROBE'
      ? 0.45
      : 0.0;

    return {
      ...shot,
      index: idx,
      total: this.shots.length,
      id: shot.id,
      act: shot.act,
      archetype: shot.archetype,
      transition: tr,
      typoMode: shot.typoMode,
      takeoverWord: shot.takeoverWord || '',
      strobeTone: shot.strobeTone || '',
      start: shot.start,
      end: shot.end,
      duration: dur,
      localTime,
      localNorm,
      prevId: prevShot?.id || null,
      nextId: nextShot?.id || null,
      energy: shot.energy,
      hdrPeakTarget,
      hdrPeakNorm,
      energyPhase,
      speedMult,
      kickStrike,
      kickDecay,
      kickEventDt,
      snareStrike,
      snareDir,
      keywordStrike,
      activeKeyword,
      impactMode,
      impactAmt,
      impactLabel,
      impact: impactMeta.active ? impactMeta : {
        active: impactMode > 0 && impactAmt > 0.05,
        tag: impactLabel,
        style: impactMode === 2 ? 'crimson_invert' : impactMode === 3 ? 'cyan_invert' : impactMode === 4 ? 'gold_invert' : impactMode === 1 ? 'white_flash' : '',
        colorHex: impactMode === 2 ? '#FF0838' : impactMode === 3 ? '#00F6FF' : impactMode === 4 ? '#FFC400' : '#FFFFFF',
        hdrPeakNits: hdrPeakTarget,
        progress: 0,
      },
      whipBlur,
      whipDir,
      zoomPunch,
      flashCut,
      prismDive,
      speedLines,
      tunnelAmount,
      rimBacklight,
      dropVacuum,
      targetAspect,
      chopIndex,
      camPreset: shot.camPreset || '',
      cameraPreset,
      overrideCamera: true,
    };
  }

  _computeArchetypeCamera(shot, idx, u, localTime, phase, kickStrike, snareStrike, snareDir, chopIndex = -1) {
    const fovBase = lerp(shot.fovStart ?? 42, shot.fovEnd ?? 42, ignitionSnap(u));
    const yawBase = ((idx * 67) % 360) * (Math.PI / 180); // 黄金角相邻大幅跳变 >= 67°！
    const sign = idx % 2 === 0 ? 1 : -1;
    // S48 Drop 在首 2 帧闪爆后切为宏大低机位仰冲英雄镜头！
    const arch = shot.id === 'S48' ? 'LOW_ANGLE_HERO' : shot.archetype;
    let pos = [0, 0, 7.2];
    let target = [0, 0, 0];
    let roll = (shot.dutch || 0) + snareStrike * snareDir * 4.8;
    let fov = fovBase;
    let kickFovAmp = 2.6 + (shot.energy || 0.5) * 1.6;
    let kickZPush = 0.22 + (shot.energy || 0.5) * 0.28;
    let heroScale = 1.0;
    let ringBoost = 1.0;

    if (arch === 'EXTREME_MACRO') {
      const r = lerp(3.15, 2.75, u);
      const a = yawBase + u * 0.45 * sign;
      pos = [Math.sin(a) * r, (shot.id === 'S47' ? 0.0 : 0.35 * sign) + lerp(-0.18, 0.22, u), Math.cos(a) * r];
      target = [0, shot.id === 'S47' ? 0.0 : 0.14 * sign, 0];
      fov = clamp(fovBase, 16, 28);
      heroScale = shot.id === 'S47' ? lerp(1.0, 0.38, u * u) : 1.38;
      kickFovAmp = 1.8;
      kickZPush = 0.18;
    } else if (arch === 'LOW_ANGLE_HERO') {
      const r = lerp(5.8, 5.0, u);
      const a = yawBase * 0.4 + lerp(-0.55, 0.55, u) * sign;
      pos = [Math.sin(a) * r, lerp(-2.35, -1.65, u), Math.cos(a) * r];
      target = [0, shot.id === 'S24' ? 1.45 : 0.72, 0];
      fov = clamp(fovBase, 54, 78);
      roll += -6.0 * sign;
      heroScale = shot.id === 'S48' ? 1.42 : 1.24;
      kickFovAmp = 3.8;
      kickZPush = 0.42;
    } else if (arch === 'TOP_DOWN_VORTEX') {
      const h = lerp(6.8, 5.2, u);
      const spin = yawBase + phase * 0.12;
      pos = [Math.sin(spin) * 0.85, h, Math.cos(spin) * 0.85];
      target = [0, -0.2, 0];
      roll += lerp(0, 38 * sign, u);
      fov = clamp(fovBase, 38, 76);
      heroScale = 1.18;
      kickFovAmp = 3.4;
      kickZPush = 0.44;
    } else if (arch === 'PRISM_FLYTHROUGH') {
      const z = lerp(6.4, 3.05, Math.pow(u, 0.85));
      const bank = Math.sin(u * Math.PI * 2 + idx) * 0.9;
      pos = [bank * 0.8, Math.cos(u * Math.PI * 1.5) * 0.55, z];
      target = [bank * 0.25, 0, -4.0];
      roll += bank * 14.0;
      fov = clamp(fovBase, 64, 84);
      heroScale = 1.32;
      ringBoost = 1.35;
      kickFovAmp = 4.2;
      kickZPush = 0.50;
    } else if (arch === 'DUTCH_WHIP') {
      const r = lerp(5.9, 5.1, u);
      const a = yawBase + lerp(-0.8, 0.8, ignitionSnap(u)) * sign;
      pos = [Math.sin(a) * r, lerp(-0.7, 0.9, u) * sign, Math.cos(a) * r];
      target = [0, 0, 0];
      roll = (shot.dutch ?? (24 * sign)) + lerp(-8, 6, ignitionSnap(u)) * sign + snareStrike * snareDir * 5.8;
      fov = clamp(fovBase, 42, 58);
      heroScale = 1.16;
      kickFovAmp = 3.1;
      kickZPush = 0.34;
    } else if (arch === 'ORBIT_STRIKE') {
      // 高速弧线环绕 + 在 0.45..0.55Hit-Stop 急停！
      const eased = u < 0.42 ? u * 1.65 : u < 0.54 ? 0.693 + (u - 0.42) * 0.14 : 0.71 + (u - 0.54) * 0.62;
      const a = yawBase + eased * 1.85 * sign;
      const r = lerp(6.2, 4.9, u);
      pos = [Math.sin(a) * r, Math.sin(a * 1.2) * 1.25, Math.cos(a) * r];
      target = [0, 0, 0];
      roll += 11.0 * sign * (1 - u * 0.5);
      fov = clamp(fovBase, 26, 52);
      heroScale = 1.22;
      kickFovAmp = 3.2;
      kickZPush = 0.36;
    } else if (arch === 'SILHOUETTE_RIM') {
      const a = lerp(-0.35, 0.35, u) * sign + (idx % 3 === 0 ? 0.38 : -0.32);
      pos = [Math.sin(a) * 5.8, lerp(-0.65, 0.35, u), Math.cos(a) * 5.8];
      target = [0, 0.1, 0];
      fov = clamp(fovBase, 26, 70);
      heroScale = 1.32;
      kickFovAmp = 2.8;
      kickZPush = 0.28;
    } else if (arch === 'TYPO_TAKEOVER') {
      const a = yawBase * 0.35 + lerp(-0.25, 0.25, u) * sign;
      pos = [Math.sin(a) * 6.9, lerp(0.3, -0.3, u), Math.cos(a) * 6.9];
      target = [0, 0, 0];
      roll += -5.5 * sign;
      fov = clamp(fovBase, 42, 66);
      heroScale = 1.18;
      kickFovAmp = 3.6;
      kickZPush = 0.38;
    } else if (arch === 'HUD_OSCILLOSCOPE') {
      const a = lerp(-0.65, 0.45, u) * sign;
      pos = [Math.sin(a) * 5.4, lerp(1.6, -0.45, u), Math.cos(a) * 5.4];
      target = [0, 0.1, 0];
      roll += 8.0 * sign;
      fov = clamp(fovBase, 30, 52);
      heroScale = 1.05;
      kickFovAmp = 2.4;
      kickZPush = 0.25;
    } else if (arch === 'STUTTER_STROBE') {
      // 每记 hard_cut 或尾奏切片（精确绑定 outroVocalChops!）强制角度炸裂跳变！
      const subStep = shot.id === 'S54'
        ? (chopIndex >= 0 ? chopIndex : Math.floor(localTime / (60 / (this.bpm || 129.2))))
        : 0;
      const sYaw = yawBase + subStep * 1.45;
      const r = shot.id === 'S54' ? (subStep % 2 === 0 ? 5.2 : 7.4) : lerp(6.2, 5.2, u);
      pos = [Math.sin(sYaw) * r, (subStep % 2 === 0 ? -1.1 : 1.3), Math.cos(sYaw) * r];
      target = [0, 0, 0];
      roll = (shot.dutch ?? (24 * sign)) + (subStep % 2 === 0 ? -16 : 16);
      fov = shot.id === 'S54' ? (subStep % 2 === 0 ? 34 : 62) : clamp(fovBase, 38, 72);
      heroScale = shot.id === 'S42' ? 1.24 : 1.12;
      kickFovAmp = 4.2;
      kickZPush = 0.45;
    } else if (arch === 'PULLBACK_REVEAL') {
      const easeOut = 1 - Math.pow(1 - u, 3.0);
      const r = lerp(3.35, 9.8, easeOut);
      const a = yawBase * 0.5 + lerp(-0.32, 0.28, easeOut) * sign;
      pos = [Math.sin(a) * r, lerp(0.15, 1.35, easeOut), Math.cos(a) * r];
      target = [0, 0, 0];
      fov = clamp(fovBase, 22, 80);
      heroScale = lerp(1.35, 1.0, easeOut);
      kickFovAmp = 3.5;
      kickZPush = 0.36;
    } else if (arch === 'GALLERY_FINALE') {
      if (shot.id === 'S56') {
        pos = [-2.45 + u * 0.35, 0.25, 3.35 - u * 0.2];
        target = [-0.25, 0.0, 0];
        fov = lerp(20, 24, u);
      } else if (shot.id === 'S57') {
        pos = [0.65, 0.55, 6.2];
        target = [0.15, 0.0, 0];
        fov = 30;
      } else {
        pos = [0, 0.16, 6.3 + u * 0.45];
        target = [0, 0, 0];
        fov = lerp(34, 32, u);
      }
      roll = 0;
      kickFovAmp = 0.0;
      kickZPush = 0.0;
      heroScale = 0.96;
    }

    return {
      pos,
      target,
      fov,
      roll,
      kickFovAmp,
      kickZPush,
      kickStrike,
      snareStrike,
      snareDir,
      heroScale,
      ringBoost,
    };
  }
}
