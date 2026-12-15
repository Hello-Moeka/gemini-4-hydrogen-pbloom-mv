/**
 * 核心英雄资产：氢星棱镜单体（The Hydrogen Monolith / Singularity Prism）
 * 100% 原创 GLSL SDF Raymarching + 体积量子电子云 (1s¹ → 2p_z → 3d_z²)
 * + 5 波长真实折射色散 (直接扭曲采样 RT_Back 中的星云与 Plane B 巨构文字!)
 * + 薄膜干涉精密陀螺游标环 + 引力透镜吸积盘 + Act V 雪花石膏水滴棱镜
 */

import { COMMON_NOISE_GLSL } from './common_noise.js';
import { BALMER_SPECTRUM_GLSL } from './balmer_spectrum.js';

export const HERO_PRISM_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const HERO_PRISM_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSimTime;

// 相机基矢（世界空间）
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamForward;
uniform float uCamFov;

// 英雄资产世界变换
uniform vec3 uHeroPos;
uniform mat3 uHeroRot;
uniform mat3 uHeroInvRot;
uniform float uHeroScale;
uniform float uVisible;

// 量子电子云与晶体造型参数
uniform float uOrbital1s;
uniform float uOrbital2p;
uniform float uOrbital3d;
uniform float uShellFold;
uniform float uShellOpacity;
uniform float uRefractionStrength;
uniform float uDispersion;
uniform float uEnergy;
uniform float uCausticsIntensity;
uniform float uAccretionMode;
uniform float uFragmentBurst;
uniform float uDropletMode;
uniform float uDawnFactor;
uniform float uHdrBoost;
uniform float uSilhouetteMode;

// 游标陀螺环参数
uniform float uRingVisible;
uniform float uRingSpeed;
uniform float uRingTilt;
uniform float uRingScale;
uniform vec3 uRingColor;

// 色彩与音频
uniform vec3 uCoreColor;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uAccentColor;
uniform float uAudioKick;
uniform float uAudioSnare;
uniform float uAudioHihat;
uniform float uAudioVocal;
uniform float uAudioCentroid;

// 背景缓冲 RT_Back（含星云 + 黑体星空 + Plane B 巨构文字，供物理色散折射！）
uniform sampler2D uBackTex;

// 渲染模式：0 = HDR 色彩与折射输出，1 = RT_HeroMask 遮挡剪影输出
uniform int uMaskOnly;
uniform int uRaySteps;

${COMMON_NOISE_GLSL}
${BALMER_SPECTRUM_GLSL}

