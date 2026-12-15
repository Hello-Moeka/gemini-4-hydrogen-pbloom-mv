/**
 * 10 阶 HDR RGBA16F 电影后处理着色器套件
 * - Pass 4: 径向冲击波运动模糊（仅强击帧启用）
 * - Pass 5: Panavision Anamorphic 水平拉丝光学眩光（仅高能 HDR > 3.2）
 * - Pass 6: Dual-Kawase 能量守恒多级 Bloom（软膝阈值 >= 1.15）
 * - Pass 7: Plane F 穿插合成（Plane F Behind 受 RT_HeroMask 遮挡 + Plane F 前景微融 Bloom）
 * - Pass 8–10: 动态宽银幕遮幅 + HUD + 径向色差 CA + 暗角 + ACES Filmic + Lift/Gamma/Gain
 *             + 确定性暗部加权胶片颗粒 + Interleaved Gradient Noise 蓝噪声抖动
 *             + 转场特效（Aperture Ring / Prism Dive / Balmer Slit / Fusion Pinch / Luminance Veil）
 */

import { COMMON_NOISE_GLSL } from './common_noise.js';

export const FULLSCREEN_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// 1. 亮部提取（软膝阈值，避免廉价大糊块）
export const BRIGHT_EXTRACT_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uThreshold;
uniform float uSoftKnee;

void main() {
  vec3 c = texture(uTex, vUv).rgb;
  // 防 NaN / 极端奇点过曝洗屏
  c = min(max(c, vec3(0.0)), vec3(6.5));
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = uThreshold * uSoftKnee + 1e-5;
  float soft = clamp(luma - uThreshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee);
  float contrib = max(soft, luma - uThreshold) / max(luma, 1e-5);
  fragColor = vec4(c * contrib, 1.0);
}
`;

// 2. Dual-Kawase 下采样（能量守恒 5-tap）
export const KAWASE_DOWN_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uHalfPixel;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 4.0;
  sum += texture(uTex, vUv - uHalfPixel).rgb;
  sum += texture(uTex, vUv + uHalfPixel).rgb;
  sum += texture(uTex, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
  sum += texture(uTex, vUv - vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
  fragColor = vec4(sum / 8.0, 1.0);
}
`;

// 3. Dual-Kawase 上采样（平滑 8-tap）
export const KAWASE_UP_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uHalfPixel;

