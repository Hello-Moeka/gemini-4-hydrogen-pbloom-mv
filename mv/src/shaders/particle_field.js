/**
 * 无状态确定性百万级 GPU Curl-Noise 粒子场着色器
 * 亮点：绝不使用 Ping-Pong 随机状态或 Math.random()，任意跳转时间 t 像素 100% 确定性复现！
 * 双层构成：
 *   1) Points 微尘/量子概率云层（高达 1,000,000 粒子）
 *   2) Instanced 速度矢量拉伸光丝层（60,000 高光拖尾粒子，电影 Niagara 质感！）
 */

import { COMMON_NOISE_GLSL } from './common_noise.js';
import { BALMER_SPECTRUM_GLSL } from './balmer_spectrum.js';

export const PARTICLE_POINTS_VERT = /* glsl */ `
precision highp float;

in vec4 aSeed; // x,y,z = 确定性随机种子[0,1], w = 层级权重[0,1]

uniform float uTime;
uniform float uSimTime;
uniform float uMode; // 0:singularity, 1:orbital, 2:accretion, 3:supernova, 4:dawn
uniform float uSpread;
uniform float uSwirl;
uniform float uAttractor;
uniform float uShockwave;
uniform float uSpeed;
uniform float uSize;
uniform float uOpacity;
uniform float uCountRatio;
uniform float uDawnLift;
uniform vec3 uBurstOrigin;

uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uAccentColor;
uniform float uAudioKick;
uniform float uWarpStreak;
uniform float uAudioSnare;
uniform float uAudioHihat;
uniform float uAudioVocal;
uniform float uAudioCentroid;
uniform float uFocusDist;
uniform float uPixelRatio;

out vec3 vColor;
out float vAlpha;
out float vSoftness;

${COMMON_NOISE_GLSL}
${BALMER_SPECTRUM_GLSL}

vec3 computeParticlePos(vec4 seed, float t, out float bandId, out float energyOut) {
  float s1 = seed.x;
  float s2 = seed.y;
  float s3 = seed.z;
  float layer = seed.w;
  bandId = s1;
  energyOut = 0.3 + 0.7 * s3;

  // 球面均匀初始方向
  float phi = s1 * TAU;
  float cosT = s2 * 2.0 - 1.0;
  float sinT = sqrt(max(1.0 - cosT * cosT, 0.0));
  vec3 dir = vec3(sinT * cos(phi), cosT, sinT * sin(phi));

  vec3 pos = vec3(0.0);

  if (uMode < 0.5) {
    // 0: Singularity（Act I 深空冷冽星尘 + 1s¹ 稀疏微云）
    float r = mix(1.35, 11.5, pow(s3, 0.78)) * uSpread;
    float orbitAng = phi + t * (0.045 + 0.08 * (1.0 - layer)) * uSpeed;
    pos = vec3(sinT * cos(orbitAng), cosT * 0.85, sinT * sin(orbitAng)) * r;
    pos += fastCurl3(pos * 0.32, t * 0.35) * (0.35 + uSwirl * 0.55);
    energyOut = mix(0.28, 1.0, pow(1.0 - clamp((r - 1.2) / 10.0, 0.0, 1.0), 1.6));
  } else if (uMode < 1.5) {
    // 1: Orbital（Act II 2p_z / 3d_z² 量子跃迁云瓣 + 晶格吸引环）
    float lobe = (s3 > 0.32) ? 1.0 : 0.0;
    float r = mix(1.1, 4.6, pow(layer, 0.82)) * uSpread;
    // 偶极/四极量子分布偏移
    float angularMod = mix(abs(cosT), abs(3.0 * cosT * cosT - 1.0) * 0.65, 0.55);
    r *= (0.45 + 1.15 * angularMod);
    float ang = phi + t * (0.28 + 0.38 / max(r, 0.8)) * uSpeed;
    vec3 orbP = vec3(sinT * cos(ang), cosT * 1.28, sinT * sin(ang)) * r;
    // 32% 粒子聚合成精密赤道/斜交共振环
    float ringR = mix(2.8, 7.6, s3) * uSpread;
    float rAng = phi + t * (0.35 + (1.0 - s3) * 0.25) * uSpeed;
    vec3 ringP = vec3(cos(rAng) * ringR, (layer - 0.5) * 0.35, sin(rAng) * ringR);
    pos = mix(ringP, orbP, lobe);
    pos += fastCurl3(pos * 0.55, t * 0.55) * (0.22 + uSwirl * 0.45);
    energyOut = 0.45 + 0.55 * angularMod;
  } else if (uMode < 2.5) {
    // 2: Accretion（Act III 黑洞吸积盘漩涡 + 临界向心坍缩）
    float rBase = mix(1.25, 11.2, pow(s3, 0.62)) * uSpread;
    float pull = clamp(uAttractor, 0.0, 1.0);
    float r = max(rBase * (1.0 - pull * 0.36), 1.05);
    float kepler = (1.65 / pow(max(r, 0.65), 0.72)) * uSpeed;
    float ang = phi + t * kepler;
    float h = (layer - 0.5) * (0.25 + 0.095 * r * r * 0.14);
    pos = vec3(cos(ang) * r, h, sin(ang) * r);
    // 盘面微倾呈现电影透视
    pos.yz *= rot2(0.24);
    pos.xy *= rot2(-0.18);
    pos += fastCurl3(pos * 0.48, t * 0.9) * (0.18 + uSwirl * 0.42);
    energyOut = exp(-(r - 1.2) * 0.28) * 1.15;
  } else if (uMode < 3.5) {
    // 3: Supernova（Act IV 丝滑三条巴耳末极光磁场丝带 — 收紧管径，彻底告别喷枪碎点噪点！）
    float arm = floor(s1 * 3.0);
    bandId = (arm + 0.5) / 3.0;
    float phase = fract(layer + t * 0.085 * uSpeed);
    float r = mix(0.75, 18.5, pow(phase, 0.72)) * uSpread + uShockwave * 0.85 * (0.3 + 0.7 * phase);
    float spiral = arm * (TAU / 3.0) + r * 0.36 - t * 0.42 * uSpeed;
    // 极紧密管径 + 柔和连续弧线，彻底消灭近景圆珠泡泡感！
    float tubeSpread = mix(0.08, 1.15, pow(phase, 0.92)) * (s2 - 0.5);
    float tubeY = (s3 - 0.5) * mix(0.10, 1.55, phase);
    pos = uBurstOrigin + vec3(cos(spiral) * r - sin(spiral) * tubeSpread, tubeY, sin(spiral) * r + cos(spiral) * tubeSpread);
    pos += fastCurl3(pos * 0.22, t * 0.65) * (0.42 + uSwirl * 0.65);
    energyOut = (1.0 - phase * 0.45) * (1.0 + uShockwave * 0.45);
  } else {
    // 4: Dawn（Act V 稀疏温润朝露微烬缓缓升空）
    float yCycle = fract(s2 + t * 0.032 * uSpeed);
    float x = (s1 - 0.5) * 24.0 * uSpread + sin(t * 0.35 + s3 * 25.0) * 0.85;
    float z = (s3 - 0.5) * 16.0 * uSpread - 2.0;
    float y = mix(-4.5, 6.8, yCycle);
    pos = vec3(x, y, z) + fastCurl3(vec3(x, y, z) * 0.24, t * 0.25) * 0.4;
    energyOut = sin(yCycle * PI);
  }

  return pos;
}

void main() {
  // 按幕动态分配粒子数量（不重构 Buffer！）
  if (aSeed.w > uCountRatio) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vColor = vec3(0.0);
    vSoftness = 1.0;
    return;
  }

  float bandId;
  float pEnergy;
  vec3 worldPos = computeParticlePos(aSeed, uSimTime, bandId, pEnergy);

  // Kick 轻微径向呼吸
  if (uAudioKick > 0.01 && uMode < 3.5) {
    worldPos *= 1.0 + uAudioKick * 0.038 * smoothstep(10.0, 1.0, length(worldPos));
  }

  vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  float depth = -mvPos.z;
  if (depth < 0.2) {
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  // 丝滑融合光斑尺寸（近景弧带大半径超柔羽化融成无缝极光流体，零圆珠泡泡！）
  float isRibbon = step(2.5, uMode) * step(uMode, 3.5);
  float coc = clamp(abs(depth - uFocusDist) * 0.095, 0.0, 1.0);
  float nearMelt = smoothstep(14.0, 4.0, depth) * isRibbon;
  float baseSz = uSize * mix(1.45, 3.85, isRibbon) * (0.76 + 1.15 * pow(aSeed.z, 2.2)) * uPixelRatio;
  float ptSize = (baseSz * 13.5 / max(depth, 0.8)) * (1.0 + coc * 1.45 + nearMelt * 0.95);
  gl_PointSize = clamp(ptSize, mix(2.2, 11.0, isRibbon), mix(36.0, 76.0, isRibbon));
  vSoftness = mix(mix(0.62, 0.94, coc), 1.0, isRibbon);

  // 光谱着色（巴耳末三线丝带 / 主题渐变 / Act V 暖金朝露）
  vec3 col;
  if (uMode > 2.5 && uMode < 3.5) {
    if (bandId < 0.33) col = mix(BALMER_ALPHA * 1.18, vec3(1.0, 0.80, 0.52), 0.32);
    else if (bandId < 0.66) col = mix(BALMER_BETA * 1.22, vec3(0.84, 0.97, 1.0), 0.20);
    else col = mix(BALMER_GAMMA * 1.15, BALMER_BETA * 0.55, 0.28);
  } else if (uMode > 3.5) {
    col = mix(vec3(0.85, 0.62, 0.28), vec3(0.18, 0.68, 0.82), step(0.55, aSeed.x));
    col = mix(col, vec3(0.12, 0.14, 0.19), 0.28 * uDawnLift);
  } else {
    col = mix(uPrimaryColor, uSecondaryColor, clamp(aSeed.x * 1.1 + uAudioCentroid * 0.2, 0.0, 1.0));
    col = mix(col, uAccentColor, smoothstep(0.86, 0.99, aSeed.z) * (0.5 + 0.25 * uAudioHihat));
  }

  // 柔和微高光星点（降低锐利闪烁噪点）
  float hotSpark = smoothstep(0.975, 0.998, aSeed.y);
  col = mix(col, vec3(1.0, 0.97, 0.92), hotSpark * 0.35);

  float fadeDepth = smoothstep(0.35, 2.0, depth) * smoothstep(36.0, 13.0, depth);
  // 更大更软的羽化光斑叠融 -> 单体大幅降不透明度形成无砂砾极光流体！
  float densityScale = mix(0.28, 0.055, clamp(uCountRatio, 0.0, 1.0));
  vColor = col * (0.24 + pEnergy * 0.42 + uAudioVocal * 0.10);
  vAlpha = uOpacity * fadeDepth * pEnergy * densityScale * (1.0 - coc * 0.45) * mix(0.35, 0.92, aSeed.z) * mix(1.0, 0.28, isRibbon) * mix(1.0, 0.58, nearMelt);
}
`;