// 晶体外壳 SDF：锐利双锥切割钻石光学棱镜 -> 爆裂切片 -> 清透水滴棱镜
float sdCrystalShell(vec3 pLocal) {
  float burst = uFragmentBurst;
  vec3 p = pLocal;

  // Act V 水滴棱镜：俐落优雅的切面泪滴钻石棱镜（避免圆软白坨）
  if (uDropletMode > 0.001) {
    vec3 pd = p;
    pd.y += 0.10 * uDropletMode;
    float taper = mix(1.0, clamp(1.12 - pd.y * 0.62, 0.22, 1.38), uDropletMode);
    pd.xz /= taper;
    // 锐利八面切面 + 极微倒角
    float dFacet = sdOctahedron(pd * vec3(1.06, 0.88, 1.06), 1.24);
    float dCore = sdOctahedron(vec3(pd.x * 0.7071 - pd.z * 0.7071, pd.y, pd.x * 0.7071 + pd.z * 0.7071) * vec3(1.04, 0.90, 1.04), 1.30);
    float dDrop = smaxPoly(dFacet, dCore - 0.08, 0.035);
    if (uDropletMode > 0.995) return dDrop;
    vec3 qMix = abs(p);
    float dOctA = sdOctahedron(p, 1.38);
    float dOctB = sdOctahedron(vec3(p.x * 0.7071 - p.z * 0.7071, p.y * 0.92, p.x * 0.7071 + p.z * 0.7071), 1.44);
    float dStd = smaxPoly(dOctA, dOctB - 0.06, 0.03);
    return mix(dStd, dDrop, uDropletMode);
  }

  // 精密双锥八面体切割钻石（拒绝圆枕方糖感与顶部尖刺！）
  float breath = 1.0 + uAudioKick * 0.038;
  float rOct = 1.46 * breath;

  // 两组互转 45° 的八面体 + 轻微腰部六方切割形成博物馆级 16 切面棱镜
  vec3 pRot = p;
  pRot.xz *= rot2(0.785398); // 45°
  float dA = sdOctahedron(p * vec3(1.02, 0.86, 1.02), rOct);
  float dB = sdOctahedron(pRot * vec3(1.02, 0.88, 1.02), rOct * 1.03);
  float d = smaxPoly(dA, dB - 0.075, 0.028);

  // 递归折面：仅增加外沿精雕斜面，绝不撕裂顶面
  if (uShellFold > 0.01) {
    float foldA = 0.785398 * 0.5;
    vec3 pf = p;
    pf.xz *= rot2(foldA);
    pf.xy *= rot2(0.18 * uShellFold);
    float dC = sdOctahedron(pf * vec3(1.08, 0.82, 1.08), rOct * 1.09);
    d = smaxPoly(d, dC - 0.06 * uShellFold, 0.022);
    // 水平精密赤道倒角腰线
    float girdle = abs(p.y) - (0.98 * breath);
    d = smaxPoly(d, girdle, 0.045);
  }

  // Act IV 爆裂切片：棱镜面之间张开精密光隙（保留几何锋利度）
  if (burst > 0.001) {
    float crack = abs(sin(p.x * 4.4 + p.y * 3.1 + uSimTime * 0.5) * cos(p.z * 4.1 - p.y * 3.6));
    d += smoothstep(0.24, 0.01, crack) * burst * 0.24;
    d -= burst * 0.08;
  }

  return d;
}

vec3 calcCrystalNormal(vec3 p) {
  const float e = 0.0022;
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * sdCrystalShell(p + k.xyy * e) +
    k.yyx * sdCrystalShell(p + k.yyx * e) +
    k.yxy * sdCrystalShell(p + k.yxy * e) +
    k.xxx * sdCrystalShell(p + k.xxx * e) +
    vec3(1e-6)
  );
}

// 射线与球体解析求交（用于加速包围球与体积云起止）
vec2 intersectSphere(vec3 ro, vec3 rd, float radius) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - radius * radius;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

