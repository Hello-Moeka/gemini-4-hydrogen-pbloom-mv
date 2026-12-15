/**
 * kinetic_fonts.js
 * 电影级动态排版核心基础库：
 * - 本机已验证豪华字体精确族名与回退栈（依据 docs/env_report.md）
 * - 确定性哈希 / 伪随机数生成器（严禁 Math.random / Date.now / performance.now）
 * - 美术圣经规定的四条命名缓动曲线 + 四阶段歌词生命周期辅助
 * - 巴耳末真实光谱色常数 + 五幕色板文字对比色与 4K 12 列瑞士网格工具
 */

export const FONT_STACKS = {
  // 主 Display 几何无衬线（重拍冲击 / 巨构标题）
  display: "'Clash Display', 'Space Grotesk', 'Satoshi', 'Bahnschrift', 'Segoe UI', sans-serif",
  displayTight: "'Space Grotesk', 'Clash Display', 'Satoshi', 'Bahnschrift', sans-serif",
  // 主英文歌词（锐利干净、高可读性）
  lyricEn: "'Space Grotesk', 'Inter', 'Satoshi', 'Segoe UI', sans-serif",
  // 优雅现代衬线斜体（诗意反差词：bloom / silence / light / horizon）
  serifItalic: "'Cormorant Garamond', 'Playfair Display', 'EB Garamond', Georgia, serif",
  // 中文主字幕（HarmonyOS Sans SC 静态全字重，零 VF 字重异常）
  lyricZh: "'HarmonyOS Sans SC', 'MiSans', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif",
  // 中文诗意衬线（Act V 画廊与 Bridge 静寂副译）
  serifZh: "'Noto Serif SC', 'Zhuque Fangsong', 'Shippori Mincho', 'STSong', serif",
  // 建筑级极客等宽（数学公式 / 光谱刻度 / 时间码 / P(doom)）
  mono: "'JetBrains Mono', 'IBM Plex Mono', 'Cascadia Mono', Consolas, monospace",
  // 中文冲击标题备用（高潮瞬态强调）
  impactZh: "'Smiley Sans', 'HarmonyOS Sans SC', 'MiSans', sans-serif",
};

/**
 * 巴耳末氢原子真实可见光谱发射线常数（V2 升级：含 Rec.2020 激光级超高饱和色值）
 */
export const BALMER_LINES = Object.freeze([
  { id: 'H-delta', symbol: 'H-δ', nm: 410.174, label: '410.2 nm', transition: '6→2', hex: '#7B61FF', rgb: [123, 97, 255] },
  { id: 'H-gamma', symbol: 'H-γ', nm: 434.047, label: '434.0 nm', transition: '5→2', hex: '#2F55FF', rgb: [47, 85, 255] },
  { id: 'H-beta',  symbol: 'H-β', nm: 486.135, label: '486.1 nm', transition: '4→2', hex: '#00F6FF', rgb: [0, 246, 255] },
  { id: 'H-alpha', symbol: 'H-α', nm: 656.279, label: '656.3 nm', transition: '3→2', hex: '#FF0838', rgb: [255, 8, 56] },
]);

/**
 * V2 燃系 Rec.2020 高反差色板（深空极纯黑 #020408 × 巴耳末激光暴击！）
 */
