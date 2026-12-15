/**
 * 原创确定性 GLSL 公共噪声、SDF 与色彩工具库
 * 零外部依赖，兼容 WebGL2 (GLSL ES 3.00 / ANGLE D3D11)
 */

export const COMMON_NOISE_GLSL = /* glsl */ `
#define PI 3.14159265359
#define TAU 6.28318530718

float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 sat3(vec3 x) { return clamp(x, 0.0, 1.0); }

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash31(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

// Interleaved Gradient Noise (抗条带抖动与 Raymarching 步长随机化)
float ign(vec2 fragCoord) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(fragCoord, magic.xy)));
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}

// 4-octave FBM (带轴向旋转抑制格点伪影)
const mat3 FBM_ROT = mat3(
   0.80,  0.60,  0.00,
  -0.60,  0.80,  0.00,
   0.00,  0.00,  1.00
) * mat3(
   0.866, 0.00,  0.50,
   0.00,  1.00,  0.00,
  -0.50,  0.00,  0.866
);

float fbm4(vec3 p) {
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    sum += amp * noise3(p);
    p = FBM_ROT * p * 2.07 + vec3(17.1, 31.7, 11.3);
    amp *= 0.5;
  }
  return sum;
}

float fbm5(vec3 p) {
  float sum = 0.0;
  float amp = 0.50;
  for (int i = 0; i < 5; i++) {
    sum += amp * noise3(p);
    p = FBM_ROT * p * 2.03 + vec3(13.7, 29.3, 41.1);
    amp *= 0.5;
  }
  return sum;
}

float ridgedFbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.55;
  float prev = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(noise3(p) * 2.0 - 1.0);
    n = n * n;
    sum += n * amp * prev;
    prev = clamp(n * 1.4, 0.15, 1.0);
    p = FBM_ROT * p * 2.12 + vec3(5.2, 19.8, 27.4);
    amp *= 0.5;
  }
  return sum;
}

// 确定性无散度 Curl 速度场（用于百万粒子湍流）
vec3 curlPotential(vec3 p) {
  float x = fbm4(p + vec3(0.0, 0.0, 0.0)) * 2.0 - 1.0;
  float y = fbm4(p + vec3(31.416, -15.73, 8.21)) * 2.0 - 1.0;
  float z = fbm4(p + vec3(-19.84, 24.13, -12.67)) * 2.0 - 1.0;
  return vec3(x, y, z);
}

vec3 curlNoise(vec3 p) {
  const float e = 0.08;
  vec3 p0 = curlPotential(p + vec3(e, 0.0, 0.0));
  vec3 p1 = curlPotential(p - vec3(e, 0.0, 0.0));
  vec3 p2 = curlPotential(p + vec3(0.0, e, 0.0));
  vec3 p3 = curlPotential(p - vec3(0.0, e, 0.0));
  vec3 p4 = curlPotential(p + vec3(0.0, 0.0, e));
  vec3 p5 = curlPotential(p - vec3(0.0, 0.0, e));

  float dx_y = (p0.y - p1.y);
  float dx_z = (p0.z - p1.z);
  float dy_x = (p2.x - p3.x);
  float dy_z = (p2.z - p3.z);
  float dz_x = (p4.x - p5.x);
  float dz_y = (p4.y - p5.y);

  return vec3(dy_z - dz_y, dz_x - dx_z, dx_y - dy_x) / (2.0 * e);
}

// 轻量快速解析 Curl 近似（供 1M+ 顶点着色器零爆算力使用）
vec3 fastCurl3(vec3 p, float t) {
  vec3 a = sin(p.yzx * 1.13 + vec3(t * 0.41, -t * 0.29, t * 0.37));
  vec3 b = cos(p.zxy * 2.07 + vec3(-t * 0.33, t * 0.47, -t * 0.23) + a * 0.85);
  vec3 c = sin(p.xyz * 3.41 + vec3(t * 0.21, t * 0.19, -t * 0.31) + b * 0.6);
  return cross(a + 0.55 * b, normalize(b + 0.45 * c + vec3(0.001, 0.002, 0.001)));
}

// SDF 基础与布尔操作符
float sminPoly(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / max(k, 1e-4), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float smaxPoly(float a, float b, float k) {
  return -sminPoly(-a, -b, k);
}

float sdSphere(vec3 p, float r) {
  return length(p) - r;
}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  float m = p.x + p.y + p.z - s;
  vec3 q;
  if (3.0 * p.x < m) q = p.xyz;
  else if (3.0 * p.y < m) q = p.yzx;
  else if (3.0 * p.z < m) q = p.zxy;
  else return m * 0.57735027;
  float k = clamp(0.5 * (q.z - q.y + s), 0.0, s);
  return length(vec3(q.x, q.y - s + k, q.z - k));
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

float sdRoundedBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

// ACES Filmic (Narkowicz 2015)
vec3 acesFilmic(vec3 x) {
  x = max(x, vec3(0.0));
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

// 黑体辐射近似（K -> 线性 RGB）用于恒星与高温等离子核心
vec3 blackbody(float kelvin) {
  float t = clamp(kelvin, 1500.0, 20000.0) / 100.0;
  float r, g, b;
  if (t <= 66.0) {
    r = 1.0;
    g = clamp((99.4708025861 * log(max(t, 1.0)) - 161.1195681661) / 255.0, 0.0, 1.0);
    if (t <= 19.0) b = 0.0;
    else b = clamp((138.5177312231 * log(max(t - 10.0, 1.0)) - 305.0447927307) / 255.0, 0.0, 1.0);
  } else {
    r = clamp((329.698727446 * pow(max(t - 60.0, 0.01), -0.1332047592)) / 255.0, 0.0, 1.0);
    g = clamp((288.1221695283 * pow(max(t - 60.0, 0.01), -0.0755148492)) / 255.0, 0.0, 1.0);
    b = 1.0;
  }
  return srgbToLinear(vec3(r, g, b));
}

// 3D Voronoi 焦散特征值（晶体内部光脉）
float voronoiEdge(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = hash33(i + g);
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
  }
  return sqrt(d2) - sqrt(d1);
}
`;
