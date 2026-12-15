/**
 * 确定性 PRNG、哈希与命名电影缓动曲线库
 * 严禁调用 Math.random() / Date.now() / performance.now()
 */

export function clamp(x, min = 0, max = 1) {
  return x < min ? min : x > max ? max : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// mulberry32 确定性 PRNG
export function createSeededRandom(seed = 1337) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash11(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function hash21(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// 三次贝塞尔解析近似（二分求参数 u，精度 < 1e-4）
function makeCubicBezier(x1, y1, x2, y2) {
  const sampleX = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * x1 + 3 * inv * u * u * x2 + u * u * u;
  };
  const sampleY = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * y1 + 3 * inv * u * u * y2 + u * u * u;
  };
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let mid = x;
    for (let i = 0; i < 14; i++) {
      mid = 0.5 * (lo + hi);
      if (sampleX(mid) < x) lo = mid;
      else hi = mid;
    }
    return sampleY(mid);
  };
}

export const ignitionSnap = makeCubicBezier(0.16, 1.0, 0.3, 1.0);
export const massInertia = makeCubicBezier(0.22, 1.0, 0.36, 1.0);
export const collapsePinch = makeCubicBezier(0.7, 0.0, 0.84, 0.0);

// 阻尼谐振子弹簧响应（默认阻尼比 zeta = 0.78，对应美术圣经规范）
export function harmonicSpring(t, zeta = 0.78, freq = 10.0) {
  if (t <= 0) return 0;
  const omega = freq;
  const wd = omega * Math.sqrt(Math.max(1 - zeta * zeta, 0.001));
  return Math.exp(-zeta * omega * t) * Math.cos(wd * t);
}

// 弹性阶跃（0 -> 略微过冲 -> 1），用于 Drop 遮幅弹开
export function elasticOpen(t, zeta = 0.62, freq = 11.0) {
  if (t <= 0) return 0;
  if (t >= 1.5) return 1;
  return 1 - harmonicSpring(t, zeta, freq);
}

export const easing = {
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  ignitionSnap,
  massInertia,
  collapsePinch,
  harmonicSpring,
  elasticOpen,
};
