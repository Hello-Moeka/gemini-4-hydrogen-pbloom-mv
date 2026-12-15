/**
 * Plane B：体积域名扭曲星云 + 黑体辐射恒星场 + 丁达尔神光 + 雪花石膏黎明地平线
 * 同时叠合离屏 Canvas2D 的 Plane B 巨构背景字，输出至 RT_Back (RGBA16F) 供氢星棱镜真实折射！
 */

import { COMMON_NOISE_GLSL } from './common_noise.js';
import { BALMER_SPECTRUM_GLSL } from './balmer_spectrum.js';

export const NEBULA_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

export const NEBULA_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSimTime;

// 色板线性颜色
uniform vec3 uBgColor;
uniform vec3 uShadowColor;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uAccentColor;

// 情绪与模式控制
uniform float uIntensity;
uniform float uDensity;
uniform float uWarp;
uniform float uCoreGlow;
uniform float uStarIntensity;
uniform float uStarWarp;
uniform float uGodRays;
uniform float uGodRayAngle;
uniform float uDawnFactor;
uniform float uHorizonY;
uniform float uDustAmount;

// 相机姿态驱动视差与星空旋转
uniform mat3 uCamRot;
uniform float uCamFov;
uniform float uAudioEnergy;
uniform float uAudioBass;
uniform float uAudioVocal;
uniform float uAudioCentroid;

// V2 燃系空间装置：六边棱镜穿飞隧道 + 逆光日冕爆耀
uniform float uTunnelAmount;
uniform float uRimBacklight;

// Plane B 离屏巨构文字纹理（sRGB 预乘或标准 alpha）
uniform sampler2D uPlaneBTex;
uniform float uPlaneBOpacity;
uniform float uPlaneBBlur;

${COMMON_NOISE_GLSL}
${BALMER_SPECTRUM_GLSL}

// 多层幂律黑体辐射星空
vec3 renderStars(vec3 dir, float warp, float intensity) {
  vec3 col = vec3(0.0);
  // 适度星速拉伸（Act III/IV 推进）
  vec3 d = dir;
  if (warp > 0.01) {
    float r = length(d.xy);
    d.z += r * warp * 0.4;
    d = normalize(d);
  }

  for (int layer = 0; layer < 3; layer++) {
    float scale = 110.0 + float(layer) * 115.0;
    vec3 sp = d * scale;
    vec3 cell = floor(sp);
    vec3 local = fract(sp) - 0.5;
    vec3 rnd = hash33(cell + float(layer) * 73.17);

    // 显著压减密集 1px 碎星噪点，仅保留清澈克制的诗意主星
    float presence = step(0.958 - float(layer) * 0.008, rnd.x);
    if (presence > 0.5) {
      vec3 starOff = (rnd - 0.5) * 0.62;
      float dist = length(local - starOff);
      float radius = mix(0.065, 0.16, pow(rnd.y, 2.6));
      float core = exp(-dist * dist / max(radius * radius * 0.38, 1e-5));
      float halo = exp(-dist * 6.5) * 0.24;

      float temp = mix(3800.0, 14000.0, pow(rnd.z, 1.35));
      vec3 scol = blackbody(temp);
      float twinkle = 0.92 + 0.08 * sin(uTime * (0.7 + rnd.y * 1.4) + rnd.x * 50.0);
      float mag = mix(0.20, 1.55, pow(rnd.y, 3.6)) * (layer == 0 ? 1.15 : (layer == 1 ? 0.55 : 0.28));
      col += scol * (core + halo) * mag * twinkle;
    }
  }
  return col * intensity;
}