export const TYPO_PALETTES = Object.freeze({
  obsidian: {
    id: 'obsidian',
    isLight: false,
    bg: '#020408',
    primary: '#F6F9FF',      // 纯净珍珠白（190–225 nits）
    secondary: '#C9D8EE',
    muted: '#8EA4BD',
    accent: '#00F6FF',       // Rec.2020 H-β 激光冰青
    accentAlt: '#FFC400',    // 炽金微光
    hairline: 'rgba(180, 210, 240, 0.34)',
    scrimColor: 'rgba(2, 4, 8, 0.72)',
  },
  cyan: {
    id: 'cyan',
    isLight: false,
    bg: '#02060E',
    primary: '#F6F9FF',
    secondary: '#C8F4FF',
    muted: '#8EA4BD',
    accent: '#00F6FF',       // Rec.2020 H-β 冰青电离
    accentAlt: '#FFC400',    // 炽金伏笔
    hairline: 'rgba(0, 246, 255, 0.42)',
    scrimColor: 'rgba(2, 6, 14, 0.76)',
  },
  crimson: {
    id: 'crimson',
    isLight: false,
    bg: '#050103',
    primary: '#FFF6E8',
    secondary: '#FFD6B8',
    muted: '#B49B98',
    accent: '#FFC400',       // 高对比熔金（避开暗红融色！）
    accentAlt: '#FF0838',    // Rec.2020 H-α 激光绯红
    hairline: 'rgba(255, 8, 56, 0.44)',
    scrimColor: 'rgba(5, 1, 3, 0.78)',
  },
  supernova: {
    id: 'supernova',
    isLight: false,
    bg: '#02040A',
    primary: '#FFFBF2',
    secondary: '#FFE49E',
    muted: '#B9C7DC',
    accent: '#FFC400',       // Fusion Gold
    accentAlt: '#00F6FF',    // H-β 激光对冲
    hairline: 'rgba(255, 196, 0, 0.48)',
    scrimColor: 'rgba(2, 4, 10, 0.80)',
  },
  dawn: {
    id: 'dawn',
    isLight: true,
    bg: '#EDEFF2',           // 洁净室钛白 Cleanroom Titanium White (175-203 nits)
    primary: '#11151E',      // 深曜墨黑
    secondary: '#26303F',
    muted: '#4A515C',
    accent: '#E00838',       // 激光绯红标
    accentAlt: '#0090A8',    // 激光青标
    hairline: 'rgba(17, 21, 30, 0.24)',
    scrimColor: 'rgba(237, 239, 242, 0.72)',
  },
});

export function getTypoPalette(paletteId, actId = '', invertProgress = 0) {
  const aid = String(actId || '');
  if (paletteId === 'dawn' || paletteId === 'alabaster' || aid.startsWith('act5') || invertProgress > 0.5) {
    return TYPO_PALETTES.dawn;
  }
  if (paletteId === 'cyan' || paletteId === 'crystalline' || paletteId === 'lattice' || aid.startsWith('act2')) {
    return TYPO_PALETTES.cyan;
  }
  if (paletteId === 'crimson' || paletteId === 'critical' || paletteId === 'collapse' || aid.startsWith('act3')) {
    return TYPO_PALETTES.crimson;
  }
  if (paletteId === 'supernova' || paletteId === 'awakening' || aid.startsWith('act4')) {
    return TYPO_PALETTES.supernova;
  }
  return TYPO_PALETTES.obsidian;
}

/**
 * 确定性 32-bit 哈希与伪随机工具（杜绝 Math.random）
 */
