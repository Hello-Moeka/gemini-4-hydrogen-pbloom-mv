/**
 * world_cosmos_c2.js — V3 奇观场景美术引擎（Act II & C2 卷）
 * 覆盖 S16–S28 (38.87 → 74.08s) 9 大纯代码电影级 3D 奇观世界：
 *   1. periodic_monolith   (S16 · V2-1) 118 块标准 18 列元素周期表纪念碑方阵，1·H 冲天拔起
 *   2. tokamak_tunnel      (S17 · V2-2) 24 组 D 形超导磁体环 + 蜂窝包层 + q=3 螺旋磁流体托卡马克飞掠
 *   3. reasoning_tree      (S18 · V2-3) 递归 3D 思维树晶格节点 + 突触光缆 + 透明折射玻璃回廊
 *   4. spectrograph_hall   (S19 · V2-4) 衍射光栅圣殿 + 4 座百米垂直巴耳末光子琴管依次爆燃
 *   5. gravity_well        (S20–S21 · PC2-1) 爱因斯坦弯曲时空测地线漏斗 + 逃逸探测器螺旋冲破临界环
 *   6. fusion_core_layers  (S22–S23 · C2-1/C2-2) 恒星三层带切口剖面球壳，随 62.29s BOOM 逐层炸裂掀开
 *   7. tpu_moon_launch     (S24 · C2-3) 弧形蓝边地平线 + 48 座液冷 TPU 集群仰冲扑向程序化 Voronoi 环形山月球
 *   8. orbital_sunrise     (S25 · C2-4) 低地球轨道瑞利散射弧形大气辉光带 + 氢火新星日出 Anamorphic 光刃
 *   9. fiber_canyon        (S26–S28 · C2-5/C2-6) 180 座刀片服务器塔微米灯阵 + 2000 Token 光包超光速峡谷 & 红移升温
 *
 * 严格约束：
 * - 100% 纯代码 Three.js + GLSL，零图片/零贴图/零外链/零胶片颗粒噪点
 * - 确定性运行：零随机/时钟全局 API（仅使用确定性 PRNG 与单调相位）
 * - 运动统一吃单调积分相位 state.energyPhase（绝不乘瞬态 kick * t）
 * - HDR10 线性空间：暗底极黑 #020408，核心高光直冲 1.2–5.5 linear
 */

import * as THREE from 'three';
import {
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  createSeededRandom,
  hash11,
  hash21,
  ignitionSnap,
  massInertia,
  collapsePinch,
} from '../engine/math_easing.js';

// ---------------------------------------------------------------------------
// 公共常量与纯工具函数
// ---------------------------------------------------------------------------

const BALMER_HEX = {
  delta: '#7B61FF', // H-δ 410.2 nm
  gamma: '#2F55FF', // H-γ 434.0 nm
  beta: '#00F6FF',  // H-β 486.1 nm
  alpha: '#FF0838', // H-α 656.3 nm
  gold: '#FFC400',
  white: '#F6FAFF',
  cyanSoft: '#8AF6FF',
  obsidian: '#020408',
};

const TWO_PI = Math.PI * 2;

// 严格按 S16–S28 真实时间表映射，不抢占 Act I/C1 或 Act III+ 的镜头
const SHOT_ID_TO_WORLD = {
  S16: 'periodic_monolith',
  S17: 'tokamak_tunnel',
  S18: 'reasoning_tree',
  S19: 'spectrograph_hall',
  S20: 'gravity_well',
  S21: 'gravity_well',
  S22: 'fusion_core_layers',
  S23: 'fusion_core_layers',
  S24: 'tpu_moon_launch',
  S25: 'orbital_sunrise',
  S26: 'fiber_canyon',
  S27: 'fiber_canyon',
  S28: 'fiber_canyon',
};

function makeColor(hex) {
  return new THREE.Color(hex);
}

// ---------------------------------------------------------------------------
// V4 纯代码 PBR 微表面共享 GLSL（零贴图、零全屏随机雪花噪点、全兼容 GLSL ES 1.0/3.0）
// - studioIBL: 冷银天光 + H-β 冰青侧柔光 + 暖金背轮廓 + 深黑底槽
// - hash21S / vnoise2S / fbm2S: 跟随 3D 表面 UV 的确定性平滑微结构
// - brushedAniso: 拉丝金属高频单向微划痕 + 倒角边缘微磨损
// - rivetMask: 沉头铆钉凹点 / 法兰螺栓阵列
// - solarCloudFbm: 球面平滑旋涡云系 / 月岩双尺度起伏（无接缝）
// ---------------------------------------------------------------------------
const COSMOS_PBR_GLSL = /* glsl */ `
  float pbrH21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float pbrH31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float pbrVNoise2(vec2 x) {
    vec2 i = floor(x);
    vec2 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float a = pbrH21(i);
    float b = pbrH21(i + vec2(1.0, 0.0));
    float c = pbrH21(i + vec2(0.0, 1.0));
    float d = pbrH21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float pbrVNoise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = pbrH31(i);
    float n100 = pbrH31(i + vec3(1.0, 0.0, 0.0));
    float n010 = pbrH31(i + vec3(0.0, 1.0, 0.0));
    float n110 = pbrH31(i + vec3(1.0, 1.0, 0.0));
    float n001 = pbrH31(i + vec3(0.0, 0.0, 1.0));
    float n101 = pbrH31(i + vec3(1.0, 0.0, 1.0));
    float n011 = pbrH31(i + vec3(0.0, 1.0, 1.0));
    float n111 = pbrH31(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }
  // 棚拍级 HDR 环境反射近似（冷银天光 + 冰青侧柔光 + 暖金背轮廓 + 深黑底反射槽）
  vec3 studioIBL(vec3 R, float rough) {
    float rPow = mix(48.0, 3.0, clamp(rough, 0.0, 1.0));
    vec3 skyDir = normalize(vec3(0.15, 0.94, 0.30));
    vec3 cyanBox = normalize(vec3(-0.82, 0.34, 0.46));
    vec3 goldRim = normalize(vec3(0.76, 0.25, -0.60));
    vec3 env = vec3(0.008, 0.014, 0.024);
    env += vec3(0.55, 0.66, 0.82) * pow(max(dot(R, skyDir), 0.0), rPow * 0.55) * mix(0.65, 0.22, rough);
    env += vec3(0.06, 0.72, 0.92) * pow(max(dot(R, cyanBox), 0.0), rPow * 0.75) * mix(0.58, 0.18, rough);
    env += vec3(0.95, 0.64, 0.20) * pow(max(dot(R, goldRim), 0.0), rPow * 0.65) * mix(0.45, 0.14, rough);
    // 水平暗槽增加金属锐利度
    float band = smoothstep(0.02, 0.28, abs(R.y));
    return env * (0.45 + 0.55 * band);
  }
  // 确定性拉丝钛/钢微划痕（仅沿物体局部表面坐标平滑拉伸，零闪烁噪点）
  float brushedGrain(vec2 uv, float alongScale, float crossScale) {
    float s1 = pbrVNoise2(vec2(uv.x * alongScale, uv.y * crossScale));
    float s2 = pbrVNoise2(vec2(uv.x * alongScale * 2.3 + 4.1, uv.y * crossScale * 1.9));
    return s1 * 0.65 + s2 * 0.35;
  }
  // 规整面板拼缝与沉头微铆钉凹凸遮罩（返回 vec2(seamAO, rivetHeight)）
  vec2 panelSeamRivet(vec2 p, vec2 cellScale, float rivetFreq) {
    vec2 g = fract(p * cellScale);
    vec2 bd = min(g, 1.0 - g);
    float seam = 1.0 - smoothstep(0.0, 0.032, min(bd.x, bd.y));
    float rx = abs(bd.x - 0.075);
    float ry = abs(fract(p.y * rivetFreq) - 0.5);
    float ry2 = abs(bd.y - 0.075);
    float rx2 = abs(fract(p.x * rivetFreq) - 0.5);
    float rivet = max(
      1.0 - smoothstep(0.015, 0.042, length(vec2(rx, ry * 0.45))),
      1.0 - smoothstep(0.015, 0.042, length(vec2(rx2 * 0.45, ry2)))
    );
    return vec2(seam, rivet);
  }
`;

function safeDiv(a, b, fallback = 0) {
  return Math.abs(b) < 1e-6 ? fallback : a / b;
}

function createTracker(externalRegister) {
  const list = [];
  return {
    track(obj) {
      if (!obj) return obj;
      list.push(obj);
      if (typeof externalRegister === 'function') {
        externalRegister(obj);
      }
      return obj;
    },
    disposeAll() {
      for (let i = list.length - 1; i >= 0; i--) {
        const item = list[i];
        if (item && typeof item.dispose === 'function') {
          try {
            item.dispose();
          } catch {
            // ignore double dispose
          }
        }
      }
      list.length = 0;
    },
  };
}

function attachGroup(group, scene) {
  if (!group || !scene) return;
  if (group.parent !== scene) scene.add(group);
  group.visible = true;
}

function detachGroup(group) {
  if (!group) return;
  group.visible = false;
}

function extractTiming(state) {
  const t = Number.isFinite(state?.t) ? state.t : 0;
  const shot = state?.shot || {};
  const start = Number.isFinite(shot.start) ? shot.start : 0;
  const end = Number.isFinite(shot.end) ? shot.end : start + 3.0;
  const dur = Math.max(end - start, 0.05);
  const localTime = clamp(t - start, 0, dur);
  const localNorm = clamp(localTime / dur, 0, 1);
  const phase = Number.isFinite(state?.energyPhase) ? state.energyPhase : t * 1.4;
  const kick = clamp(Number.isFinite(state?.kickStrike) ? state.kickStrike : (state?.kickPulse || 0), 0, 1.5);
  const snare = clamp(Number.isFinite(state?.snareStrike) ? state.snareStrike : (state?.snarePulse || 0), 0, 1.5);
  const energy = clamp(Number.isFinite(shot.energy) ? shot.energy : (state?.audio?.energy || 0.7), 0.05, 1.2);
  return { t, shotId: shot.id || '', start, end, dur, localTime, localNorm, phase, kick, snare, energy };
}

/**
 * 纯几何程序化锐利星穹（无贴图、无随机噪点、零接缝）
 * 使用球面 Fibonacci 均布 + 确定性亮度与冷暖色温分布
 */