// Plane B 纹理轻量软焦采样
vec4 samplePlaneB(vec2 uv) {
  if (uPlaneBBlur <= 0.001) {
    return texture(uPlaneBTex, uv);
  }
  vec2 texel = uPlaneBBlur * 0.0045 * vec2(uResolution.y / uResolution.x, 1.0);
  vec4 acc = texture(uPlaneBTex, uv) * 0.28;
  acc += texture(uPlaneBTex, uv + vec2( texel.x, 0.0)) * 0.14;
  acc += texture(uPlaneBTex, uv + vec2(-texel.x, 0.0)) * 0.14;
  acc += texture(uPlaneBTex, uv + vec2(0.0,  texel.y)) * 0.14;
  acc += texture(uPlaneBTex, uv + vec2(0.0, -texel.y)) * 0.14;
  acc += texture(uPlaneBTex, uv + vec2( texel.x,  texel.y) * 0.72) * 0.04;
  acc += texture(uPlaneBTex, uv + vec2(-texel.x,  texel.y) * 0.72) * 0.04;
  acc += texture(uPlaneBTex, uv + vec2( texel.x, -texel.y) * 0.72) * 0.04;
  acc += texture(uPlaneBTex, uv + vec2(-texel.x, -texel.y) * 0.72) * 0.04;
  return acc;
}