export function hash11(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function hash21(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 通用数学工具
 */
export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

/**
 * 三次贝塞尔曲线求解器（用于精确匹配 art_direction.md §3.6 命名曲线）
 */
export function makeCubicBezier(p1x, p1y, p2x, p2y) {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const derivX = (t) => (3 * ax * t + 2 * bx) * t + cx;

  return (x) => {
    const u = clamp01(x);
    if (u === 0 || u === 1) return u;
    let t = u;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(t) - u;
      const d = derivX(t);
      if (Math.abs(err) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    return sampleY(clamp01(t));
  };
}

/**
 * 四条命名缓动曲线（杜绝线性位移）
 */
export const EASE = Object.freeze({
  // Ignition Snap：主力歌词爆发弹射、零抖动丝滑落定
  ignitionSnap: makeCubicBezier(0.16, 1.0, 0.3, 1.0),
  // Mass Inertia：巨构与镜头沉稳推移
  massInertia: makeCubicBezier(0.22, 1.0, 0.36, 1.0),
  // Collapse Pinch：Bridge/Drop 前向奇点加速收紧
  collapsePinch: makeCubicBezier(0.70, 0.0, 0.84, 0.0),
  // Harmonic Spring：阻尼比 ζ = 0.78，节拍脉冲缩放与字距回弹
  harmonicSpring(t) {
    const x = Math.max(0, t);
    const zeta = 0.78;
    const omega = 13.5;
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const env = Math.exp(-zeta * omega * x);
    return 1 - env * (Math.cos(wd * x) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * x));
  },
  // 瞬态脉冲（用于 kick / snare 触发 0 → 1 → 0 的阻尼弹跳）
  beatBounce(ageSec, decay = 9.5) {
    if (ageSec < 0 || ageSec > 1.2) return 0;
    return Math.exp(-decay * ageSec) * Math.sin(Math.min(Math.PI, ageSec * 36 + 0.35));
  },
});

/**
 * 颜色 Hex → RGB / RGBA 字符串工具
 */
export function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function lerpHex(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const u = clamp01(t);
  const r = Math.round(lerp(a[0], b[0], u));
  const g = Math.round(lerp(a[1], b[1], u));
  const bl = Math.round(lerp(a[2], b[2], u));
  return `rgb(${r}, ${g}, ${bl})`;
}

export function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha).toFixed(4)})`;
}

/**
 * 4K (3840 × 2160) 12 列瑞士网格与安全框计算器
 * 任意分辨率按 width/3840 等比缩放，确保 1080p 预览与 4K 母版布局 100% 一致
 */
export function getSwissGrid(width, height, matteRatio = 0) {
  const scale = width / 3840;
  const actionX = width * 0.05;
  const actionY = height * 0.05;
  const titleX = width * 0.08;
  const titleY = height * 0.08;
  const barPx = matteRatio > 0 ? Math.max(0, (height - width / matteRatio) * 0.5) : 0;
  const safeTop = Math.max(titleY, barPx + 46 * scale);
  const safeBottom = Math.min(height - titleY, height - barPx - 46 * scale);
  const innerW = width - titleX * 2;
  const gutter = 32 * scale;
  const colW = (innerW - gutter * 11) / 12;

  const colLeft = (colIndex) => titleX + colIndex * (colW + gutter);
  const colRight = (colIndex) => colLeft(colIndex) + colW;

  return {
    width,
    height,
    scale,
    actionX,
    actionY,
    titleX,
    titleY,
    barPx,
    safeTop,
    safeBottom,
    safeHeight: safeBottom - safeTop,
    innerW,
    gutter,
    colW,
    colLeft,
    colRight,
    // 黄金分割交点
    phiTL: { x: width * 0.381966, y: height * 0.381966 },
    phiTR: { x: width * 0.618034, y: height * 0.381966 },
    phiBL: { x: width * 0.381966, y: height * 0.618034 },
    phiBR: { x: width * 0.618034, y: height * 0.618034 },
    center: { x: width * 0.5, y: height * 0.5 },
  };
}

/**
 * 预热所有 MV 核心字体（必须在 window.__MV__.ready 之前完成）
 */
const PRELOAD_DESCRIPTORS = [
  "700 120px 'Clash Display'",
  "600 120px 'Clash Display'",
  "500 80px 'Clash Display'",
  "300 80px 'Clash Display'",
  "700 120px 'Space Grotesk'",
  "600 96px 'Space Grotesk'",
  "500 64px 'Space Grotesk'",
  "400 48px 'Space Grotesk'",
  "600 96px 'Inter'",
  "400 48px 'Inter'",
  "italic 400 120px 'Cormorant Garamond'",
  "italic 500 120px 'Cormorant Garamond'",
  "italic 300 96px 'Cormorant Garamond'",
  "500 32px 'JetBrains Mono'",
  "400 28px 'JetBrains Mono'",
  "700 48px 'HarmonyOS Sans SC'",
  "500 48px 'HarmonyOS Sans SC'",
  "400 48px 'HarmonyOS Sans SC'",
  "300 48px 'HarmonyOS Sans SC'",
  "400 48px 'Noto Serif SC'",
  "600 48px 'Noto Serif SC'",
];

let fontsPromise = null;

export function loadKineticFonts() {
  if (fontsPromise) return fontsPromise;
  fontsPromise = (async () => {
    if (typeof document === 'undefined' || !document.fonts) {
      return { loaded: [], missing: [] };
    }
    const sampleEn = 'GEMINI 4 HYDROGEN XHIGH P(doom) P(bloom) 1s¹ λ 656.3 nm';
    const sampleZh = '氢原子奇点晶格坍缩聚变破壁黎明光谱折射觉醒';
    const jobs = PRELOAD_DESCRIPTORS.map((desc) => {
      const sample = desc.includes('SC') || desc.includes('Serif SC') ? sampleZh : sampleEn;
      return document.fonts.load(desc, sample).catch(() => []);
    });
    await Promise.allSettled(jobs);
    await document.fonts.ready;

    const loaded = new Set();
    for (const f of document.fonts) {
      if (f.status === 'loaded') loaded.add(f.family.replace(/['"]/g, ''));
    }
    return {
      loaded: Array.from(loaded).sort(),
      totalLoadedFaces: Array.from(document.fonts).filter((f) => f.status === 'loaded').length,
    };
  })();
  return fontsPromise;
}

/**
 * 在 Canvas 2D 中按精确字距绘制单行文本（支持对齐方式与逐字回调）
 * 兼容所有浏览器，不依赖实验性 letterSpacing 属性的差异行为
 */
export function measureTrackedText(ctx, text, trackingPx = 0) {
  if (!text) return 0;
  let w = 0;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    w += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) w += trackingPx;
  }
  return w;
}

export function drawTrackedText(ctx, text, x, y, trackingPx = 0, align = 'left', mode = 'fill', charCallback = null) {
  if (!text) return 0;
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW = widths.reduce((acc, cw) => acc + cw, 0) + Math.max(0, chars.length - 1) * trackingPx;

  let cursorX = x;
  if (align === 'center') cursorX = x - totalW * 0.5;
  else if (align === 'right') cursorX = x - totalW;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cw = widths[i];
    if (charCallback) {
      ctx.save();
      charCallback(ctx, ch, i, chars.length, cursorX, y, cw);
      ctx.restore();
    } else if (mode === 'stroke') {
      ctx.strokeText(ch, cursorX, y);
    } else if (mode === 'both') {
      ctx.fillText(ch, cursorX, y);
      ctx.strokeText(ch, cursorX, y);
    } else {
      ctx.fillText(ch, cursorX, y);
    }
    cursorX += cw + trackingPx;
  }

  ctx.textAlign = prevAlign;
  return totalW;
}

/**
 * 格式化时间码（MM:SS.FF，tabular-nums）
 */
export function formatTimecode(sec, fps = 30) {
  const s = Math.max(0, sec);
  const mm = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  const ff = Math.floor((s - Math.floor(s)) * fps) % fps;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(ff).padStart(2, '0')}`;
}