export const PARTICLE_POINTS_FRAG = /* glsl */ `
precision highp float;

in vec3 vColor;
in float vAlpha;
in float vSoftness;
out vec4 fragColor;

void main() {
  vec2 cxy = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(cxy, cxy);
  if (r2 > 1.0) discard;

  // 超柔液态丝绸光学散斑（近景彻底无缝融合，零圆点边缘！）
  float gauss = exp(-r2 * mix(3.2, 1.15, vSoftness)) * pow(smoothstep(1.0, 0.04, r2), 1.55);
  float a = clamp(gauss * vAlpha, 0.0, 1.0);
  if (a < 0.0008) discard;

  fragColor = vec4(vColor, a);
}
`;

// 速度矢量对齐拖尾光丝（InstancedBufferGeometry 4 顶点 quad）
export const PARTICLE_STREAKS_VERT = /* glsl */ `
precision highp float;

in vec4 aSeed;

uniform float uSimTime;
uniform float uMode;
uniform float uSpread;
uniform float uSpeed;
uniform float uOpacity;
uniform float uCountRatio;
uniform float uShockwave;
uniform vec2 uResolution;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uAccentColor;
uniform float uAudioKick;
uniform float uWarpStreak;

out vec2 vUv;
out vec3 vColor;
out float vAlpha;

${COMMON_NOISE_GLSL}
${BALMER_SPECTRUM_GLSL}

vec3 streakPos(vec4 seed, float t) {
  float s1 = seed.x, s2 = seed.y, s3 = seed.z;
  float phi = s1 * TAU;
  if (uWarpStreak > 0.05) {
    // PRISM_FLYTHROUGH 超光速激光流丝（沿 Z 轴迎面掠过，零噪点！）
    float zCycle = fract(seed.w + t * 0.42 * uSpeed);
    float r = mix(1.05, 8.2, pow(s3, 0.65));
    float ang = phi + sin(s2 * TAU) * 0.18;
    float z = mix(-28.0, 9.5, zCycle);
    return vec3(cos(ang) * r, sin(ang) * r * 0.72, z);
  }
  if (uMode < 2.5) {
    // 轨道 / 吸积盘切向流光
    float r = mix(1.6, 10.2, pow(s3, 0.65)) * uSpread;
    float spd = (uMode > 1.5 ? 2.1 : 0.72) / pow(max(r, 0.7), 0.65) * uSpeed;
    float ang = phi + t * spd;
    float y = (s2 - 0.5) * (uMode > 1.5 ? 0.55 : 2.8);
    vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
    if (uMode > 1.5) {
      p.yz *= rot2(0.24);
      p.xy *= rot2(-0.18);
    }
    return p;
  }
  // Supernova 辐射飞逸光丝
  float phase = fract(seed.w + t * 0.22 * uSpeed);
  float arm = floor(s1 * 3.0);
  float r = mix(0.8, 22.0, phase) * uSpread + uShockwave * 0.95;
  float ang = arm * (TAU / 3.0) + r * 0.28 - t * 0.48 * uSpeed + (s2 - 0.5) * 0.65;
  return vec3(cos(ang) * r, (s3 - 0.5) * r * 0.48, sin(ang) * r);
}

void main() {
  vUv = uv;
  if (aSeed.w > uCountRatio || uMode > 3.5 || (uMode < 0.5 && uWarpStreak < 0.05)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    vColor = vec3(0.0);
    return;
  }

  vec3 p0 = streakPos(aSeed, uSimTime);
  vec3 p1 = streakPos(aSeed, uSimTime + 0.045);

  vec4 c0 = projectionMatrix * modelViewMatrix * vec4(p0, 1.0);
  vec4 c1 = projectionMatrix * modelViewMatrix * vec4(p1, 1.0);
  if (c0.w <= 0.2 || c1.w <= 0.2) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  vec2 ndc0 = c0.xy / c0.w;
  vec2 ndc1 = c1.xy / c1.w;
  vec2 vel = ndc1 - ndc0;
  float vLen = length(vel);
  vec2 dir = vLen > 1e-5 ? (vel / vLen) : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);

  float streakLen = clamp(vLen * (1.65 + uAudioKick * 0.65 + uWarpStreak * 2.2) + mix(0.016, 0.068, uWarpStreak), 0.012, mix(0.18, 0.44, uWarpStreak));
  float widthPx = (0.0022 + aSeed.z * 0.0026) * (uResolution.y / 1080.0) * mix(0.88, 1.35, uWarpStreak);
  vec2 off = dir * (position.x * streakLen) + perp * (position.y * widthPx * vec2(uResolution.y / uResolution.x, 1.0));

  gl_Position = vec4((ndc0 + off) * c0.w, c0.z, c0.w);

  vec3 col = mix(uPrimaryColor, uSecondaryColor, aSeed.x);
  if (uMode > 2.5) {
    float arm = floor(aSeed.x * 3.0);
    col = arm < 0.5 ? BALMER_ALPHA * 1.02 : (arm < 1.5 ? BALMER_BETA * 1.02 : vec3(1.0, 0.78, 0.38) * 1.02);
  }
  vColor = col * (0.48 + uAudioKick * 0.22);
  vAlpha = uOpacity * (0.14 + 0.28 * aSeed.z) * smoothstep(2.4, 0.8, length(ndc0));
}
`;

export const PARTICLE_STREAKS_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
in vec3 vColor;
in float vAlpha;
out vec4 fragColor;

void main() {
  // 丝滑极光流丝包络（柔和无硬线闪烁）
  float along = smoothstep(0.0, 0.32, vUv.x) * smoothstep(1.0, 0.14, vUv.x);
  float across = exp(-pow((vUv.y - 0.5) * 2.45, 2.0));
  float a = along * across * vAlpha;
  if (a < 0.002) discard;
  fragColor = vec4(vColor, a);
}
`;