function createCleanStarfield(count, minR, maxR, seed, tracker, sizeScale = 1.0) {
  const rng = createSeededRandom(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sz = new Float32Array(count);
  const twk = new Float32Array(count);

  const cIce = makeColor('#C7ECFF');
  const cWhite = makeColor('#F6FAFF');
  const cGold = makeColor('#FFE0A3');
  const cTmp = new THREE.Color();

  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const y = 1 - u * 2;
    const radXZ = Math.sqrt(Math.max(1 - y * y, 0));
    const phi = golden * i + rng() * 0.25;
    const r = lerp(minR, maxR, Math.pow(rng(), 0.7));
    pos[i * 3] = Math.cos(phi) * radXZ * r;
    pos[i * 3 + 1] = y * r;
    pos[i * 3 + 2] = Math.sin(phi) * radXZ * r;

    const temp = rng();
    if (temp < 0.48) cTmp.copy(cIce);
    else if (temp < 0.85) cTmp.copy(cWhite);
    else cTmp.copy(cGold);
    const bright = 0.28 + Math.pow(rng(), 3.2) * 2.1;
    col[i * 3] = cTmp.r * bright;
    col[i * 3 + 1] = cTmp.g * bright;
    col[i * 3 + 2] = cTmp.b * bright;

    sz[i] = (0.75 + Math.pow(rng(), 3.0) * 2.6) * sizeScale;
    twk[i] = rng() * TWO_PI;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twk, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uPhase: { value: 0 },
      uOpacity: { value: 1.0 },
      uPixelScale: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aTwinkle;
      uniform float uPhase;
      uniform float uPixelScale;
      varying vec3 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = 0.82 + 0.18 * sin(uPhase * 0.9 + aTwinkle);
        vColor = aColor * tw;
        float dist = max(-mv.z, 1.0);
        gl_PointSize = clamp(aSize * uPixelScale * (58.0 / dist), 1.0, 5.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 5.2);
        float halo = pow(max(1.0 - d, 0.0), 3.0) * 0.35;
        gl_FragColor = vec4(vColor * (core + halo) * uOpacity, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  tracker.track(geo);
  tracker.track(mat);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return { points: pts, material: mat };
}

/**
 * 公共深空纯黑压暗球壳（避免默认背景星云抢戏，维持极净 #020408）
 */
function createVoidBackdrop(radius, colorHex, opacity, tracker) {
  const geo = new THREE.SphereGeometry(radius, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: makeColor(colorHex) },
      uHorizon: { value: makeColor('#040B16') },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform float uOpacity;
      varying vec3 vDir;
      void main() {
        float h = pow(max(1.0 - abs(vDir.y), 0.0), 4.0);
        vec3 col = mix(uTop, uHorizon, h * 0.55);
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
    transparent: opacity < 0.999,
  });
  tracker.track(geo);
  tracker.track(mat);
  return { mesh: new THREE.Mesh(geo, mat), material: mat };
}

/**
 * 构建 118 块标准 18 列长周期表坐标（真实 IUPAC 排布）
 */
function buildPeriodicLayout118() {
  const slots = [];
  // 主表 7 个周期（不含 57-71 与 89-103 的 30 块，分别放在下方 row 8, row 9）
  const push = (z, row, col, groupKind) => slots.push({ z, row, col, groupKind });

  // Period 1: H (1), He (2)
  push(1, 0, 0, 'hydrogen');
  push(2, 0, 17, 'noble');

  // Period 2: Li(3)-Be(4), B(5)-Ne(10)
  let z = 3;
  for (let c = 0; c <= 1; c++) push(z++, 1, c, 'alkali');
  for (let c = 12; c <= 17; c++) push(z++, 1, c, c === 17 ? 'noble' : 'pblock');

  // Period 3: Na(11)-Mg(12), Al(13)-Ar(18)
  for (let c = 0; c <= 1; c++) push(z++, 2, c, 'alkali');
  for (let c = 12; c <= 17; c++) push(z++, 2, c, c === 17 ? 'noble' : 'pblock');

  // Period 4: K(19)-Kr(36)
  for (let c = 0; c < 18; c++) push(z++, 3, c, c <= 1 ? 'alkali' : c >= 12 ? (c === 17 ? 'noble' : 'pblock') : 'trans');

  // Period 5: Rb(37)-Xe(54)
  for (let c = 0; c < 18; c++) push(z++, 4, c, c <= 1 ? 'alkali' : c >= 12 ? (c === 17 ? 'noble' : 'pblock') : 'trans');

  // Period 6: Cs(55)-Ba(56), [57-71 Lanthanides in row 8], Hf(72)-Rn(86)
  push(55, 5, 0, 'alkali');
  push(56, 5, 1, 'alkali');
  for (let i = 0; i < 15; i++) push(57 + i, 7.65, 2 + i, 'lanth');
  for (let c = 3; c < 18; c++) push(72 + (c - 3), 5, c, c >= 12 ? (c === 17 ? 'noble' : 'pblock') : 'trans');

  // Period 7: Fr(87)-Ra(88), [89-103 Actinides in row 9], Rf(104)-Og(118)
  push(87, 6, 0, 'alkali');
  push(88, 6, 1, 'alkali');
  for (let i = 0; i < 15; i++) push(89 + i, 8.65, 2 + i, 'act');
  for (let c = 3; c < 18; c++) push(104 + (c - 3), 6, c, c >= 12 ? (c === 17 ? 'noble' : 'pblock') : 'trans');

  // 严格校验总共 118 块
  return slots;
}

// ---------------------------------------------------------------------------
// WORLD 1: periodic_monolith (S16 · V2-1 Lightest atom, element one)
// ---------------------------------------------------------------------------

function createPeriodicMonolithWorld() {
  let group = null;
  let tracker = null;
  let otherMat = null;
  let hMat = null;
  let floorMat = null;
  let ringGroup = null;
  let beamMat = null;
  let starObj = null;
  let hMonolith = null;
  let tickRingMat = null;
  let laserArcs = [];
  let hOrbitals = [];
  let hWorldPos = new THREE.Vector3();

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_periodic_monolith';

      const backdrop = createVoidBackdrop(145, '#020408', 1.0, tracker);
      group.add(backdrop.mesh);

      starObj = createCleanStarfield(1500, 50, 132, 1601, tracker, 1.38);
      starObj.material.uniforms.uPixelScale.value = 1.65;
      group.add(starObj.points);

      // 博物馆级黑曜光学反射地板 + 精密坐标标尺刻线
      const floorGeo = new THREE.PlaneGeometry(140, 110, 1, 1);
      floorMat = new THREE.ShaderMaterial({
        uniforms: {
          uHPos: { value: new THREE.Vector3(-12.75, 0, -6.5) },
          uPhase: { value: 0 },
          uRise: { value: 1.0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uBase: { value: makeColor('#02040A') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uHPos;
          uniform float uPhase;
          uniform float uRise;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uBase;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}

          void main() {
            vec2 p = vWorldPos.xz;
            // 黑曜微拉丝玄武岩镜面拼砖接缝 + 精密博物馆坐标刻度（零扩展依赖、零噪点）
            float distCam = length(cameraPosition - vWorldPos);
            vec2 fw1 = vec2(clamp(distCam * 0.0024, 0.012, 0.095));
            vec2 g1 = abs(fract(p / 1.5 - 0.5) - 0.5);
            float lineFine = 1.0 - smoothstep(0.0, fw1.x, min(g1.x, g1.y));
            vec2 fw2 = vec2(clamp(distCam * 0.00075, 0.005, 0.045));
            vec2 g2 = abs(fract(p / 6.0 - 0.5) - 0.5);
            float lineMajor = 1.0 - smoothstep(0.0, fw2.x, min(g2.x, g2.y));

            float tileBrush = brushedGrain(p, 0.85, 16.0);
            vec3 tileN = normalize(vec3((tileBrush - 0.5) * 0.06, 1.0, (pbrVNoise2(p * 1.4) - 0.5) * 0.05));
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 R = reflect(-V, tileN);
            vec3 ibl = studioIBL(R, 0.28 + tileBrush * 0.16);
            float tileSeam = 1.0 - smoothstep(0.0, 0.025, min(min(fract(p.x / 3.0), 1.0 - fract(p.x / 3.0)), min(fract(p.y / 3.0), 1.0 - fract(p.y / 3.0))));

            float dH = length(p - uHPos.xz);
            float hGlow = exp(-dH * 0.14) * (0.65 + 0.55 * uRise);
            float ringPulse = exp(-abs(dH - (3.5 + mod(uPhase * 2.6, 26.0))) * 0.9) * exp(-dH * 0.06);
            float dCenter = length(p * vec2(0.55, 0.9));
            float fade = exp(-dCenter * 0.026);

            vec3 col = uBase * (1.0 - tileSeam * 0.6) + ibl * 0.055 * fade;
            col += vec3(0.015, 0.032, 0.056) * lineFine * fade * 0.55;
            col += uCyan * lineMajor * fade * 0.10;
            col += uCyan * (hGlow * 0.42 + ringPulse * 0.55) * (0.85 + 0.25 * tileBrush);
            // 模拟地面上 1·H 的垂直冷白倒影带
            float refl = exp(-abs(p.x - uHPos.x) * 0.55) * smoothstep(-4.0, 16.0, p.y - uHPos.z) * exp(-max(p.y - uHPos.z, 0.0) * 0.09);
            col += mix(uCyan, vec3(0.95, 0.99, 1.0), 0.45) * refl * 0.52 * uRise;
            // 极远边缘渐隐入 #020408
            col = mix(vec3(0.0007, 0.0014, 0.0028), col, 1.0 - smoothstep(18.0, 66.0, dCenter));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = 0;
      group.add(floorMesh);
      tracker.track(floorGeo);
      tracker.track(floorMat);

      // 标准 18 列长周期表 118 块坐标
      const layout = buildPeriodicLayout118();
      const pitchX = 1.50;
      const pitchZ = 1.55;
      const startX = -8.5 * pitchX;
      const startZ = -6.8;

      const others = layout.filter((e) => e.z !== 1);
      const hSlot = layout.find((e) => e.z === 1);

      // 117 块沉暗陪衬：带斜角倒边的玻璃/阳极氧化钛方碑（unit box，高度经 instanceMatrix 缩放）
      const blockGeo = new THREE.BoxGeometry(1.16, 1.0, 1.16);
      // 给顶部偏移使底面严格坐落在 y = 0
      blockGeo.translate(0, 0.5, 0);
      const instCount = others.length; // 117
      const metaArr = new Float32Array(instCount * 4);
      const colArr = new Float32Array(instCount * 3);

      const cAlkali = makeColor('#1A324B');
      const cTrans = makeColor('#162335');
      const cPblock = makeColor('#1D314A');
      const cNoble = makeColor('#2B4666');
      const cRare = makeColor('#182133');

      const dummy = new THREE.Object3D();
      const matTemp = new THREE.Matrix4();
      const rng = createSeededRandom(16118);

      otherMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uHPos: { value: new THREE.Vector3(startX + hSlot.col * pitchX, 0, startZ + hSlot.row * pitchZ) },
          uWave: { value: 0 },
        },
        vertexShader: /* glsl */ `
          attribute vec4 aMeta;
          attribute vec3 aTint;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          varying vec4 vMeta;
          varying vec3 vTint;
          void main() {
            vMeta = aMeta;
            vTint = aTint;
            vLocalPos = position;
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            mat3 nMat = mat3(modelMatrix) * mat3(instanceMatrix);
            vNormalW = normalize(nMat * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uHPos;
          uniform float uWave;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          varying vec4 vMeta;
          varying vec3 vTint;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float isTop = smoothstep(0.7, 0.95, N.y);

            // 拉丝阳极氧化钛微划痕法线扰动 + 顶面晶格微刻凹槽
            vec2 fUV = isTop > 0.5 ? vLocalPos.xz : (abs(N.x) > 0.5 ? vec2(vLocalPos.z, vLocalPos.y * vMeta.w) : vec2(vLocalPos.x, vLocalPos.y * vMeta.w));
            float brush = brushedGrain(fUV, 3.5, 58.0);
            float microScratch = (brush - 0.5) * 0.16;
            vec3 tAxis = isTop > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
            vec3 Np = normalize(N + tAxis * microScratch + cross(N, tAxis) * (pbrVNoise2(fUV * 12.0) - 0.5) * 0.04);

            float ndv = max(dot(Np, V), 0.0);
            float fresnel = pow(max(1.0 - ndv, 0.0), 3.0);
            vec3 R = reflect(-V, Np);
            vec3 ibl = studioIBL(R, 0.24 + (1.0 - brush) * 0.14);

            // 来自左边冲天 1·H 主碑的冷青主光
            vec3 hLightPos = uHPos + vec3(0.0, 9.5, 0.0);
            vec3 L = hLightPos - vWorldPos;
            float distL = max(length(L), 0.5);
            L /= distL;
            float diff = max(dot(Np, L), 0.0);
            vec3 H = normalize(L + V);
            float spec = pow(max(dot(Np, H), 0.0), 56.0);
            float atten = 1.0 / (1.0 + distL * distL * 0.012);

            // 倒角微磨损亮边 + 底部接缝 Cavity AO + 顶面精密晶格刻纹
            float edgeXZ = max(abs(vLocalPos.x), abs(vLocalPos.z)) / 0.58;
            float topRim = smoothstep(0.78, 0.96, edgeXZ) * isTop;
            float sideGroove = smoothstep(0.92, 0.99, abs(vLocalPos.x / 0.58)) * (1.0 - isTop)
                             + smoothstep(0.92, 0.99, abs(vLocalPos.z / 0.58)) * (1.0 - isTop);
            float horizSlot = smoothstep(0.82, 0.94, vLocalPos.y) * (1.0 - smoothstep(0.94, 0.99, vLocalPos.y)) * (1.0 - isTop);
            float baseAO = smoothstep(0.0, 0.18, vLocalPos.y) * 0.65 + 0.35;
            vec2 sr = panelSeamRivet(fUV + vec2(0.58, 0.0), vec2(1.72, 0.85), 3.2);
            float topLattice = (1.0 - smoothstep(0.0, 0.07, abs(fract(fUV.x * 5.0) - 0.5))) * isTop * (1.0 - smoothstep(0.45, 0.76, edgeXZ));

            // 沿周期表扫描过去的微弱响应光波
            float wave = exp(-abs(length(vWorldPos.xz - uHPos.xz) - uWave) * 0.55) * 0.45;

            vec3 base = vTint * (0.14 + 0.09 * brush) * (1.0 - sr.x * 0.45) * baseAO;
            vec3 col = base + ibl * (0.18 + topRim * 0.38) * baseAO;
            col += uCyan * (diff * atten * 0.36 + spec * atten * 0.88) * (0.8 + 0.35 * brush);
            col += mix(uCyan, vec3(0.88, 0.96, 1.0), 0.45) * fresnel * 0.22;
            col += uCyan * (topRim * (0.18 + wave * 0.65) + horizSlot * (0.30 + wave * 0.85) + topLattice * 0.12);
            col += vec3(0.32, 0.46, 0.64) * (clamp(sideGroove, 0.0, 1.0) * 0.16 + sr.y * 0.09);
            if (vMeta.x < 10.5) {
              col += uGold * topRim * 0.09;
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });

      const othersMesh = new THREE.InstancedMesh(blockGeo, otherMat, instCount);
      for (let i = 0; i < instCount; i++) {
        const slot = others[i];
        const wx = startX + slot.col * pitchX;
        const wz = startZ + slot.row * pitchZ;
        // 原子序数越大越高一点阶梯起伏，但远低于冲天的 H (13.5m)
        const height = 0.62 + (slot.z / 118) * 1.65 + (slot.groupKind === 'noble' ? 0.42 : 0) + (rng() - 0.5) * 0.22;
        dummy.position.set(wx, 0, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, height, 1);
        dummy.updateMatrix();
        matTemp.copy(dummy.matrix);
        othersMesh.setMatrixAt(i, matTemp);

        metaArr[i * 4] = slot.z;
        metaArr[i * 4 + 1] = slot.row;
        metaArr[i * 4 + 2] = slot.col;
        metaArr[i * 4 + 3] = height;

        const cRef = slot.groupKind === 'noble' ? cNoble
          : slot.groupKind === 'alkali' ? cAlkali
            : slot.groupKind === 'pblock' ? cPblock
              : (slot.groupKind === 'lanth' || slot.groupKind === 'act') ? cRare
                : cTrans;
        colArr[i * 3] = cRef.r;
        colArr[i * 3 + 1] = cRef.g;
        colArr[i * 3 + 2] = cRef.b;
      }
      blockGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(metaArr, 4));
      blockGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(colArr, 3));
      othersMesh.instanceMatrix.needsUpdate = true;
      group.add(othersMesh);
      tracker.track(blockGeo);
      tracker.track(otherMat);

      // 117 块金属基座框线（增强博物馆微缩建筑精致度）
      const capGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.18, 0.04, 1.18));
      const capMat = new THREE.LineBasicMaterial({
        color: '#2A5B7A',
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const baseFrames = new THREE.Group();
      for (let i = 0; i < instCount; i++) {
        const slot = others[i];
        const ln = new THREE.LineSegments(capGeo, capMat);
        ln.position.set(startX + slot.col * pitchX, 0.02, startZ + slot.row * pitchZ);
        baseFrames.add(ln);
      }
      group.add(baseFrames);
      tracker.track(capGeo);
      tracker.track(capMat);

      // 绝对主角：左上角 1 · H 冲天纪念碑（纯 GLSL SDF 激光蚀刻 H / 01 / 玻尔轨道！）
      hWorldPos.set(startX + hSlot.col * pitchX, 0, startZ + hSlot.row * pitchZ);
      hMonolith = new THREE.Group();
      hMonolith.position.copy(hWorldPos);

      const hGeo = new THREE.BoxGeometry(1.48, 12.6, 1.48, 1, 1, 1);
      hGeo.translate(0, 6.3, 0);
      hMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uKick: { value: 0 },
          uRise: { value: 1.0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uWhite: { value: makeColor('#F6FCFF') },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uBlue: { value: makeColor('#2A6BFF') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vLocal = position;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uKick;
          uniform float uRise;
          uniform vec3 uCyan;
          uniform vec3 uWhite;
          uniform vec3 uGold;
          uniform vec3 uBlue;
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec2 vUv;

          float sdSeg(vec2 p, vec2 a, vec2 b) {
            vec2 pa = p - a, ba = b - a;
            float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
            return length(pa - ba * h);
          }

          float sdBox(vec2 p, vec2 b) {
            vec2 d = abs(p) - b;
            return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
          }

          // 纯解析 SDF 雕刻 "H"、"01" 和原子轨道符号
          float glyphH(vec2 p) {
            float d = sdSeg(p, vec2(-0.24, -0.32), vec2(-0.24, 0.32));
            d = min(d, sdSeg(p, vec2(0.24, -0.32), vec2(0.24, 0.32)));
            d = min(d, sdSeg(p, vec2(-0.24, 0.0), vec2(0.24, 0.0)));
            return d - 0.048;
          }
          float glyphOne(vec2 p) {
            float d = sdSeg(p, vec2(0.0, -0.14), vec2(0.0, 0.14));
            d = min(d, sdSeg(p, vec2(-0.07, 0.09), vec2(0.0, 0.14)));
            d = min(d, sdSeg(p, vec2(-0.06, -0.14), vec2(0.06, -0.14)));
            return d - 0.022;
          }

          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float ndv = max(dot(N, V), 0.0);
            float fresnel = pow(max(1.0 - ndv, 0.0), 2.5);

            float hNorm = clamp(vLocal.y / 12.6, 0.0, 1.0);
            // 双壁光学折射玻璃内腔 + 金属边角包框压条 + 四角微螺栓凹凸
            vec2 faceP = abs(N.z) > 0.5 ? vec2(vLocal.x, vLocal.y) : vec2(vLocal.z, vLocal.y);
            float sideAbs = abs(faceP.x) / 0.74;
            float edgeBevel = smoothstep(0.82, 0.985, sideAbs);
            float innerWall = smoothstep(0.68, 0.76, sideAbs) * (1.0 - smoothstep(0.76, 0.84, sideAbs));
            float innerScale = (1.0 - smoothstep(0.0, 0.08, abs(fract(faceP.y * 5.0) - 0.5))) * (1.0 - smoothstep(0.55, 0.72, sideAbs));
            float frameBolt = (1.0 - smoothstep(0.02, 0.055, length(vec2(abs(sideAbs - 0.89), abs(fract(faceP.y * 0.65) - 0.5) * 0.8))));

            // 垂直能量梯度：底部高能炽白核 -> 上升渐变纯净冰青 -> 顶端白金冠光
            float corePulse = 0.88 + 0.12 * sin(uPhase * 1.4 - hNorm * 4.5) + uKick * 0.25;
            vec3 glassInner = mix(uBlue * 0.45, uCyan * 1.32, smoothstep(0.05, 0.88, hNorm));
            float innerCoreLine = exp(-abs(sideAbs) * 4.2) * (0.65 + 0.85 * hNorm);
            vec3 col = glassInner * (0.38 + innerCoreLine * 1.48) * corePulse;

            // 水平精密刻尺槽 + 双壁折射亮筋 + 包框微螺栓
            float tick = step(0.955, fract(vLocal.y * 2.5)) * (1.0 - smoothstep(0.75, 0.92, sideAbs));
            col += uCyan * (tick * 0.82 + innerScale * 0.26);
            col += mix(uCyan, uWhite, 0.68) * (edgeBevel * (2.05 + uKick * 0.75) + innerWall * 0.85);
            col += mix(uCyan, uWhite, 0.4) * fresnel * 1.32;
            col += vec3(0.72, 0.84, 0.96) * frameBolt * 0.85;

            // 顶部冠面极致炽白 + 金色刻度边框
            if (N.y > 0.5) {
              float topEdge = max(abs(vLocal.x), abs(vLocal.z)) / 0.74;
              col = mix(uWhite * 3.4, uCyan * 2.2, smoothstep(0.2, 0.95, topEdge));
              col += uGold * smoothstep(0.86, 0.98, topEdge) * 1.4;
            } else {
              // 四面顶部 3.2m 区域激光蚀刻 1 · H 符号与玻尔轨道圈
              vec2 gp = vec2(faceP.x / 0.74, (faceP.y - 9.85) / 1.45);
              if (abs(gp.x) < 1.0 && abs(gp.y) < 1.35) {
                float dH = glyphH(gp * vec2(1.0, 1.05));
                float strokeH = 1.0 - smoothstep(0.0, 0.025, dH);
                float d1 = glyphOne(gp - vec2(-0.52, 0.66));
                float stroke1 = 1.0 - smoothstep(0.0, 0.018, d1);
                float border = abs(sdBox(gp, vec2(0.80, 0.96))) - 0.018;
                float strokeB = 1.0 - smoothstep(0.0, 0.018, border);
                float orbit = abs(length(gp - vec2(0.0, -0.62)) - 0.16) - 0.012;
                float strokeO = 1.0 - smoothstep(0.0, 0.016, orbit);
                float eAng = uPhase * 2.2;
                float dotE = length(gp - (vec2(0.0, -0.62) + vec2(cos(eAng), sin(eAng)) * 0.16)) - 0.032;
                float strokeE = 1.0 - smoothstep(0.0, 0.015, dotE);

                col += uWhite * (strokeH * 3.8 + stroke1 * 2.4 + strokeE * 3.5);
                col += uCyan * (strokeB * 1.9 + strokeO * 1.6);
                col += uGold * strokeE * 1.2;
              }
            }

            // 垂直扫过的激光核能脉冲环
            float scanY = mod(uPhase * 3.8, 13.5);
            float scanBand = exp(-abs(vLocal.y - scanY) * 2.2);
            col += uWhite * scanBand * 0.68;
            gl_FragColor = vec4(col * clamp(0.25 + uRise * 0.9, 0.0, 1.25), 1.0);
          }
        `,
        depthWrite: true,
      });
      const hMesh = new THREE.Mesh(hGeo, hMat);
      hMonolith.add(hMesh);
      tracker.track(hGeo);
      tracker.track(hMat);

      // 底部阳极氧化钛重型基座台阶
      const plinthGeo = new THREE.BoxGeometry(2.3, 0.34, 2.3);
      plinthGeo.translate(0, 0.17, 0);
      const plinthMat = new THREE.MeshBasicMaterial({ color: '#091522' });
      hMonolith.add(new THREE.Mesh(plinthGeo, plinthMat));
      tracker.track(plinthGeo);
      tracker.track(plinthMat);

      const plinthEdge = new THREE.EdgesGeometry(plinthGeo);
      const plinthEdgeMat = new THREE.LineBasicMaterial({
        color: BALMER_HEX.beta,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      hMonolith.add(new THREE.LineSegments(plinthEdge, plinthEdgeMat));
      tracker.track(plinthEdge);
      tracker.track(plinthEdgeMat);

      // 3 重激光刻度同心环 + 电子轨道环环绕 1·H 顶部
      ringGroup = new THREE.Group();
      ringGroup.position.set(0, 10.1, 0);
      tickRingMat = new THREE.LineBasicMaterial({
        color: BALMER_HEX.beta,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      tracker.track(tickRingMat);

      const radii = [2.0, 2.95, 4.15];
      hOrbitals = [];
      for (let rIdx = 0; rIdx < radii.length; rIdx++) {
        const rad = radii[rIdx];
        const seg = 96;
        const pts = [];
        for (let s = 0; s < seg; s++) {
          const a0 = (s / seg) * TWO_PI;
          const a1 = ((s + 1) / seg) * TWO_PI;
          pts.push(Math.cos(a0) * rad, 0, Math.sin(a0) * rad, Math.cos(a1) * rad, 0, Math.sin(a1) * rad);
        }
        // 外加精密激光刻度短线
        const ticks = rIdx === 2 ? 48 : 24;
        for (let k = 0; k < ticks; k++) {
          const a = (k / ticks) * TWO_PI;
          const len = k % 4 === 0 ? 0.34 : 0.16;
          pts.push(
            Math.cos(a) * rad, 0, Math.sin(a) * rad,
            Math.cos(a) * (rad + len), 0, Math.sin(a) * (rad + len)
          );
        }
        const rGeo = new THREE.BufferGeometry();
        rGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const rMat = new THREE.LineBasicMaterial({
          color: rIdx === 1 ? BALMER_HEX.gold : rIdx === 2 ? BALMER_HEX.cyanSoft : BALMER_HEX.beta,
          transparent: true,
          opacity: rIdx === 0 ? 0.92 : 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const rLines = new THREE.LineSegments(rGeo, rMat);
        ringGroup.add(rLines);
        hOrbitals.push({ obj: rLines, mat: rMat, idx: rIdx });
        tracker.track(rGeo);
        tracker.track(rMat);

        // 在第 1 与第 2 环上挂一个 1s 电子核光点
        if (rIdx < 2) {
          const eGeo = new THREE.SphereGeometry(rIdx === 0 ? 0.16 : 0.10, 16, 12);
          const eMat = new THREE.MeshBasicMaterial({
            color: rIdx === 0 ? '#FFFFFF' : BALMER_HEX.gold,
          });
          const eMesh = new THREE.Mesh(eGeo, eMat);
          eMesh.position.set(rad, 0, 0);
          rLines.add(eMesh);
          tracker.track(eGeo);
          tracker.track(eMat);
        }
      }
      hMonolith.add(ringGroup);

      // 激光立柱光束直冲深空穹顶
      const beamGeo = new THREE.CylinderGeometry(0.18, 0.72, 72, 24, 1, true);
      beamGeo.translate(0, 48.0, 0);
      beamMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uIntensity: { value: 1.0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uWhite: { value: makeColor('#F6FDFF') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalV = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uIntensity;
          uniform vec3 uCyan;
          uniform vec3 uWhite;
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float ndv = abs(dot(normalize(vNormalV), normalize(vViewPos)));
            float core = pow(max(ndv, 0.0), 1.8);
            float fadeY = pow(max(1.0 - vUv.y, 0.0), 1.45);
            float pulse = 0.85 + 0.15 * sin(uPhase * 2.2 - vUv.y * 12.0);
            vec3 col = mix(uCyan, uWhite, core * 0.85) * core * fadeY * pulse * 2.4 * uIntensity;
            gl_FragColor = vec4(col, fadeY * core);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      hMonolith.add(beam);
      tracker.track(beamGeo);
      tracker.track(beamMat);

      // 4 道垂直对空微细光幕框线（加强博物馆纪念碑庄严感）
      laserArcs = [];
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TWO_PI + Math.PI * 0.25;
        const pts = [
          Math.cos(a) * 1.65, 0, Math.sin(a) * 1.65,
          Math.cos(a) * 1.65, 42, Math.sin(a) * 1.65,
        ];
        const lGeo = new THREE.BufferGeometry();
        lGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const lMat = new THREE.LineBasicMaterial({
          color: BALMER_HEX.cyanSoft,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const lSeg = new THREE.LineSegments(lGeo, lMat);
        hMonolith.add(lSeg);
        laserArcs.push(lMat);
        tracker.track(lGeo);
        tracker.track(lMat);
      }

      group.add(hMonolith);
      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { localNorm, phase, kick } = extractTiming(state);

      // 1·H 纪念碑随镜头推进由基座巍然拔起，中后段稳立释放激光脉冲
      const rise = smoothstep(0.0, 0.34, localNorm);
      const riseEase = 0.28 + 0.72 * ignitionSnap(rise);
      hMonolith.scale.set(1, riseEase, 1);

      otherMat.uniforms.uPhase.value = phase;
      otherMat.uniforms.uWave.value = (phase * 6.5) % 34.0;
      hMat.uniforms.uPhase.value = phase;
      hMat.uniforms.uKick.value = kick;
      hMat.uniforms.uRise.value = riseEase;
      floorMat.uniforms.uPhase.value = phase;
      floorMat.uniforms.uRise.value = riseEase;
      beamMat.uniforms.uPhase.value = phase;
      beamMat.uniforms.uIntensity.value = 0.65 + 0.55 * riseEase + kick * 0.25;
      starObj.material.uniforms.uPhase.value = phase;

      for (let i = 0; i < hOrbitals.length; i++) {
        const h = hOrbitals[i];
        const dir = i % 2 === 0 ? 1 : -1;
        h.obj.rotation.y = phase * (0.45 + i * 0.18) * dir;
        h.obj.rotation.x = i === 0 ? 0.32 : i === 1 ? -0.48 : 0.08;
        h.obj.rotation.z = i === 1 ? 0.42 : -0.15;
        h.mat.opacity = clamp((0.45 + riseEase * 0.45 + kick * 0.2) * (i === 2 ? 0.72 : 1.0), 0.1, 1.0);
      }

      // 电影级低仰斜侧推镜：左下 1·H 巍然顶天立地，右侧 117 块金属方阵向深远铺展
      const camX = lerp(-17.8, -11.8, smootherstep(0, 1, localNorm));
      const camY = lerp(3.4, 7.6, smootherstep(0, 1, localNorm));
      const camZ = lerp(11.8, 17.5, smootherstep(0, 1, localNorm));
      const tgtX = lerp(-9.8, -3.5, smootherstep(0, 1, localNorm));
      const tgtY = lerp(6.8, 4.6, smootherstep(0, 1, localNorm));
      const tgtZ = lerp(-5.8, -2.5, smootherstep(0, 1, localNorm));

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [camX, camY, camZ],
          target: [tgtX, tgtY, tgtZ],
          fov: lerp(42, 48, localNorm),
          roll: lerp(-3.2, 1.5, localNorm),
        },
        postHint: {
          bloomStrength: 0.44,
          bloomThreshold: 1.14,
          anamorphicStrength: 0.42,
          anamorphicColor: BALMER_HEX.beta,
          exposure: 1.10,
          speedLines: 0.0,
          starWarp: 0.0,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 2: tokamak_tunnel (S17 · V2-2 new fusion age has begun)
// ---------------------------------------------------------------------------

function createTokamakTunnelWorld() {
  let group = null;
  let tracker = null;
  let linerMat = null;
  let plasmaMat = null;
  let strandMats = [];
  let coilMat = null;
  let divertorMat = null;
  let sparkMesh = null;
  let sparkData = [];
  let sparkMat = null;
  const dummy = new THREE.Object3D();

  const MAJOR_R = 24.0;
  const MINOR_W = 4.6;
  const MINOR_H = 6.2;

  // Princeton D 形截面公式：在极角 v 上计算 (rho, z) 偏移
  function dSectionPoint(v, scale = 1.0) {
    const delta = 0.34;
    const x = Math.cos(v + delta * Math.sin(v)) * MINOR_W * scale;
    const y = Math.sin(v) * MINOR_H * scale;
    return [x, y];
  }

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_tokamak_tunnel';

      // 1) 金属蜂窝第一壁包层环舱（精确贴合 D 形截面，零噪点六边形装甲瓦）
      const uSegs = 128;
      const vSegs = 56;
      const pos = [];
      const norm = [];
      const uv = [];
      const indices = [];

      for (let i = 0; i <= uSegs; i++) {
        const u = (i / uSegs) * TWO_PI;
        const cu = Math.cos(u), su = Math.sin(u);
        for (let j = 0; j <= vSegs; j++) {
          const v = (j / vSegs) * TWO_PI;
          const [dr, dy] = dSectionPoint(v, 1.0);
          const R = MAJOR_R + dr;
          const wx = R * cu;
          const wz = R * su;
          const wy = dy;
          pos.push(wx, wy, wz);
          // 向内法线（指向等离子磁轴）
          const nx = -dr * cu;
          const nz = -dr * su;
          const ny = -dy;
          const nl = Math.hypot(nx, ny, nz) || 1;
          norm.push(nx / nl, ny / nl, nz / nl);
          uv.push(i / uSegs, j / vSegs);
        }
      }
      for (let i = 0; i < uSegs; i++) {
        for (let j = 0; j < vSegs; j++) {
          const a = i * (vSegs + 1) + j;
          const b = (i + 1) * (vSegs + 1) + j;
          const c = (i + 1) * (vSegs + 1) + j + 1;
          const d = i * (vSegs + 1) + j + 1;
          // 面向内部（正确内向绕序）
          indices.push(a, b, d, b, c, d);
        }
      }
      const linerGeo = new THREE.BufferGeometry();
      linerGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      linerGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      linerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      linerGeo.setIndex(indices);

      linerMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uKick: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uBase: { value: makeColor('#060B14') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uKick;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uBase;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;

          // 极锐利解析六边形蜂窝距离函数（真实凹陷坡面微法线 + 热烧蚀钛氧化 + 接缝 AO）
          ${COSMOS_PBR_GLSL}
          float hexDist(vec2 p) {
            p = abs(p);
            float c = dot(p, normalize(vec2(1.0, 1.73205)));
            return max(c, p.x);
          }

          void main() {
            vec2 g = vUv * vec2(120.0, 28.0);
            vec2 r = vec2(1.0, 1.73205);
            vec2 h = r * 0.5;
            vec2 a = mod(g, r) - h;
            vec2 b = mod(g - h, r) - h;
            vec2 gv = length(a) < length(b) ? a : b;
            float hd = hexDist(gv);
            float tile = smoothstep(0.41, 0.47, hd);
            float bevel = smoothstep(0.29, 0.42, hd) * (1.0 - tile);
            float centerPin = 1.0 - smoothstep(0.03, 0.08, length(gv));

            // 计算每块六角铠甲瓦的真实 3D 凹凸坡面微法线与表面拉丝划痕
            vec2 cellId = floor(g);
            float tileHeatVar = pbrH21(cellId);
            float grain = brushedGrain(gv * 2.5 + cellId * 0.37, 14.0, 3.0);
            vec3 N = normalize(vNormalW);
            vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(1e-5, 0.0, 0.0));
            vec3 B = cross(N, T);
            vec2 bevelDir = gv / max(length(gv), 1e-4);
            vec3 Np = normalize(N - (T * bevelDir.x + B * bevelDir.y) * bevel * 0.55 + T * (grain - 0.5) * 0.08);

            // 等离子核心环反射 + 棚拍金属高光
            vec2 torusDir = normalize(vWorldPos.xz + vec2(1e-5, 0.0));
            vec3 corePos = vec3(torusDir.x * 24.0, 0.0, torusDir.y * 24.0);
            vec3 L = corePos - vWorldPos;
            float distC = max(length(L), 0.5);
            L /= distC;
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 R = reflect(-V, Np);
            vec3 ibl = studioIBL(R, 0.22 + tile * 0.45);
            float diff = max(dot(Np, L), 0.0);
            float spec = pow(max(dot(Np, normalize(L + V)), 0.0), 42.0);

            // 沿着大环螺旋扫过的磁约束波
            float spiral = 0.5 + 0.5 * sin(vUv.x * 18.8495 + vUv.y * 6.28318 * 3.0 - uPhase * 5.2);
            float wave = pow(max(spiral, 0.0), 4.0);
            float divertor = 1.0 - smoothstep(-0.92, -0.55, sin(vUv.y * 6.28318));
            // 烧蚀钛蓝-钨灰-微橙氧化色温差异 + 接缝 Cavity AO
            vec3 armorCol = mix(uBase * (0.85 + 0.45 * grain), vec3(0.032, 0.048, 0.072), tileHeatVar * 0.55);
            armorCol = mix(armorCol, vec3(0.09, 0.045, 0.025), divertor * 0.55);
            float ao = 1.0 - tile * 0.82 - centerPin * 0.35;
            vec3 plasmaCol = mix(uCyan, uGold, clamp(divertor * 0.8 + wave * 0.45, 0.0, 1.0));

            vec3 col = armorCol * ao + ibl * 0.16 * ao;
            col += plasmaCol * (diff * 0.22 + spec * 0.65) * ao;
            col += plasmaCol * (bevel * 0.34 + tile * wave * 0.58 * (0.65 + uKick * 0.55));
            col += uGold * divertor * (0.28 + tile * 0.65) * 0.62;
            col += vec3(0.28, 0.36, 0.46) * centerPin * 0.18;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.DoubleSide,
        depthWrite: true,
      });
      group.add(new THREE.Mesh(linerGeo, linerMat));
      tracker.track(linerGeo);
      tracker.track(linerMat);

      // 2) 24 组精致 D 形超导磁体环（TF Coils：带真实厚度与双侧肋边）
      const coilShape = new THREE.Shape();
      const coilHole = new THREE.Path();
      const segs = 48;
      for (let s = 0; s <= segs; s++) {
        const v = (s / segs) * TWO_PI;
        const [ox, oy] = dSectionPoint(v, 1.02);
        const [ix, iy] = dSectionPoint(v, 0.855);
        if (s === 0) {
          coilShape.moveTo(ox, oy);
          coilHole.moveTo(ix, iy);
        } else {
          coilShape.lineTo(ox, oy);
          coilHole.lineTo(ix, iy);
        }
      }
      coilShape.holes.push(coilHole);

      const coilGeo = new THREE.ExtrudeGeometry(coilShape, {
        depth: 0.78,
        bevelEnabled: true,
        bevelThickness: 0.09,
        bevelSize: 0.08,
        bevelSegments: 2,
      });
      coilGeo.translate(0, 0, -0.39);

      coilMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uKick: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uMetal: { value: makeColor('#162231') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            mat3 nMat = mat3(modelMatrix) * mat3(instanceMatrix);
            vNormalW = normalize(nMat * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uKick;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uMetal;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            // 精密 D 形超导磁体：螺栓法兰接缝 + 铜金绕组线圈纹 + 拉丝钢各向异性高光
            vec2 td = normalize(vWorldPos.xz + vec2(1e-5, 0.0));
            vec3 corePos = vec3(td.x * 24.0, 0.0, td.y * 24.0);
            vec3 L = normalize(corePos - vWorldPos);
            float ang = atan(vWorldPos.y, length(vWorldPos.xz) - 24.0);
            float brush = brushedGrain(vec2(ang * 8.0, vWorldPos.y * 2.2), 2.5, 28.0);
            float coilWind = 0.5 + 0.5 * sin(ang * 88.0);
            float flange = 1.0 - smoothstep(0.0, 0.08, abs(fract(ang * 3.8197) - 0.5));
            float bolt = 1.0 - smoothstep(0.05, 0.14, abs(fract(ang * 15.278) - 0.5));
            vec3 Np = normalize(N + vec3(0.0, 1.0, 0.0) * (coilWind - 0.5) * 0.14);

            vec3 R = reflect(-V, Np);
            vec3 ibl = studioIBL(R, 0.26 + (1.0 - brush) * 0.18);
            float diff = max(dot(Np, L), 0.0);
            float spec = pow(max(dot(Np, normalize(L + V)), 0.0), 54.0);
            float fresnel = pow(max(1.0 - max(dot(Np, V), 0.0), 0.0), 3.0);
            float ringAng = atan(vWorldPos.z, vWorldPos.x);
            float pulse = pow(max(0.5 + 0.5 * sin(ringAng * 2.0 - uPhase * 4.2), 0.0), 6.0);

            vec3 metalBase = mix(uMetal * (0.72 + 0.55 * brush), vec3(0.32, 0.19, 0.08), smoothstep(0.55, 0.95, coilWind) * 0.35);
            vec3 col = metalBase * (0.28 + diff * 1.15) * (1.0 - flange * 0.65) + ibl * 0.24;
            col += mix(uCyan, uGold, pulse * 0.65) * (spec * 1.65 + fresnel * 0.92 * (0.6 + uKick * 0.4));
            col += vec3(0.45, 0.56, 0.72) * bolt * flange * 0.42;
            col += uGold * smoothstep(0.65, 0.95, fresnel) * (1.0 - smoothstep(-5.0, -3.0, vWorldPos.y)) * 0.8;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });

      const coilCount = 24;
      const coils = new THREE.InstancedMesh(coilGeo, coilMat, coilCount);
      for (let i = 0; i < coilCount; i++) {
        const u = (i / coilCount) * TWO_PI;
        dummy.position.set(Math.cos(u) * MAJOR_R, 0, Math.sin(u) * MAJOR_R);
        // 使 D 形状的 X 轴指向径向向外，Z 轴沿环切线
        dummy.rotation.set(0, -u, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        coils.setMatrixAt(i, dummy.matrix);
      }
      coils.instanceMatrix.needsUpdate = true;
      group.add(coils);
      tracker.track(coilGeo);
      tracker.track(coilMat);

      // 3) 底部偏滤器双导轨亮槽
      const divGeo = new THREE.TorusGeometry(MAJOR_R, 0.14, 10, 128);
      divGeo.rotateX(Math.PI / 2);
      divMatHelper();
      function divMatHelper() {
        divertorMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#FF9F1C').multiplyScalar(1.9),
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
      }
      const divL = new THREE.Mesh(divGeo, divertorMat);
      divL.position.y = -4.65;
      divL.scale.set(1.06, 1, 1.06);
      const divR = new THREE.Mesh(divGeo, divertorMat);
      divR.position.y = -4.65;
      divR.scale.set(0.93, 1, 0.93);
      group.add(divL, divR);
      tracker.track(divGeo);
      tracker.track(divertorMat);

      // 4) 中央狂暴磁流体等离子核心环（MHD Plasma Core — 收束锐化露出六边形蜂窝内壁！）
      const plasmaGeo = new THREE.TorusGeometry(MAJOR_R, 0.80, 40, 160);
      plasmaGeo.rotateX(Math.PI / 2);
      plasmaMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uKick: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uWhite: { value: makeColor('#F8FDFF') },
        },
        vertexShader: /* glsl */ `
          uniform float uPhase;
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            // q=3 扭曲 MHD 模呼吸起伏
            float twist = sin(uv.x * 18.8495 + uv.y * 12.566 - uPhase * 6.0) * 0.16;
            vec3 p = position + normal * twist;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vViewPos = -mv.xyz;
            vNormalV = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uKick;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uWhite;
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float ndv = abs(dot(normalize(vNormalV), normalize(vViewPos)));
            float core = pow(max(ndv, 0.0), 1.45);
            float hel1 = 0.5 + 0.5 * sin(vUv.x * 37.699 + vUv.y * 18.8495 - uPhase * 9.5);
            float hel2 = 0.5 + 0.5 * sin(vUv.x * 25.132 - vUv.y * 12.566 - uPhase * 6.8);
            float filament = pow(max(hel1 * 0.65 + hel2 * 0.35, 0.0), 2.8);
            vec3 col = mix(uCyan, uGold, smoothstep(0.32, 0.82, filament));
            col = mix(col, uWhite, core * 0.56);
            // 压低右侧泛白青雾 ~42%，让蜂窝装甲瓦片与螺旋磁力丝带清晰锐利！
            float gain = (0.92 + filament * 1.05 + uKick * 0.42) * (0.34 + core * 0.64);
            gl_FragColor = vec4(col * gain, clamp(0.16 + core * 0.54, 0.0, 0.82));
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      group.add(new THREE.Mesh(plasmaGeo, plasmaMat));
      tracker.track(plasmaGeo);
      tracker.track(plasmaMat);

      // 5) 6 股围绕磁轴 q=3 螺旋缠绕的发光磁力线丝带
      strandMats = [];
      const strandCount = 6;
      for (let s = 0; s < strandCount; s++) {
        const pts = [];
        const steps = 192;
        const basePhi = (s / strandCount) * TWO_PI;
        const radMinor = s % 2 === 0 ? 1.85 : 2.35;
        const q = s % 2 === 0 ? 3 : 4;
        for (let k = 0; k < steps; k++) {
          const u = (k / steps) * TWO_PI;
          const phi = basePhi + u * q;
          const r = MAJOR_R + Math.cos(phi) * radMinor;
          const y = Math.sin(phi) * radMinor * 1.18;
          pts.push(new THREE.Vector3(Math.cos(u) * r, y, Math.sin(u) * r));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true);
        const sGeo = new THREE.TubeGeometry(curve, 220, s % 2 === 0 ? 0.09 : 0.055, 6, true);
        const sMat = new THREE.ShaderMaterial({
          uniforms: {
            uPhase: { value: 0 },
            uColor: { value: makeColor(s % 2 === 0 ? BALMER_HEX.beta : BALMER_HEX.gold) },
            uOffset: { value: s * 0.8 },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uPhase;
            uniform vec3 uColor;
            uniform float uOffset;
            varying vec2 vUv;
            void main() {
              float dash = 0.55 + 0.45 * sin(vUv.x * 62.8318 - uPhase * 12.0 + uOffset);
              float boost = pow(max(dash, 0.0), 2.0) * 2.6 + 0.65;
              gl_FragColor = vec4(uColor * boost, 0.92);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        group.add(new THREE.Mesh(sGeo, sMat));
        strandMats.push(sMat);
        tracker.track(sGeo);
        tracker.track(sMat);
      }

      // 6) 360 颗绕环高速疾驰的高能氘-氚离子微流
      const spGeo = new THREE.BoxGeometry(0.05, 0.05, 1.55);
      sparkMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#DDFBFF').multiplyScalar(2.4),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const rng = createSeededRandom(17202);
      sparkData = [];
      for (let i = 0; i < 360; i++) {
        sparkData.push({
          u0: rng() * TWO_PI,
          phi0: rng() * TWO_PI,
          rad: 1.5 + rng() * 2.2,
          spd: 0.35 + rng() * 0.45,
          sc: 0.5 + rng() * 1.1,
        });
      }
      sparkMesh = new THREE.InstancedMesh(spGeo, sparkMat, sparkData.length);
      group.add(sparkMesh);
      tracker.track(spGeo);
      tracker.track(sparkMat);

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { phase, kick, localNorm } = extractTiming(state);

      linerMat.uniforms.uPhase.value = phase;
      linerMat.uniforms.uKick.value = kick;
      coilMat.uniforms.uPhase.value = phase;
      coilMat.uniforms.uKick.value = kick;
      plasmaMat.uniforms.uPhase.value = phase;
      plasmaMat.uniforms.uKick.value = kick;
      for (let i = 0; i < strandMats.length; i++) {
        strandMats[i].uniforms.uPhase.value = phase;
      }

      // 更新 360 颗绕环高能粒子
      for (let i = 0; i < sparkData.length; i++) {
        const d = sparkData[i];
        const u = d.u0 + phase * d.spd;
        const phi = d.phi0 + u * 3.0;
        const r = MAJOR_R + Math.cos(phi) * d.rad;
        const y = Math.sin(phi) * d.rad * 1.12;
        dummy.position.set(Math.cos(u) * r, y, Math.sin(u) * r);
        const lookU = u + 0.08;
        const r2 = MAJOR_R + Math.cos(phi + 0.24) * d.rad;
        const y2 = Math.sin(phi + 0.24) * d.rad * 1.12;
        dummy.lookAt(Math.cos(lookU) * r2, y2, Math.sin(lookU) * r2);
        dummy.scale.set(1, 1, d.sc);
        dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, dummy.matrix);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;

      // 第一人称沿圆环内壁偏外下高速疾飞（纯单调相位推进！）
      const camU = phase * 0.24 + 0.35;
      const lookU = camU + 0.42;
      const radialOff = lerp(2.85, 2.45, Math.sin(phase * 0.3) * 0.5 + 0.5);
      const camY = lerp(-1.35, 0.75, smoothstep(0, 1, localNorm));
      const pos = [
        Math.cos(camU) * (MAJOR_R + radialOff),
        camY,
        Math.sin(camU) * (MAJOR_R + radialOff),
      ];
      const target = [
        Math.cos(lookU) * (MAJOR_R - 0.15),
        Math.sin(phase * 0.5) * 0.35,
        Math.sin(lookU) * (MAJOR_R - 0.15),
      ];

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos,
          target,
          fov: lerp(64, 72, localNorm),
          roll: 12.0 + Math.sin(phase * 0.45) * 6.0,
        },
        postHint: {
          bloomStrength: 0.48,
          bloomThreshold: 1.08,
          anamorphicStrength: 0.56,
          anamorphicColor: BALMER_HEX.beta,
          exposure: 1.15,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 3: reasoning_tree (S18 · V2-3 Deep XHigh reasoning, illuminating)
// ---------------------------------------------------------------------------

function createReasoningTreeWorld() {
  let group = null;
  let tracker = null;
  let nodeMat = null;
  let mainLineMat = null;
  let pruneLineMat = null;
  let glassMat = null;
  let starObj = null;
  let railMat = null;
  let beamHead = null;
  let mainNodes = [];

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_reasoning_tree';

      const backdrop = createVoidBackdrop(150, '#020408', 1.0, tracker);
      group.add(backdrop.mesh);

      starObj = createCleanStarfield(720, 48, 125, 1803, tracker, 0.78);
      group.add(starObj.points);

      // 确定性构建沿 -Z 纵深无限延展的 5 层立体推理思维树
      const rng = createSeededRandom(18303);
      const nodes = [];
      const mainSegs = [];
      const mainSegOrder = [];
      const pruneSegs = [];
      const pruneSegOrder = [];

      const addNode = (x, y, z, depth, isMain, order, size) => {
        const idx = nodes.length;
        nodes.push({ x, y, z, depth, isMain, order, size });
        return idx;
      };

      // 主推理骨架脊柱（8 段，沿 -Z 从 z = +8 直插 z = -76）
      let prevIdx = addNode(0, 0, 8.0, 0, true, 0.0, 1.35);
      mainNodes.push(new THREE.Vector3(0, 0, 8.0));

      const spineSteps = 10;
      for (let i = 1; i <= spineSteps; i++) {
        const norm = i / spineSteps;
        const nx = Math.sin(i * 0.92) * 2.4;
        const ny = Math.cos(i * 0.74) * 1.45 + 0.35;
        const nz = lerp(8.0, -76.0, norm);
        const curIdx = addNode(nx, ny, nz, i, true, norm, i === spineSteps ? 1.8 : 1.05);
        mainNodes.push(new THREE.Vector3(nx, ny, nz));

        const pA = nodes[prevIdx];
        const pB = nodes[curIdx];
        mainSegs.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
        mainSegOrder.push((i - 1) / spineSteps, norm);

        // 从每个主干节点向左右两侧递归衍生高密度思维分枝（含验证亮支与剪枝冷蓝暗支）
        const branchRecursive = (parentIdx, depth, maxDepth, baseOrder, dirSignX) => {
          if (depth > maxDepth || nodes.length > 1320) return;
          const parent = nodes[parentIdx];
          const kids = depth === 1 ? 3 : 2;
          for (let k = 0; k < kids; k++) {
            const side = k % 2 === 0 ? dirSignX : -dirSignX;
            const spreadX = side * (1.5 + depth * 1.1) * (0.65 + rng() * 0.72);
            const spreadY = (rng() - 0.5) * (2.5 + depth * 1.25);
            const stepZ = -(2.8 + rng() * 3.4);
            const cx = clamp(parent.x + spreadX, -18.5, 18.5);
            const cy = clamp(parent.y + spreadY, -10.5, 11.5);
            const cz = parent.z + stepZ;
            const childOrder = clamp(baseOrder + depth * 0.048 + rng() * 0.025, 0, 1);
            const isVerified = k === 0 && depth <= 2 && i % 2 === 0;
            const cIdx = addNode(cx, cy, cz, depth + 2, isVerified, childOrder, isVerified ? 0.68 : 0.34 + rng() * 0.18);
            if (isVerified) {
              mainSegs.push(parent.x, parent.y, parent.z, cx, cy, cz);
              mainSegOrder.push(baseOrder, childOrder);
            } else {
              pruneSegs.push(parent.x, parent.y, parent.z, cx, cy, cz);
              pruneSegOrder.push(baseOrder, childOrder);
            }
            if (depth < maxDepth) {
              branchRecursive(cIdx, depth + 1, maxDepth, childOrder, side);
            }
          }
        };

        branchRecursive(curIdx, 1, 4, norm, 1);
        branchRecursive(curIdx, 1, 3, norm, -1);
        prevIdx = curIdx;
      }

      // 补充外廊两侧纵深悬浮逻辑晶格节点（确保总数 ≥ 1,200 个，无限森林空间感！）
      while (nodes.length < 1320) {
        const side = rng() > 0.5 ? 1 : -1;
        const fx = side * (7.5 + rng() * 14.5);
        const fy = (rng() - 0.5) * 18.0;
        const fz = 6.0 - rng() * 88.0;
        const ord = clamp((6.0 - fz) / 88.0, 0, 1);
        addNode(fx, fy, fz, 5, false, ord, 0.24 + rng() * 0.16);
      }

      // 1) 数千级 InstancedMesh 晶格节点（切角八面体）
      const nodeGeo = new THREE.OctahedronGeometry(0.24, 0);
      const nCount = nodes.length;
      const meta = new Float32Array(nCount * 4);
      const dummy = new THREE.Object3D();

      nodeMat = new THREE.ShaderMaterial({
        uniforms: {
          uLightProgress: { value: 0.5 },
          uPhase: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uIndigo: { value: makeColor('#1F3F8F') },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uWhite: { value: makeColor('#F6FDFF') },
        },
        vertexShader: /* glsl */ `
          attribute vec4 aMeta; // (isMain, order, depthNorm, size)
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec4 vMeta;
          void main() {
            vMeta = aMeta;
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uLightProgress;
          uniform float uPhase;
          uniform vec3 uCyan;
          uniform vec3 uIndigo;
          uniform vec3 uGold;
          uniform vec3 uWhite;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec4 vMeta;
          void main() {
            float isMain = vMeta.x;
            float order = vMeta.y;
            float ignited = 1.0 - smoothstep(order - 0.03, order + 0.04, uLightProgress);
            float head = exp(-abs(order - uLightProgress) * 18.0);
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float ndv = abs(dot(N, V));
            float facetSpec = pow(max(dot(reflect(-V, N), normalize(vec3(-0.4, 0.8, 0.5))), 0.0), 28.0);
            float rim = pow(max(1.0 - ndv, 0.0), 2.0);
            float pulse = 0.85 + 0.15 * sin(uPhase * 2.4 - order * 10.0);

            vec3 col;
            if (isMain > 0.5) {
              col = mix(uIndigo * 0.35, mix(uCyan, uWhite, 0.58) * 2.45, ignited);
              col += uGold * (head * 2.6 + facetSpec * ignited * 0.9);
              col += uWhite * rim * ignited * 1.4;
            } else {
              col = mix(uIndigo * 0.22, uCyan * 0.68, ignited * 0.65) + uCyan * (head * 0.6 + facetSpec * 0.42);
              col += uIndigo * rim * 0.45;
            }
            gl_FragColor = vec4(col * pulse, 1.0);
          }
        `,
        depthWrite: true,
      });

      const nodeMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, nCount);
      for (let i = 0; i < nCount; i++) {
        const n = nodes[i];
        dummy.position.set(n.x, n.y, n.z);
        dummy.rotation.set(i * 0.31, i * 0.47, 0);
        dummy.scale.setScalar(n.size);
        dummy.updateMatrix();
        nodeMesh.setMatrixAt(i, dummy.matrix);
        meta[i * 4] = n.isMain ? 1.0 : 0.0;
        meta[i * 4 + 1] = n.order;
        meta[i * 4 + 2] = clamp(n.depth / 8, 0, 1);
        meta[i * 4 + 3] = n.size;
      }
      nodeGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
      nodeMesh.instanceMatrix.needsUpdate = true;
      group.add(nodeMesh);
      tracker.track(nodeGeo);
      tracker.track(nodeMat);

      // 2) 主推理突触连线（高能冰青+炽白前锋脉冲）
      const mGeo = new THREE.BufferGeometry();
      mGeo.setAttribute('position', new THREE.Float32BufferAttribute(mainSegs, 3));
      mGeo.setAttribute('aOrder', new THREE.Float32BufferAttribute(mainSegOrder, 1));
      mainLineMat = new THREE.ShaderMaterial({
        uniforms: {
          uLightProgress: { value: 0.5 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uWhite: { value: makeColor('#FFFFFF') },
          uGold: { value: makeColor(BALMER_HEX.gold) },
        },
        vertexShader: /* glsl */ `
          attribute float aOrder;
          varying float vOrder;
          void main() {
            vOrder = aOrder;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uLightProgress;
          uniform vec3 uCyan;
          uniform vec3 uWhite;
          uniform vec3 uGold;
          varying float vOrder;
          void main() {
            float on = smoothstep(vOrder + 0.03, vOrder - 0.02, uLightProgress);
            float head = exp(-abs(vOrder - uLightProgress) * 20.0);
            vec3 col = mix(vec3(0.06, 0.14, 0.30), uCyan * 1.95, on) + mix(uGold, uWhite, 0.65) * head * 3.0;
            gl_FragColor = vec4(col, 0.35 + on * 0.65);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      group.add(new THREE.LineSegments(mGeo, mainLineMat));
      tracker.track(mGeo);
      tracker.track(mainLineMat);

      // 3) 剪枝/暗枝突触连线
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pruneSegs, 3));
      pGeo.setAttribute('aOrder', new THREE.Float32BufferAttribute(pruneSegOrder, 1));
      pruneLineMat = new THREE.ShaderMaterial({
        uniforms: {
          uLightProgress: { value: 0.5 },
          uIndigo: { value: makeColor('#22498C') },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
        },
        vertexShader: /* glsl */ `
          attribute float aOrder;
          varying float vOrder;
          void main() {
            vOrder = aOrder;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uLightProgress;
          uniform vec3 uIndigo;
          uniform vec3 uCyan;
          varying float vOrder;
          void main() {
            float on = smoothstep(vOrder + 0.04, vOrder - 0.03, uLightProgress);
            float head = exp(-abs(vOrder - uLightProgress) * 14.0);
            vec3 col = mix(uIndigo * 0.25, uCyan * 0.52, on) + uCyan * head * 0.45;
            gl_FragColor = vec4(col, 0.16 + on * 0.30);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      group.add(new THREE.LineSegments(pGeo, pruneLineMat));
      tracker.track(pGeo);
      tracker.track(pruneLineMat);

      // 4) 两侧多层透明折射光学玻璃回廊板（22 块）
      const glassGeo = new THREE.BoxGeometry(0.14, 18.0, 5.2);
      glassMat = new THREE.ShaderMaterial({
        uniforms: {
          uLightProgress: { value: 0.5 },
          uPhase: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uLightProgress;
          uniform float uPhase;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float fresnel = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.8);
            vec2 bd = min(vUv, 1.0 - vUv);
            float border = 1.0 - smoothstep(0.0, 0.04, min(bd.x, bd.y));
            float tick = step(0.95, fract(vUv.y * 16.0)) * (1.0 - smoothstep(0.0, 0.12, bd.x));
            // 内部精密激光微刻逻辑走线与铝钛角码夹具高光
            float traceX = (1.0 - smoothstep(0.0, 0.015, abs(fract(vUv.x * 9.0) - 0.5))) * step(0.28, fract(vUv.y * 5.0));
            float traceY = (1.0 - smoothstep(0.0, 0.012, abs(fract(vUv.y * 14.0) - 0.5))) * step(0.62, fract(vUv.x * 6.0));
            float clampCorner = (1.0 - smoothstep(0.04, 0.09, bd.x)) * (1.0 - smoothstep(0.04, 0.08, bd.y));
            float zNorm = clamp((8.0 - vWorldPos.z) / 84.0, 0.0, 1.0);
            float hit = exp(-abs(zNorm - uLightProgress) * 9.0);
            vec3 col = uCyan * (fresnel * 0.52 + border * 1.18 + tick * 0.9 + (traceX + traceY) * 0.24);
            col += vec3(0.65, 0.78, 0.92) * clampCorner * 1.15;
            col += mix(uCyan, uGold, 0.45) * hit * (border * 2.2 + 0.25 + traceX * 0.45);
            float alpha = clamp(0.04 + fresnel * 0.16 + border * 0.46 + hit * 0.16 + clampCorner * 0.45, 0.0, 0.88);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const paneCount = 22;
      for (let i = 0; i < paneCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const row = Math.floor(i / 2);
        const z = 4.0 - row * 7.6;
        const x = side * (9.2 + (row % 2) * 2.8);
        const m = new THREE.Mesh(glassGeo, glassMat);
        m.position.set(x, (row % 2 === 0 ? 0.6 : -0.8), z);
        m.rotation.y = side * (0.22 + (row % 3) * 0.05);
        group.add(m);
      }
      tracker.track(glassGeo);
      tracker.track(glassMat);

      // 5) 回廊底部与顶部光轨标线
      const railPts = [];
      for (const sx of [-8.8, 8.8, -14.2, 14.2]) {
        railPts.push(sx, -8.5, 10, sx, -8.5, -84);
        railPts.push(sx, 9.5, 10, sx, 9.5, -84);
      }
      for (let z = 6; z >= -80; z -= 6) {
        railPts.push(-14.2, -8.5, z, 14.2, -8.5, z);
      }
      const railGeo = new THREE.BufferGeometry();
      railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPts, 3));
      railMat = new THREE.LineBasicMaterial({
        color: '#1A5278',
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      group.add(new THREE.LineSegments(railGeo, railMat));
      tracker.track(railGeo);
      tracker.track(railMat);

      // 6) 高速沿主枝推进的炽白光锋核心球（Reasoning Cursor）
      const bhGeo = new THREE.SphereGeometry(0.45, 20, 16);
      const bhMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF8E4').multiplyScalar(4.2),
      });
      beamHead = new THREE.Mesh(bhGeo, bhMat);
      group.add(beamHead);
      tracker.track(bhGeo);
      tracker.track(bhMat);

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { localNorm, phase, kick } = extractTiming(state);

      // 一束主光脉冲从 z=+8 沿主枝一路高速点燃至 z=-76
      const lightProg = clamp(0.10 + localNorm * 0.92, 0, 1.04);
      nodeMat.uniforms.uLightProgress.value = lightProg;
      nodeMat.uniforms.uPhase.value = phase;
      mainLineMat.uniforms.uLightProgress.value = lightProg;
      pruneLineMat.uniforms.uLightProgress.value = lightProg;
      glassMat.uniforms.uLightProgress.value = lightProg;
      glassMat.uniforms.uPhase.value = phase;
      starObj.material.uniforms.uPhase.value = phase;

      // 沿主干样条线性插值定位高亮推理光锋
      const fIdx = clamp(lightProg, 0, 1) * (mainNodes.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(i0 + 1, mainNodes.length - 1);
      const k = fIdx - i0;
      beamHead.position.lerpVectors(mainNodes[i0], mainNodes[i1], k);
      beamHead.scale.setScalar(1.0 + kick * 0.45);

      const camZ = lerp(16.5, -42.0, smootherstep(0, 1, localNorm));
      const camX = Math.sin(phase * 0.25) * 3.8 + lerp(-2.8, 2.4, localNorm);
      const camY = lerp(2.2, -0.8, localNorm) + Math.cos(phase * 0.22) * 0.9;
      const tgtZ = camZ - 26.0;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [camX, camY, camZ],
          target: [beamHead.position.x * 0.45, beamHead.position.y * 0.35, Math.min(tgtZ, beamHead.position.z)],
          fov: lerp(46, 56, localNorm),
          roll: lerp(-4.5, 4.0, localNorm),
        },
        postHint: {
          bloomStrength: 0.46,
          bloomThreshold: 1.12,
          anamorphicStrength: 0.50,
          anamorphicColor: BALMER_HEX.beta,
          exposure: 1.14,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 4: spectrograph_hall (S19 · V2-4 I watch my Balmer lines igniting)
// ---------------------------------------------------------------------------

function createSpectrographHallWorld() {
  let group = null;
  let tracker = null;
  let floorMat = null;
  let pipes = [];
  let starObj = null;

  const PIPE_SPECS = [
    { id: 'H-delta', x: -12.6, hex: BALMER_HEX.delta, tIgnite: 49.74 },
    { id: 'H-gamma', x: -4.2, hex: BALMER_HEX.gamma, tIgnite: 50.52 },
    { id: 'H-beta', x: 4.2, hex: BALMER_HEX.beta, tIgnite: 51.32 },
    { id: 'H-alpha', x: 12.6, hex: BALMER_HEX.alpha, tIgnite: 52.14 },
  ];

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_spectrograph_hall';

      const backdrop = createVoidBackdrop(148, '#020408', 1.0, tracker);
      group.add(backdrop.mesh);

      starObj = createCleanStarfield(650, 48, 125, 1904, tracker, 0.75);
      group.add(starObj.points);

      // 1) 巨型平行蚀刻光学衍射光栅圣殿地板（距离解析微槽 + 四色反射光带，零扩展依赖！）
      const floorGeo = new THREE.PlaneGeometry(110, 120);
      floorMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uIgnite: { value: new THREE.Vector4(0, 0, 0, 0) },
          uCol0: { value: makeColor(BALMER_HEX.delta) },
          uCol1: { value: makeColor(BALMER_HEX.gamma) },
          uCol2: { value: makeColor(BALMER_HEX.beta) },
          uCol3: { value: makeColor(BALMER_HEX.alpha) },
          uBase: { value: makeColor('#02040A') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform vec4 uIgnite;
          uniform vec3 uCol0;
          uniform vec3 uCol1;
          uniform vec3 uCol2;
          uniform vec3 uCol3;
          uniform vec3 uBase;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}

          vec3 pipeFloorContrib(vec2 p, float px, vec3 pCol, float ig, float grating, float ph, float seed) {
            float dx = abs(p.x - px);
            float dz = p.y - (-10.0);
            float strip = exp(-dx * 0.48) * smoothstep(-2.0, 2.0, dz) * exp(-max(dz, 0.0) * 0.055);
            float sideOrder = exp(-abs(dx - 3.0) * 1.15) * grating * exp(-max(dz, 0.0) * 0.08) * 0.52;
            float ring = exp(-abs(length(vec2(dx, dz)) - (1.8 + mod(ph * 6.0 + seed, 16.0))) * 1.2) * exp(-length(vec2(dx, dz)) * 0.08);
            return pCol * (strip * 1.35 + sideOrder + ring * 0.75) * ig;
          }

          void main() {
            vec2 p = vWorldPos.xz;
            // 真实锯齿斜坡 Blazed 衍射微光栅 + 各向异性金属拉丝高光（兼容 GLSL ES 1.0/3.0）
            float distCam = length(cameraPosition - vWorldPos);
            float wX = clamp(distCam * 0.0042, 0.025, 0.19);
            float gPhase = fract(p.x * 2.2 - 0.5);
            float gx = abs(gPhase - 0.5);
            float grating = 1.0 - smoothstep(0.0, wX, gx);
            float blazeSlope = (gPhase - 0.5) * 0.36;
            float metalBrush = brushedGrain(p, 1.2, 22.0);
            vec3 Np = normalize(vec3(blazeSlope + (metalBrush - 0.5) * 0.04, 1.0, 0.0));
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 ibl = studioIBL(reflect(-V, Np), 0.22 + (1.0 - grating) * 0.18);

            float wZ = clamp(distCam * 0.0008, 0.008, 0.06);
            float gz = abs(fract(p.y * 0.25 - 0.5) - 0.5);
            float crossLine = 1.0 - smoothstep(0.0, wZ, gz);

            float fade = exp(-length(p * vec2(0.024, 0.022)));
            vec3 col = uBase + ibl * 0.095 * fade;
            col += vec3(0.032, 0.056, 0.086) * grating * fade * (0.72 + 0.35 * metalBrush);
            col += vec3(0.03, 0.05, 0.08) * crossLine * fade * 0.5;

            // 四座琴管在衍射光栅上投射出锐利长条反射色带与色散副峰（显式展开，零动态数组下标！）
            col += pipeFloorContrib(p, -12.6, uCol0, uIgnite.x, grating, uPhase, 0.0);
            col += pipeFloorContrib(p,  -4.2, uCol1, uIgnite.y, grating, uPhase, 1.0);
            col += pipeFloorContrib(p,   4.2, uCol2, uIgnite.z, grating, uPhase, 2.0);
            col += pipeFloorContrib(p,  12.6, uCol3, uIgnite.w, grating, uPhase, 3.0);
            // 光栅横向干涉微光
            float specLine = exp(-abs(p.y + 10.0) * 0.65);
            float avgIg = dot(uIgnite, vec4(0.25));
            col += vec3(0.45, 0.72, 1.0) * specLine * grating * 0.25 * avgIg;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      group.add(floor);
      tracker.track(floorGeo);
      tracker.track(floorMat);

      // 2) 圣殿宏伟拱形暗钛桁架廊柱（增强百米尺度震撼压迫感）
      const archPts = [];
      for (let k = 0; k < 6; k++) {
        const z = -22 + k * 8.5;
        const rx = 25.0, ry = 36.0;
        const seg = 28;
        for (let s = 0; s < seg; s++) {
          const a0 = (s / seg) * Math.PI;
          const a1 = ((s + 1) / seg) * Math.PI;
          archPts.push(
            Math.cos(a0) * rx, Math.sin(a0) * ry, z,
            Math.cos(a1) * rx, Math.sin(a1) * ry, z
          );
        }
      }
      const archGeo = new THREE.BufferGeometry();
      archGeo.setAttribute('position', new THREE.Float32BufferAttribute(archPts, 3));
      const archMat = new THREE.LineBasicMaterial({
        color: '#22364F',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      group.add(new THREE.LineSegments(archGeo, archMat));
      tracker.track(archGeo);
      tracker.track(archMat);

      // 3) 4 座百米级垂直光子琴管（H-δ / H-γ / H-β / H-α）
      pipes = [];
      const pipeGeo = new THREE.CylinderGeometry(1.12, 1.12, 46.0, 28, 1, true);
      pipeGeo.translate(0, 23.0, 0);
      const coreGeo = new THREE.CylinderGeometry(0.32, 0.32, 52.0, 18, 1, false);
      coreGeo.translate(0, 26.0, 0);
      const plinthGeo = new THREE.CylinderGeometry(2.35, 2.85, 1.35, 24);
      plinthGeo.translate(0, 0.675, 0);
      const collarGeo = new THREE.TorusGeometry(1.38, 0.14, 12, 32);
      collarGeo.rotateX(Math.PI / 2);
      const waveRingGeo = new THREE.TorusGeometry(2.4, 0.08, 8, 48);
      waveRingGeo.rotateX(Math.PI / 2);
      // 阳极氧化钛基座 + 拉丝黄铜法兰箍环（独立 studioIBL + 环周螺栓凹凸，绝不发黑！）
      const makeFlangeMat = (hexBase, hexRim, rough) => new THREE.ShaderMaterial({
        uniforms: {
          uBase: { value: makeColor(hexBase) },
          uRim: { value: makeColor(hexRim) },
          uRough: { value: rough },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocal;
          void main() {
            vLocal = position;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uBase;
          uniform vec3 uRim;
          uniform float uRough;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocal;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float ang = atan(vLocal.z, vLocal.x);
            float brush = brushedGrain(vec2(ang * 12.0, vLocal.y * 8.0), 3.0, 28.0);
            float bolt = 1.0 - smoothstep(0.05, 0.14, abs(fract(ang * 2.5464) - 0.5));
            vec3 ibl = studioIBL(reflect(-V, N), uRough + (1.0 - brush) * 0.12);
            float fresnel = pow(max(1.0 - max(dot(N, V), 0.0), 0.0), 3.0);
            vec3 col = uBase * (0.35 + 0.55 * brush) + ibl * 0.55 + uRim * (fresnel * 0.45 + bolt * 0.18);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      const plinthMat = makeFlangeMat('#101B29', '#7CC7E8', 0.30);
      const collarMat = makeFlangeMat('#8A6A3B', '#FFE099', 0.22);

      tracker.track(pipeGeo);
      tracker.track(coreGeo);
      tracker.track(plinthGeo);
      tracker.track(collarGeo);
      tracker.track(waveRingGeo);
      tracker.track(plinthMat);
      tracker.track(collarMat);

      for (let i = 0; i < PIPE_SPECS.length; i++) {
        const spec = PIPE_SPECS[i];
        const pg = new THREE.Group();
        pg.position.set(spec.x, 0, -10.0);

        // 底座 + 金属箍环
        pg.add(new THREE.Mesh(plinthGeo, plinthMat));
        for (const cy of [1.4, 8.5, 16.0, 24.0, 32.0]) {
          const c = new THREE.Mesh(collarGeo, collarMat);
          c.position.y = cy;
          pg.add(c);
        }

        // 外层玻璃柱管（菲涅耳高光 + 内部纵纹）
        const glassMat = new THREE.ShaderMaterial({
          uniforms: {
            uIgnite: { value: 0 },
            uPhase: { value: 0 },
            uColor: { value: makeColor(spec.hex) },
            uWhite: { value: makeColor('#F8FCFF') },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewPos;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vViewPos = -mv.xyz;
              vNormalV = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uIgnite;
            uniform float uPhase;
            uniform vec3 uColor;
            uniform vec3 uWhite;
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewPos;
            void main() {
              float ndv = abs(dot(normalize(vNormalV), normalize(vViewPos)));
              float fresnel = pow(max(1.0 - ndv, 0.0), 2.2);
              float core = pow(max(ndv, 0.0), 1.6);
              float flow = 0.72 + 0.28 * sin(vUv.y * 28.0 - uPhase * 11.0);
              // 外层玻璃柱管螺旋细电弧丝纹理
              float arcA = 1.0 - smoothstep(0.0, 0.055, abs(fract(vUv.x * 2.0 + vUv.y * 5.5 - uPhase * 1.6) - 0.5));
              float arcB = 1.0 - smoothstep(0.0, 0.04, abs(fract(vUv.x * 3.0 - vUv.y * 7.2 + uPhase * 2.1) - 0.5));
              vec3 offCol = vec3(0.03, 0.05, 0.09) * (0.4 + fresnel);
              vec3 onCol = mix(uColor, uWhite, core * 0.45) * (0.85 + fresnel * 1.65 + core * 1.25) * flow * 1.55;
              onCol += mix(uColor, uWhite, 0.8) * (arcA + arcB * 0.7) * uIgnite * 1.45;
              vec3 col = mix(offCol, onCol, uIgnite);
              gl_FragColor = vec4(col, clamp(0.18 + uIgnite * 0.65 + fresnel * 0.22, 0.0, 0.94));
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        pg.add(new THREE.Mesh(pipeGeo, glassMat));
        tracker.track(glassMat);

        // 内芯极致炽白核柱
        const coreMat = new THREE.ShaderMaterial({
          uniforms: {
            uIgnite: { value: 0 },
            uColor: { value: makeColor(spec.hex) },
            uWhite: { value: makeColor('#FFFFFF') },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uIgnite;
            uniform vec3 uColor;
            uniform vec3 uWhite;
            varying vec2 vUv;
            void main() {
              vec3 col = mix(uColor * 0.14, mix(uColor, uWhite, 0.72) * 4.4, uIgnite);
              gl_FragColor = vec4(col, 0.12 + uIgnite * 0.88);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        pg.add(new THREE.Mesh(coreGeo, coreMat));
        tracker.track(coreMat);

        // 点燃冲击光环
        const ringMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(spec.hex).multiplyScalar(2.6),
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(waveRingGeo, ringMat);
        ringMesh.position.y = 1.5;
        pg.add(ringMesh);
        tracker.track(ringMat);

        group.add(pg);
        pipes.push({ spec, group: pg, glassMat, coreMat, ringMesh, ringMat });
      }

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { t, localNorm, phase, kick } = extractTiming(state);

      const igVec = [0, 0, 0, 0];
      for (let i = 0; i < pipes.length; i++) {
        const p = pipes[i];
        // 支持精确 4 拍点火（若外部时间超出范围则按 localNorm 兜底）
        const dt = t >= 49.0 && t <= 54.0 ? (t - p.spec.tIgnite) : (localNorm - i * 0.22) * 3.5;
        const on = dt > 0 ? clamp(ignitionSnap(clamp(dt / 0.22, 0, 1)) + kick * 0.18, 0, 1.35) : 0.0;
        const flash = dt > 0 && dt < 0.85 ? Math.exp(-dt * 3.8) : 0.0;
        igVec[i] = on;
        p.glassMat.uniforms.uIgnite.value = on;
        p.glassMat.uniforms.uPhase.value = phase;
        p.coreMat.uniforms.uIgnite.value = on + flash * 0.55;
        if (dt > 0 && dt < 1.2) {
          p.ringMesh.position.y = 1.5 + dt * 22.0;
          p.ringMesh.scale.setScalar(1.0 + dt * 2.8);
          p.ringMat.opacity = clamp((1.0 - dt / 1.2) * 0.95, 0, 1);
        } else {
          p.ringMat.opacity = 0;
        }
      }

      floorMat.uniforms.uPhase.value = phase;
      floorMat.uniforms.uIgnite.value.set(igVec[0], igVec[1], igVec[2], igVec[3]);
      starObj.material.uniforms.uPhase.value = phase;

      // 低机位仰拍微荷兰角随 4 座琴管由左至右横摇！
      const camX = lerp(-14.5, 9.5, smootherstep(0, 1, localNorm));
      const camY = lerp(3.8, 5.4, localNorm);
      const camZ = lerp(24.5, 29.0, localNorm);
      const tgtX = lerp(-5.0, 2.5, smootherstep(0, 1, localNorm));
      const tgtY = lerp(12.0, 14.5, localNorm);

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [camX, camY, camZ],
          target: [tgtX, tgtY, -10.0],
          fov: lerp(54, 62, localNorm),
          roll: lerp(-22.0, -5.0, localNorm),
        },
        postHint: {
          bloomStrength: 0.52,
          bloomThreshold: 1.06,
          anamorphicStrength: 0.58,
          anamorphicColor: igVec[3] > 0.3 ? BALMER_HEX.alpha : BALMER_HEX.beta,
          exposure: 1.14,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 5: gravity_well (S20–S21 · PC2-1 Gravity, please let me free)
// ---------------------------------------------------------------------------

function createGravityWellWorld() {
  let group = null;
  let tracker = null;
  let funnelMat = null;
  let gridMat = null;
  let escapeRingMat = null;
  let escapeRing = null;
  let photonRingMat = null;
  let probeGroup = null;
  let trailMat = null;
  let trailLine = null;
  let burstMat = null;
  let burstRing = null;
  let starObj = null;

  const WELL_A = 165.0;
  const WELL_S = 5.4;
  function wellY(r) {
    return -WELL_A / Math.sqrt(r * r + WELL_S * WELL_S) + 4.8;
  }

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_gravity_well';

      const backdrop = createVoidBackdrop(165, '#020408', 1.0, tracker);
      group.add(backdrop.mesh);

      starObj = createCleanStarfield(1100, 56, 150, 2005, tracker, 0.92);
      group.add(starObj.points);

      // 1) 暗曜弯曲时空漏斗实体面（遮挡井底后方星光，营造深黑引力咽喉）
      const rSegs = 64;
      const aSegs = 96;
      const fPos = [];
      const fUv = [];
      const fNorm = [];
      const fIdx = [];
      const rMin = 1.6;
      const rMax = 44.0;

      for (let i = 0; i <= rSegs; i++) {
        const u = i / rSegs;
        // 对数分布加密喉部网格
        const r = rMin * Math.pow(rMax / rMin, u);
        const y = wellY(r);
        const dyDr = (WELL_A * r) / Math.pow(r * r + WELL_S * WELL_S, 1.5);
        for (let j = 0; j <= aSegs; j++) {
          const v = j / aSegs;
          const ang = v * TWO_PI;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          fPos.push(ca * r, y, sa * r);
          fUv.push(u, v);
          const nx = -dyDr * ca;
          const ny = 1.0;
          const nz = -dyDr * sa;
          const nl = Math.hypot(nx, ny, nz) || 1;
          fNorm.push(nx / nl, ny / nl, nz / nl);
        }
      }
      for (let i = 0; i < rSegs; i++) {
        for (let j = 0; j < aSegs; j++) {
          const a = i * (aSegs + 1) + j;
          const b = (i + 1) * (aSegs + 1) + j;
          const c = (i + 1) * (aSegs + 1) + j + 1;
          const d = i * (aSegs + 1) + j + 1;
          fIdx.push(a, c, b, a, d, c);
        }
      }
      const funnelGeo = new THREE.BufferGeometry();
      funnelGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
      funnelGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
      funnelGeo.setAttribute('normal', new THREE.Float32BufferAttribute(fNorm, 3));
      funnelGeo.setIndex(fIdx);

      funnelMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uEscape: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uDeep: { value: makeColor('#020409') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uEscape;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uDeep;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          void main() {
            float r = length(vWorldPos.xz);
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float fresnel = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.5);

            // 精密解析经纬发光测地线（距离解析抗锯齿，零扩展依赖、零噪点）
            float distCam = length(cameraPosition - vWorldPos);
            float wR = clamp(distCam * 0.0022, 0.024, 0.11);
            float gR = abs(fract(vUv.x * 26.0 - uPhase * 0.18) - 0.5);
            float lineR = 1.0 - smoothstep(0.0, wR, gR);
            float wA = clamp(distCam * 0.0026, 0.028, 0.13);
            float gA = abs(fract(vUv.y * 40.0) - 0.5);
            float lineA = 1.0 - smoothstep(0.0, wA, gA);
            float grid = max(lineR, lineA * 0.88);

            // 井口咽喉渐黑事件视界 + 外缘淡入星空
            float throat = smoothstep(1.9, 5.2, r);
            float outerFade = 1.0 - smoothstep(26.0, 44.0, r);
            float wave = exp(-abs(r - mod(uPhase * 6.5, 42.0)) * 0.45);
            vec3 lineCol = mix(uCyan, uGold, smoothstep(14.0, 21.0, r) * (0.45 + 0.55 * uEscape));

            vec3 col = uDeep;
            col += vec3(0.015, 0.042, 0.075) * fresnel * throat * outerFade;
            col += lineCol * grid * (0.55 + wave * 0.95) * throat * outerFade * 1.45;
            // 逃逸临界环 r = 18.5 处地面映射暖金光带
            float escGlow = exp(-abs(r - 18.5) * 0.72) * (0.55 + 0.85 * uEscape);
            col += uGold * escGlow * 0.82;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.DoubleSide,
        depthWrite: true,
      });
      group.add(new THREE.Mesh(funnelGeo, funnelMat));
      tracker.track(funnelGeo);
      tracker.track(funnelMat);

      // 2) 喉部中心事件视界黑核与炽金光子球环
      const bhGeo = new THREE.SphereGeometry(2.0, 32, 24);
      const bhMat = new THREE.MeshBasicMaterial({ color: '#010205' });
      const bhMesh = new THREE.Mesh(bhGeo, bhMat);
      bhMesh.position.y = wellY(1.8) - 1.5;
      group.add(bhMesh);
      tracker.track(bhGeo);
      tracker.track(bhMat);

      const pRingGeo = new THREE.TorusGeometry(3.25, 0.14, 14, 72);
      pRingGeo.rotateX(Math.PI / 2);
      photonRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(BALMER_HEX.gold).multiplyScalar(2.4),
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const photonRing = new THREE.Mesh(pRingGeo, photonRingMat);
      photonRing.position.y = wellY(3.25) + 0.15;
      group.add(photonRing);
      tracker.track(pRingGeo);
      tracker.track(photonRingMat);

      // 3) 发光逃逸临界环（Escape Horizon Ring, R = 18.5）
      const escGroup = new THREE.Group();
      const escY = wellY(18.5) + 0.55;
      const escGeo = new THREE.TorusGeometry(18.5, 0.16, 12, 128);
      escGeo.rotateX(Math.PI / 2);
      escapeRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(BALMER_HEX.gold).multiplyScalar(1.8),
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      escapeRing = new THREE.Mesh(escGeo, escapeRingMat);
      escapeRing.position.y = escY;
      escGroup.add(escapeRing);
      tracker.track(escGeo);
      tracker.track(escapeRingMat);

      // 逃逸环外围刻度短线
      const tPts = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * TWO_PI;
        const len = i % 4 === 0 ? 1.55 : 0.65;
        tPts.push(
          Math.cos(a) * 18.7, escY, Math.sin(a) * 18.7,
          Math.cos(a) * (18.7 + len), escY, Math.sin(a) * (18.7 + len)
        );
      }
      const tgGeo = new THREE.BufferGeometry();
      tgGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPts, 3));
      gridMat = new THREE.LineBasicMaterial({
        color: BALMER_HEX.gold,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      escGroup.add(new THREE.LineSegments(tgGeo, gridMat));
      group.add(escGroup);
      tracker.track(tgGeo);
      tracker.track(gridMat);

      // 4) 逃逸探测器（MLI 多层皱金隔热箔 + 钛金属主舱 + 钟形离子喷口子几何！）
      probeGroup = new THREE.Group();
      const coreGeo = new THREE.IcosahedronGeometry(0.68, 3);
      const coreMat = new THREE.ShaderMaterial({
        uniforms: {
          uGold: { value: makeColor('#D9A238') },
          uWhite: { value: makeColor('#FFF9E8') },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocal;
          void main() {
            vLocal = position;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uGold;
          uniform vec3 uWhite;
          uniform vec3 uCyan;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocal;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            // 多层金箔隔热层 MLI 折皱微法线（平滑多向三角折面）
            vec3 p = vLocal * 7.5;
            float f0 = abs(pbrVNoise3(p) - 0.5) * 2.0;
            float fx = abs(pbrVNoise3(p + vec3(0.18, 0.0, 0.0)) - 0.5) * 2.0;
            float fy = abs(pbrVNoise3(p + vec3(0.0, 0.18, 0.0)) - 0.5) * 2.0;
            vec3 Np = normalize(N - vec3(fx - f0, fy - f0, 0.0) * 1.45);
            vec3 ibl = studioIBL(reflect(-V, Np), 0.18);
            float ndv = max(dot(Np, V), 0.0);
            float coreHot = pow(ndv, 2.2);
            vec3 foil = mix(uGold * 0.72, uWhite * 2.4, coreHot * 0.55) + ibl * uGold * 1.4;
            foil += uCyan * pow(max(1.0 - ndv, 0.0), 3.0) * 1.2;
            gl_FragColor = vec4(foil * 1.35, 1.0);
          }
        `,
        depthWrite: true,
      });
      probeGroup.add(new THREE.Mesh(coreGeo, coreMat));
      // 钟形离子喷口子几何
      const nozzleGeo = new THREE.CylinderGeometry(0.16, 0.34, 0.56, 16, 1, true);
      nozzleGeo.translate(0, -0.78, 0);
      const nozzleMat = new THREE.MeshBasicMaterial({ color: '#4B5B72', side: THREE.DoubleSide });
      probeGroup.add(new THREE.Mesh(nozzleGeo, nozzleMat));
      tracker.track(coreGeo);
      tracker.track(coreMat);
      tracker.track(nozzleGeo);
      tracker.track(nozzleMat);

      const haloGeo = new THREE.SphereGeometry(1.35, 24, 18);
      const haloMat = new THREE.ShaderMaterial({
        uniforms: {
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uEscape: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalV = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform float uEscape;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float ndv = abs(dot(normalize(vNormalV), normalize(vViewPos)));
            float glow = pow(max(ndv, 0.0), 2.4);
            vec3 col = mix(uCyan, uGold, uEscape * 0.6) * glow * 2.2;
            gl_FragColor = vec4(col, glow);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      probeGroup.add(new THREE.Mesh(haloGeo, haloMat));
      tracker.track(haloGeo);
      tracker.track(haloMat);

      const pOrbitGeo = new THREE.TorusGeometry(1.08, 0.04, 8, 48);
      const pOrbitMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(BALMER_HEX.beta).multiplyScalar(2.4),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const pOrbit = new THREE.Mesh(pOrbitGeo, pOrbitMat);
      pOrbit.rotation.x = 0.7;
      probeGroup.add(pOrbit);
      group.add(probeGroup);
      tracker.track(pOrbitGeo);
      tracker.track(pOrbitMat);

      // 5) 渐开线逃逸尾迹曲线（随探测器实时刷新顶点！）
      const trailSegs = 90;
      const trailPos = new Float32Array((trailSegs + 1) * 3);
      const trailAlpha = new Float32Array(trailSegs + 1);
      for (let i = 0; i <= trailSegs; i++) trailAlpha[i] = i / trailSegs;
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
      trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(trailAlpha, 1));
      trailMat = new THREE.ShaderMaterial({
        uniforms: {
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uEscape: { value: 0 },
        },
        vertexShader: /* glsl */ `
          attribute float aAlpha;
          varying float vAlpha;
          void main() {
            vAlpha = aAlpha;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform float uEscape;
          varying float vAlpha;
          void main() {
            vec3 col = mix(uCyan, uGold, vAlpha * (0.4 + 0.6 * uEscape)) * (0.6 + vAlpha * 2.8);
            gl_FragColor = vec4(col, vAlpha * vAlpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      trailLine = new THREE.Line(trailGeo, trailMat);
      trailLine.frustumCulled = false;
      group.add(trailLine);
      tracker.track(trailGeo);
      tracker.track(trailMat);

      // 6) 破环瞬间白金激波环
      const bGeo = new THREE.TorusGeometry(2.0, 0.24, 12, 64);
      burstMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF4D0').multiplyScalar(4.0),
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      burstRing = new THREE.Mesh(bGeo, burstMat);
      group.add(burstRing);
      tracker.track(bGeo);
      tracker.track(burstMat);

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { shotId, localNorm, phase, kick, t } = extractTiming(state);

      // S20 (52.96–56.00): 俯冲逼近漏斗井口；S21 (56.00–59.13): 渐开线狂飙冲破逃逸环飞向星海！
      const isFree = shotId === 'S21' || (shotId === '' && t >= 56.00);
      const uAll = isFree ? lerp(0.45, 1.0, localNorm) : lerp(0.0, 0.45, localNorm);
      const escapeBreak = smoothstep(0.72, 0.84, uAll);

      // 探测器位置参数方程（确保渐开线丝滑连续且永不穿模）
      const probeState = (u) => {
        if (u < 0.48) {
          // S20：从外圈高速螺旋沉降至漏斗深处蓄势
          const k = u / 0.48;
          const r = lerp(15.5, 4.4, smootherstep(0, 1, k));
          const ang = k * 3.8 + 0.6;
          return [Math.cos(ang) * r, wellY(r) + 0.9, Math.sin(ang) * r];
        }
        // S21：沿渐开线轨道加速爬升并冲破 r=18.5 逃逸环飞向深空！
        const k = (u - 0.48) / 0.52;
        const r = lerp(4.4, 34.0, Math.pow(k, 1.42));
        const ang = 4.4 + k * 4.15;
        const lift = k > 0.58 ? Math.pow((k - 0.58) / 0.42, 1.6) * 20.0 : 0.0;
        return [Math.cos(ang) * r, wellY(Math.min(r, 40)) + 1.1 + lift, Math.sin(ang) * r];
      };

      const pNow = probeState(uAll);
      probeGroup.position.set(pNow[0], pNow[1], pNow[2]);
      probeGroup.rotation.y = phase * 2.2;
      probeGroup.rotation.z = phase * 1.4;
      probeGroup.scale.setScalar(1.0 + kick * 0.16 + escapeBreak * 0.35);

      // 刷新渐开线尾迹
      const posAttr = trailLine.geometry.attributes.position;
      const segs = posAttr.count - 1;
      for (let i = 0; i <= segs; i++) {
        const ui = clamp(uAll - (1 - i / segs) * 0.18, 0, 1);
        const pt = probeState(ui);
        posAttr.setXYZ(i, pt[0], pt[1], pt[2]);
      }
      posAttr.needsUpdate = true;

      // 更新材质与破环冲击环
      funnelMat.uniforms.uPhase.value = phase;
      funnelMat.uniforms.uEscape.value = escapeBreak;
      trailMat.uniforms.uEscape.value = escapeBreak;
      escapeRingMat.opacity = 0.65 + escapeBreak * 0.35 + kick * 0.18;
      escapeRing.scale.setScalar(1.0 + escapeBreak * 0.06);
      starObj.material.uniforms.uPhase.value = phase;

      if (uAll >= 0.72 && uAll <= 0.98) {
        const bt = (uAll - 0.72) / 0.26;
        const breakPt = probeState(0.75);
        burstRing.position.set(breakPt[0], breakPt[1], breakPt[2]);
        burstRing.lookAt(0, breakPt[1] + 2, 0);
        burstRing.scale.setScalar(0.8 + bt * 5.8);
        burstMat.opacity = (1 - bt) * 0.95;
      } else {
        burstMat.opacity = 0;
      }

      // 镜头编排：S20 顶视俯冲涡旋，S21 俯转仰冲追随探测器突破逃逸临界环！
      let pos, target, fov, roll;
      if (!isFree) {
        const ang = lerp(-0.35, 0.45, localNorm);
        const dist = lerp(34.0, 19.5, smootherstep(0, 1, localNorm));
        pos = [Math.sin(ang) * dist, lerp(28.0, 16.5, localNorm), Math.cos(ang) * dist];
        target = [pNow[0] * 0.3, wellY(5.0) * 0.65, pNow[2] * 0.3];
        fov = lerp(52, 42, localNorm);
        roll = lerp(-6, 8, localNorm);
      } else {
        pos = [pNow[0] * 0.48 - 7.5, lerp(4.5, 2.2, localNorm), pNow[2] * 0.48 + 14.5];
        target = [pNow[0] * 0.92, pNow[1] + escapeBreak * 3.5, pNow[2] * 0.92];
        fov = lerp(58, 72, localNorm);
        roll = lerp(12, -8, localNorm);
      }

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: { pos, target, fov, roll },
        postHint: {
          bloomStrength: 0.48,
          bloomThreshold: 1.08,
          anamorphicStrength: 0.46 + escapeBreak * 0.25,
          anamorphicColor: escapeBreak > 0.3 ? BALMER_HEX.gold : BALMER_HEX.beta,
          exposure: 1.12,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 6: fusion_core_layers (S22–S23 · C2-1 folding / C2-2 fusion core boom)
// ---------------------------------------------------------------------------

function createFusionCoreLayersWorld() {
  let group = null;
  let tracker = null;
  let starObj = null;
  let shells = [];
  let innerCore = null;
  let innerGlowMat = null;
  let magRings = [];
  let blastRingMat = null;
  let blastRing = null;
  let shardMesh = null;
  let shardData = [];
  let shardMat = null;
  const dummy = new THREE.Object3D();

  /**
   * 构造带有真实切口厚度边墙的球壳瓣（拒绝单薄纸片壳！）
   */
  function buildThickCutShell(rInner, rOuter, phiStart, phiLen, thetaStart, thetaLen, mat, parent) {
    const shellGroup = new THREE.Group();
    const outerGeo = new THREE.SphereGeometry(rOuter, 36, 26, phiStart, phiLen, thetaStart, thetaLen);
    const innerGeo = new THREE.SphereGeometry(rInner, 36, 26, phiStart, phiLen, thetaStart, thetaLen);
    // 翻转内壁法线以便单面剔除后依然立体正确
    const idx = innerGeo.index;
    for (let i = 0; i < idx.count; i += 3) {
      const tmp = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, tmp);
    }
    innerGeo.computeVertexNormals();
    shellGroup.add(new THREE.Mesh(outerGeo, mat));
    shellGroup.add(new THREE.Mesh(innerGeo, mat));
    tracker.track(outerGeo);
    tracker.track(innerGeo);

    // 经向两端厚度切面（RingGeometry 沿 theta 范围构造切口金属边墙！）
    const capGeo = new THREE.RingGeometry(rInner, rOuter, 24, 1, Math.PI * 0.5 - thetaStart - thetaLen, thetaLen);
    const capA = new THREE.Mesh(capGeo, mat);
    capA.rotation.y = Math.PI + phiStart;
    const capB = new THREE.Mesh(capGeo, mat);
    capB.rotation.y = Math.PI + phiStart + phiLen;
    shellGroup.add(capA, capB);
    tracker.track(capGeo);

    parent.add(shellGroup);
    return shellGroup;
  }

  function makeShellMat(hexBase, hexVein, hexEdge, scaleFreq, layerKind = 0) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uPhase: { value: 0 },
        uHeat: { value: 0 },
        uBase: { value: makeColor(hexBase) },
        uVein: { value: makeColor(hexVein) },
        uEdge: { value: makeColor(hexEdge) },
        uFreq: { value: scaleFreq },
        uKind: { value: layerKind },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uPhase;
        uniform float uHeat;
        uniform vec3 uBase;
        uniform vec3 uVein;
        uniform vec3 uEdge;
        uniform float uFreq;
        uniform float uKind;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        ${COSMOS_PBR_GLSL}
        void main() {
          vec3 N = normalize(vNormalW);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(-vWorldPos + vec3(1e-5, 0.0, 0.0));
          float diffCore = max(dot(N, L), 0.0);
          float fresnel = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.5);
          vec3 dir = normalize(vLocalPos + vec3(1e-5, 0.0, 0.0));
          float lon = atan(dir.z, dir.x);
          float lat = asin(clamp(dir.y, -1.0, 1.0));
          vec2 sUv = vec2(lon * 3.0, lat * 3.0);

          float pattern = 0.0;
          float seamAO = 1.0;
          float microBump = 0.0;
          if (uKind < 0.5) {
            // 外层对流层：深黑钛壳体 + 翻涌蜂窝对流热斑与金属散热肋骨
            float cell = pbrVNoise3(dir * uFreq + vec3(0.0, uPhase * 0.25, 0.0));
            pattern = 1.0 - smoothstep(0.32, 0.58, abs(cell - 0.5) * 2.0);
            float rib = 1.0 - smoothstep(0.0, 0.08, abs(fract(lon * 6.0) - 0.5));
            microBump = rib * 0.22 + cell * 0.14;
            seamAO = 1.0 - rib * 0.55;
          } else if (uKind < 1.5) {
            // 中层辐射层：冷银古铜拉丝金属 + 密集放射状沟槽与光子散射棱纹
            float brush = brushedGrain(sUv, 24.0, 4.0);
            float flute = 0.5 + 0.5 * sin(lon * 48.0 + sin(lat * 8.0) * 0.8);
            pattern = pow(max(flute, 0.0), 4.0) * (0.6 + 0.4 * brush);
            microBump = (flute - 0.5) * 0.25;
            seamAO = 0.72 + 0.28 * brush;
          } else {
            // 内层聚变反应壳：深金黑曜铠甲 + 精密六角磁约束凹槽 + 铆接拼缝
            vec2 sr = panelSeamRivet(sUv, vec2(2.4, 2.4), 9.6);
            float hex = 0.5 + 0.5 * sin(dir.x * uFreq) * sin(dir.y * uFreq) * sin(dir.z * uFreq);
            pattern = smoothstep(0.62, 0.88, hex);
            microBump = (sr.y - sr.x) * 0.3;
            seamAO = 1.0 - sr.x * 0.65;
          }

          vec3 Np = normalize(N + vec3(0.0, microBump, microBump * 0.4));
          vec3 ibl = studioIBL(reflect(-V, Np), 0.25 + (1.0 - seamAO) * 0.3);
          vec3 col = uBase * (0.30 + diffCore * 0.85) * seamAO + ibl * 0.24 * seamAO;
          col += uVein * pattern * (0.72 + uHeat * 2.15);
          col += uEdge * fresnel * (0.95 + uHeat * 1.55);
          col += vec3(1.0, 0.90, 0.65) * diffCore * uHeat * 1.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.DoubleSide,
      depthWrite: true,
    });
    tracker.track(mat);
    return mat;
  }

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_fusion_core_layers';

      const backdrop = createVoidBackdrop(155, '#030205', 1.0, tracker);
      group.add(backdrop.mesh);

      starObj = createCleanStarfield(900, 48, 138, 2206, tracker, 0.86);
      group.add(starObj.points);

      // 1) 三大带切口同心剖面球壳（每层分成 3 片 106° 独立瓣，BOOM 时向外炸裂掀开！）
      const layerSpecs = [
        { name: 'convection', rIn: 6.2, rOut: 7.35, base: '#161A24', vein: '#FF5400', edge: '#FFC400', freq: 7.0, blastDist: 9.5, rotSpd: 0.25 },
        { name: 'radiation', rIn: 4.1, rOut: 5.05, base: '#212B3B', vein: '#FFC400', edge: '#FFE6A0', freq: 11.0, blastDist: 5.8, rotSpd: -0.45 },
        { name: 'fusionShell', rIn: 2.35, rOut: 3.10, base: '#1E0E18', vein: '#00F6FF', edge: '#FFF4CC', freq: 15.0, blastDist: 2.9, rotSpd: 0.72 },
      ];

      shells = [];
      for (let l = 0; l < layerSpecs.length; l++) {
        const sp = layerSpecs[l];
        const mat = makeShellMat(sp.base, sp.vein, sp.edge, sp.freq, l);
        const layerHolder = new THREE.Group();
        const petals = [];
        for (let k = 0; k < 3; k++) {
          const phiStart = (k / 3) * TWO_PI + l * 0.45;
          const phiLen = (TWO_PI / 3) * 0.82; // 留出锐利 18% 剖口露出内层炽核！
          const thetaStart = 0.22;
          const thetaLen = Math.PI - 0.44;
          const midPhi = phiStart + phiLen * 0.5;
          const pGroup = new THREE.Group();
          buildThickCutShell(sp.rIn, sp.rOut, phiStart, phiLen, thetaStart, thetaLen, mat, pGroup);
          layerHolder.add(pGroup);
          petals.push({
            obj: pGroup,
            dir: new THREE.Vector3(Math.cos(midPhi), (k - 1) * 0.35, Math.sin(midPhi)).normalize(),
            k,
          });
        }
        group.add(layerHolder);
        shells.push({ spec: sp, holder: layerHolder, mat, petals, idx: l });
      }

      // 2) 中央极致刺目白金聚变裸核（BOOM 时飙冲至 5.5 linear HDR！）
      const coreGeo = new THREE.IcosahedronGeometry(1.72, 4);
      const coreMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF8E4').multiplyScalar(4.6),
      });
      innerCore = new THREE.Mesh(coreGeo, coreMat);
      group.add(innerCore);
      tracker.track(coreGeo);
      tracker.track(coreMat);

      const coronaGeo = new THREE.SphereGeometry(3.4, 32, 24);
      innerGlowMat = new THREE.ShaderMaterial({
        uniforms: {
          uHeat: { value: 0 },
          uWhite: { value: makeColor('#FFF9E8') },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalV = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uHeat;
          uniform vec3 uWhite;
          uniform vec3 uGold;
          uniform vec3 uCyan;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float ndv = abs(dot(normalize(vNormalV), normalize(vViewPos)));
            float glow = pow(max(ndv, 0.0), 2.6);
            vec3 col = mix(uGold, uWhite, glow * 0.72) * glow * (1.8 + uHeat * 3.8);
            col += uCyan * pow(max(1.0 - ndv, 0.0), 3.0) * (0.25 + uHeat * 0.65);
            gl_FragColor = vec4(col, clamp(glow * 1.15, 0.0, 1.0));
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      innerCore.add(new THREE.Mesh(coronaGeo, innerGlowMat));
      tracker.track(coronaGeo);
      tracker.track(innerGlowMat);

      // 3) 3 道倾斜磁约束光环
      magRings = [];
      for (let i = 0; i < 3; i++) {
        const rg = new THREE.TorusGeometry(8.8 + i * 1.6, 0.08, 10, 96);
        const rm = new THREE.MeshBasicMaterial({
          color: new THREE.Color(i === 1 ? BALMER_HEX.beta : BALMER_HEX.gold).multiplyScalar(1.9),
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const m = new THREE.Mesh(rg, rm);
        m.rotation.set(i * 0.9, i * 0.6, i * 0.4);
        group.add(m);
        magRings.push({ mesh: m, mat: rm });
        tracker.track(rg);
        tracker.track(rm);
      }

      // 4) 62.29s BOOM 球面炽金激波环 + 420 枚飞散等离子碎屑
      const brGeo = new THREE.TorusGeometry(2.4, 0.34, 12, 96);
      blastRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE082').multiplyScalar(4.2),
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      blastRing = new THREE.Mesh(brGeo, blastRingMat);
      blastRing.rotation.x = Math.PI * 0.42;
      group.add(blastRing);
      tracker.track(brGeo);
      tracker.track(blastRingMat);

      const shGeo = new THREE.OctahedronGeometry(0.18, 0);
      shardMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD058').multiplyScalar(3.2),
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rng = createSeededRandom(23202);
      shardData = [];
      for (let i = 0; i < 420; i++) {
        const theta = rng() * TWO_PI;
        const z = rng() * 2 - 1;
        const rXZ = Math.sqrt(Math.max(1 - z * z, 0));
        shardData.push({
          dx: Math.cos(theta) * rXZ,
          dy: z,
          dz: Math.sin(theta) * rXZ,
          spd: 8.0 + rng() * 22.0,
          sc: 0.45 + rng() * 1.4,
        });
      }
      shardMesh = new THREE.InstancedMesh(shGeo, shardMat, shardData.length);
      group.add(shardMesh);
      tracker.track(shGeo);
      tracker.track(shardMat);

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { t, shotId, localNorm, phase, kick } = extractTiming(state);

      // 精确锁死 C2-2 62.29s BOOM 爆裂时刻（兼顾短切窗高速炸裂）
      const isBoomShot = shotId === 'S23' || (shotId === '' && t >= 61.07);
      const boomDt = (t >= 59.0 && t <= 63.2)
        ? (t - 62.288)
        : (isBoomShot ? (localNorm - 0.72) * 1.46 : -1.0);
      const exploded = boomDt > 0 ? ignitionSnap(clamp(boomDt / 0.24, 0, 1)) : 0.0;
      const preCompress = !isBoomShot ? smoothstep(0.0, 1.0, localNorm) : 1.0;
      const heat = clamp(preCompress * 0.4 + exploded * 1.15 + kick * 0.25, 0, 1.6);

      for (let l = 0; l < shells.length; l++) {
        const s = shells[l];
        s.holder.rotation.y = phase * s.spec.rotSpd;
        s.holder.rotation.x = Math.sin(phase * 0.25 + l) * 0.22;
        s.mat.uniforms.uPhase.value = phase;
        s.mat.uniforms.uHeat.value = heat;
        const compressOffset = !isBoomShot ? -lerp(0.0, 0.55, preCompress) : 0.0;
        const offset = compressOffset + exploded * s.spec.blastDist;
        for (let k = 0; k < s.petals.length; k++) {
          const pet = s.petals[k];
          pet.obj.position.copy(pet.dir).multiplyScalar(offset);
          pet.obj.rotation.set(exploded * 0.35 * (k - 1), 0, exploded * 0.25 * (l % 2 ? 1 : -1));
        }
      }

      innerCore.scale.setScalar(1.0 + exploded * 0.85 + kick * 0.14);
      innerGlowMat.uniforms.uHeat.value = heat;

      for (let i = 0; i < magRings.length; i++) {
        const mr = magRings[i];
        mr.mesh.rotation.z = phase * (0.45 + i * 0.22) * (i % 2 ? -1 : 1);
        mr.mesh.scale.setScalar(1.0 + exploded * (0.35 + i * 0.18));
      }

      if (boomDt > 0 && boomDt < 1.35) {
        const bt = boomDt / 1.35;
        blastRing.scale.setScalar(1.0 + ignitionSnap(bt) * 14.5);
        blastRingMat.opacity = (1 - bt) * 0.96;
        shardMat.opacity = clamp((1 - bt) * 1.15, 0, 1);
        for (let i = 0; i < shardData.length; i++) {
          const d = shardData[i];
          const dist = 2.0 + boomDt * d.spd;
          dummy.position.set(d.dx * dist, d.dy * dist, d.dz * dist);
          dummy.rotation.set(phase * 2 + i, phase + i * 0.5, 0);
          dummy.scale.setScalar(d.sc * (1 - bt * 0.45));
          dummy.updateMatrix();
          shardMesh.setMatrixAt(i, dummy.matrix);
        }
        shardMesh.instanceMatrix.needsUpdate = true;
      } else {
        blastRingMat.opacity = 0;
        shardMat.opacity = 0;
      }
      starObj.material.uniforms.uPhase.value = phase;

      // S22 绕剖口紧逼；S23 俯视爆核极速震退！
      let pos, target, fov, roll;
      if (!isBoomShot) {
        const ang = lerp(-0.55, 0.35, localNorm);
        const r = lerp(20.5, 16.5, localNorm);
        pos = [Math.sin(ang) * r, lerp(3.6, 5.2, localNorm), Math.cos(ang) * r];
        target = [0, 0, 0];
        fov = lerp(44, 38, localNorm);
        roll = lerp(-5, 4, localNorm);
      } else {
        const r = lerp(16.0, 31.5, ignitionSnap(clamp(exploded, 0, 1)));
        pos = [lerp(3.5, -5.0, localNorm), lerp(8.5, 15.0, localNorm), r];
        target = [0, 0, 0];
        fov = lerp(48, 70, exploded);
        roll = lerp(8, -6, localNorm);
      }

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: { pos, target, fov, roll },
        postHint: {
          bloomStrength: isBoomShot ? 0.56 : 0.42,
          bloomThreshold: isBoomShot ? 1.06 : 1.14,
          anamorphicStrength: isBoomShot ? 0.65 : 0.42,
          anamorphicColor: BALMER_HEX.gold,
          exposure: isBoomShot ? 1.20 : 1.10,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 7: tpu_moon_launch (S24 · C2-3 TPU pods to the moon)
// 绝对名场面：蓝边弧形地平线 + 48 座液冷 TPU 舰队 + 纯程序化球面 Voronoi 环形山立体月球！
// ---------------------------------------------------------------------------

function createTpuMoonLaunchWorld() {
  let group = null;
  let tracker = null;
  let starObj = null;
  let moonMat = null;
  let atmoMat = null;
  let podMesh = null;
  let flameMesh = null;
  let podData = [];
  let trailLines = [];
  let trailMats = [];
  let moonGroup = null;
  const dummy = new THREE.Object3D();

  // NASA 级纯程序化球面 Voronoi / 环形山共享 GLSL（顶点位移与有限差分法线完全同源！）
  const LUNAR_NOISE_GLSL = /* glsl */ `
    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float vnoise3(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
      float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
      float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
      float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
      float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
      float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
      float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
      float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
      float nx00 = mix(n000, n100, f.x);
      float nx10 = mix(n010, n110, f.x);
      float nx01 = mix(n001, n101, f.x);
      float nx11 = mix(n011, n111, f.x);
      float nxy0 = mix(nx00, nx10, f.y);
      float nxy1 = mix(nx01, nx11, f.y);
      return mix(nxy0, nxy1, f.z);
    }

    // 确定性单个球面环形山剖面：柔和凹碗 + 自然低隆坑缘 + 微型中央峰（告别卡通锐圈！）
    float craterProfile(vec3 d, vec3 center, float radius, float depth, float centralPeak) {
      float dist = length(d - center) / max(radius, 1e-4);
      if (dist > 1.65) return 0.0;
      float bowl = -depth * (1.0 - smoothstep(0.22, 1.02, dist));
      float rimT = (dist - 1.02) * 3.4;
      float rim = depth * 0.24 * exp(-rimT * rimT);
      float peak = centralPeak * depth * exp(-dist * dist * 20.0);
      return bowl + rim + peak;
    }

    // 多尺度球面 Voronoi 小坑（柔和自然侵蚀轮廓，无 UV 接缝、零极点撕裂）
    float voronoiCraters(vec3 p, float scale, float depth) {
      vec3 sp = p * scale;
      vec3 id = floor(sp);
      vec3 fp = fract(sp);
      float h = 0.0;
      for (int z = -1; z <= 1; z++) {
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec3 g = vec3(float(x), float(y), float(z));
            vec3 cell = id + g;
            float rnd = hash31(cell);
            if (rnd > 0.42) {
              vec3 offs = vec3(hash31(cell + 1.7), hash31(cell + 3.1), hash31(cell + 5.3));
              float d = length(g + offs - fp);
              float cr = 0.26 + hash31(cell + 7.9) * 0.26;
              float x0 = d / cr;
              if (x0 < 1.55) {
                float xRim = (x0 - 1.0) * 3.6;
                float bowl = -depth * (1.0 - smoothstep(0.18, 1.0, x0));
                h += (bowl + depth * 0.20 * exp(-xRim * xRim)) * (0.55 + 0.45 * rnd);
              }
            }
          }
        }
      }
      return h;
    }

    vec2 lunarSurface(vec3 dir) {
      vec3 d = normalize(dir + vec3(1e-5, 0.0, 0.0));
      // 月海暗斑 Maria 多层平滑地质盆地
      float mareBase = vnoise3(d * 2.2 + 1.3) * 0.52 + vnoise3(d * 4.7 - 0.7) * 0.28 + vnoise3(d * 9.8 + 2.1) * 0.12 + vnoise3(d * 19.5 - 1.1) * 0.08;
      float mareMask = 1.0 - smoothstep(0.32, 0.58, mareBase);
      float h = -mareMask * 0.026 + (mareBase - 0.5) * 0.028;

      // 柔和写实大/中型月面环形山（与多尺度岩石起伏融合，绝不浮夸！）
      h += craterProfile(d, normalize(vec3(-0.34, -0.22, 0.91)), 0.25, 0.042, 0.26);
      h += craterProfile(d, normalize(vec3( 0.28,  0.18, 0.94)), 0.20, 0.036, 0.20);
      h += craterProfile(d, normalize(vec3(-0.12,  0.34, 0.93)), 0.16, 0.030, 0.14);
      h += craterProfile(d, normalize(vec3( 0.08, -0.36, 0.93)), 0.14, 0.026, 0.0);
      h += craterProfile(d, normalize(vec3(-0.56,  0.08, 0.82)), 0.18, 0.034, 0.16);
      h += craterProfile(d, normalize(vec3( 0.48, -0.14, 0.86)), 0.17, 0.032, 0.15);
      h += craterProfile(d, normalize(vec3(-0.04,  0.02, 0.99)), 0.12, 0.024, 0.10);
      h += craterProfile(d, normalize(vec3( 0.19,  0.46, 0.87)), 0.15, 0.028, 0.0);
      h += craterProfile(d, normalize(vec3(-0.42, -0.45, 0.78)), 0.16, 0.030, 0.12);
      h += craterProfile(d, normalize(vec3(-0.24,  0.12, 0.96)), 0.10, 0.020, 0.0);
      h += craterProfile(d, normalize(vec3( 0.34, -0.38, 0.86)), 0.11, 0.022, 0.0);
      h += craterProfile(d, normalize(vec3( 0.62,  0.22, 0.75)), 0.13, 0.024, 0.10);

      // 1 层柔和 3D Voronoi 中小撞击坑 + 高频平滑月岩起伏
      h += voronoiCraters(d, 6.2, 0.013);
      h += (vnoise3(d * 14.0) - 0.5) * 0.012 + (vnoise3(d * 29.0) - 0.5) * 0.006;
      return vec2(h, mareMask);
    }
  `;

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_tpu_moon_launch';

      const backdrop = createVoidBackdrop(240, '#020408', 1.0, tracker);
      group.add(backdrop.mesh);

      starObj = createCleanStarfield(1650, 145, 228, 2407, tracker, 1.38);
      starObj.material.uniforms.uPixelScale.value = 1.60;
      group.add(starObj.points);

      // 1) 前景右上巨大 3D 立体程序化月球（半径 28，置于 z=-82，兼顾 far=180 与 far=480！）
      moonGroup = new THREE.Group();
      moonGroup.position.set(17.5, 19.5, -80.0);

      const moonGeo = new THREE.SphereGeometry(28.0, 128, 96);
      moonMat = new THREE.ShaderMaterial({
        uniforms: {
          // 强烈单侧太阳斜切光（右上亮银、左下深邃晨昏线暗面衬托 TPU 舰队！）
          uSunDir: { value: new THREE.Vector3(0.90, 0.28, 0.34).normalize() },
          uEarthGlowDir: { value: new THREE.Vector3(-0.35, -0.88, 0.28).normalize() },
          uEarthBlue: { value: makeColor('#1A5CD8') },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          varying vec3 vWorldPos;
          ${LUNAR_NOISE_GLSL}
          void main() {
            vDir = normalize(position);
            vec2 surf = lunarSurface(vDir);
            // 精密克制位移幅度，保证球体剪影浑圆如实拍月球！
            vec3 displaced = vDir * (28.0 * (1.0 + surf.x * 0.22));
            vec4 wp = modelMatrix * vec4(displaced, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uSunDir;
          uniform vec3 uEarthGlowDir;
          uniform vec3 uEarthBlue;
          uniform vec3 uCyan;
          varying vec3 vDir;
          varying vec3 vWorldPos;
          ${LUNAR_NOISE_GLSL}
          void main() {
            vec3 d = normalize(vDir);
            vec3 up = abs(d.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
            vec3 T = normalize(cross(up, d));
            vec3 B = cross(d, T);
            float eps = 0.0045;
            vec2 sC = lunarSurface(d);
            vec2 sT = lunarSurface(normalize(d + T * eps));
            vec2 sB = lunarSurface(normalize(d + B * eps));
            float bumpScale = 9.0;
            vec3 N = normalize(d - T * ((sT.x - sC.x) / eps) * 0.14 * bumpScale - B * ((sB.x - sC.x) / eps) * 0.14 * bumpScale);

            // NASA 级强单侧晨昏线（Terminator shading）：亮面冷银岩、暗面近黑微蓝反照
            vec3 sun = normalize(uSunDir);
            float terminator = smoothstep(-0.14, 0.28, dot(d, sun));
            float ndl = max(dot(N, sun), 0.0);
            float diff = pow(max(ndl, 0.0), 0.92) * (0.15 + 0.95 * terminator);
            float microShadow = smoothstep(-0.04, 0.05, sC.x + 0.015);

            // 真实冷银高地（哑光粗砂） vs 深玄武岩月海（低粗糙度微光泽） + 微石砾起伏
            vec3 tychoDir = normalize(vec3(-0.34, -0.22, 0.91));
            float tychoDist = length(d - tychoDir);
            float rayAng = atan(dot(d - tychoDir, B), dot(d - tychoDir, T));
            float rays = pow(max(0.5 + 0.5 * sin(rayAng * 14.0 + 0.8), 0.0), 6.0) * (1.0 - smoothstep(0.18, 0.90, tychoDist)) * smoothstep(0.08, 0.22, tychoDist);

            float grit = vnoise3(d * 28.0) * 0.14 + vnoise3(d * 56.0) * 0.09 + vnoise3(d * 105.0) * 0.05;
            vec3 albedo = mix(vec3(0.56, 0.58, 0.62), vec3(0.11, 0.13, 0.17), sC.y * 0.90);
            albedo = albedo * (0.84 + grit) + vec3(0.15, 0.16, 0.18) * rays * 0.44;
            albedo *= (0.76 + 0.36 * microShadow);

            // 月海微弱玄武岩镜面反光 vs 高地漫反射粗岩
            vec3 V = normalize(cameraPosition - vWorldPos);
            float specMare = pow(max(dot(N, normalize(sun + V)), 0.0), mix(10.0, 28.0, sC.y)) * sC.y * 0.24 * terminator;
            float eLight = max(dot(d, normalize(uEarthGlowDir)), 0.0);
            float rimSun = pow(max(1.0 - max(dot(d, V), 0.0), 0.0), 3.2) * terminator;

            vec3 col = albedo * diff * 1.18 + vec3(0.72, 0.78, 0.88) * specMare;
            col += albedo * uEarthBlue * eLight * 0.095 * (1.0 - terminator * 0.65);
            col += vec3(0.76, 0.84, 0.95) * rimSun * 0.26;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      moonGroup.add(new THREE.Mesh(moonGeo, moonMat));
      group.add(moonGroup);
      tracker.track(moonGeo);
      tracker.track(moonMat);

      // 2) 下方弯曲深蓝行星表面 + 瑞利蓝边大气辉光
      const planetR = 88.0;
      const planetGeo = new THREE.SphereGeometry(planetR, 96, 64);
      const planetMat = new THREE.ShaderMaterial({
        uniforms: {
          uSunDir: { value: new THREE.Vector3(-0.75, 0.42, 0.50).normalize() },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uBlue: { value: makeColor('#1458E8') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uSunDir;
          uniform vec3 uCyan;
          uniform vec3 uBlue;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float ndv = max(dot(N, V), 0.0);
            float rim = pow(max(1.0 - ndv, 0.0), 5.2);
            float limb = pow(max(1.0 - ndv, 0.0), 13.0);
            float sun = smoothstep(-0.18, 0.55, dot(N, normalize(uSunDir)));
            // 大陆深靛蓝 vs 海洋弱镜面反光 + 稀疏旋涡云系 FBM 层次
            float landMask = smoothstep(0.46, 0.56, pbrVNoise3(N * 3.8 + 1.2) * 0.65 + pbrVNoise3(N * 8.5) * 0.35);
            vec3 swirl = N * 5.2 + vec3(sin(N.y * 8.0), 0.0, cos(N.x * 8.0)) * 0.65;
            float cloud = smoothstep(0.55, 0.78, pbrVNoise3(swirl) * 0.65 + pbrVNoise3(swirl * 2.4 + 2.1) * 0.35);
            float oceanSpec = pow(max(dot(N, normalize(normalize(uSunDir) + V)), 0.0), 28.0) * (1.0 - landMask) * (1.0 - cloud);

            vec3 col = mix(vec3(0.002, 0.010, 0.032), vec3(0.006, 0.010, 0.016), landMask);
            col += vec3(0.18, 0.28, 0.44) * cloud * (0.14 + sun * 0.42);
            col += vec3(0.48, 0.72, 1.0) * oceanSpec * 0.32;
            col += uBlue * rim * (0.45 + sun * 0.65);
            col += mix(uCyan, vec3(0.85, 0.96, 1.0), 0.35) * limb * 2.15;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      const planet = new THREE.Mesh(planetGeo, planetMat);
      planet.position.set(-14.0, -98.5, -24.0);
      group.add(planet);
      tracker.track(planetGeo);
      tracker.track(planetMat);

      // 外层透明蓝边瑞利散射大气晕环
      const atmoGeo = new THREE.SphereGeometry(planetR + 3.2, 72, 48);
      atmoMat = new THREE.ShaderMaterial({
        uniforms: {
          uBlue: { value: makeColor('#0A4BFF') },
          uCyan: { value: makeColor('#00D8FF') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uBlue;
          uniform vec3 uCyan;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float rim = pow(max(0.62 - dot(N, V), 0.0), 4.6);
            vec3 col = mix(uBlue, uCyan, clamp(rim * 1.4, 0.0, 1.0)) * rim * 2.15;
            gl_FragColor = vec4(col, clamp(rim * 0.95, 0.0, 0.85));
          }
        `,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const atmo = new THREE.Mesh(atmoGeo, atmoMat);
      atmo.position.copy(planet.position);
      group.add(atmo);
      tracker.track(atmoGeo);
      tracker.track(atmoMat);

      // 3) 48 座液冷 TPU 超算集群机柜方块矩阵舰队 + 喷口尾焰 + 弧形火箭尾迹丝带！
      const podCount = 48;
      const podGeo = new THREE.BoxGeometry(0.95, 2.25, 0.72);
      const podMat = new THREE.ShaderMaterial({
        uniforms: {
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uMetal: { value: makeColor('#0E1726') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vLocal = position;
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uMetal;
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec2 fUV = abs(N.x) > 0.5 ? vLocal.zy : vLocal.xy;
            // 拉丝黑钛外壳 + 横向散热鳍片凹凸槽 + 面板拼缝微铆钉 + 状态微灯珠阵列
            float brush = brushedGrain(fUV, 3.0, 36.0);
            vec2 sr = panelSeamRivet(fUV + vec2(0.5, 1.1), vec2(2.2, 1.4), 6.5);
            float fin = 0.5 + 0.5 * sin(vLocal.y * 42.0);
            vec3 Np = normalize(N + vec3(0.0, (fin - 0.5) * 0.24, 0.0));
            vec3 ibl = studioIBL(reflect(-V, Np), 0.28 + (1.0 - brush) * 0.16);
            float fresnel = pow(max(1.0 - abs(dot(Np, V)), 0.0), 2.4);

            float rackRow = step(0.72, fract(vLocal.y * 5.2)) * (1.0 - smoothstep(0.25, 0.32, abs(fUV.x)));
            float liquidBar = 1.0 - smoothstep(0.24, 0.32, abs(abs(vLocal.x) - 0.30));
            float ledDot = step(0.86, fract(vLocal.y * 9.0)) * step(0.75, pbrH21(floor(fUV * vec2(8.0, 9.0))));
            float bottomGlow = 1.0 - smoothstep(-1.12, -0.2, vLocal.y);
            vec3 col = uMetal * (0.48 + 0.48 * brush) * (1.0 - sr.x * 0.6) + ibl * 0.26;
            col += vec3(0.42, 0.54, 0.68) * (sr.y * 0.26 + fresnel * 0.42);
            col += uCyan * (rackRow * 0.38 + liquidBar * 0.95 + ledDot * 1.15);
            col += mix(uGold, vec3(1.0, 0.92, 0.72), bottomGlow) * bottomGlow * 1.45;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      podMesh = new THREE.InstancedMesh(podGeo, podMat, podCount);
      group.add(podMesh);
      tracker.track(podGeo);
      tracker.track(podMat);

      // 尾部炽金+冰青喷口尾焰锥体（收窄压柔，清晰露出黑色钛金属机柜轮廓！）
      const flameGeo = new THREE.ConeGeometry(0.28, 5.2, 12, 1, true);
      flameGeo.rotateX(Math.PI); // 尖端朝 -Y
      flameGeo.translate(0, -3.6, 0);
      const flameMat = new THREE.ShaderMaterial({
        uniforms: {
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uWhite: { value: makeColor('#FFFFFF') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uWhite;
          varying vec2 vUv;
          void main() {
            // ConeGeometry uv.y=0 在喷口圆底(紧贴机柜)、uv.y=1 在远尾尖端，必须反转！
            float k = clamp(1.0 - vUv.y, 0.0, 1.0);
            vec3 col = mix(uCyan, uGold, smoothstep(0.25, 0.78, k));
            col = mix(col, uWhite, smoothstep(0.78, 1.0, k));
            gl_FragColor = vec4(col * (0.18 + k * 2.05), k * 0.78);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      flameMesh = new THREE.InstancedMesh(flameGeo, flameMat, podCount);
      group.add(flameMesh);
      tracker.track(flameGeo);
      tracker.track(flameMat);

      // 构建两波齐射 TPU 舰队的确定性航线数据（对齐 CTC 62.53s TPU / 63.17s pods！）
      const rng = createSeededRandom(24048);
      podData = [];
      trailLines = [];
      trailMats = [];
      const moonTarget = new THREE.Vector3(17.5, 19.5, -80.0);

      for (let i = 0; i < podCount; i++) {
        const wave = i < 24 ? 0 : 1;
        const idxInWave = i % 24;
        const col = (idxInWave % 6) - 2.5;
        const row = Math.floor(idxInWave / 6) - 1.5;

        const p0 = new THREE.Vector3(
          -18.0 + col * 3.1 + (rng() - 0.5) * 1.4,
          -11.5 - row * 1.4 - wave * 2.5,
          -12.0 - row * 3.6 + (rng() - 0.5) * 1.8
        );
        const p2 = new THREE.Vector3(
          moonTarget.x + col * 3.8 + (rng() - 0.5) * 4.0,
          moonTarget.y - 6.0 + row * 2.6 + (rng() - 0.5) * 3.0,
          moonTarget.z + 24.0 + row * 2.2
        );
        // 抛物弧线控制点（仰冲弧度极为壮美！）
        const p1 = p0.clone().lerp(p2, 0.48);
        p1.y += 14.0 + rng() * 6.0;
        p1.x -= 6.0 + rng() * 4.0;

        const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
        const pts = curve.getPoints(36);
        const tGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const aArr = new Float32Array(pts.length);
        for (let k = 0; k < pts.length; k++) aArr[k] = k / (pts.length - 1);
        tGeo.setAttribute('aT', new THREE.BufferAttribute(aArr, 1));

        const tMat = new THREE.ShaderMaterial({
          uniforms: {
            uHead: { value: 0 },
            uCyan: { value: makeColor(BALMER_HEX.beta) },
            uGold: { value: makeColor(BALMER_HEX.gold) },
          },
          vertexShader: /* glsl */ `
            attribute float aT;
            varying float vT;
            void main() {
              vT = aT;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uHead;
            uniform vec3 uCyan;
            uniform vec3 uGold;
            varying float vT;
            void main() {
              if (vT > uHead) discard;
              float tail = smoothstep(max(uHead - 0.48, 0.0), uHead, vT);
              vec3 col = mix(uCyan, uGold, pow(max(tail, 0.0), 2.5)) * (0.45 + tail * 3.1);
              gl_FragColor = vec4(col, tail * 0.85);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const tLine = new THREE.Line(tGeo, tMat);
        group.add(tLine);
        trailLines.push(tLine);
        trailMats.push(tMat);
        tracker.track(tGeo);
        tracker.track(tMat);

        podData.push({
          curve,
          tLaunch: wave === 0 ? 62.528 + (idxInWave % 6) * 0.025 : 63.168 + (idxInWave % 6) * 0.028,
          spd: 0.62 + rng() * 0.16,
          sc: 0.78 + rng() * 0.36,
          wave,
        });
      }

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { t, localNorm, phase, kick } = extractTiming(state);

      moonGroup.rotation.y = -0.18 + phase * 0.03;
      starObj.material.uniforms.uPhase.value = phase;

      const tmpPos = new THREE.Vector3();
      const tmpTan = new THREE.Vector3();
      const upRef = new THREE.Vector3(0, 1, 0);
      const qAlign = new THREE.Quaternion();

      for (let i = 0; i < podData.length; i++) {
        const d = podData[i];
        const uRaw = (t >= 62.2 && t <= 64.8)
          ? (t - d.tLaunch) * d.spd
          : (localNorm - d.wave * 0.18) * 1.15;
        const u = clamp(uRaw, 0.0, 0.98);
        const active = uRaw >= -0.05 ? 1.0 : 0.0;

        d.curve.getPointAt(u, tmpPos);
        d.curve.getTangentAt(u, tmpTan);
        qAlign.setFromUnitVectors(upRef, tmpTan.normalize());

        dummy.position.copy(tmpPos);
        dummy.quaternion.copy(qAlign);
        dummy.scale.setScalar(d.sc * active);
        dummy.updateMatrix();
        podMesh.setMatrixAt(i, dummy.matrix);

        dummy.scale.set(d.sc * active, d.sc * active * (0.9 + kick * 0.35 + u * 0.45), d.sc * active);
        dummy.updateMatrix();
        flameMesh.setMatrixAt(i, dummy.matrix);

        trailMats[i].uniforms.uHead.value = active > 0.5 ? u : -0.1;
      }
      podMesh.instanceMatrix.needsUpdate = true;
      flameMesh.instanceMatrix.needsUpdate = true;

      // 低机位仰拍行星弧边，跟随整支 TPU 舰队仰冲奔向立体月球！
      const camX = lerp(-24.0, -14.5, smootherstep(0, 1, localNorm));
      const camY = lerp(-4.5, 2.8, smootherstep(0, 1, localNorm));
      const camZ = lerp(24.0, 16.5, smootherstep(0, 1, localNorm));
      const tgtX = lerp(4.0, 14.5, smootherstep(0, 1, localNorm));
      const tgtY = lerp(5.0, 16.5, smootherstep(0, 1, localNorm));

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [camX, camY, camZ],
          target: [tgtX, tgtY, -68.0],
          fov: lerp(54, 48, localNorm),
          roll: lerp(-7.5, 2.5, localNorm),
        },
        postHint: {
          bloomStrength: 0.36,
          bloomThreshold: 1.22,
          anamorphicStrength: 0.12,
          anamorphicColor: BALMER_HEX.beta,
          exposure: 1.10,
          speedLines: 0.0,
          starWarp: 0.0,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 8: orbital_sunrise (S25 · C2-4 The hydrogen dawn's coming soon)
// ---------------------------------------------------------------------------

function createOrbitalSunriseWorld() {
  let group = null;
  let tracker = null;
  let starObj = null;
  let atmoMat = null;
  let planetMat = null;
  let sunGroup = null;
  let flareMat = null;
  let trussGroup = null;

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_orbital_sunrise';

      const backdrop = createVoidBackdrop(230, '#020408', 1.0, tracker);
      group.add(backdrop.mesh);

      starObj = createCleanStarfield(1200, 125, 215, 2508, tracker, 0.88);
      group.add(starObj.points);

      const planetCenter = new THREE.Vector3(0, -76.5, -52.0);
      const R = 70.0;

      // 1) 深暗曲率星球表面（几何经纬细微反光，零随机噪点！）
      const pGeo = new THREE.SphereGeometry(R, 112, 72);
      planetMat = new THREE.ShaderMaterial({
        uniforms: {
          uSunDir: { value: new THREE.Vector3(0.08, 0.25, -1.0).normalize() },
          uGold: { value: makeColor('#FFA828') },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uSunDir;
          uniform vec3 uGold;
          uniform vec3 uCyan;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 sun = normalize(uSunDir);
            float ndv = max(dot(N, V), 0.0);
            float limb = pow(max(1.0 - ndv, 0.0), 5.0);
            float sunAlign = pow(max(dot(N, sun) * 0.5 + 0.5, 0.0), 3.0);

            // 海陆分离：4 层平滑山脉/精细海岸线 + 深海镜面太阳耀斑（告别块状大陆！）
            float elev = pbrVNoise3(N * 3.4 + 0.7) * 0.50
                       + pbrVNoise3(N * 8.2 - 1.3) * 0.25
                       + pbrVNoise3(N * 18.5 + 2.4) * 0.15
                       + pbrVNoise3(N * 39.0 - 0.8) * 0.10;
            float landMask = smoothstep(0.46, 0.59, elev);
            // 2 层柔薄丝缕高空卷云 + 低空柔云带（平滑自然融合）
            vec3 cP = N * 5.2 + vec3(sin(N.y * 9.0 + N.z * 5.0), 0.0, cos(N.x * 7.0)) * 0.78;
            float cLow = smoothstep(0.50, 0.82, pbrVNoise3(cP) * 0.58 + pbrVNoise3(cP * 2.6 + 1.9) * 0.28 + pbrVNoise3(cP * 5.4 - 0.6) * 0.14);
            float cHigh = smoothstep(0.58, 0.88, pbrVNoise3(cP * 1.9 + vec3(3.1, -1.2, 0.5))) * 0.55;
            float cloud = clamp(cLow * 0.75 + cHigh, 0.0, 1.0);
            // 夜半球沿海岸聚类的极细钻石星尘级琥珀城市微光灯群（告别 40px 黄斑！）
            float coastMask = smoothstep(0.38, 0.50, elev) * (1.0 - smoothstep(0.53, 0.68, elev));
            float cityCluster = smoothstep(0.54, 0.78, pbrVNoise3(N * 24.0 + 1.1)) * coastMask * (1.0 - cloud * 0.78);
            float fineGrid = pbrVNoise3(N * 175.0) * 0.55 + pbrVNoise3(N * 310.0 + 3.7) * 0.45;
            float cityDot = smoothstep(0.68, 0.84, fineGrid) * cityCluster;
            // 深海前向太阳耀斑
            float sunGlint = pow(max(dot(reflect(-V, N), sun), 0.0), 32.0) * (1.0 - landMask) * (1.0 - cloud * 0.8);

            vec3 oceanCol = mix(vec3(0.001, 0.008, 0.028), vec3(0.003, 0.018, 0.048), smoothstep(0.30, 0.49, elev));
            vec3 landCol = mix(vec3(0.005, 0.009, 0.014), vec3(0.016, 0.018, 0.022), smoothstep(0.52, 0.76, elev));
            vec3 col = mix(oceanCol, landCol, landMask);
            col += vec3(0.26, 0.42, 0.60) * cloud * (0.06 + sunAlign * 0.34);
            col += mix(uGold, vec3(1.0, 0.94, 0.78), 0.45) * sunGlint * 1.45;
            col += vec3(1.0, 0.70, 0.28) * cityDot * (1.0 - smoothstep(0.45, 0.82, sunAlign)) * 2.15;
            col += vec3(0.02, 0.06, 0.14) * limb * 1.35;
            col += mix(uCyan, uGold, sunAlign) * limb * (0.62 + cloud * 0.32) * 1.85;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      const planet = new THREE.Mesh(pGeo, planetMat);
      planet.position.copy(planetCenter);
      group.add(planet);
      tracker.track(pGeo);
      tracker.track(planetMat);

      // 2) 多层真实感瑞利散射（Rayleigh + Mie）弧形大气辉光带：深靛蓝 → 冰青 → 破晓琥珀金！
      const atmoGeo = new THREE.SphereGeometry(R + 5.8, 112, 72);
      atmoMat = new THREE.ShaderMaterial({
        uniforms: {
          uSunPos: { value: new THREE.Vector3(0, -10.0, -76.0) },
          uIndigo: { value: makeColor('#1435C8') },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uAmber: { value: makeColor('#FF9F1C') },
          uDawn: { value: 0.5 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uSunPos;
          uniform vec3 uIndigo;
          uniform vec3 uCyan;
          uniform vec3 uAmber;
          uniform float uDawn;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            float ndv = abs(dot(N, V));
            // 贴近地平线极强前向 Mie 散射 + 向上渐变瑞利蓝
            float shell = pow(max(1.0 - ndv, 0.0), 3.6) * smoothstep(0.0, 0.35, 1.0 - ndv);
            vec3 sunDir = normalize(uSunPos - vWorldPos);
            float mie = pow(max(dot(-V, sunDir), 0.0), 10.0);
            float midScatter = pow(max(dot(-V, sunDir), 0.0), 2.5);

            vec3 rayleigh = mix(uIndigo, uCyan, smoothstep(0.15, 0.85, ndv * 2.2));
            vec3 col = mix(rayleigh, uAmber, clamp(midScatter * (0.45 + 0.55 * uDawn), 0.0, 1.0));
            col *= (shell * 3.1 + mie * 2.4 * uDawn);
            col += uAmber * mie * (1.2 + uDawn * 2.6);
            gl_FragColor = vec4(col, clamp(shell * 1.45 + mie * 0.65, 0.0, 1.0));
          }
        `,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const atmo = new THREE.Mesh(atmoGeo, atmoMat);
      atmo.position.copy(planetCenter);
      group.add(atmo);
      tracker.track(atmoGeo);
      tracker.track(atmoMat);

      // 3) 破空而出的氢火新星 + 贯穿画面的 Anamorphic 光学光刃！
      sunGroup = new THREE.Group();
      const sunCoreGeo = new THREE.SphereGeometry(2.6, 32, 24);
      const sunCoreMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFFBF0').multiplyScalar(5.2),
      });
      sunGroup.add(new THREE.Mesh(sunCoreGeo, sunCoreMat));
      tracker.track(sunCoreGeo);
      tracker.track(sunCoreMat);

      const flareGeo = new THREE.PlaneGeometry(130.0, 4.4);
      flareMat = new THREE.ShaderMaterial({
        uniforms: {
          uAmber: { value: makeColor('#FFC400') },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uWhite: { value: makeColor('#FFFFFF') },
          uDawn: { value: 0.5 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uAmber;
          uniform vec3 uCyan;
          uniform vec3 uWhite;
          uniform float uDawn;
          varying vec2 vUv;
          void main() {
            float dx = abs(vUv.x - 0.5) * 2.0;
            float dy = abs(vUv.y - 0.5) * 2.0;
            float blade = exp(-dy * dy * 28.0) * pow(max(1.0 - dx, 0.0), 1.65);
            float core = exp(-dx * dx * 22.0 - dy * dy * 10.0);
            vec3 col = mix(uCyan, uAmber, 1.0 - smoothstep(0.12, 0.65, dx)) * blade * 2.8;
            col += uWhite * core * 4.5;
            gl_FragColor = vec4(col * (0.35 + uDawn * 0.95), clamp(blade + core, 0.0, 1.0));
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const flareMesh = new THREE.Mesh(flareGeo, flareMat);
      sunGroup.add(flareMesh);
      group.add(sunGroup);
      tracker.track(flareGeo);
      tracker.track(flareMat);

      // 4) 前景轨道太阳翼实体板 + 硅晶电池栅格 + 支撑桁架（建立空间站级景深层次！）
      trussGroup = new THREE.Group();
      const wingGeo = new THREE.BoxGeometry(16.8, 3.6, 0.08);
      const wingMat = new THREE.ShaderMaterial({
        uniforms: {
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor('#FFC400') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uCyan;
          uniform vec3 uGold;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec2 g = fract(vUv * vec2(16.0, 4.0));
            vec2 bd = min(g, 1.0 - g);
            float cellFrame = 1.0 - smoothstep(0.0, 0.055, min(bd.x, bd.y));
            float busBar = 1.0 - smoothstep(0.0, 0.025, abs(fract(vUv.x * 64.0) - 0.5));
            vec3 ibl = studioIBL(reflect(-V, N), 0.16);
            vec3 col = vec3(0.01, 0.025, 0.06) + ibl * 0.42;
            col += uCyan * busBar * 0.18;
            col += mix(vec3(0.45, 0.58, 0.72), uGold, 0.35) * cellFrame * 0.58;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      const wingMesh = new THREE.Mesh(wingGeo, wingMat);
      wingMesh.position.set(-9.6, 0, 0);
      trussGroup.add(wingMesh);
      tracker.track(wingGeo);
      tracker.track(wingMat);

      const trussPts = [];
      for (let i = 0; i < 8; i++) {
        const x = -18 + i * 2.1;
        trussPts.push(x, -1.9, 0.08, x, 1.9, 0.08, x, -1.9, 0.08, x + 2.1, 1.9, 0.08, x + 2.1, -1.9, 0.08, x, 1.9, 0.08);
      }
      trussPts.push(-18, -1.9, 0.08, -1.2, -1.9, 0.08, -18, 1.9, 0.08, -1.2, 1.9, 0.08);
      const tGeo = new THREE.BufferGeometry();
      tGeo.setAttribute('position', new THREE.Float32BufferAttribute(trussPts, 3));
      const tMat = new THREE.LineBasicMaterial({
        color: '#5B7BA0',
        transparent: true,
        opacity: 0.85,
      });
      trussGroup.add(new THREE.LineSegments(tGeo, tMat));
      trussGroup.position.set(16.0, 3.2, 14.0);
      trussGroup.rotation.set(0.18, -0.42, -0.24);
      group.add(trussGroup);
      tracker.track(tGeo);
      tracker.track(tMat);

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { localNorm, phase, kick } = extractTiming(state);

      // 氢火新星自曲率地平线弧边破晓升起！
      const dawn = smootherstep(0.0, 0.92, localNorm);
      const sunX = lerp(-4.5, 2.2, localNorm);
      const sunY = lerp(-9.8, 0.4, dawn);
      const sunZ = -78.0;
      sunGroup.position.set(sunX, sunY, sunZ);
      sunGroup.scale.setScalar(0.85 + dawn * 0.45 + kick * 0.12);

      atmoMat.uniforms.uSunPos.value.set(sunX, sunY, sunZ);
      atmoMat.uniforms.uDawn.value = 0.25 + dawn * 0.95;
      flareMat.uniforms.uDawn.value = 0.25 + dawn * 0.95;
      planetMat.uniforms.uSunDir.value.set(sunX, sunY + 12.0, sunZ).normalize();
      starObj.material.uniforms.uPhase.value = phase;

      // 轨道前景桁架缓慢滑过
      trussGroup.position.x = lerp(22.0, 11.5, localNorm);

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [lerp(-6.5, 4.5, localNorm), lerp(2.0, 3.6, localNorm), lerp(22.0, 18.0, localNorm)],
          target: [lerp(-1.5, 1.5, localNorm), lerp(-4.8, -1.8, localNorm), -60.0],
          fov: lerp(42, 48, localNorm),
          roll: lerp(-4.2, 2.8, localNorm),
        },
        postHint: {
          bloomStrength: 0.50,
          bloomThreshold: 1.08,
          anamorphicStrength: 0.68,
          anamorphicColor: BALMER_HEX.gold,
          exposure: 1.15,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 9: fiber_canyon (S26–S28 · C2-5 One million tokens / C2-6 warming up)
// ---------------------------------------------------------------------------

function createFiberCanyonWorld() {
  let group = null;
  let tracker = null;
  let towerMat = null;
  let floorMat = null;
  let fiberMats = [];
  let packetMesh = null;
  let packetMat = null;
  let packetData = [];
  let portalMat = null;
  let portalMesh = null;
  const dummy = new THREE.Object3D();

  const CANYON_LEN = 160.0;

  return {
    init(scene, ctx) {
      tracker = createTracker(ctx?.registerDisposable);
      group = new THREE.Group();
      group.name = 'world_fiber_canyon';

      const backdrop = createVoidBackdrop(210, '#020408', 1.0, tracker);
      group.add(backdrop.mesh);

      // 1) 镜面冷黑光纤槽峡谷地板
      const floorGeo = new THREE.PlaneGeometry(36.0, CANYON_LEN + 40);
      floorMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uHeatShift: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uCrimson: { value: makeColor(BALMER_HEX.alpha) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uHeatShift;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uCrimson;
          varying vec3 vWorldPos;
          ${COSMOS_PBR_GLSL}
          void main() {
            vec2 p = vWorldPos.xz;
            // 拉丝金属导轨板接缝 + 高速平行导轨光槽（沿 Z 轴无限推进）
            float zScroll = p.y + uPhase * 42.0;
            float distCam = length(cameraPosition - vWorldPos);
            float wL = clamp(distCam * 0.0018, 0.018, 0.11);
            float lane = abs(fract(p.x * 0.55 - 0.5) - 0.5);
            float lineZ = 1.0 - smoothstep(0.0, wL, lane);
            float dash = step(0.45, fract(zScroll * 0.14));
            float plateSeam = 1.0 - smoothstep(0.0, 0.04, abs(fract(zScroll * 0.18) - 0.5));
            float brush = brushedGrain(vec2(p.x, zScroll * 0.1), 16.0, 1.8);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 ibl = studioIBL(reflect(-V, vec3(0.0, 1.0, 0.0)), 0.24 + (1.0 - brush) * 0.14);

            vec3 accent = mix(uCyan, mix(uGold, uCrimson, smoothstep(0.45, 1.0, uHeatShift)), clamp(uHeatShift, 0.0, 1.0));
            float centerBoost = exp(-abs(p.x) * 0.16);
            vec3 col = vec3(0.001, 0.002, 0.005) + ibl * 0.065 * (1.0 - plateSeam * 0.7);
            col += accent * lineZ * (0.28 + dash * 0.95) * (0.55 + centerBoost * 1.45);
            col += accent * (exp(-abs(p.x) * 0.48) * 0.22 + plateSeam * 0.08);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(0, -10.5, -55);
      group.add(floor);
      tracker.track(floorGeo);
      tracker.track(floorMat);

      // 2) 180 座高耸黑色阳极氧化刀片服务器巨塔（微米级冰青/白/金指示灯矩阵阵列！）
      const towerCount = 180;
      const towerGeo = new THREE.BoxGeometry(2.8, 1.0, 2.8);
      towerGeo.translate(0, 0.5, 0);
      const tMeta = new Float32Array(towerCount * 4);

      towerMat = new THREE.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uHeatShift: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uCrimson: { value: makeColor(BALMER_HEX.alpha) },
          uWhite: { value: makeColor('#F6FAFF') },
        },
        vertexShader: /* glsl */ `
          attribute vec4 aMeta; // (seed, height, side, row)
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec4 vMeta;
          void main() {
            vMeta = aMeta;
            vLocal = position;
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform float uHeatShift;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uCrimson;
          uniform vec3 uWhite;
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec4 vMeta;
          ${COSMOS_PBR_GLSL}

          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            // 精密黑色刀片服务器巨塔：横向托架凹槽 + 散热百叶格栅 + 面板接缝微铆钉 + 拉丝钛高光 + 双色光口！
            float hReal = vLocal.y * vMeta.y;
            vec2 faceUV = abs(N.x) > 0.5 ? vec2(vLocal.z + 1.4, hReal) : vec2(vLocal.x + 1.4, hReal);
            float brush = brushedGrain(faceUV, 4.0, 32.0);
            vec2 sr = panelSeamRivet(faceUV, vec2(0.714, 0.25), 2.4);

            vec2 cell = floor(faceUV * vec2(5.0, 2.8));
            vec2 fuv = fract(faceUV * vec2(5.0, 2.8));
            float ledId = pbrH21(cell + vMeta.x * 13.7);
            // 每排含：刀片面板槽 + 散热百叶细栅 + 双色光纤口指示灯矩阵
            float shelfTray = 1.0 - smoothstep(0.0, 0.11, fuv.y);
            float louver = (0.5 + 0.5 * sin(fuv.x * 37.699)) * step(0.18, fuv.y) * (1.0 - step(0.84, fuv.y)) * step(0.55, ledId);
            float portMask = smoothstep(0.16, 0.24, fuv.x) * (1.0 - smoothstep(0.76, 0.84, fuv.x))
                           * smoothstep(0.36, 0.44, fuv.y) * (1.0 - smoothstep(0.56, 0.64, fuv.y));
            float dualSplit = step(0.5, fract(fuv.x * 2.0));
            float activeWave = 0.55 + 0.45 * sin(uPhase * 4.2 + ledId * 18.0 - vWorldPos.z * 0.15);
            float isOn = step(0.32, ledId) * activeWave;

            vec3 Np = normalize(N + vec3(0.0, (shelfTray - louver * 0.35) * 0.28, (brush - 0.5) * 0.08));
            vec3 ibl = studioIBL(reflect(-V, Np), 0.28 + shelfTray * 0.32);
            float fresnel = pow(max(1.0 - abs(dot(Np, V)), 0.0), 2.8);

            // S26 极冷冰青 -> S27 熔金过热 -> S28 绯红红移！
            vec3 primary = mix(uCyan, mix(uGold, uCrimson, smoothstep(0.45, 1.0, uHeatShift)), clamp(uHeatShift, 0.0, 1.0));
            vec3 portCol = ledId > 0.86 ? uWhite : (dualSplit > 0.5 && ledId > 0.65 ? mix(primary, uGold, 0.65) : primary);

            float ao = (1.0 - sr.x * 0.62 - shelfTray * 0.52 - louver * 0.22);
            vec3 col = vec3(0.010, 0.016, 0.028) * (0.75 + 0.55 * brush) * ao + ibl * 0.12 * ao;
            col += vec3(0.36, 0.48, 0.62) * sr.y * 0.18;
            col += primary * fresnel * 0.42;
            col += portCol * portMask * isOn * (1.28 + uHeatShift * 0.90);
            // 塔身两侧边缘垂直光纤压条
            float edgeBar = smoothstep(1.22, 1.38, abs(faceUV.x - 1.4));
            col += primary * edgeBar * 0.65;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: true,
      });

      const towerMesh = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
      const rng = createSeededRandom(26180);
      for (let i = 0; i < towerCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const layer = Math.floor(i / 2) % 2; // 内排贴近峡谷 + 外排高耸背景
        const row = Math.floor(i / 4);
        const z = 14.0 - row * 3.55;
        const x = side * (9.2 + layer * 4.4 + (rng() - 0.5) * 0.65);
        const h = 24.0 + layer * 14.0 + rng() * 18.0;

        dummy.position.set(x, -10.5, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.0 + layer * 0.35, h, 1.0);
        dummy.updateMatrix();
        towerMesh.setMatrixAt(i, dummy.matrix);

        tMeta[i * 4] = rng();
        tMeta[i * 4 + 1] = h;
        tMeta[i * 4 + 2] = side;
        tMeta[i * 4 + 3] = row;
      }
      towerGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(tMeta, 4));
      towerMesh.instanceMatrix.needsUpdate = true;
      group.add(towerMesh);
      tracker.track(towerGeo);
      tracker.track(towerMat);

      // 3) 28 根上下交错的高速发光光纤主干光缆
      fiberMats = [];
      for (let f = 0; f < 28; f++) {
        const side = f % 2 === 0 ? -1 : 1;
        const yBase = -8.5 + (f / 28) * 30.0;
        const xBase = side * (7.3 + (f % 3) * 0.55);
        const pts = [];
        for (let k = 0; k <= 12; k++) {
          const z = 18.0 - (k / 12) * 165.0;
          const sway = Math.sin(k * 0.65 + f * 0.9) * 0.85;
          pts.push(new THREE.Vector3(xBase + sway, yBase + Math.cos(k * 0.5 + f) * 0.55, z));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const fGeo = new THREE.TubeGeometry(curve, 64, 0.055, 6, false);
        const fMat = new THREE.ShaderMaterial({
          uniforms: {
            uPhase: { value: 0 },
            uHeatShift: { value: 0 },
            uSeed: { value: f * 0.7 },
            uCyan: { value: makeColor(BALMER_HEX.beta) },
            uGold: { value: makeColor(BALMER_HEX.gold) },
            uCrimson: { value: makeColor(BALMER_HEX.alpha) },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uPhase;
            uniform float uHeatShift;
            uniform float uSeed;
            uniform vec3 uCyan;
            uniform vec3 uGold;
            uniform vec3 uCrimson;
            varying vec2 vUv;
            void main() {
              vec3 accent = mix(uCyan, mix(uGold, uCrimson, smoothstep(0.45, 1.0, uHeatShift)), clamp(uHeatShift, 0.0, 1.0));
              float pulse = pow(max(0.5 + 0.5 * sin(vUv.x * 38.0 + uPhase * 14.0 + uSeed), 0.0), 4.0);
              gl_FragColor = vec4(accent * (0.45 + pulse * 3.1), 0.85);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        group.add(new THREE.Mesh(fGeo, fMat));
        fiberMats.push(fMat);
        tracker.track(fGeo);
        tracker.track(fMat);
      }

      // 4) 2,000 颗拉长的高能 Token 光包扑面狂飙穿梭！
      const pCount = 2000;
      const pGeo = new THREE.BoxGeometry(0.06, 0.06, 2.8);
      const pSeed = new Float32Array(pCount);
      packetMat = new THREE.ShaderMaterial({
        uniforms: {
          uHeatShift: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
          uCrimson: { value: makeColor(BALMER_HEX.alpha) },
          uWhite: { value: makeColor('#FFFFFF') },
        },
        vertexShader: /* glsl */ `
          attribute float aSeed;
          varying float vSeed;
          void main() {
            vSeed = aSeed;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uHeatShift;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uCrimson;
          uniform vec3 uWhite;
          varying float vSeed;
          void main() {
            vec3 accent = mix(uCyan, mix(uGold, uCrimson, smoothstep(0.45, 1.0, uHeatShift)), clamp(uHeatShift, 0.0, 1.0));
            vec3 col = vSeed > 0.78 ? mix(accent, uWhite, 0.75) : accent;
            gl_FragColor = vec4(col * 2.45, 0.90);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      packetData = [];
      for (let i = 0; i < pCount; i++) {
        packetData.push({
          x: (rng() - 0.5) * 14.5,
          y: -9.5 + rng() * 28.0,
          z0: rng() * 140.0,
          spd: 28.0 + rng() * 52.0,
          sc: 0.55 + rng() * 1.45,
        });
        pSeed[i] = rng();
      }
      pGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(pSeed, 1));
      packetMesh = new THREE.InstancedMesh(pGeo, packetMat, pCount);
      group.add(packetMesh);
      tracker.track(pGeo);
      tracker.track(packetMat);

      // 5) 峡谷尽头红移绯红聚能门扉（S27–S28 冲口目标！）
      const portalGeo = new THREE.RingGeometry(1.8, 12.0, 48);
      portalMat = new THREE.ShaderMaterial({
        uniforms: {
          uHeatShift: { value: 0 },
          uPhase: { value: 0 },
          uCyan: { value: makeColor(BALMER_HEX.beta) },
          uCrimson: { value: makeColor(BALMER_HEX.alpha) },
          uGold: { value: makeColor(BALMER_HEX.gold) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vLocal;
          void main() {
            vUv = uv;
            vLocal = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uHeatShift;
          uniform float uPhase;
          uniform vec3 uCyan;
          uniform vec3 uCrimson;
          uniform vec3 uGold;
          varying vec2 vUv;
          varying vec3 vLocal;
          void main() {
            float r = length(vLocal.xy);
            float rim = exp(-abs(r - 4.2) * 0.55);
            vec3 col = mix(uCyan, mix(uGold, uCrimson, smoothstep(0.3, 0.9, uHeatShift)), clamp(uHeatShift, 0.0, 1.0));
            col *= rim * (1.2 + uHeatShift * 3.8);
            gl_FragColor = vec4(col, clamp(rim * (0.35 + uHeatShift * 0.65), 0.0, 1.0));
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      portalMesh = new THREE.Mesh(portalGeo, portalMat);
      portalMesh.position.set(0, 1.8, -118.0);
      group.add(portalMesh);
      tracker.track(portalGeo);
      tracker.track(portalMat);

      group.visible = false;
      scene.add(group);
    },

    enter(scene) {
      attachGroup(group, scene);
    },

    leave() {
      detachGroup(group);
    },

    update(state) {
      if (!group) return null;
      const { t, shotId, localNorm, phase, kick } = extractTiming(state);

      // S26 冰青极速 -> S27 熔金过热 -> S28 红移绯红扎入 Act III！
      const isWarm = shotId === 'S27' || (shotId === '' && t >= 69.77 && t < 72.20);
      const isDive = shotId === 'S28' || (shotId === '' && t >= 72.20);
      const heatShift = isDive
        ? lerp(0.68, 1.0, localNorm)
        : isWarm
          ? lerp(0.22, 0.68, localNorm)
          : lerp(0.0, 0.16, localNorm);

      towerMat.uniforms.uPhase.value = phase;
      towerMat.uniforms.uHeatShift.value = heatShift;
      floorMat.uniforms.uPhase.value = phase;
      floorMat.uniforms.uHeatShift.value = heatShift;
      packetMat.uniforms.uHeatShift.value = heatShift;
      portalMat.uniforms.uHeatShift.value = heatShift;
      portalMat.uniforms.uPhase.value = phase;
      for (let i = 0; i < fiberMats.length; i++) {
        fiberMats[i].uniforms.uPhase.value = phase;
        fiberMats[i].uniforms.uHeatShift.value = heatShift;
      }

      // 2,000 颗高能 Token 光包沿 +Z 方向扑面狂飙穿梭（吃单调相位 phase，绝不瞬移）
      const stretch = 1.0 + (isDive ? 2.4 : 1.0) + kick * 0.45;
      for (let i = 0; i < packetData.length; i++) {
        const d = packetData[i];
        const z = ((d.z0 + phase * d.spd) % 140.0) - 118.0;
        dummy.position.set(d.x, d.y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, d.sc * stretch);
        dummy.updateMatrix();
        packetMesh.setMatrixAt(i, dummy.matrix);
      }
      packetMesh.instanceMatrix.needsUpdate = true;

      let camPos, camTarget, fov, roll;
      if (isDive) {
        // S28：18° -> 80° 极限冲刺扎入绯红门扉！
        camPos = [0, lerp(1.6, 1.8, localNorm), lerp(-45.0, -104.0, smootherstep(0, 1, localNorm))];
        camTarget = [0, 1.8, -124.0];
        fov = lerp(18, 80, collapsePinch(localNorm));
        roll = lerp(24, 0, localNorm);
      } else if (isWarm) {
        // S27：+24° 侧倾飙升冲口
        camPos = [lerp(0.8, -0.8, localNorm), lerp(-2.0, 2.2, localNorm), lerp(-8.0, -45.0, localNorm)];
        camTarget = [0, 1.8, -118.0];
        fov = lerp(64, 72, localNorm);
        roll = 24.0;
      } else {
        // S26：峡谷底超光速狂飙穿梭
        camPos = [Math.sin(phase * 0.4) * 1.1, lerp(-3.8, -1.8, localNorm), lerp(10.0, -18.0, localNorm)];
        camTarget = [0, 1.2, -100.0];
        fov = lerp(74, 84, localNorm);
        roll = Math.sin(phase * 0.35) * 6.0;
      }

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: { pos: camPos, target: camTarget, fov, roll },
        postHint: {
          bloomStrength: 0.50,
          bloomThreshold: 1.08,
          anamorphicStrength: isDive ? 0.68 : 0.56,
          anamorphicColor: heatShift > 0.55 ? BALMER_HEX.alpha : heatShift > 0.25 ? BALMER_HEX.gold : BALMER_HEX.beta,
          exposure: 1.16,
        },
      };
    },

    dispose() {
      if (tracker) tracker.disposeAll();
      if (group) group.removeFromParent();
      group = null;
    },
  };
}

// ---------------------------------------------------------------------------
// 总工厂导出（严格遵守统一接口契约）
// ---------------------------------------------------------------------------

export function getShotWorldId(shot) {
  if (!shot) return null;
  if (typeof shot === 'string') return SHOT_ID_TO_WORLD[shot] || null;
  if (typeof shot === 'object' && shot.id && SHOT_ID_TO_WORLD[shot.id]) {
    return SHOT_ID_TO_WORLD[shot.id];
  }
  const t = typeof shot === 'number' ? shot : Number(shot?.start ?? shot?.t);
  if (!Number.isFinite(t)) return null;
  if (t >= 38.87 && t < 41.43) return 'periodic_monolith';
  if (t >= 41.43 && t < 45.94) return 'tokamak_tunnel';
  if (t >= 45.94 && t < 49.70) return 'reasoning_tree';
  if (t >= 49.70 && t < 52.96) return 'spectrograph_hall';
  if (t >= 52.96 && t < 59.13) return 'gravity_well';
  if (t >= 59.13 && t < 62.53) return 'fusion_core_layers';
  if (t >= 62.53 && t < 64.13) return 'tpu_moon_launch';
  if (t >= 64.13 && t < 66.45) return 'orbital_sunrise';
  if (t >= 66.45 && t < 74.08) return 'fiber_canyon';
  return null;
}

export function createWorldCosmosC2(ctx = {}) {
  const worlds = {
    periodic_monolith: createPeriodicMonolithWorld(ctx),
    tokamak_tunnel: createTokamakTunnelWorld(ctx),
    reasoning_tree: createReasoningTreeWorld(ctx),
    spectrograph_hall: createSpectrographHallWorld(ctx),
    gravity_well: createGravityWellWorld(ctx),
    fusion_core_layers: createFusionCoreLayersWorld(ctx),
    tpu_moon_launch: createTpuMoonLaunchWorld(ctx),
    orbital_sunrise: createOrbitalSunriseWorld(ctx),
    fiber_canyon: createFiberCanyonWorld(ctx),
  };

  return {
    worlds,
    getShotWorldId,
    dispose() {
      for (const id of Object.keys(worlds)) {
        try {
          worlds[id].dispose?.();
        } catch {
          // ignore dispose error
        }
      }
    },
  };
}