/**
 * V2 燃系导演分镜与事件统一解析器（兼容引擎注入的 state.shot 与原生 data/shot_list_v2.json 查表）
 */
export function resolveV2Shot(state) {
  const t = state.t ?? 0;
  let shot = state.shot || null;
  if (!shot && state.data && Array.isArray(state.data.shots)) {
    const arr = state.data.shots;
    for (let i = 0; i < arr.length; i++) {
      if (t >= arr[i].start && t < arr[i].end) { shot = arr[i]; break; }
    }
    if (!shot && arr.length > 0) shot = arr[arr.length - 1];
  }
  const sStart = shot ? shot.start : (state.actStartSec ?? 0);
  const sEnd = shot ? shot.end : (state.actEndSec ?? 156.68);
  const dur = Math.max(0.05, sEnd - sStart);
  const localT = Math.max(0, t - sStart);
  const p = clamp01(localT / dur);

  // 冲击帧查表
  let impact = state.impact && state.impact.active ? state.impact : null;
  if (!impact && state.data && Array.isArray(state.data.impactFrames)) {
    const ims = state.data.impactFrames;
    for (let i = 0; i < ims.length; i++) {
      const im = ims[i];
      if (t >= im.startTime && t <= im.endTime + 0.002) {
        const iDur = Math.max(0.03, im.endTime - im.startTime);
        impact = { ...im, active: true, progress: clamp01((t - im.startTime) / iDur) };
        break;
      }
    }
  }

  // 单调积分相位（绝不直接用 uSpeed*kick 乘 t！）
  const phase = typeof state.energyPhase === 'number'
    ? state.energyPhase
    : (state.data && Array.isArray(state.data.phaseCurve)
      ? state.data.phaseCurve[Math.min(state.data.phaseCurve.length - 1, Math.max(0, Math.round(t * 30)))]
      : (state.simTime ?? t));

  const speed = typeof state.energySpeed === 'number'
    ? state.energySpeed
    : (state.data && Array.isArray(state.data.speedCurve)
      ? state.data.speedCurve[Math.min(state.data.speedCurve.length - 1, Math.max(0, Math.round(t * 30)))]
      : 1.0);

  // 临界阻尼弹簧打击脉冲（kick / snare）
  const kickPulse = typeof state.kickPulse === 'number' ? state.kickPulse : (state.audio?.kick ?? 0);
  const snarePulse = typeof state.snarePulse === 'number' ? state.snarePulse : (state.audio?.snare ?? 0);

  // 查找当前镜内最近一次刚触发的 keywordHit
  let lastHit = null;
  const khList = state.keywordHits || (state.data && state.data.keywordHits) || null;
  if (Array.isArray(khList)) {
    for (let i = khList.length - 1; i >= 0; i--) {
      const h = khList[i];
      if (t >= h.time && t - h.time < 0.85) { lastHit = { ...h, age: t - h.time }; break; }
    }
  }

  return {
    shot,
    id: shot ? shot.id : 'S00',
    archetype: shot ? shot.archetype : 'ORBIT_STRIKE',
    transition: shot ? shot.transition : 'hard_cut',
    typoMode: shot ? shot.typoMode : 'center_poster',
    camPreset: shot ? shot.camPreset : '',
    fovStart: shot ? (shot.fovStart ?? 42) : 42,
    fovEnd: shot ? (shot.fovEnd ?? 42) : 42,
    hdrPeakTarget: shot ? (shot.hdrPeakTarget ?? 880) : 880,
    aspect: shot ? (shot.aspect ?? 2.39) : 2.39,
    energy: shot ? (shot.energy ?? 0.65) : 0.65,
    start: sStart,
    end: sEnd,
    duration: dur,
    localT,
    progress: p,
    impact,
    phase,
    speed,
    kickPulse,
    snarePulse,
    lastHit,
  };
}