// 精密薄膜干涉陀螺环（解析平面环交点 + 蚀刻巴耳末刻度，锐利零锯齿！）
vec4 traceVernierRing(vec3 roLocal, vec3 rdLocal, float radius, float thickness, vec3 normal, float rotPhase, float ringIdx) {
  float denom = dot(rdLocal, normal);
  if (abs(denom) < 1e-4) return vec4(0.0);
  float t = -dot(roLocal, normal) / denom;
  if (t <= 0.0) return vec4(0.0);

  vec3 hit = roLocal + rdLocal * t;
  // 构建环平面正交基底
  vec3 helper = abs(normal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tang = normalize(cross(normal, helper));
  vec3 bitang = normalize(cross(normal, tang));

  float x = dot(hit, tang);
  float y = dot(hit, bitang);
  float r = length(vec2(x, y));
  float ang = atan(y, x) + rotPhase;

  float radialDist = abs(r - radius);
  float mainLine = smoothstep(thickness, thickness * 0.18, radialDist);

  // 外缘双轨细游标刻度（Balmer 波长刻度尺）
  float tickBand = smoothstep(thickness * 4.5, thickness * 0.5, abs(r - (radius + thickness * 3.1)));
  float tickMajor = smoothstep(0.965, 0.995, cos(ang * (24.0 + ringIdx * 12.0)));
  float tickMinor = smoothstep(0.92, 0.985, cos(ang * (96.0 + ringIdx * 48.0))) * 0.45;
  float arcMask = smoothstep(-0.35, 0.85, sin(ang * (2.0 + ringIdx) + uSimTime * 0.35));

  // 4 个巴耳末高亮游标指针节点
  float nodeH = smoothstep(0.992, 0.999, cos(ang * 4.0 + ringIdx * 1.17)) * smoothstep(thickness * 6.5, thickness * 1.1, radialDist);
  float alpha = max(mainLine * (0.68 + 0.32 * arcMask), tickBand * (tickMajor + tickMinor) * 0.55) + nodeH * 0.9;
  alpha = clamp(alpha, 0.0, 1.0);
  if (alpha < 0.002) return vec4(0.0);

  // 物理薄膜干涉虹彩（OPD 随视角与声学频谱质心变化）
  float cosV = abs(denom);
  float opd = 380.0 + 340.0 * sin(ang * 2.0 + ringIdx * 2.1 + uAudioCentroid * 3.0) + uAudioHihat * 90.0;
  vec3 irid = thinFilmIridescence(opd, cosV);
  vec3 baseRing = mix(uRingColor, irid, 0.48 + 0.25 * uDawnFactor);

  // 暗底高能微亮；亮底（Act V）收敛为精致曜墨金属丝线
  vec3 darkCol = baseRing * (1.15 + nodeH * (1.8 + uAudioHihat * 1.1) + uAudioSnare * 0.45);
  vec3 dawnCol = mix(vec3(0.06, 0.07, 0.11), irid * 0.72, 0.38);
  vec3 col = mix(darkCol, dawnCol, uDawnFactor);

  return vec4(col, alpha * clamp(t * 0.001 + 1.0, 0.0, 1.0));
}

// 内部体积量子电子云积分（高步数丝绒平滑，零盐胡椒步进噪点！）
vec4 marchQuantumCore(vec3 roLocal, vec3 rdLocal, float tStart, float tEnd, float jitter) {
  int steps = int(clamp(float(uRaySteps) * 0.85, 42.0, 72.0));
  float segLen = max(tEnd - tStart, 0.0);
  if (segLen <= 0.001) return vec4(0.0);
  float dt = segLen / float(steps);

  vec3 acc = vec3(0.0);
  float trans = 1.0;
  vec3 lightDir = normalize(vec3(0.55, 0.68, 0.48));
  float phase = hgPhase(dot(rdLocal, lightDir), 0.58);

  for (int i = 0; i < 72; i++) {
    if (i >= steps) break;
    float t = tStart + (float(i) + mix(0.5, jitter, 0.18)) * dt;
    vec3 p = roLocal + rdLocal * t;
    float r = length(p);

    // 量子概率密度 1s¹ / 2p_z / 3d_z²（丝缕高对比）
    float qd = hydrogenOrbitalDensity(p * 1.15, uOrbital1s, uOrbital2p, uOrbital3d);
    float wisp = ridgedFbm(p * 2.85 + vec3(0.0, -uSimTime * 0.28, uSimTime * 0.19));
    float dens = qd * (0.32 + 1.05 * wisp);

    // 锐利小型针尖星核（保留四周清澈折射玻璃空间！）
    float nucleus = exp(-r * r * (24.0 - uAudioKick * 4.5)) * (0.85 + 0.45 * uEnergy);
    float innerHalo = exp(-r * r * 6.8) * 0.18;
    float totalDens = dens + nucleus * 0.72 + innerHalo;

    if (totalDens > 0.002) {
      float sigma = totalDens * (0.85 + uEnergy * 0.25);
      // 色彩层次：深饱和外瓣光谱色 -> 明亮高纯内瓣 -> 针尖炽白核
      vec3 cOuter = mix(uPrimaryColor, uSecondaryColor, clamp(wisp * 1.25, 0.0, 1.0));
      vec3 cMid = mix(cOuter, uCoreColor, clamp(innerHalo * 3.0 + dens * 0.55, 0.0, 1.0));
      vec3 emit = mix(cMid, vec3(1.0, 0.96, 0.90), clamp(nucleus * 1.2, 0.0, 0.92));

      float scatter = 0.65 + phase * 1.05;
      float boost = (0.46 + uEnergy * 0.52 + uAudioVocal * 0.28 + uAudioKick * 0.24) * mix(1.0, 1.55, uHdrBoost);
      acc += trans * emit * totalDens * dt * boost * scatter;
      trans *= exp(-sigma * dt * 0.68);
      if (trans < 0.04) break;
    }
  }
  return vec4(min(acc, vec3(mix(3.2, 6.2, uHdrBoost))), 1.0 - trans);
}

// 5 波长真实折射色散采样 RT_Back（清晰扭曲 Plane B 巨构文字并分离精致光谱边缘！）
vec3 sampleDispersedBackground(vec2 screenUv, vec3 normalView, float f0Weight) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float baseShift = (0.048 + uRefractionStrength * 0.088) * (1.0 + uAudioVocal * 0.14);
  float dispSpread = (0.018 + uDispersion * 0.048) * (1.0 + uAudioSnare * 0.26);

  vec3 accum = vec3(0.0);
  vec3 weightSum = vec3(0.0);
  for (int k = 0; k < 5; k++) {
    float u = float(k) / 4.0;
    float iorDelta = (u - 0.5) * 2.0;
    vec2 refrOff = normalView.xy * (baseShift + iorDelta * dispSpread);
    refrOff.x /= aspect;
    vec2 sampleUv = clamp(screenUv - refrOff, vec2(0.002), vec2(0.998));
    vec3 sCol = texture(uBackTex, sampleUv).rgb;
    vec3 w = spectrumSample(u);
    w = mix(w, vec3(0.24), 0.28);
    accum += sCol * w;
    weightSum += w;
  }
  return accum / max(weightSum, vec3(0.01)) * mix(1.04, 1.28, f0Weight);
}