void main() {
  vec2 uv = vUv;
  vec2 p = (uv * 2.0 - 1.0);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 pA = vec2(p.x * aspect, p.y);

  // 世界射线方向（跟随相机旋转/FOV）
  float tanHalfFov = tan(radians(uCamFov) * 0.5);
  vec3 rayDir = normalize(uCamRot * vec3(pA * tanHalfFov, -1.0));

  // ---------- 1. V2 真 HDR10 深空纯黑暗锚（0.02–0.12 nits 极净黑曜虚空，支撑万比一爆发反差！） ----------
  float bgGrad = smoothstep(-1.1, 1.15, p.y);
  float radial = length(pA);
  vec3 coldAnchor = vec3(0.00018, 0.00032, 0.00072);
  vec3 darkBase = mix(uBgColor * 0.28, uShadowColor * 0.22, smoothstep(1.55, 0.12, radial));
  darkBase = mix(darkBase, coldAnchor, 0.62);
  darkBase += uShadowColor * (0.045 * (1.0 - bgGrad) + 0.015 * uDustAmount);

  // 两层域扭曲 FBM 氢气丝缕星云（冷深空暗域 + 仅在细丝高光处释放主色/暖金！）
  vec3 nebCoord = rayDir * 2.35 + vec3(uSimTime * 0.024, -uSimTime * 0.015, uSimTime * 0.011);
  float wAmt = 0.68 + uWarp * 0.78 + uAudioBass * 0.18;
  vec3 q = vec3(
    fbm4(nebCoord + vec3(0.0, 1.7, 3.2)),
    fbm4(nebCoord + vec3(5.2, 1.3, -2.1)),
    fbm4(nebCoord + vec3(-3.1, 4.4, 1.9))
  );
  vec3 r = vec3(
    fbm4(nebCoord + wAmt * q + vec3(1.7, 9.2, 0.5)),
    fbm4(nebCoord + wAmt * q + vec3(8.3, 2.8, 4.1)),
    0.0
  );
  float nebField = fbm5(nebCoord + wAmt * r);
  float filament = ridgedFbm(nebCoord * 1.35 + r * 0.85);

  // 压紧阈值：杜绝大片灰雾铺底，留出深邃纯黑负空间衬托 Rec.2020 激光！
  float nebMask = smoothstep(0.56, 0.90, nebField) * uDensity;
  float filMask = smoothstep(0.54, 0.90, filament) * 0.88;

  vec3 nebDarkTint = mix(coldAnchor * 2.0, uShadowColor * 0.85, clamp(q.x, 0.0, 1.0));
  vec3 nebCol = mix(nebDarkTint, uSecondaryColor * 0.78, clamp(pow(nebMask, 1.5), 0.0, 1.0));
  nebCol += uPrimaryColor * pow(filMask, 2.6) * (0.68 + 0.45 * uAudioCentroid);
  nebCol += uAccentColor * pow(clamp(nebField * filament, 0.0, 1.0), 3.6) * (0.72 + 0.65 * uAudioVocal);

  // 中心极克制氛围辉光托举氢星棱镜
  float centerAura = exp(-radial * radial * 2.4);
  vec3 colDark = darkBase + nebCol * (nebMask * 0.46 + filMask * 0.36) * uIntensity * 0.42;
  colDark += mix(uSecondaryColor, uPrimaryColor, 0.38) * centerAura * uCoreGlow * 0.14;

  // 低频丝绒星云微澜（零高频噪点）
  float silkMist = fbm4(vec3(pA * 2.0, uSimTime * 0.03));
  colDark += uShadowColor * (silkMist * 0.018 * uDustAmount);

  // 恒星黑体辐射层
  vec3 stars = renderStars(rayDir, uStarWarp, uStarIntensity * (1.0 - 0.88 * uDawnFactor));
  colDark += stars;

  // V2：PRISM_FLYTHROUGH 极锐利建筑级六边形激光穿飞拱门（刀锋细线，告别软胖霓虹圈！）
  if (uTunnelAmount > 0.005) {
    float rT = max(radial, 0.04);
    float ang = atan(pA.y, pA.x);
    float sector = mod(ang + 3.14159265, 1.04719755) - 0.52359877;
    float hexR = rT * cos(sector);
    float depthZ = 1.95 / max(hexR, 0.075) - uSimTime * 2.25;
    // 刀锋级拱门光环 + 次级细刻度线 + 6 条棱边透视导轨
    float archBand = pow(max(0.0, cos(depthZ * 3.14159265)), 110.0);
    float subArch = pow(max(0.0, cos((depthZ + 0.5) * 3.14159265)), 160.0) * 0.42;
    float ribLine = pow(max(0.0, abs(cos(ang * 3.0))), 96.0);
    float tunnelFade = smoothstep(0.14, 0.36, hexR) * smoothstep(2.15, 0.48, hexR);
    vec3 tCol = mix(uSecondaryColor * 1.15, uPrimaryColor * 1.95, smoothstep(0.22, 0.92, hexR));
    tCol = mix(tCol, uAccentColor * 2.2, pow(max(0.0, sin(depthZ * 1.57)), 14.0) * 0.45);
    colDark += tCol * ((archBand + subArch) * 1.15 + ribLine * 0.36) * tunnelFade * uTunnelAmount;
  }

  // V2：SILHOUETTE_RIM 逆光超强 HDR10 日冕爆耀（前景压至 0.03 nits 纯黑剪影，背景撕裂 950–1150 nits！）
  if (uRimBacklight > 0.005) {
    float coronaRing = exp(-pow((radial - 0.34) * 8.5, 2.0));
    float flareRays = pow(0.5 + 0.5 * cos(atan(pA.y, pA.x) * 8.0 + uSimTime * 0.28), 6.0);
    float centerBurst = exp(-radial * radial * 5.2);
    vec3 coronaCol = mix(uPrimaryColor, uAccentColor, smoothstep(0.22, 0.65, radial)) * 2.6;
    coronaCol += vec3(1.0, 0.96, 0.88) * centerBurst * 2.2;
    colDark += coronaCol * (coronaRing * 0.92 + flareRays * exp(-radial * 2.4) * 0.55 + centerBurst * 0.48) * uRimBacklight;
  }

  // 刀切斜向丁达尔体积光柱（Act I 孤独光柱 / Act IV 辐射神光）
  if (uGodRays > 0.001) {
    vec2 gDir = vec2(cos(uGodRayAngle), sin(uGodRayAngle));
    vec2 perp = vec2(-gDir.y, gDir.x);
    float beamDist = abs(dot(pA, perp));
    float along = dot(pA, gDir);
    float shaft = exp(-beamDist * beamDist * 16.0) * smoothstep(-1.8, 0.8, along);
    float shaftMod = 0.72 + 0.28 * fbm4(vec3(pA * 2.4, uSimTime * 0.08));
    float softRadialRay = exp(-radial * 1.65) * (0.5 + 0.5 * cos(atan(pA.y, pA.x) * 14.0 + uSimTime * 0.12));
    vec3 rayColor = mix(vec3(0.76, 0.86, 1.0), uSecondaryColor, 0.28);
    colDark += rayColor * (shaft * shaftMod * 0.22 + pow(max(softRadialRay, 0.0), 5.0) * 0.14) * uGodRays;
  }

  // ---------- 2. Act V 雪花石膏暖白画廊黎明反转 ----------
  vec3 colDawn = vec3(0.0);
  if (uDawnFactor > 0.001) {
    vec3 alabaster = srgbToLinear(vec3(0.957, 0.949, 0.933)); // #F4F2EE
    vec3 silverMist = srgbToLinear(vec3(0.867, 0.894, 0.925)); // #DDE4EC
    float hY = uHorizonY;
    float above = smoothstep(hY - 0.02, hY + 0.65, uv.y);
    vec3 sky = mix(silverMist * 1.02, alabaster * 1.01, above);

    // 柔和日光微晕与水镜地平线
    float sunDist = length(pA - vec2(0.0, (hY * 2.0 - 1.0) + 0.12));
    sky += srgbToLinear(vec3(1.0, 0.96, 0.89)) * exp(-sunDist * sunDist * 2.2) * 0.14;

    // 水平镜面细腻水波纹理（下半部）
    float below = 1.0 - smoothstep(hY - 0.005, hY + 0.005, uv.y);
    float ripple = fbm4(vec3(pA.x * 4.5, (uv.y - hY) * 28.0 - uTime * 0.22, uTime * 0.06));
    vec3 water = mix(silverMist * 0.93, alabaster * 0.985, smoothstep(0.0, hY, uv.y));
    water += (ripple - 0.5) * 0.028 * vec3(0.92, 0.95, 1.0);
    // 极细地平线建筑亮丝
    float hLine = exp(-pow((uv.y - hY) * 260.0, 2.0)) * 0.09;

    // 巴耳末低饱和彩虹焦散微光带（水镜折射）
    float cBandX = pA.x - 0.18;
    float cBandY = (uv.y - hY);
    float causticEnv = exp(-cBandY * cBandY * 95.0) * smoothstep(-0.35, 0.45, cBandX) * exp(-max(cBandX - 0.15, 0.0) * 1.6);
    float specU = clamp((cBandY + 0.16) / 0.32 + ripple * 0.08, 0.0, 1.0);
    vec3 causticCol = spectrumSample(specU) * causticEnv * 0.26;

    colDawn = mix(sky, water, below) + hLine + causticCol;
    // 纯净洁净室哑光钛白陶瓷质感（零 hash21 纸面噪点）
  }

  vec3 baseCol = mix(colDark, colDawn, uDawnFactor);

  // ---------- 3. 叠合 Plane B 巨构后景文字（供后续氢星棱镜真实折射！） ----------
  vec4 pb = samplePlaneB(uv);
  if (pb.a > 0.001 && uPlaneBOpacity > 0.001) {
    float a = clamp(pb.a * uPlaneBOpacity, 0.0, 1.0);
    // Canvas2D 输出为 sRGB，转为线性空间参与 HDR 与折射计算
    vec3 pbLin = srgbToLinear(pb.rgb / max(pb.a, 0.0001));
    // 暗底时让巨字微融环境光线；亮底时如画册凹印水印
    vec3 litPb = mix(pbLin * (0.95 + centerAura * 0.45), pbLin * 0.92, uDawnFactor);
    baseCol = mix(baseCol, litPb, a);
  }

  // 仅保留极微防色带抖动（消除一切可见高频噪点）
  float dither = (ign(gl_FragCoord.xy) - 0.5) * 0.00025;
  fragColor = vec4(max(baseCol + dither, vec3(0.0)), 1.0);
}
`;