/**
 * 临界阻尼冲击弹簧（事件触发，2 帧弹开、8–12 帧干脆落定，零混叠抽搐）
 */
export function critDampPulse(ageSec, tau = 0.08) {
  if (ageSec < 0 || ageSec > tau * 12) return 0;
  return (ageSec / tau) * Math.exp(1 - ageSec / tau);
}

/**
 * 依据 12 种 V2 电影机位原型计算极致反差的相机参数
 * - 相邻镜头偏航角跳变 ≥ 40° 或焦距跳变 ≥ 1.8×
 * - 零 sin(47.3t) 高频乱颤！
 */
export function computeV2Camera(v2, t, defaultAspect = 2.39) {
  const p = v2.progress;
  const pe = EASE.ignitionSnap(p);
  const ph = v2.phase * 0.22; // 缩放后的单调积分相位，绝对连续零瞬移
  const kp = v2.kickPulse;
  const sp = v2.snarePulse;
  const fovLerp = lerp(v2.fovStart, v2.fovEnd, EASE.massInertia(p));
  // 事件触发临界阻尼冲拳（高能段真实冲开 1.8°–4.2°！）
  const kickFov = kp * (v2.energy > 0.78 ? 3.8 : 1.6);
  const fov = clamp(fovLerp + kickFov, 14, 92);

  // 为每镜赋独立哈希种子方位角，确保硬切时相邻机位大幅跳变 ≥ 50°！
  const shotIdx = parseInt(String(v2.id).replace(/\D/g, ''), 10) || 1;
  const baseYaw = ((shotIdx * 137.5) % 360) * (Math.PI / 180);
  let pos = [0, 0, 12];
  let target = [0, 0, 0];
  let roll = 0;
  let dutchAngle = 0;

  switch (v2.archetype) {
    case 'EXTREME_MACRO': {
      const r = lerp(4.2, 5.4, p) - kp * 0.25;
      const yaw = baseYaw + ph * 0.08;
      pos = [Math.sin(yaw) * r * 0.65, lerp(-0.3, 0.45, p), Math.cos(yaw) * r];
      target = [Math.sin(baseYaw) * 0.2, 0.05, 0];
      roll = (shotIdx % 2 === 0 ? 1 : -1) * 0.06;
      break;
    }
    case 'LOW_ANGLE_HERO': {
      const r = lerp(9.8, 12.6, p) - kp * 0.35;
      const yaw = baseYaw * 0.4 + Math.sin(ph * 0.14) * 0.45;
      pos = [Math.sin(yaw) * r * 0.55, lerp(-4.2, -2.1, p), Math.cos(yaw) * r];
      target = [0, lerp(0.8, 1.4, p), 0];
      dutchAngle = (shotIdx % 2 === 0 ? 1 : -1) * 0.08;
      break;
    }
    case 'TOP_DOWN_VORTEX': {
      const r = lerp(11.5, 7.6, pe) - kp * 0.32;
      const spin = baseYaw + ph * 0.28;
      pos = [Math.cos(spin) * 1.4, r, Math.sin(spin) * 1.8 + 0.6];
      target = [0, 0, 0];
      roll = spin * 0.35;
      break;
    }
    case 'PRISM_FLYTHROUGH': {
      const z = lerp(13.5, 3.8, p) - kp * 0.45;
      const drift = Math.sin(ph * 0.4) * 0.9;
      pos = [drift, Math.cos(ph * 0.32) * 0.65, z];
      target = [drift * 0.2, 0, -14.0];
      roll = Math.sin(ph * 0.25) * 0.14 + sp * 0.06;
      break;
    }
    case 'DUTCH_WHIP': {
      // 大胆荷兰角 ±18°–32°（S31 V3-3 急转左弯特别给 -30°!）
      const sgn = v2.id === 'S31' ? -1 : (v2.id === 'S05' || v2.id === 'S19' || v2.id === 'S41' ? -1 : (shotIdx % 2 === 0 ? 1 : -1));
      const tiltDeg = v2.id === 'S31' ? 30 : (v2.id === 'S42' ? 28 : 22);
      const whip = Math.exp(-v2.localT / 0.14) * sgn * 1.4;
      const r = lerp(9.4, 8.2, p);
      pos = [Math.sin(baseYaw + whip) * r * 0.72, lerp(-0.6, 0.9, p), Math.cos(baseYaw + whip * 0.5) * r];
      target = [0, 0, 0];
      dutchAngle = sgn * (tiltDeg * Math.PI / 180) + sp * sgn * 0.08;
      roll = dutchAngle * 0.6;
      break;
    }
    case 'ORBIT_STRIKE': {
      // 高角速度弧线环绕，首 0.25s 极速到位
      const arc = baseYaw + pe * 1.35 + ph * 0.12;
      const r = lerp(10.8, 8.0, pe) - kp * 0.30;
      pos = [Math.sin(arc) * r, lerp(1.6, -0.5, pe), Math.cos(arc) * r];
      target = [0, 0, 0];
      roll = (shotIdx % 2 === 0 ? 0.08 : -0.08) * (1 - p * 0.5);
      break;
    }
    case 'SILHOUETTE_RIM': {
      const r = lerp(10.4, 12.2, p);
      pos = [Math.sin(baseYaw * 0.25) * 2.2, lerp(-0.9, 0.3, p), r];
      target = [0, 0, -4.0];
      break;
    }
    case 'TYPO_TAKEOVER': {
      const r = lerp(11.6, 9.2, pe) - kp * 0.42;
      pos = [Math.sin(baseYaw) * 1.8, Math.cos(baseYaw) * 0.7, r];
      target = [0, 0, 0];
      roll = (shotIdx % 2 === 0 ? -1 : 1) * 0.05;
      break;
    }
    case 'HUD_OSCILLOSCOPE': {
      const r = lerp(10.5, 8.6, p);
      const yaw = (shotIdx % 2 === 0 ? 0.32 : -0.32) + Math.sin(ph * 0.1) * 0.12;
      pos = [Math.sin(yaw) * r, lerp(0.8, -0.4, p), Math.cos(yaw) * r];
      target = [0, 0, 0];
      break;
    }
    case 'STUTTER_STROBE': {
      const sgn = shotIdx % 2 === 0 ? 1 : -1;
      const r = v2.id === 'S42' ? 5.2 : (v2.id === 'S43' ? 11.4 : 8.2);
      pos = [sgn * 2.4, (shotIdx % 3 - 1) * 1.4, r - kp * 0.4];
      target = [0, 0, 0];
      dutchAngle = sgn * (v2.id === 'S41' ? 0.42 : (v2.id === 'S42' ? 0.48 : 0.30));
      roll = dutchAngle * 0.7;
      break;
    }
    case 'PULLBACK_REVEAL': {
      // 指数级极速拉远揭示庞大宇宙尺度
      const expP = Math.pow(p, 0.78);
      const r = lerp(4.8, 17.5, expP);
      pos = [Math.sin(baseYaw * 0.3) * r * 0.25, lerp(0.1, 2.2, expP), r];
      target = [0, 0, 0];
      break;
    }
    case 'GALLERY_FINALE': {
      if (v2.id === 'S56') {
        // 拍 1：微距切过 CNC 阳极氧化铝与左侧白激光射入蓝宝石腰部！
        pos = [lerp(-3.8, -2.6, p), lerp(0.75, 0.55, p), lerp(5.4, 4.9, p)];
        target = [-0.25, 0.35, 0];
      } else if (v2.id === 'S57') {
        // 拍 2：侧面俯角展现 M6 光学面包板上四色巴耳末牛顿扇面！
        pos = [lerp(3.2, 4.4, p), lerp(2.6, 3.2, p), lerp(9.2, 9.8, p)];
        target = [1.4, -0.35, 0];
      } else {
        // 拍 3：绝对居中对称定格永恒黎明铭牌！
        pos = [Math.sin(t * 0.08) * 0.12, 1.15, lerp(11.4, 12.2, EASE.massInertia(p))];
        target = [0, -0.58, 0];
      }
      break;
    }
    default:
      pos = [0, 0, 12];
  }

  // O-6 (S47) 极限屏息微推针尖
  if (v2.id === 'S47') {
    pos = [0, 0.05, lerp(8.8, 5.2, EASE.massInertia(p))];
    target = [0, 0, 0];
    roll = 0;
    dutchAngle = 0;
  }

  return {
    pos,
    target,
    fov,
    roll,
    dutchAngle,
    beatPunch: kp * (v2.archetype === 'GALLERY_FINALE' ? 0.0 : 0.14),
    shake: 0.0, // 坚决零高频 sin 震动！由事件弹簧 kickFov/beatPunch 表达力量
    aspect: v2.aspect || defaultAspect,
    useActCamera: ['S04','S05','S19','S24','S26','S31','S39','S41','S42','S43','S47','S48','S49','S56','S57','S58'].includes(v2.id),
  };
}