void main() {
  if (uVisible <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 uv = vUv;
  vec2 ndc = uv * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalf = tan(radians(uCamFov) * 0.5);
  vec3 rdWorld = normalize(uCamForward + uCamRight * (ndc.x * aspect * tanHalf) + uCamUp * (ndc.y * tanHalf));
  vec3 roWorld = uCamPos;

  // 转入英雄局部坐标系
  vec3 roLocal = uHeroInvRot * ((roWorld - uHeroPos) / max(uHeroScale, 0.01));
  vec3 rdLocal = normalize(uHeroInvRot * rdWorld);

  float jitter = 0.5 + (ign(gl_FragCoord.xy) - 0.5) * 0.25;

  // ---------------- 1. 精密陀螺游标环（最多 3 层，交叉景深） ----------------
  vec3 ringCol = vec3(0.0);
  float ringAlpha = 0.0;
  float ringFrontMask = 0.0;

  if (uRingVisible > 0.001) {
    float rScale = uRingScale;
    float s = uSimTime * uRingSpeed;
    float tilt = uRingTilt;

    // 环 1：主赤道巴耳末游标环
    vec3 n1 = normalize(vec3(sin(s * 0.19) * 0.25, cos(tilt * 0.8 + 0.35), sin(tilt * 0.8 + 0.35)));
    vec4 r1 = traceVernierRing(roLocal, rdLocal, 2.02 * rScale, 0.016, n1, s * 0.35, 0.0);

    // 环 2：倾角陀螺副环
    vec3 n2 = normalize(vec3(cos(s * 0.23) * 0.72, 0.52 + 0.22 * sin(s * 0.17), sin(s * 0.23) * 0.65));
    vec4 r2 = traceVernierRing(roLocal, rdLocal, 2.38 * rScale, 0.013, n2, -s * 0.28 + 1.1, 1.0);

    // 环 3：外层精密观测子午环
    vec3 n3 = normalize(vec3(sin(s * 0.13 + 0.8) * 0.88, -0.35, cos(s * 0.13 + 0.8) * 0.85));
    vec4 r3 = traceVernierRing(roLocal, rdLocal, 2.84 * rScale, 0.010, n3, s * 0.16 + 2.4, 2.0);

    vec4 rings[3];
    rings[0] = r1; rings[1] = r2; rings[2] = r3;
    for (int i = 0; i < 3; i++) {
      float ra = rings[i].a * uRingVisible;
      ringCol = mix(ringCol, rings[i].rgb, ra);
      ringAlpha = max(ringAlpha, ra * 0.92);
    }
    ringFrontMask = clamp(ringAlpha, 0.0, 1.0);
  }

  // ---------------- 2. Act III 相对论引力吸积盘 ----------------
  vec3 accDiskCol = vec3(0.0);
  float accDiskAlpha = 0.0;
  if (uAccretionMode > 0.005) {
    vec3 diskNormal = normalize(vec3(0.18, 0.96, 0.20));
    float dDen = dot(rdLocal, diskNormal);
    if (abs(dDen) > 1e-4) {
      float dtPlane = -dot(roLocal, diskNormal) / dDen;
      if (dtPlane > 0.0) {
        vec3 dh = roLocal + rdLocal * dtPlane;
        float dr = length(dh);
        if (dr > 1.05 && dr < 4.9) {
          float ang = atan(dh.z, dh.x);
          float swirl = fbm4(vec3(dr * 2.1 - uSimTime * 0.65, cos(ang * 3.0 + dr * 2.4 - uSimTime * 1.4), sin(ang * 3.0 + dr * 2.4 - uSimTime * 1.4)));
          float band = smoothstep(1.05, 1.42, dr) * smoothstep(4.9, 2.05, dr);
          float innerHot = exp(-(dr - 1.25) * (dr - 1.25) * 2.4);
          // 多普勒轻微亮暗不对称（电影级黑洞质感！）
          float doppler = 0.72 + 0.55 * clamp(dot(normalize(vec3(-dh.z, 0.0, dh.x)), -rdLocal), -1.0, 1.0);
          vec3 dCol = mix(BALMER_ALPHA * 1.8, vec3(1.0, 0.66, 0.22) * 2.4, innerHot);
          dCol = mix(dCol, BALMER_BETA * 1.35, smoothstep(0.76, 0.96, swirl) * 0.14); // 冷暖青红对冲
          float dA = clamp(band * (0.35 + 0.9 * swirl) * uAccretionMode * 0.86, 0.0, 1.0);
          accDiskCol = dCol * dA * doppler * (1.1 + uAudioKick * 0.45);
          accDiskAlpha = dA * 0.82;
        }
      }
    }
  }

  // ---------------- 3. 晶体壳 SDF Raymarching ----------------
  vec2 bound = intersectSphere(roLocal, rdLocal, 2.25);
  float crystalHit = 0.0;
  float tHit = 1e5;
  vec3 hitPosLocal = vec3(0.0);

  if (bound.y > 0.0 && uShellOpacity > 0.01) {
    float t = max(bound.x, 0.0);
    int maxSteps = clamp(uRaySteps, 32, 96);
    for (int i = 0; i < 96; i++) {
      if (i >= maxSteps) break;
      vec3 p = roLocal + rdLocal * t;
      float d = sdCrystalShell(p);
      if (d < 0.0028) {
        crystalHit = 1.0;
        tHit = t;
        hitPosLocal = p;
        break;
      }
      t += max(d * 0.88, 0.012);
      if (t > bound.y) break;
    }
  }

  // 遮挡剪影模式（RT_HeroMask 输出供 Plane F Behind 穿插遮挡！）
  if (uMaskOnly == 1) {
    float coreProx = 0.0;
    vec2 coreSph = intersectSphere(roLocal, rdLocal, 1.15);
    if (coreSph.y > 0.0) coreProx = smoothstep(1.15, 0.35, length(roLocal + rdLocal * max(coreSph.x, 0.0) + (rdLocal * max(coreSph.y - max(coreSph.x, 0.0), 0.0) * 0.5)));
    float heroMask = clamp(max(crystalHit * uShellOpacity, coreProx * 0.85), 0.0, 1.0);
    fragColor = vec4(heroMask, ringFrontMask, clamp(max(heroMask, ringFrontMask), 0.0, 1.0), 1.0);
    return;
  }

  // ---------------- 4. 体积量子电子云（S48/S49 掏空核心让位 P(doom)→P(bloom)! 海报！） ----------------
  vec2 coreBounds = intersectSphere(roLocal, rdLocal, 1.65);
  vec4 coreVol = vec4(0.0);
  float coreGate = smoothstep(0.02, 0.18, uEnergy);
  if (coreBounds.y > 0.0 && coreGate > 0.005) {
    coreVol = marchQuantumCore(roLocal, rdLocal, max(coreBounds.x, 0.0), coreBounds.y, jitter) * coreGate;
  }

  // ---------------- 5. 玻璃折射、菲涅耳反射、内部焦散、合成 ----------------
  vec3 finalRgb = vec3(0.0);
  float finalAlpha = 0.0;

  if (crystalHit > 0.5) {
    vec3 nLocal = calcCrystalNormal(hitPosLocal);
    vec3 nWorld = normalize(uHeroRot * nLocal);
    vec3 nView = vec3(dot(nWorld, uCamRight), dot(nWorld, uCamUp), dot(nWorld, uCamForward));

    float cosTheta = clamp(abs(dot(nLocal, -rdLocal)), 0.0, 1.0);
    float fres = fresnelSchlick(cosTheta, mix(0.055, 0.085, uDawnFactor));

    // 真实 5 波长折射 RT_Back（含 Plane B 巨构背景文字！）
    vec3 refracted = sampleDispersedBackground(uv, nView, fres);

    // 晶体内部 Voronoi 焦散光脉
    float vEdge = voronoiEdge(hitPosLocal * 2.55 + vec3(uSimTime * 0.08, -uSimTime * 0.05, 0.0));
    float caustic = pow(clamp(1.0 - vEdge * 2.8, 0.0, 1.0), 3.0) * uCausticsIntensity;
    vec3 causticCol = mix(uPrimaryColor, uSecondaryColor, clamp(nLocal.y * 0.5 + 0.5, 0.0, 1.0)) * caustic * 0.85;

    // 主定向光 + 边缘补光高光（博物馆级切割宝石镜面锐度！）
    vec3 keyDir = normalize(uHeroInvRot * normalize(vec3(0.58, 0.72, 0.42)));
    vec3 rimDir = normalize(uHeroInvRot * normalize(vec3(-0.75, 0.25, -0.60)));
    vec3 halfKey = normalize(keyDir - rdLocal);
    vec3 halfRim = normalize(rimDir - rdLocal);
    float specKey = pow(max(dot(nLocal, halfKey), 0.0), 220.0);
    float specRim = pow(max(dot(nLocal, halfRim), 0.0), 68.0);

    // 切面几何锐边检测（利用法线与正交轴夹角制造微光雕刻棱线！）
    vec3 nAbs = abs(nLocal);
    float edgeHighlight = smoothstep(0.08, 0.005, abs(nAbs.x - nAbs.y)) * 0.45
                        + smoothstep(0.08, 0.005, abs(nAbs.y - nAbs.z)) * 0.38
                        + smoothstep(0.08, 0.005, abs(nAbs.x - nAbs.z)) * 0.38;
    edgeHighlight = clamp(edgeHighlight, 0.0, 1.0);

    // 薄膜干涉掠射金属边（保留巴耳末独立纯光谱色，不被白底墨色覆盖！）
    vec3 iridEdge = thinFilmIridescence(460.0 + 280.0 * nLocal.y + 180.0 * nLocal.x + uAudioCentroid * 160.0, cosTheta);
    vec3 specBand = spectrumSample(clamp(nLocal.x * 0.38 + nLocal.y * 0.32 + 0.5, 0.0, 1.0));
    vec3 envTint = mix(mix(uPrimaryColor, uSecondaryColor, 0.5), iridEdge, 0.62);

    // 暗底切割蓝宝石/石英玻璃：强全内反射暗面对比 + 清晰折射 Plane B 巨构文字 + 针尖星核（去淡紫磨砂雾！）
    float shellA = clamp(max(uShellOpacity * 0.92, 0.62) + fres * 0.20, 0.0, 0.98);
    float darkFacetDot = dot(nLocal, normalize(vec3(0.55, 0.62, 0.45)));
    float darkTir = smoothstep(0.25, -0.62, darkFacetDot);
    vec3 glassAbsorb = mix(vec3(0.88, 0.94, 1.0), vec3(0.18, 0.26, 0.42), darkTir * 0.72);
    vec3 glassBodyTint = mix(uSecondaryColor, uPrimaryColor, clamp(nLocal.y * 0.5 + 0.5, 0.0, 1.0)) * 0.06;
    float specBoost = mix(1.0, 3.1, uHdrBoost);
    vec3 shellDark = (refracted * glassAbsorb + glassBodyTint) * shellA
                   + coreVol.rgb * (0.72 + 0.24 * (1.0 - fres))
                   + causticCol * 0.48 * shellA * mix(1.0, 2.0, uHdrBoost)
                   + envTint * (fres * (1.15 + uEnergy * 0.45) + edgeHighlight * 0.56) * mix(1.0, 2.15, uHdrBoost)
                   + specBand * fres * 0.48 * mix(1.0, 2.25, uHdrBoost)
                   + vec3(1.0, 0.98, 0.95) * (specKey * 2.8 * specBoost + specRim * 1.15 * mix(1.0, 2.0, uHdrBoost));

    // V2 SILHOUETTE_RIM：内部压成 0.03 nits 深邃纯黑剪影，刃口拉爆 950–1150 nits 巴耳末电弧！
    if (uSilhouetteMode > 0.01) {
      vec3 silBody = vec3(0.0004, 0.0006, 0.0012);
      vec3 silRim = mix(uPrimaryColor, uAccentColor, 0.35) * (pow(fres, 1.35) * 4.8 + edgeHighlight * 2.8) + vec3(1.0, 0.98, 0.94) * specRim * 4.2;
      shellDark = mix(shellDark, silBody + silRim, uSilhouetteMode);
    }

    // Act V 洁净室钛白精密光学实验台上的蓝宝石/石英氢星棱镜：
    // 强石墨/银锐利折光切面交替 + 深曜光学全内反射口袋 + 纤细巴耳末激光焦散（告别淡冰糖塑料感！）
    vec3 obsidianFacet = vec3(0.012, 0.018, 0.030);
    vec3 graphitePocket = vec3(0.055, 0.075, 0.112);
    vec3 silverFacet = vec3(0.58, 0.66, 0.77);
    float facetDir = dot(nLocal, normalize(vec3(0.58, 0.62, 0.48)));
    float sideContrast = dot(nLocal, normalize(vec3(-0.72, 0.18, 0.65)));
    float tirDark = smoothstep(0.14, -0.45, facetDir);
    float pocket = smoothstep(0.32, 0.78, sideContrast) * 0.82;
    float rimDark = smoothstep(0.38, 0.88, 1.0 - cosTheta);
    float internalSplit = clamp(max(tirDark * 0.92, pocket), 0.0, 0.96);

    // V4 洁净室蓝宝石棱镜精密微切面增强：收紧亮面高光防止右切面平白过曝，凸显内部折射阶跃与焦散光脉
    float microBevel = smoothstep(0.055, 0.008, abs(fract(dot(hitPosLocal, vec3(2.8, 1.9, -2.4))) - 0.5));
    float specRimD = pow(max(dot(nLocal, halfRim), 0.0), 112.0);
    float highFacetGuard = smoothstep(0.55, 0.95, facetDir);
    vec3 absorbedBg = refracted * mix(vec3(0.74, 0.82, 0.90), vec3(0.09, 0.14, 0.24), clamp(internalSplit * 0.88 + rimDark * 0.58, 0.0, 1.0));
    absorbedBg *= (1.0 - highFacetGuard * 0.18);
    vec3 facetMetallic = mix(silverFacet, graphitePocket, internalSplit);
    facetMetallic = mix(facetMetallic, vec3(0.36, 0.46, 0.62), highFacetGuard * 0.34);
    facetMetallic = mix(facetMetallic, obsidianFacet, smoothstep(0.56, 0.92, rimDark) * 0.88);
    facetMetallic += vec3(0.90, 0.95, 1.0) * microBevel * 0.13 * (1.0 - internalSplit * 0.45);

    vec3 dawnPrismCaustic = mix(iridEdge, specBand, 0.74);
    float causticMask = smoothstep(0.14, 0.78, edgeHighlight * 1.3 + fres * 0.85) * (0.48 + 0.52 * smoothstep(-0.35, 0.45, -nLocal.y));
    float dawnLaserBoost = mix(1.08, 3.05, uHdrBoost);
    vec3 shellDawn = mix(absorbedBg, facetMetallic, 0.50 + internalSplit * 0.28)
                   + causticCol * 0.22 * (1.0 - internalSplit * 0.45)
                   + dawnPrismCaustic * causticMask * dawnLaserBoost * 0.62
                   + obsidianFacet * edgeHighlight * 0.36
                   + vec3(0.88, 0.94, 1.0) * specRimD * 0.88
                   + vec3(1.0, 0.99, 0.97) * specKey * mix(1.45, 3.35, uHdrBoost);
    shellDawn = mix(shellDawn, obsidianFacet, smoothstep(0.74, 0.96, 1.0 - cosTheta) * 0.88);
    float dawnAlpha = clamp(max(shellA, 0.92 + rimDark * 0.08), 0.0, 1.0);

    finalRgb = mix(shellDark, shellDawn, uDawnFactor);
    finalAlpha = mix(clamp(max(shellA, fres * 0.65 + edgeHighlight * 0.25), 0.0, 1.0), dawnAlpha, uDawnFactor);
  } else {
    // 晶壳未命中区域：体积量子电子云自发光直接预乘叠加（不错误暗化后景星空）
    finalRgb = coreVol.rgb * mix(1.0, 0.22, uDawnFactor);
    finalAlpha = clamp(coreVol.a * mix(0.28, 0.18, uDawnFactor), 0.0, 1.0);
  }

  // 叠合吸积盘（Act III）与陀螺游标环（预乘 Alpha）
  finalRgb += accDiskCol * (1.0 - crystalHit * 0.32);
  finalAlpha = clamp(max(finalAlpha, accDiskAlpha * 0.52), 0.0, 1.0);

  if (ringAlpha > 0.002) {
    finalRgb = finalRgb * (1.0 - ringAlpha * 0.85) + ringCol * ringAlpha * mix(1.08, 0.96, uDawnFactor);
    finalAlpha = clamp(finalAlpha + ringAlpha * (1.0 - finalAlpha), 0.0, 1.0);
  }

  fragColor = vec4(max(finalRgb, vec3(0.0)) * uVisible, clamp(finalAlpha * uVisible, 0.0, 1.0));
}
`;