void main() {
  vec3 sum = vec3(0.0);
  sum += texture(uTex, vUv + vec2(-uHalfPixel.x * 2.0, 0.0)).rgb;
  sum += texture(uTex, vUv + vec2(-uHalfPixel.x, uHalfPixel.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2(0.0, uHalfPixel.y * 2.0)).rgb;
  sum += texture(uTex, vUv + vec2(uHalfPixel.x, uHalfPixel.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2(uHalfPixel.x * 2.0, 0.0)).rgb;
  sum += texture(uTex, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2(0.0, -uHalfPixel.y * 2.0)).rgb;
  sum += texture(uTex, vUv + vec2(-uHalfPixel.x, -uHalfPixel.y)).rgb * 2.0;
  fragColor = vec4(sum / 12.0, 1.0);
}
`;

// 4. Panavision Anamorphic 水平拉丝光学眩光（仅高能 HDR > 3.2）
export const ANAMORPHIC_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform vec3 uFlareTint;
uniform float uStepScale;

void main() {
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  // 25-tap 连续高密度水平指数拉丝采样（配合预滤波 bloomDown 源，彻底根治等距方块鬼影！）
  for (int i = -12; i <= 12; i++) {
    float fi = float(i);
    float w = exp(-abs(fi) * 0.19);
    vec2 uv = clamp(vUv + vec2(fi * uTexelSize.x * uStepScale, 0.0), vec2(0.001), vec2(0.999));
    vec3 c = min(max(texture(uTex, uv).rgb, vec3(0.0)), vec3(16.0));
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float hot = max(luma - uThreshold, 0.0) / max(luma, 1e-4);
    acc += c * hot * w;
    wSum += w;
  }
  fragColor = vec4((acc / max(wSum, 1e-4)) * uFlareTint, 1.0);
}
`;

// 5. 最终电影合成与调色 Pass（含快门模糊、Bloom、Anamorphic、Plane F 穿插、遮幅、HUD、CA、ACES、颗粒与抖动）
export const FINAL_COMPOSITE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform sampler2D uAnamorphicTex;
uniform sampler2D uMaskTex;
uniform sampler2D uPlaneFTex;
uniform sampler2D uPlaneFScrimTex;
uniform sampler2D uPlaneFBehindTex;
uniform sampler2D uHudTex;

uniform vec2 uResolution;
uniform float uTime;
uniform float uFrameIndex;

// 后处理参数
uniform float uExposure;
uniform float uBloomStrength;
uniform float uAnamorphicStrength;
uniform float uChromaticAberration;
uniform float uRadialBlur;
uniform float uVignette;
uniform float uGrainStrength;
uniform float uWhiteFlash;
uniform float uVacuumDim;
uniform float uDawnFactor;
uniform float uPlaneFBlend;
uniform float uDepthMaskOpacity;

// 调色 Lift / Gamma / Gain
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;

// 动态宽银幕遮幅（归一化像素坐标 [0, 0.5]）
uniform float uLetterboxRatio;
uniform float uFrameStrokeAlpha;

// 转场控制（0:none, 1:aperture_ring, 2:prism_dive, 3:balmer_slit, 4:fusion_pinch, 5:luminance_veil）
uniform int uTransitionType;
uniform float uTransitionProgress;

// V2 燃系电影动态打击与冲击帧（Whip Pan / Zoom Punch / Speed Lines / STUTTER_STROBE Impact Frame）
uniform float uWhipBlur;
uniform vec2 uWhipDir;
uniform float uZoomPunch;
uniform float uSpeedLines;
uniform vec3 uSpeedLineColor;
uniform int uImpactMode;
uniform float uImpactAmt;
uniform float uTakeoverText;

${COMMON_NOISE_GLSL}

vec3 sampleSceneCA(vec2 uv, float caAmt, float radBlur, float whipAmt, vec2 whipDir) {
  vec2 centered = uv - 0.5;
  float r2 = dot(centered, centered);
  vec2 caDir = centered * caAmt * (0.25 + r2 * 4.5);

  // V2：Whip Pan 方向性拉丝动态模糊（峰值 ~28px @ 1080p）
  if (whipAmt > 0.01) {
    vec3 wAcc = vec3(0.0);
    float aspectFix = 1.0;
    vec2 wStep = whipDir * whipAmt * 0.0155 * aspectFix;
    for (int i = -3; i <= 3; i++) {
      float fi = float(i) / 3.0;
      vec2 suv = clamp(uv + wStep * fi, 0.001, 0.999);
      float rr = texture(uSceneTex, clamp(suv + caDir * 1.6, 0.001, 0.999)).r;
      float gg = texture(uSceneTex, suv).g;
      float bb = texture(uSceneTex, clamp(suv - caDir * 1.6, 0.001, 0.999)).b;
      wAcc += vec3(rr, gg, bb);
    }
    return wAcc / 7.0;
  }

  if (radBlur <= 0.001) {
    float rr = texture(uSceneTex, clamp(uv + caDir, 0.001, 0.999)).r;
    float gg = texture(uSceneTex, uv).g;
    float bb = texture(uSceneTex, clamp(uv - caDir, 0.001, 0.999)).b;
    return vec3(rr, gg, bb);
  }

  // 7-tap 冲击径向快门运动模糊
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float f = float(i) / 6.0 - 0.5;
    vec2 suv = clamp(uv + centered * f * radBlur * 0.16, 0.001, 0.999);
    float rr = texture(uSceneTex, clamp(suv + caDir, 0.001, 0.999)).r;
    float gg = texture(uSceneTex, suv).g;
    float bb = texture(uSceneTex, clamp(suv - caDir, 0.001, 0.999)).b;
    acc += vec3(rr, gg, bb);
  }
  return acc / 7.0;
}

// 纯代码极净径向光学速度线（零噪点颗粒！）
float computeSpeedLines(vec2 pA, float t, float amount) {
  if (amount <= 0.01) return 0.0;
  float r = length(pA);
  float ang = atan(pA.y, pA.x);
  float maskR = smoothstep(0.24, 0.72, r);
  float s1 = pow(max(0.0, sin(ang * 44.0 + floor(t * 24.0) * 1.7)), 26.0);
  float s2 = pow(max(0.0, cos(ang * 72.0 - floor(t * 30.0) * 2.3)), 34.0);
  float pulse = 0.55 + 0.45 * sin(r * 16.0 - t * 28.0 + ang * 3.0);
  return (s1 * 0.65 + s2 * 0.50) * maskR * pulse * amount;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 pA = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
  float dist = length(pA);

  // ---------- 1. 转场几何 UV 扰动与光学叠加 ----------
  float trP = clamp(uTransitionProgress, 0.0, 1.0);
  vec2 sceneUv = uv;
  vec3 trOverlay = vec3(0.0);
  float extraCA = 0.0;
  float extraBlur = 0.0;

  if (uTransitionType == 1) {
    // Aperture Ring Wipe (Act I -> II)：H-beta 冰青光环穿镜
    float ringR = mix(0.02, 1.35, trP * trP * (3.0 - 2.0 * trP));
    float ringEdge = exp(-pow((dist - ringR) * 24.0, 2.0)) * sin(trP * PI);
    sceneUv = uv - normalize(pA + vec2(1e-5)) * ringEdge * 0.035;
    trOverlay += vec3(0.14, 0.85, 1.0) * ringEdge * 2.2;
    extraCA += ringEdge * 0.006;
  } else if (uTransitionType == 2) {
    // Prism Refraction Dive (Act II -> III)：穿晶色散隧道
    float bell = sin(trP * PI);
    extraBlur += bell * 0.85;
    extraCA += bell * 0.014;
    sceneUv = (uv - 0.5) * (1.0 - bell * 0.22) + 0.5;
    trOverlay += mix(vec3(0.16, 0.72, 1.0), vec3(1.0, 0.22, 0.34), trP) * bell * 0.35;
  } else if (uTransitionType == 3) {
    // Balmer Slit Wipe：四条窄光谱垂直光缝
    float bell = sin(trP * PI);
    float s1 = exp(-pow((uv.x - (trP * 1.4 - 0.2)) * 45.0, 2.0));
    float s2 = exp(-pow((uv.x - (trP * 1.4 - 0.26)) * 55.0, 2.0));
    float s3 = exp(-pow((uv.x - (trP * 1.4 - 0.31)) * 60.0, 2.0));
    trOverlay += (vec3(0.95, 0.16, 0.30) * s1 + vec3(0.17, 0.83, 0.91) * s2 + vec3(0.29, 0.39, 0.94) * s3) * bell * 1.35;
  } else if (uTransitionType == 4) {
    // Fusion Pinch & Vacuum Flash (Act III -> IV)：奇点夹断 -> 真空暗场 -> 炽白撕裂
    if (trP < 0.55) {
      float k = trP / 0.55;
      sceneUv = (uv - 0.5) * mix(1.0, 1.0 + k * 0.12, k) + 0.5;
      float pin = exp(-dist * dist * (12.0 + k * 90.0)) * k;
      trOverlay += vec3(1.0, 0.82, 0.52) * pin * 3.8;
    } else {
      float k = (trP - 0.55) / 0.45;
      float shock = exp(-pow((dist - k * 1.25) * 18.0, 2.0)) * (1.0 - k);
      trOverlay += vec3(1.0, 0.94, 0.80) * shock * 2.6;
      extraCA += shock * 0.008;
    }
  } else if (uTransitionType == 5) {
    // Luminance Veil Dissolve (Act IV -> V)：温润珍珠光幕漫溢
    float bell = sin(trP * PI);
    trOverlay += vec3(0.95, 0.94, 0.91) * bell * 0.52;
    extraBlur += bell * 0.32;
  }

  // ---------- 2. 采样 3D HDR + Bloom + Anamorphic + V2 Whip/Zoom/SpeedLines ----------
  float zoomScale = 1.0 - uZoomPunch * 0.075;
  vec2 zUv = clamp((sceneUv - 0.5) * zoomScale + 0.5, 0.001, 0.999);
  vec3 sceneHdr = sampleSceneCA(zUv, uChromaticAberration + extraCA + uZoomPunch * 0.008, uRadialBlur + extraBlur + uZoomPunch * 0.72, uWhipBlur, uWhipDir);
  vec3 bloomHdr = texture(uBloomTex, zUv).rgb;
  vec3 anamHdr = texture(uAnamorphicTex, zUv).rgb;

  float bloomEff = min(uBloomStrength, 0.48) * mix(0.78, 0.14, uDawnFactor);
  float anamEff = min(uAnamorphicStrength, 0.65) * mix(0.84, 0.10, uDawnFactor);

  float spLines = computeSpeedLines(pA, uTime, uSpeedLines * (1.0 - uDawnFactor));
  vec3 hdr = sceneHdr + bloomHdr * bloomEff + anamHdr * anamEff + trOverlay + uSpeedLineColor * spLines * 1.15;

  // ---------- 3. Plane F Behind（受 RT_HeroMask 遮挡，实现文字与棱镜环前后穿梭！） ----------
  vec4 maskVal = texture(uMaskTex, uv);
  vec4 pfBack = texture(uPlaneFBehindTex, uv);
  if (pfBack.a > 0.001) {
    float occlude = clamp(maskVal.b * uDepthMaskOpacity, 0.0, 1.0);
    float visA = pfBack.a * (1.0 - occlude);
    vec3 pbLin = srgbToLinear(pfBack.rgb / max(pfBack.a, 0.0001));
    hdr = mix(hdr, pbLin * mix(1.06, 0.98, uDawnFactor), visA);
  }

  // ---------- 4. 曝光 + 分幕 Lift/Gamma/Gain 调色 + ACES Filmic ----------
  hdr *= uExposure;
  hdr = max(hdr * (1.0 - uVacuumDim), vec3(0.0));
  // 防与 Impact Frame 叠加洗成纯白板！仅在非冲击帧下给受控极短白刃脉冲
  float flashAllow = uImpactMode > 0 && uImpactAmt > 0.2 ? 0.0 : 1.0;
  hdr += vec3(1.0, 0.97, 0.91) * min(uWhiteFlash, 0.42) * 1.55 * flashAllow;

  // 线性域微幅调色（杜绝破损渐变）
  vec3 graded = hdr + uLift;
  graded = max(graded, vec3(0.0));
  graded = pow(graded, vec3(1.0) / max(vec3(1.0) + uGamma, vec3(0.4)));
  graded *= (vec3(1.0) + uGain);

  // Act V 亮底雪花石膏暖白保护：防止 ACES 将 #F4F2EE 压灰暗沉
  vec3 mappedDark = acesFilmic(graded);
  vec3 mappedDawn = mix(graded / (graded + vec3(0.08)), acesFilmic(graded * 1.15), 0.35);
  vec3 col = mix(mappedDark, clamp(mappedDawn, 0.0, 1.0), uDawnFactor * 0.72);

  // V2：后 ACES 极净高反差 Impact Frame（零 dFdx 噪点颗粒！纯黑墨 × 高纯巴耳末激光海报！）
  if (uImpactMode > 0 && uImpactAmt > 0.01) {
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float hi = smoothstep(0.26, 0.62, luma);
    float mid = smoothstep(0.08, 0.30, luma);
    vec3 impCol;
    if (uImpactMode == 1) {
      // 极黑墨底 + 锐利冷白刃（JUST #1）
      impCol = mix(vec3(0.01, 0.012, 0.02), vec3(0.98, 0.99, 1.0), hi);
    } else if (uImpactMode == 2) {
      // H-α 绯红高反差（JUST #2 / Outro）：暗底压纯酒红黑，高光爆切炽白绯红
      impCol = mix(vec3(0.14, 0.008, 0.032), vec3(1.0, 0.04, 0.24), mid);
      impCol = mix(impCol, vec3(1.0, 0.88, 0.92), smoothstep(0.72, 0.94, luma) * 0.72);
    } else if (uImpactMode == 3) {
      // H-β 冰青高反差（JUST #3）
      impCol = mix(vec3(0.006, 0.022, 0.045), vec3(0.0, 0.96, 1.0), mid);
      impCol = mix(impCol, vec3(0.92, 0.99, 1.0), smoothstep(0.72, 0.94, luma) * 0.72);
    } else {
      // Fusion Gold 熔金核爆（FOOM! / BOOM / Drop！）——极净液态黑金，零砂砾噪点！
      impCol = mix(vec3(0.018, 0.011, 0.004), vec3(1.0, 0.74, 0.04), hi);
      impCol = mix(impCol, vec3(1.0, 0.97, 0.86), smoothstep(0.74, 0.95, luma) * 0.78);
    }
    col = mix(col, impCol, uImpactAmt * 0.76);
  }

  // ---------- 5. 暗角 Vignette（极克制） ----------
  float vig = 1.0 - smoothstep(0.48, 1.12, dist) * uVignette * mix(1.0, 0.25, uDawnFactor);
  col *= vig;

  // ---------- 6. sRGB 转换 ----------
  col = linearToSrgb(col);

  // ---------- 7. Plane F 前景锐利 4K 双语字幕（叠加微量 Bloom 光学微融，避免死贴感！） ----------
  vec4 pf = texture(uPlaneFTex, uv);
  if (pf.a > 0.001) {
    vec3 pfRgb = pf.rgb / max(pf.a, 0.0001);
    // 暗底时让亮字边缘微融 6-8% 场景光学氛围
    vec3 bloomBleed = linearToSrgb(clamp(bloomHdr * 0.35, 0.0, 1.0));
    vec3 pfFinal = mix(pfRgb, max(pfRgb, bloomBleed * 0.65 + pfRgb * 0.92), uPlaneFBlend * (1.0 - uDawnFactor));
    col = mix(col, pfFinal, clamp(pf.a, 0.0, 1.0));
  }

  // ---------- 8. 动态宽银幕电影遮幅 Matte ----------
  float barR = clamp(uLetterboxRatio, 0.0, 0.45);
  float inBar = 0.0;
  if (barR > 0.0005) {
    float edgeTop = smoothstep(1.0 - barR - 0.0007, 1.0 - barR + 0.0007, uv.y);
    float edgeBot = 1.0 - smoothstep(barR - 0.0007, barR + 0.0007, uv.y);
    inBar = max(edgeTop, edgeBot);
    // 深石墨极黑遮幅（略带 2% 冷色调，非粗暴 #000000）
    vec3 matteCol = vec3(0.012, 0.015, 0.022);
    col = mix(col, matteCol, inBar);

    // 极细 1px 遮幅边缘建筑发丝线
    float lineTop = exp(-pow((uv.y - (1.0 - barR)) * uResolution.y * 0.9, 2.0));
    float lineBot = exp(-pow((uv.y - barR) * uResolution.y * 0.9, 2.0));
    col += vec3(0.65, 0.72, 0.84) * max(lineTop, lineBot) * 0.14 * (1.0 - uDawnFactor);
  }

  // Act V 画廊外框 1px 细线
  if (uFrameStrokeAlpha > 0.002) {
    vec2 m = vec2(0.035, 0.055);
    float bx = step(m.x, uv.x) * step(uv.x, 1.0 - m.x);
    float by = step(m.y, uv.y) * step(uv.y, 1.0 - m.y);
    float ex = max(exp(-pow((uv.x - m.x) * uResolution.x * 0.9, 2.0)), exp(-pow((uv.x - (1.0 - m.x)) * uResolution.x * 0.9, 2.0))) * by;
    float ey = max(exp(-pow((uv.y - m.y) * uResolution.y * 0.9, 2.0)), exp(-pow((uv.y - (1.0 - m.y)) * uResolution.y * 0.9, 2.0))) * bx;
    vec3 frameInk = mix(vec3(0.75, 0.82, 0.92), vec3(0.10, 0.12, 0.17), uDawnFactor);
    col = mix(col, frameInk, max(ex, ey) * uFrameStrokeAlpha);
  }

  // ---------- 9. 建筑级 HUD 遥测与巴耳末微刻度（压在遮幅之上，永不被遮挡！） ----------
  vec4 hud = texture(uHudTex, uv);
  if (hud.a > 0.001) {
    vec3 hudRgb = hud.rgb / max(hud.a, 0.0001);
    col = mix(col, hudRgb, clamp(hud.a, 0.0, 1.0));
  }

  // ---------- 10. 极净光学防色带微抖动（关闭粗糙随机胶片颗粒噪点！） ----------
  float seedF = mod(uFrameIndex * 1.6180339, 1000.0);
  // 仅保留极克制 ±0.5/255 蓝噪声防 8-bit 色带抖动，彻底告别暗部高 ISO 数码噪点感
  float dither = (ign(gl_FragCoord.xy) - 0.5) * (0.9 / 255.0);
  col = clamp(col + dither, 0.0, 1.0);

  fragColor = vec4(col, 1.0);
}
`;

// 6. 真 HDR10 终段输出 Shader：Linear Scene-Referred (1.0 = 203 nits) -> BT.2020 -> ST 2084 PQ
// 严格遵循 docs/art_direction.md §9.1–§9.3：
//   - 严禁 8-bit sRGB 硬套标签
//   - 主字幕护眼锁 180–215 nits，HUD 锚定 75–125 nits
//   - 聚变核心 / 巴耳末射线 / 棱镜高光允许真实冲至 850–1200 nits (软肩部平滑封顶)
export const FINAL_HDR10_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform sampler2D uAnamorphicTex;
uniform sampler2D uMaskTex;
uniform sampler2D uPlaneFTex;
uniform sampler2D uPlaneFScrimTex;
uniform sampler2D uPlaneFBehindTex;
uniform sampler2D uHudTex;

uniform vec2 uResolution;
uniform float uTime;
uniform float uFrameIndex;

uniform float uExposure;
uniform float uBloomStrength;
uniform float uAnamorphicStrength;
uniform float uChromaticAberration;
uniform float uRadialBlur;
uniform float uVignette;
uniform float uGrainStrength;
uniform float uWhiteFlash;
uniform float uVacuumDim;
uniform float uDawnFactor;
uniform float uDepthMaskOpacity;
uniform float uPeakGain;

uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;

uniform float uLetterboxRatio;
uniform float uFrameStrokeAlpha;

uniform int uTransitionType;
uniform float uTransitionProgress;

// V2 燃系动态打击与冲击帧
uniform float uWhipBlur;
uniform vec2 uWhipDir;
uniform float uZoomPunch;
uniform float uSpeedLines;
uniform vec3 uSpeedLineColor;
uniform int uImpactMode;
uniform float uImpactAmt;
uniform float uTakeoverText;

${COMMON_NOISE_GLSL}

// docs/art_direction.md §9.3 校验矩阵（GLSL 列主序，每行元素和 = 1.000000）
const mat3 BT709_TO_BT2020 = mat3(
  0.627404, 0.069097, 0.016391,
  0.329283, 0.919540, 0.088013,
  0.043313, 0.011362, 0.895595
);

// ITU-R BT.2408 / SMPTE ST 2084 PQ OETF
vec3 linearNitsToPQ(vec3 nits) {
  const float m1 = 0.1593017578125;
  const float m2 = 78.84375;
  const float c1 = 0.8359375;
  const float c2 = 18.8515625;
  const float c3 = 18.6875;
  vec3 Y = clamp(max(nits, vec3(0.0)) / 10000.0, 0.0, 1.0);
  vec3 Ym1 = pow(Y, vec3(m1));
  return pow((c1 + c2 * Ym1) / (1.0 + c3 * Ym1), vec3(m2));
}

// V2 maxRGB 亮度保持软肩部（释放真 HDR10 激光峰值至 1170 nits，预留 HEVC 振铃裕度 <= 1200 nits！）
vec3 softCapNits(vec3 cNits, float knee, float cap) {
  float mRgb = max(cNits.r, max(cNits.g, cNits.b));
  if (mRgb <= knee) return cNits;
  float over = mRgb - knee;
  float range = max(cap - knee, 1.0);
  float mapped = knee + range * (over / (over + range));
  float desat = smoothstep(920.0, cap, mapped) * 0.18;
  vec3 scaled = cNits * (mapped / max(mRgb, 1e-5));
  return mix(scaled, vec3(mapped), desat);
}

// V2 安全 Rec.2020 色域扩张：释放 H-α #FF0838 / H-β #00F6FF / 熔金 #FFC400 超纯激光色！
vec3 safeExpandToBT2020(vec3 lin709, float lumaNits) {
  vec3 bt2020 = BT709_TO_BT2020 * max(lin709, vec3(0.0));
  float mx = max(bt2020.r, max(bt2020.g, bt2020.b));
  float mn = min(bt2020.r, min(bt2020.g, bt2020.b));
  float satAmt = (mx - mn) / max(mx, 1e-4);
  float hiWeight = smoothstep(80.0, 480.0, lumaNits) * (1.0 - smoothstep(920.0, 1180.0, lumaNits));
  float boost = 1.0 + 0.24 * satAmt * hiWeight;
  float y = dot(bt2020, vec3(0.2627, 0.6780, 0.0593));
  vec3 expanded = mix(vec3(y), bt2020, boost);
  return max(expanded, vec3(0.0));
}

vec3 sampleSceneCA(vec2 uv, float caAmt, float radBlur, float whipAmt, vec2 whipDir) {
  vec2 centered = uv - 0.5;
  float r2 = dot(centered, centered);
  vec2 caDir = centered * caAmt * (0.25 + r2 * 4.5);

  if (whipAmt > 0.01) {
    vec3 wAcc = vec3(0.0);
    vec2 wStep = whipDir * whipAmt * 0.0155;
    for (int i = -3; i <= 3; i++) {
      float fi = float(i) / 3.0;
      vec2 suv = clamp(uv + wStep * fi, 0.001, 0.999);
      float rr = texture(uSceneTex, clamp(suv + caDir * 1.6, 0.001, 0.999)).r;
      float gg = texture(uSceneTex, suv).g;
      float bb = texture(uSceneTex, clamp(suv - caDir * 1.6, 0.001, 0.999)).b;
      wAcc += vec3(rr, gg, bb);
    }
    return wAcc / 7.0;
  }

  if (radBlur <= 0.001) {
    float rr = texture(uSceneTex, clamp(uv + caDir, 0.001, 0.999)).r;
    float gg = texture(uSceneTex, uv).g;
    float bb = texture(uSceneTex, clamp(uv - caDir, 0.001, 0.999)).b;
    return vec3(rr, gg, bb);
  }
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float f = float(i) / 6.0 - 0.5;
    vec2 suv = clamp(uv + centered * f * radBlur * 0.16, 0.001, 0.999);
    float rr = texture(uSceneTex, clamp(suv + caDir, 0.001, 0.999)).r;
    float gg = texture(uSceneTex, suv).g;
    float bb = texture(uSceneTex, clamp(suv - caDir, 0.001, 0.999)).b;
    acc += vec3(rr, gg, bb);
  }
  return acc / 7.0;
}

float computeSpeedLinesHDR(vec2 pA, float t, float amount) {
  if (amount <= 0.01) return 0.0;
  float r = length(pA);
  float ang = atan(pA.y, pA.x);
  float maskR = smoothstep(0.24, 0.72, r);
  float s1 = pow(max(0.0, sin(ang * 44.0 + floor(t * 24.0) * 1.7)), 26.0);
  float s2 = pow(max(0.0, cos(ang * 72.0 - floor(t * 30.0) * 2.3)), 34.0);
  float pulse = 0.55 + 0.45 * sin(r * 16.0 - t * 28.0 + ang * 3.0);
  return (s1 * 0.65 + s2 * 0.50) * maskR * pulse * amount;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 pA = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
  float dist = length(pA);

  float trP = clamp(uTransitionProgress, 0.0, 1.0);
  vec2 sceneUv = uv;
  vec3 trOverlay = vec3(0.0);
  float extraCA = 0.0;
  float extraBlur = 0.0;

  if (uTransitionType == 1) {
    float ringR = mix(0.02, 1.35, trP * trP * (3.0 - 2.0 * trP));
    float ringEdge = exp(-pow((dist - ringR) * 24.0, 2.0)) * sin(trP * PI);
    sceneUv = uv - normalize(pA + vec2(1e-5)) * ringEdge * 0.035;
    trOverlay += vec3(0.14, 0.85, 1.0) * ringEdge * 2.8;
    extraCA += ringEdge * 0.006;
  } else if (uTransitionType == 2) {
    float bell = sin(trP * PI);
    extraBlur += bell * 0.85;
    extraCA += bell * 0.014;
    sceneUv = (uv - 0.5) * (1.0 - bell * 0.22) + 0.5;
    trOverlay += mix(vec3(0.16, 0.72, 1.0), vec3(1.0, 0.22, 0.34), trP) * bell * 0.45;
  } else if (uTransitionType == 3) {
    float bell = sin(trP * PI);
    float s1 = exp(-pow((uv.x - (trP * 1.4 - 0.2)) * 45.0, 2.0));
    float s2 = exp(-pow((uv.x - (trP * 1.4 - 0.26)) * 55.0, 2.0));
    float s3 = exp(-pow((uv.x - (trP * 1.4 - 0.31)) * 60.0, 2.0));
    trOverlay += (vec3(0.95, 0.16, 0.30) * s1 + vec3(0.17, 0.83, 0.91) * s2 + vec3(0.29, 0.39, 0.94) * s3) * bell * 2.2;
  } else if (uTransitionType == 4) {
    if (trP < 0.55) {
      float k = trP / 0.55;
      sceneUv = (uv - 0.5) * mix(1.0, 1.0 + k * 0.12, k) + 0.5;
      float pin = exp(-dist * dist * (12.0 + k * 90.0)) * k;
      trOverlay += vec3(1.0, 0.82, 0.52) * pin * 4.8;
    } else {
      float k = (trP - 0.55) / 0.45;
      float shock = exp(-pow((dist - k * 1.25) * 18.0, 2.0)) * (1.0 - k);
      trOverlay += vec3(1.0, 0.94, 0.80) * shock * 3.8;
      extraCA += shock * 0.008;
    }
  } else if (uTransitionType == 5) {
    float bell = sin(trP * PI);
    trOverlay += vec3(0.92, 0.93, 0.94) * bell * 0.42;
    extraBlur += bell * 0.32;
  }

  float zoomScale = 1.0 - uZoomPunch * 0.075;
  vec2 zUv = clamp((sceneUv - 0.5) * zoomScale + 0.5, 0.001, 0.999);
  vec3 sceneHdr = sampleSceneCA(zUv, uChromaticAberration + extraCA + uZoomPunch * 0.008, uRadialBlur + extraBlur + uZoomPunch * 0.72, uWhipBlur, uWhipDir);
  vec3 bloomHdr = texture(uBloomTex, zUv).rgb;
  vec3 anamHdr = texture(uAnamorphicTex, zUv).rgb;

  float bloomEff = min(uBloomStrength, 0.40) * mix(0.76, 0.12, uDawnFactor);
  float anamEff = min(uAnamorphicStrength, 0.62) * mix(0.86, 0.10, uDawnFactor);

  float spLines = computeSpeedLinesHDR(pA, uTime, uSpeedLines * (1.0 - uDawnFactor));
  // Scene-Referred Linear (HDR10 暗场压至极黑，激光与爆裂核心真实冲高 950–1180 nits！)
  vec3 hdr = sceneHdr + bloomHdr * bloomEff + anamHdr * anamEff + trOverlay + uSpeedLineColor * spLines * 1.85;

  // Plane F Behind（受 RT_HeroMask 遮挡，稳锁护眼亮度 <= 160 nits）
  vec4 maskVal = texture(uMaskTex, uv);
  vec4 pfBack = texture(uPlaneFBehindTex, uv);
  if (pfBack.a > 0.001) {
    float occlude = clamp(maskVal.b * uDepthMaskOpacity, 0.0, 1.0);
    float visA = pfBack.a * (1.0 - occlude);
    vec3 pbLin = srgbToLinear(pfBack.rgb / max(pfBack.a, 0.0001)) * 0.78;
    hdr = mix(hdr, pbLin, visA);
  }

  // 分幕曝光 + Lift/Gamma/Gain（暗部守在 0.08–0.5 nits 地板，绝不灰蒙蒙）
  hdr *= uExposure * mix(uPeakGain, 0.98, uDawnFactor);
  hdr = max(hdr * (1.0 - uVacuumDim), vec3(0.0));
  // HDR10 下防止与 Impact Frame 叠加洗成全白板！
  float flashAllowH = uImpactMode > 0 && uImpactAmt > 0.2 ? 0.0 : 1.0;
  hdr += vec3(1.0, 0.97, 0.91) * min(uWhiteFlash, 0.45) * 1.15 * flashAllowH;

  vec3 graded = max(hdr + uLift * 0.5, vec3(0.0));
  graded = pow(graded, vec3(1.0) / max(vec3(1.0) + uGamma, vec3(0.5)));
  graded *= (vec3(1.0) + uGain * 0.75);

  // Act V 洁净室钛白台面严控 <= 203 nits（linear 1.0），同时激光焦点保留真 HDR 420–680 nits！
  if (uDawnFactor > 0.01) {
    float gLuma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
    float mx = max(graded.r, max(graded.g, graded.b));
    float mn = min(graded.r, min(graded.g, graded.b));
    float purity = (mx - mn) / max(mx, 1e-4);
    // 无彩色高面积台面平滑锁到 <= 0.98 (~199 nits)，高纯激光焦散放行冲高至 680 nits！
    float benchTarget = mix(min(gLuma, 0.98), min(gLuma, 3.35), smoothstep(0.22, 0.58, purity));
    vec3 dawnGraded = graded * (benchTarget / max(gLuma, 1e-4));
    graded = mix(graded, dawnGraded, uDawnFactor);
  }

  float vig = 1.0 - smoothstep(0.50, 1.15, dist) * uVignette * mix(0.85, 0.18, uDawnFactor);
  graded *= vig;

  // 转换为绝对物理亮度 nits（ITU-R BT.2408: linear 1.0 = 203.0 cd/m²）
  vec3 bt2020 = safeExpandToBT2020(graded, dot(graded, vec3(0.2126, 0.7152, 0.0722)) * 203.0);
  vec3 nits = bt2020 * 203.0;
  // V2 暗部纯黑脚部压紧：把 0.2–2.0 nits 灰雾压入 0.02–0.12 nits 极致 OLED 深空纯黑，对比度破万比一！
  if (uDawnFactor < 0.25 && uImpactAmt < 0.2) {
    float yDark = dot(nits, vec3(0.2627, 0.6780, 0.0593));
    float toe = smoothstep(0.0, 2.2, yDark);
    float toeGain = mix(0.18, 1.0, toe * toe);
    nits *= mix(toeGain, 1.0, clamp(uDawnFactor * 4.0, 0.0, 1.0));
  }
  // 软肩部限制峰值 <= 1170 nits（预留 HEVC 振铃裕度确保解码后绝对 <= 1200 nits！）
  nits = softCapNits(nits, 820.0, 1170.0);

  // V2：真 HDR10 极净高反差冲击帧（零 dFdx 噪点！0.04 nits 黑曜墨底 × 950–1160 nits Rec.2020 巴耳末激光！）
  if (uImpactMode > 0 && uImpactAmt > 0.01) {
    float lH = dot(nits, vec3(0.2627, 0.6780, 0.0593));
    float hiH = smoothstep(85.0, 420.0, lH);
    float midH = smoothstep(14.0, 165.0, lH);
    vec3 impNits;
    if (uImpactMode == 1) {
      impNits = mix(vec3(0.05, 0.06, 0.09), vec3(1060.0, 1080.0, 1110.0), hiH);
    } else if (uImpactMode == 2) {
      impNits = mix(vec3(18.0, 0.8, 3.8), vec3(1130.0, 18.0, 165.0), midH);
      impNits = mix(impNits, vec3(1080.0, 880.0, 940.0), smoothstep(560.0, 1020.0, lH) * 0.55);
    } else if (uImpactMode == 3) {
      impNits = mix(vec3(0.6, 4.2, 10.5), vec3(16.0, 1030.0, 1130.0), midH);
      impNits = mix(impNits, vec3(920.0, 1080.0, 1100.0), smoothstep(560.0, 1020.0, lH) * 0.55);
    } else {
      impNits = mix(vec3(0.06, 0.035, 0.01), vec3(1150.0, 770.0, 28.0), hiH);
      impNits = mix(impNits, vec3(1110.0, 1060.0, 900.0), smoothstep(620.0, 1060.0, lH) * 0.65);
    }
    nits = mix(nits, softCapNits(impNits, 820.0, 1170.0), uImpactAmt * 0.78);
  }

  // 动态宽银幕遮幅 Matte（绝对暗锚 ~0.04 nits）
  float barR = clamp(uLetterboxRatio, 0.0, 0.45);
  float inBar = 0.0;
  if (barR > 0.0005) {
    float edgeTop = smoothstep(1.0 - barR - 0.0007, 1.0 - barR + 0.0007, uv.y);
    float edgeBot = 1.0 - smoothstep(barR - 0.0007, barR + 0.0007, uv.y);
    inBar = max(edgeTop, edgeBot);
    nits = mix(nits, vec3(0.04, 0.045, 0.06), inBar);
    float lineTop = exp(-pow((uv.y - (1.0 - barR)) * uResolution.y * 0.9, 2.0));
    float lineBot = exp(-pow((uv.y - barR) * uResolution.y * 0.9, 2.0));
    nits += vec3(42.0, 48.0, 58.0) * max(lineTop, lineBot) * 0.85 * (1.0 - uDawnFactor);
  }

  // Act V 画廊外框 1px 细线
  if (uFrameStrokeAlpha > 0.002) {
    vec2 m = vec2(0.035, 0.055);
    float bx = step(m.x, uv.x) * step(uv.x, 1.0 - m.x);
    float by = step(m.y, uv.y) * step(uv.y, 1.0 - m.y);
    float ex = max(exp(-pow((uv.x - m.x) * uResolution.x * 0.9, 2.0)), exp(-pow((uv.x - (1.0 - m.x)) * uResolution.x * 0.9, 2.0))) * by;
    float ey = max(exp(-pow((uv.y - m.y) * uResolution.y * 0.9, 2.0)), exp(-pow((uv.y - (1.0 - m.y)) * uResolution.y * 0.9, 2.0))) * bx;
    vec3 frameInk = mix(vec3(95.0, 105.0, 122.0), vec3(1.8, 2.1, 2.8), uDawnFactor);
    nits = mix(nits, frameInk, max(ex, ey) * uFrameStrokeAlpha);
  }

  // HDR10 护眼暗垫（常规字幕温柔无痕托底；full_takeover 海报镜大幅减弱，避免横切激光形成灰带！）
  vec4 pf = texture(uPlaneFTex, uv);
  if (uDawnFactor < 0.5 && uTakeoverText < 0.5) {
    float field = clamp(texture(uPlaneFScrimTex, uv).r * 3.8, 0.0, 1.0);
    float hCurve = pow(smoothstep(0.0, 1.0, field), 1.25);
    vec3 dimmed = nits * mix(1.0, 0.14, hCurve);
    nits = mix(nits, min(dimmed, vec3(24.0) + nits * 0.10), hCurve);
  }

  // Plane F 主字幕：区分暗底 scrim 与亮字芯，亮字芯硬实盖 212 nits 零透穿！
  if (pf.a > 0.001) {
    vec3 pfSrgb = clamp(pf.rgb / max(pf.a, 0.0001), 0.0, 1.0);
    float pfLum = dot(pfSrgb, vec3(0.2126, 0.7152, 0.0722));
    if (pfLum > 0.12 || uDawnFactor >= 0.5) {
      vec3 pfLin = BT709_TO_BT2020 * srgbToLinear(pfSrgb);
      // 常规字幕稳锁 214 nits；TYPO_TAKEOVER 大字报在护眼 <= 268 nits 区间内霸气炸屏（保住整屏色卡 MaxFALL <= 320 nits！）
      float textPeak = mix(214.0, 258.0, uTakeoverText * (1.0 - uDawnFactor));
      float textCap = mix(220.0, 268.0, uTakeoverText * (1.0 - uDawnFactor));
      vec3 pfNits = mix(pfLin * textPeak, pfLin * 200.0, uDawnFactor);
      pfNits = clamp(pfNits, vec3(mix(1.2, 0.8, uDawnFactor)), vec3(textCap));
      float pfCov = uDawnFactor < 0.5 ? smoothstep(0.0, 0.68, pf.a) : clamp(pf.a, 0.0, 1.0);
      nits = mix(nits, pfNits, pfCov);
    } else {
      // Micro-Scrim 暗衬层：匹配 V2 0.04–0.12 nits 纯黑深空，绝不发蓝灰雾！
      nits = mix(nits, vec3(0.08, 0.10, 0.14), clamp(pf.a * 1.15, 0.0, 0.88));
    }
  }

  // HUD 遥测与光谱刻度：最顶层稳清晰（暗底 115–155 nits 并加暗垫防白碎片遮挡；Act V 深曜墨 1.2–4 nits）
  vec4 hud = texture(uHudTex, uv);
  if (hud.a > 0.001) {
    if (uDawnFactor < 0.5) {
      nits *= mix(1.0, 0.25, smoothstep(0.0, 0.4, hud.a));
    }
    vec3 hSrgb = clamp(hud.rgb / max(hud.a, 0.0001), 0.0, 1.0);
    vec3 hLin = BT709_TO_BT2020 * srgbToLinear(hSrgb);
    vec3 hNits = clamp(hLin * mix(165.0, 190.0, uDawnFactor), vec3(0.8), vec3(165.0));
    nits = mix(nits, hNits, smoothstep(0.0, 0.72, hud.a));
  }

  // 转换为 ST 2084 PQ [0..1]
  vec3 pq = linearNitsToPQ(nits);

  // 纯净 10-bit ST 2084 PQ 输出（零随机颗粒噪点！仅保留精确 ±0.5/1023 防色带微抖动并钳位 <= 1180 nits）
  float dither = (ign(gl_FragCoord.xy) - 0.5) * (0.9 / 1023.0);
  pq = clamp(pq + dither, 0.0, 0.7705);

  fragColor = vec4(pq, 1.0);
}
`;

// 8. HDR10 字幕护眼宽晕掩码提取（对粗英/细英/中文赋予同等权重，排除自带 Micro-Scrim 黑底）
export const SCRIM_MASK_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
void main() {
  vec4 p = texture(uTex, vUv);
  vec3 rgb = p.rgb / max(p.a, 0.0001);
  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  // 细字与中文笔画同样点亮为 1.0，杜绝仅大字出暗垫、细字无衬底！
  float m = smoothstep(0.12, 0.36, luma) * smoothstep(0.08, 0.38, p.a);
  fragColor = vec4(vec3(m), 1.0);
}
`;

// 7. 无损 16-bit PQ 打包器（上半高 = MSB 高字节，下半高 = LSB 低字节，彻底绕开 8-bit PNG 截断！）
export const PACK_16BIT_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uHdrTex;

void main() {
  bool isMsb = vUv.y >= 0.5;
  vec2 srcUv = vec2(vUv.x, isMsb ? (vUv.y - 0.5) * 2.0 : vUv.y * 2.0);
  vec3 pq = clamp(texture(uHdrTex, srcUv).rgb, 0.0, 1.0);
  vec3 u16 = floor(pq * 65535.0 + 0.5);
  vec3 msb = floor(u16 / 256.0);
  vec3 lsb = u16 - msb * 256.0;
  vec3 outByte = isMsb ? msb : lsb;
  fragColor = vec4(outByte / 255.0, 1.0);
}
`;

// 9. GPU 直出 BT.2020nc Limited-Range 10-bit P010LE 打包器（1920x3240 RGBA8 = 24.88MB/帧，零 CPU 转换直喂 hevc_nvenc！）
export const PACK_P010_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uHdrTex;
uniform ivec2 uSize; // e.g. (3840, 2160)

vec2 pack10LE(float v10) {
  float c = clamp(floor(v10 + 0.5), 0.0, 1023.0);
  float lo = mod(c, 4.0) * 64.0;
  float hi = floor(c * 0.25);
  return vec2(lo, hi) / 255.0;
}

float bt2020Y(vec3 rgb) {
  return 0.2627 * rgb.r + 0.6780 * rgb.g + 0.0593 * rgb.b;
}

void main() {
  int px = int(gl_FragCoord.x);
  int py = int(gl_FragCoord.y);
  int W = uSize.x;
  int H = uSize.y;

  if (py < H) {
    // Y 平面：WebGL readPixels 行 0 对应视频顶部 topY=0
    int sy = clamp((H - 1) - py, 0, H - 1);
    int x0 = clamp(px * 2, 0, W - 1);
    int x1 = clamp(px * 2 + 1, 0, W - 1);
    vec3 p0 = clamp(texelFetch(uHdrTex, ivec2(x0, sy), 0).rgb, 0.0, 1.0);
    vec3 p1 = clamp(texelFetch(uHdrTex, ivec2(x1, sy), 0).rgb, 0.0, 1.0);
    float y0 = clamp(64.0 + 876.0 * bt2020Y(p0), 64.0, 940.0);
    float y1 = clamp(64.0 + 876.0 * bt2020Y(p1), 64.0, 940.0);
    fragColor = vec4(pack10LE(y0), pack10LE(y1));
  } else {
    // UV 交错平面（4:2:0，2x2 盒式均值）
    int topUvY = py - H;
    int topY0 = topUvY * 2;
    int sy0 = clamp((H - 1) - topY0, 0, H - 1);
    int sy1 = clamp((H - 1) - (topY0 + 1), 0, H - 1);
    int x0 = clamp(px * 2, 0, W - 1);
    int x1 = clamp(px * 2 + 1, 0, W - 1);
    vec3 avg = 0.25 * (
      clamp(texelFetch(uHdrTex, ivec2(x0, sy0), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uHdrTex, ivec2(x1, sy0), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uHdrTex, ivec2(x0, sy1), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uHdrTex, ivec2(x1, sy1), 0).rgb, 0.0, 1.0)
    );
    float yf = bt2020Y(avg);
    float u10 = clamp(512.0 + 896.0 * ((avg.b - yf) / 1.8814), 64.0, 960.0);
    float v10 = clamp(512.0 + 896.0 * ((avg.r - yf) / 1.4746), 64.0, 960.0);
    fragColor = vec4(pack10LE(u10), pack10LE(v10));
  }
}
`;

// 10. GPU 直出 BT.709 Limited-Range 8-bit NV12 打包器（960x3240 RGBA8 = 12.44MB/帧，零 vflip/swscale 直喂 h264_nvenc！）
export const PACK_NV12_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSdrTex;
uniform ivec2 uSize; // e.g. (3840, 2160)

float bt709Y(vec3 rgb) {
  return 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
}

void main() {
  int px = int(gl_FragCoord.x);
  int py = int(gl_FragCoord.y);
  int W = uSize.x;
  int H = uSize.y;

  if (py < H) {
    int sy = clamp((H - 1) - py, 0, H - 1);
    int bx = px * 4;
    vec3 p0 = clamp(texelFetch(uSdrTex, ivec2(clamp(bx + 0, 0, W - 1), sy), 0).rgb, 0.0, 1.0);
    vec3 p1 = clamp(texelFetch(uSdrTex, ivec2(clamp(bx + 1, 0, W - 1), sy), 0).rgb, 0.0, 1.0);
    vec3 p2 = clamp(texelFetch(uSdrTex, ivec2(clamp(bx + 2, 0, W - 1), sy), 0).rgb, 0.0, 1.0);
    vec3 p3 = clamp(texelFetch(uSdrTex, ivec2(clamp(bx + 3, 0, W - 1), sy), 0).rgb, 0.0, 1.0);
    float y0 = clamp(floor(16.0 + 219.0 * bt709Y(p0) + 0.5), 16.0, 235.0);
    float y1 = clamp(floor(16.0 + 219.0 * bt709Y(p1) + 0.5), 16.0, 235.0);
    float y2 = clamp(floor(16.0 + 219.0 * bt709Y(p2) + 0.5), 16.0, 235.0);
    float y3 = clamp(floor(16.0 + 219.0 * bt709Y(p3) + 0.5), 16.0, 235.0);
    fragColor = vec4(y0, y1, y2, y3) / 255.0;
  } else {
    int topUvY = py - H;
    int topY0 = topUvY * 2;
    int sy0 = clamp((H - 1) - topY0, 0, H - 1);
    int sy1 = clamp((H - 1) - (topY0 + 1), 0, H - 1);

    int xA0 = clamp(px * 4 + 0, 0, W - 1);
    int xA1 = clamp(px * 4 + 1, 0, W - 1);
    vec3 avgA = 0.25 * (
      clamp(texelFetch(uSdrTex, ivec2(xA0, sy0), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uSdrTex, ivec2(xA1, sy0), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uSdrTex, ivec2(xA0, sy1), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uSdrTex, ivec2(xA1, sy1), 0).rgb, 0.0, 1.0)
    );
    float yfA = bt709Y(avgA);
    float u0 = clamp(floor(128.0 + 224.0 * ((avgA.b - yfA) / 1.8556) + 0.5), 16.0, 240.0);
    float v0 = clamp(floor(128.0 + 224.0 * ((avgA.r - yfA) / 1.5748) + 0.5), 16.0, 240.0);

    int xB0 = clamp(px * 4 + 2, 0, W - 1);
    int xB1 = clamp(px * 4 + 3, 0, W - 1);
    vec3 avgB = 0.25 * (
      clamp(texelFetch(uSdrTex, ivec2(xB0, sy0), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uSdrTex, ivec2(xB1, sy0), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uSdrTex, ivec2(xB0, sy1), 0).rgb, 0.0, 1.0) +
      clamp(texelFetch(uSdrTex, ivec2(xB1, sy1), 0).rgb, 0.0, 1.0)
    );
    float yfB = bt709Y(avgB);
    float u1 = clamp(floor(128.0 + 224.0 * ((avgB.b - yfB) / 1.8556) + 0.5), 16.0, 240.0);
    float v1 = clamp(floor(128.0 + 224.0 * ((avgB.r - yfB) / 1.5748) + 0.5), 16.0, 240.0);

    fragColor = vec4(u0, v0, u1, v1) / 255.0;
  }
}
`;

// 11. GPU 全像素（100% 829 万像素）精确 CTA-861.3 MaxCLL / MaxFALL 归约 Stage 1 (8x8 -> 480x270)
export const HDR_STATS_STAGE1_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uHdrTex;
uniform ivec2 uSrcSize;

float pqToNits1(float pq) {
  float p = pow(clamp(pq, 0.0, 1.0), 1.0 / 78.84375);
  float num = max(p - 0.8359375, 0.0);
  float den = max(18.8515625 - 18.6875 * p, 1e-6);
  return 10000.0 * pow(num / den, 1.0 / 0.1593017578125);
}

vec2 enc16(float nits) {
  float u16 = clamp(floor((nits / 2000.0) * 65535.0 + 0.5), 0.0, 65535.0);
  float msb = floor(u16 / 256.0);
  float lsb = u16 - msb * 256.0;
  return vec2(msb, lsb) / 255.0;
}

void main() {
  int px = int(gl_FragCoord.x);
  int py = int(gl_FragCoord.y);
  float bMax = 0.0;
  float bSum = 0.0;
  for (int dy = 0; dy < 8; dy++) {
    int sy = clamp(py * 8 + dy, 0, uSrcSize.y - 1);
    for (int dx = 0; dx < 8; dx++) {
      int sx = clamp(px * 8 + dx, 0, uSrcSize.x - 1);
      vec3 c = texelFetch(uHdrTex, ivec2(sx, sy), 0).rgb;
      float m = max(c.r, max(c.g, c.b));
      float n = pqToNits1(m);
      bMax = max(bMax, n);
      bSum += n;
    }
  }
  fragColor = vec4(enc16(bMax), enc16(bSum / 64.0));
}
`;

// 12. GPU 全像素精确 MaxCLL / MaxFALL 归约 Stage 2 (6x6 -> 80x45 = 14.4KB 回读)
export const HDR_STATS_STAGE2_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uStatsTex;
uniform ivec2 uSrcSize;

float dec16(vec2 b) {
  float u16 = floor(b.x * 255.0 + 0.5) * 256.0 + floor(b.y * 255.0 + 0.5);
  return (u16 / 65535.0) * 2000.0;
}

vec2 enc16(float nits) {
  float u16 = clamp(floor((nits / 2000.0) * 65535.0 + 0.5), 0.0, 65535.0);
  float msb = floor(u16 / 256.0);
  float lsb = u16 - msb * 256.0;
  return vec2(msb, lsb) / 255.0;
}

void main() {
  int px = int(gl_FragCoord.x);
  int py = int(gl_FragCoord.y);
  float bMax = 0.0;
  float bSum = 0.0;
  for (int dy = 0; dy < 6; dy++) {
    int sy = clamp(py * 6 + dy, 0, uSrcSize.y - 1);
    for (int dx = 0; dx < 6; dx++) {
      int sx = clamp(px * 6 + dx, 0, uSrcSize.x - 1);
      vec4 t = texelFetch(uStatsTex, ivec2(sx, sy), 0);
      bMax = max(bMax, dec16(t.rg));
      bSum += dec16(t.ba);
    }
  }
  fragColor = vec4(enc16(bMax), enc16(bSum / 36.0));
}
`;
