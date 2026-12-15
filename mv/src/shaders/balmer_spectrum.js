/**
 * 氢原子巴耳末可见光谱常数、薄膜干涉、菲涅耳与量子电子云概率密度函数
 * 基准：1/λ = R_H (1/4 - 1/n^2), R_H = 1.0967758e7 m^-1
 */

export const BALMER_CONSTANTS = {
  H_ALPHA: { nm: 656.28, hex: '#E02A4B', rgb: [224, 42, 75] },
  H_BETA: { nm: 486.13, hex: '#2CD4E8', rgb: [44, 212, 232] },
  H_GAMMA: { nm: 434.05, hex: '#4B63F0', rgb: [75, 99, 240] },
  H_DELTA: { nm: 410.17, hex: '#8A7BFF', rgb: [138, 123, 255] },
};

export const BALMER_SPECTRUM_GLSL = /* glsl */ `
// 线性空间巴耳末四线基准色
const vec3 BALMER_ALPHA = vec3(0.745, 0.023, 0.070); // #E02A4B (656.28 nm)
const vec3 BALMER_BETA  = vec3(0.025, 0.658, 0.807); // #2CD4E8 (486.13 nm)
const vec3 BALMER_GAMMA = vec3(0.070, 0.125, 0.871); // #4B63F0 (434.05 nm)
const vec3 BALMER_DELTA = vec3(0.254, 0.198, 1.000); // #8A7BFF (410.17 nm, 严格限用)

// Schlick 菲涅耳近似
float fresnelSchlick(float cosTheta, float f0) {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

// Henyey-Greenstein 前向各向异性体积散射相函数
float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.001);
  return (1.0 - g2) / (4.0 * 3.14159265359 * pow(denom, 1.5));
}

// 物理薄膜干涉（按巴耳末特征波长调制 OPD 光程差）
vec3 thinFilmIridescence(float opdNm, float cosTheta) {
  // 防止掠射角过大导致伪高频闪烁
  float eff = opdNm * mix(0.65, 1.0, clamp(cosTheta, 0.0, 1.0));
  vec3 phase = 6.28318530718 * eff / vec3(656.28, 486.13, 434.05);
  vec3 irid = 0.5 + 0.5 * cos(phase);
  // 柔和偏向 H-alpha / H-beta / H-gamma 金属虹彩，避免廉价纯 RGB 彩虹
  vec3 c = irid.r * vec3(1.0, 0.48, 0.42) * 0.65
         + irid.g * vec3(0.25, 0.88, 1.0) * 0.85
         + irid.b * vec3(0.45, 0.56, 1.0) * 0.52;
  return c;
}

// 5 波长巴耳末色散权色（410 -> 434 -> 486 -> 585 -> 656 nm）
vec3 spectrumSample(float u) {
  vec3 c0 = BALMER_DELTA * 0.55;
  vec3 c1 = BALMER_GAMMA;
  vec3 c2 = BALMER_BETA;
  vec3 c3 = vec3(1.0, 0.72, 0.28);
  vec3 c4 = BALMER_ALPHA;
  if (u < 0.25) return mix(c0, c1, u * 4.0);
  if (u < 0.50) return mix(c1, c2, (u - 0.25) * 4.0);
  if (u < 0.75) return mix(c2, c3, (u - 0.50) * 4.0);
  return mix(c3, c4, (u - 0.75) * 4.0);
}

// 真实氢原子电子云概率密度 |ψ(r, θ, φ)|²
// 缩放参数 a0_eff 控制可视化尺度，确保 1s / 2p_z / 3d_z2 轮廓清晰可读
float hydrogenOrbitalDensity(vec3 p, float mix1s, float mix2p, float mix3d) {
  float r = length(p);
  float safeR = max(r, 1e-4);
  float cosT = p.y / safeR;

  // 1s¹ 基态球对称概率密度
  float rho1 = r * 2.25;
  float psi1s = exp(-rho1);
  float d1s = psi1s * psi1s;

  // 2p_z（此处取 y 轴为量子化主轴）双叶瓣
  float rho2 = r * 2.1;
  float psi2p = rho2 * exp(-0.5 * rho2) * cosT;
  float d2p = psi2p * psi2p * 1.85;

  // 3d_z² 经典哑铃 + 赤道环面四极结构
  float rho3 = r * 2.65;
  float ang3 = 3.0 * cosT * cosT - 1.0;
  float psi3d = rho3 * rho3 * exp(-0.48 * rho3) * ang3;
  float d3d = psi3d * psi3d * 0.42;

  float total = max(mix1s, 0.0) * d1s + max(mix2p, 0.0) * d2p + max(mix3d, 0.0) * d3d;
  // 边缘软截断保证体积边界纯净无壳痕
  float env = smoothstep(1.55, 0.45, r);
  return total * env;
}
`;
