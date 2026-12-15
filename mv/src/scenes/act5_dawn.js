/**
 * act5_dawn.js — V2 燃系导演剪辑版 (S54–S58: 140.290 → 156.680s)
 * 两阶段神级情绪转折：
 * 1) S54–S55 (140.29–149.80s)：`show-oh-oh` 人声切片电音尾奏！
 *    - 随 data.outroVocalChops.main 每一次切片硬切四色巴耳末激光阵（绯红/冰青/钴蓝/炽金），
 *      暗场收束为旋涡并在 S55 末尾由白光刃撕开进入洁净室！
 * 2) S56–S58 (149.80–156.68s)：GALLERY_FINALE 三拍钛白洁净室收官！
 *    - S56 微距切过 CNC 阳极氧化铝底座 + 银白准直入射光射入蓝宝石棱镜腰部
 *    - S57 侧面俯角展开 M6 25mm 光学面包板四道巴耳末牛顿扇面（410.2/434.0/486.1/656.3 nm）
 *    - S58 绝对居中对称定格 GEMINI 4 HYDROGEN 铭牌，最后余音柔收！
 */

import { resolveV2Shot, computeV2Camera, smoothstep } from '../typography/kinetic_fonts.js';

const MIRROR_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vViewPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vViewPos = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const MIRROR_FRAG = /* glsl */ `
uniform float uTime;
uniform float uDawn;
uniform vec3 uAlabaster;
uniform vec3 uMist;
uniform vec3 uInk;
uniform vec3 uHDelta;
uniform vec3 uHGamma;
uniform vec3 uHBeta;
uniform vec3 uHAlpha;
varying vec3 vWorldPos;
varying vec3 vViewPos;

// 确定性 1D 哈希，仅用于平滑金属拉丝细纹（零随机颗粒！）
float hash1(float n) {
  return fract(sin(n * 127.1) * 43758.5453123);
}

float brushNoise1D(float x) {
  float i = floor(x);
  float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hash1(i), hash1(i + 1.0), u);
}

void main() {
  vec2 p = vWorldPos.xz;
  float dist = length(p);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(vec3(-0.62, 0.72, 0.34));
  vec3 H = normalize(L + V);

  float fog = smoothstep(5.5, 30.0, dist);
  vec3 col = mix(uAlabaster, uMist, fog * 0.58);

  // 1) 阳极氧化钛白铝面各向异性精磨拉丝（主沿 X，辅极弱 Z 交叉磨痕）
  float nearFade = smoothstep(18.0, 2.0, dist);
  float fineBrushX = brushNoise1D(p.y * 58.0) * 0.65 + brushNoise1D(p.y * 165.0 + 13.7) * 0.35;
  float fineBrushCross = brushNoise1D(p.x * 120.0 + 5.1);
  float brushDelta = (fineBrushX - 0.5) * 0.042 + (fineBrushCross - 0.5) * 0.010;
  col *= (1.0 + brushDelta * nearFade);

  // 洁净室上方双条形无影柔光灯箱反射高光（随视角丝滑流动，凸显光学平晶板高级质感！）
  vec3 R = reflect(-V, normalize(vec3(0.0, 1.0, brushDelta * 0.45)));
  float softbox1 = smoothstep(0.55, 0.96, 1.0 - abs(R.z - 0.28) * 2.2) * smoothstep(-0.1, 0.55, R.y);
  float softbox2 = smoothstep(0.62, 0.97, 1.0 - abs(R.z + 0.34) * 2.6) * smoothstep(-0.1, 0.50, R.y);
  float anisoDot = max(0.0, dot(normalize(vec3(0.0, 1.0, brushDelta * 1.1)), H));
  float anisoSpec = anisoDot > 1e-4 ? pow(anisoDot, 22.0) : 0.0;
  col += vec3(0.98, 0.99, 1.0) * ((softbox1 * 0.055 + softbox2 * 0.040 + anisoSpec * 0.032) * (1.0 - fog * 0.6));

  // 2) M6 25mm 光学面包板：视差内壁 + 真实 4 圈同心螺纹环槽 + 受光倒角金属亮唇
  vec2 tileUv = p * 1.35;
  vec2 cell = fract(tileUv) - 0.5;
  float holeDist = length(cell);
  float boreR = 0.064;
  float chamferOuter = 0.094;
  // 浅层倒角金属唇口（朝向光源的一侧内缘亮起冷银高光，背光侧沉出微阴影！）
  float chamferBand = smoothstep(chamferOuter, boreR, holeDist) * smoothstep(boreR - 0.008, boreR + 0.006, holeDist);
  vec2 cellDir = holeDist > 1e-4 ? cell / holeDist : vec2(1.0, 0.0);
  float chamferLight = dot(cellDir, -normalize(L.xz));
  col += vec3(0.98, 0.99, 1.0) * chamferBand * max(0.0, chamferLight) * nearFade * 0.14;
  col = mix(col, uInk, chamferBand * max(0.0, -chamferLight) * nearFade * 0.16);

  // 孔内视差偏移模拟真实深螺孔暗壁与 4 圈精密螺纹齿痕
  float inHole = smoothstep(boreR + 0.006, boreR - 0.005, holeDist);
  vec2 parUv = cell - V.xz * (0.042 / max(0.28, abs(V.y)));
  float parDist = length(parUv);
  float wallVisible = smoothstep(boreR * 0.45, boreR * 1.15, parDist);
  float threadWave = 0.5 + 0.5 * sin((holeDist - parDist) * 320.0 + holeDist * 420.0);
  float threadRim = wallVisible * (0.30 + 0.70 * threadWave);
  float boreBottom = 1.0 - smoothstep(0.0, boreR * 0.92, parDist);
  vec3 boreCol = mix(uInk * 0.65, vec3(0.56, 0.61, 0.68), threadRim * 0.48);
  boreCol = mix(boreCol, uInk * 0.35, boreBottom * 0.55);
  float holeAlpha = mix(0.36, 0.64, smoothstep(8.5, 2.2, dist));
  col = mix(col, boreCol, inHole * nearFade * holeAlpha);

  // 面包板精准激光微刻网格（25mm 分格线 + 十字微刻度）
  float gx = cell.x * 145.0; float gy = cell.y * 145.0;
  float gridLine = max(exp(-(gx * gx)), exp(-(gy * gy))) * nearFade * 0.082;
  float tx = (fract(p.x * 5.4) - 0.5) * 90.0; float ty = (fract(p.y * 5.4) - 0.5) * 90.0;
  float crossTick = (smoothstep(0.014, 0.0, abs(p.y)) * exp(-(tx * tx))
                   + smoothstep(0.014, 0.0, abs(p.x)) * exp(-(ty * ty))) * nearFade * 0.14;
  col = mix(col, uInk, clamp(gridLine + crossTick, 0.0, 0.28));

  // 3) 底座下方柔和接触 AO 暗影与法兰倒角极浅冷灰倒影
  float baseAO = exp(-dist * dist * 1.45) * 0.22 * smoothstep(2.05, 0.65, dist);
  float br = (dist - 1.135) * 38.0;
  float baseRimRing = exp(-(br * br)) * 0.14;
  col = mix(col, uInk, baseAO + baseRimRing);

  // 4) 左侧入射白光 + 右侧四道巴耳末牛顿色散扇面在拉丝钛面上的漫射反光痕
  float il = (p.y + p.x * 0.02) * 24.0;
  float inLine = exp(-(il * il)) * smoothstep(-0.2, -1.6, p.x) * smoothstep(-15.0, -2.5, p.x);
  col = mix(col, vec3(0.99, 0.99, 1.0), inLine * (0.44 + 0.12 * fineBrushX));

  float rightMask = smoothstep(0.55, 1.65, p.x) * smoothstep(17.5, 3.0, dist);
  float ang = atan(p.y, p.x);
  float aD = (ang - (-0.30)) * 28.0; float aG = (ang - (-0.11)) * 28.0;
  float aB = (ang - ( 0.09)) * 28.0; float aA = (ang - ( 0.30)) * 28.0;
  float bD = exp(-(aD * aD)); float bG = exp(-(aG * aG));
  float bB = exp(-(aB * aB)); float bA = exp(-(aA * aA));
  vec3 beamCol = uHDelta * bD + uHGamma * bG + uHBeta * bB + uHAlpha * bA;
  float beamAlpha = clamp(bD + bG + bB + bA, 0.0, 1.0) * rightMask * (0.52 + 0.18 * fineBrushX);
  col = mix(col, beamCol * 0.94, beamAlpha);

  // 5) 底座外围精密激光蚀刻角度刻度环带（r=2.6 与 r=5.4 + 5°/15° 游标微刻）
  float rr1 = (dist - 2.6) * 58.0; float rr2 = (dist - 5.4) * 62.0;
  float ring1 = exp(-(rr1 * rr1)) * 0.18;
  float ring2 = exp(-(rr2 * rr2)) * 0.10;
  float degMod5 = abs(fract((ang / 6.2831853 + 0.5) * 72.0) - 0.5);
  float degMod15 = abs(fract((ang / 6.2831853 + 0.5) * 24.0) - 0.5);
  float tickShort = smoothstep(0.06, 0.0, abs(dist - 2.66)) * smoothstep(0.09, 0.02, degMod5) * 0.15;
  float tickLong  = smoothstep(0.11, 0.0, abs(dist - 2.71)) * smoothstep(0.06, 0.015, degMod15) * 0.22;
  col = mix(col, uInk, clamp(ring1 + ring2 + (tickShort + tickLong) * nearFade, 0.0, 0.36));

  gl_FragColor = vec4(col, clamp(uDawn, 0.0, 1.0));
}
`;

export function createAct5Dawn() {
  let group = null;
  let galleryGroup = null;
  let chopGroup = null;
  let chopLasers = [];
  let mirrorMat = null;
  let inkRings = [];

  return {
    id: 'act5_dawn',
    name: 'ACT V · ETERNAL DAWN',
    startRatio: 0.8954,
    endRatio: 1.0000,
    paletteId: 'dawn',
    transitionOut: 'none',
    transitionDuration: 0.0,

    init(scene, ctx) {
      const { THREE, registerDisposable, balmer } = ctx;
      group = scene;

      // —— A) S54–S55 show-oh-oh 双层细锐四色巴耳末激光共振切片阵（炽白芯 + 紧贴光学外晕，告别粗平红条带！） ——
      chopGroup = new THREE.Group();
      const chopCols = [0xFF0838, 0x00F6FF, 0x7B61FF, 0xFFC400];
      chopLasers = [];
      for (let i = 0; i < 8; i++) {
        const holder = new THREE.Group();
        const rBase = i % 2 === 0 ? 0.024 : 0.015;
        const outerGeo = new THREE.CylinderGeometry(rBase * 3.4, rBase * 3.4, 38, 12);
        const outerMat = new THREE.MeshBasicMaterial({ color: chopCols[i % 4], transparent: true, opacity: 0.40, blending: THREE.AdditiveBlending, depthWrite: false });
        const coreGeo = new THREE.CylinderGeometry(rBase * 0.72, rBase * 0.72, 38, 10);
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xFFFBF2, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false });
        holder.add(new THREE.Mesh(outerGeo, outerMat));
        holder.add(new THREE.Mesh(coreGeo, coreMat));
        holder.position.set((i - 3.5) * 1.9, 0, -2.5 - (i % 3) * 1.2);
        holder.rotation.z = (i % 2 === 0 ? 0.42 : -0.42);
        chopGroup.add(holder);
        registerDisposable(outerGeo); registerDisposable(outerMat);
        registerDisposable(coreGeo); registerDisposable(coreMat);
        chopLasers.push({ mesh: holder, mat: outerMat, coreMat, colorIdx: i % 4, idx: i });
      }
      group.add(chopGroup);

      // —— B) S56–S58 洁净室钛白精密光学实验台（亮底反转！） ——
      galleryGroup = new THREE.Group();
      const planeGeo = new THREE.PlaneGeometry(72, 72, 1, 1);
      mirrorMat = new THREE.ShaderMaterial({
        vertexShader: MIRROR_VERT,
        fragmentShader: MIRROR_FRAG,
        transparent: true,
        depthWrite: true,
        uniforms: {
          uTime: { value: 0 },
          uDawn: { value: 1.0 },
          uAlabaster: { value: new THREE.Color('#EDEFF2') },
          uMist: { value: new THREE.Color('#D3D9E0') },
          uInk: { value: new THREE.Color('#11151E') },
          uHDelta: { value: new THREE.Color(balmer.H_DELTA.hex) },
          uHGamma: { value: new THREE.Color(balmer.H_GAMMA.hex) },
          uHBeta: { value: new THREE.Color(balmer.H_BETA.hex) },
          uHAlpha: { value: new THREE.Color(balmer.H_ALPHA.hex) },
        },
      });
      const plane = new THREE.Mesh(planeGeo, mirrorMat);
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.y = -2.25;
      galleryGroup.add(plane);
      registerDisposable(planeGeo);
      registerDisposable(mirrorMat);

      // —— V4 影视级纯代码 PBR 金属着色器（同心 CNC 车削刀纹 / 交叉菱形滚花凹凸 / 内六角沉头槽 / 棚拍柔光 IBL） ——
      const COMMON_PBR_VERT = /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying vec3 vLocalNormal;
        void main() {
          vLocalPos = position;
          vLocalNormal = normalize(normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `;

      const CLEANROOM_IBL_CHUNK = /* glsl */ `
        vec3 evalCleanroomIBL(vec3 N, vec3 V, float rough) {
          vec3 R = reflect(-V, N);
          // 洁净室双灯条天光 + 冷银侧反光板 + 深灰地坪反光槽（瞬间告别塑料感！）
          float up = R.y * 0.5 + 0.5;
          vec3 sky = mix(vec3(0.32, 0.36, 0.42), vec3(0.95, 0.97, 1.0), smoothstep(0.35, 0.92, up));
          float stripA = smoothstep(0.62 - rough * 0.25, 0.96, 1.0 - abs(R.z - 0.36) * 2.1) * smoothstep(-0.05, 0.42, R.y);
          float stripB = smoothstep(0.68 - rough * 0.25, 0.97, 1.0 - abs(R.z + 0.38) * 2.6) * smoothstep(-0.05, 0.42, R.y);
          float cyanAccent = smoothstep(0.45, 0.96, dot(R, normalize(vec3(0.85, 0.18, 0.48)))) * 0.16;
          float horizonDark = exp(-(R.y * 5.2) * (R.y * 5.2)) * 0.28;
          vec3 ibl = sky * (1.0 - horizonDark) + vec3(1.18, 1.20, 1.24) * (stripA * 0.52 + stripB * 0.34);
          ibl += vec3(0.0, 0.78, 0.92) * cyanAccent;
          return max(vec3(0.0), ibl);
        }
      `;

      // A) CNC 一体车削阳极氧化铝（柱面精密水平车刀纹 + 平端面同心圆车削纹 + 游标刻度 + 倒角高光 + 台阶 Cavity AO）
      const makeLatheAlumShader = (baseHex, darkHex, specAmt = 0.42, enableTicks = false) => new THREE.ShaderMaterial({
        vertexShader: COMMON_PBR_VERT,
        fragmentShader: /* glsl */ `
          uniform vec3 uBase;
          uniform vec3 uDark;
          uniform float uSpec;
          uniform float uTicks;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          varying vec3 vLocalNormal;
          ${CLEANROOM_IBL_CHUNK}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(vec3(-0.62, 0.74, 0.44));
            vec3 L2 = normalize(vec3(0.75, 0.28, -0.52));

            // 根据局部法线自动切换柱面水平刀纹 vs 端面同心圆盘车削纹
            float rad = length(vLocalPos.xz);
            float ang = atan(vLocalPos.z, vLocalPos.x);
            float isFlat = smoothstep(0.45, 0.85, abs(vLocalNormal.y));
            float turnCyl = sin(vLocalPos.y * 340.0) * 0.55 + sin(vLocalPos.y * 890.0 + 1.3) * 0.45;
            float turnEnd = sin(rad * 280.0) * 0.58 + sin(rad * 740.0 + 0.7) * 0.42;
            float groove = mix(turnCyl, turnEnd, isFlat);

            // 沿母线/径向真实扰动法线制造拉丝刀纹高光切碎效果
            vec3 T = normalize(vec3(-sin(ang), 0.0, cos(ang)));
            vec3 B = normalize(cross(N, T));
            vec3 Np = normalize(N + B * (groove * 0.095));

            // 解析式台阶 Cavity AO（仅在已知车削内转角处温和压暗，零几何穿帮）
            float ao = 1.0;
            float ay0 = (vLocalPos.y - (-2.25)) * 26.0;
            float ay1 = (vLocalPos.y - (-2.06)) * 28.0;
            float ay2 = (vLocalPos.y - (-1.86)) * 32.0;
            float ay3 = (vLocalPos.y - (-1.42)) * 22.0;
            float ay4 = (vLocalPos.y - (-0.66)) * 26.0;
            ao *= (1.0 - 0.34 * exp(-(ay0 * ay0)));
            ao *= (1.0 - 0.28 * exp(-(ay1 * ay1)) * smoothstep(0.66, 0.74, rad) * smoothstep(0.84, 0.70, rad));
            ao *= (1.0 - 0.26 * exp(-(ay2 * ay2)));
            ao *= (1.0 - 0.28 * exp(-(ay3 * ay3)));
            ao *= (1.0 - 0.22 * exp(-(ay4 * ay4)));

            // 倒角边缘精磨亮边微高光
            float bevelHi = smoothstep(0.22, 0.55, abs(vLocalNormal.y)) * smoothstep(0.88, 0.45, abs(vLocalNormal.y));

            float ndl = max(0.0, dot(Np, L));
            float ndl2 = max(0.0, dot(Np, L2));
            vec3 H1 = normalize(L + V);
            vec3 H2 = normalize(L2 + V);
            float rough = 0.28 + 0.06 * groove;
            vec3 ibl = evalCleanroomIBL(Np, V, rough);
            float fresBase = max(1e-4, 1.0 - max(0.0, dot(Np, V)));
            float fres = 0.08 + 0.88 * pow(fresBase, 4.2);

            float nh1 = max(1e-4, dot(Np, H1));
            float nh2 = max(1e-4, dot(Np, H2));
            float spec1 = pow(nh1, 54.0) * uSpec;
            float spec2 = pow(nh2, 28.0) * uSpec * 0.42;
            // 各向异性切向彩虹微闪（仅在车削刀纹峰值处极克制显现！）
            float anisoBase = max(1e-4, 1.0 - abs(dot(T, H1)));
            float anisoRing = pow(anisoBase, 10.0) * (0.045 + 0.035 * max(0.0, groove));
            vec3 diffBase = mix(uDark, uBase, smoothstep(0.0, 0.95, ndl * 0.85 + ndl2 * 0.30 + 0.14));
            vec3 col = diffBase * (0.94 + 0.07 * groove) * ao;
            col = mix(col, ibl * (uBase * 0.85 + vec3(0.18)), fres * 0.58 * ao);
            col += vec3(0.97, 0.98, 1.0) * (spec1 + spec2 + anisoRing + bevelHi * 0.12 * (0.35 + ndl));

            // 激光蚀刻精密角度游标刻度（避开滚花环，置于底盘外缘 y=-2.19 与中腰平滑柱面 y=-1.77！）
            if (uTicks > 0.5) {
              float bandWaist = smoothstep(0.046, 0.022, abs(vLocalPos.y - (-1.77))) * smoothstep(0.58, 0.61, rad) * smoothstep(0.66, 0.63, rad);
              float bandBase = smoothstep(0.038, 0.018, abs(vLocalPos.y - (-2.19))) * smoothstep(1.08, 1.11, rad);
              float deg72 = abs(fract((ang / 6.2831853 + 0.5) * 72.0) - 0.5);
              float deg24 = abs(fract((ang / 6.2831853 + 0.5) * 24.0) - 0.5);
              float tickS = smoothstep(0.10, 0.03, deg72) * smoothstep(0.026, 0.010, abs(vLocalPos.y - (-1.77))) * bandWaist;
              float tickL = smoothstep(0.08, 0.02, deg24) * bandWaist;
              float tickBase = smoothstep(0.08, 0.02, deg24) * bandBase;
              float tickBaseS = smoothstep(0.10, 0.03, deg72) * smoothstep(0.022, 0.008, abs(vLocalPos.y - (-2.19))) * bandBase;
              float engrave = clamp(max(max(tickS * 0.65, tickL * 0.88), max(tickBase * 0.84, tickBaseS * 0.56)), 0.0, 1.0);
              col = mix(col, vec3(0.07, 0.09, 0.13), engrave * 0.82);
            }

            gl_FragColor = vec4(col, 1.0);
          }
        `,
        uniforms: {
          uBase: { value: new THREE.Color(baseHex) },
          uDark: { value: new THREE.Color(darkHex) },
          uSpec: { value: specAmt },
          uTicks: { value: enableTicks ? 1.0 : 0.0 },
        },
      });

      // B) 精密钻石交叉滚花金属环（Diamond Knurling：柱面 72×14 菱形齿峰凹凸法线！）
      const makeKnurlShader = (baseHex, darkHex, teethXZ = 72.0, teethY = 18.0) => new THREE.ShaderMaterial({
        vertexShader: COMMON_PBR_VERT,
        fragmentShader: /* glsl */ `
          uniform vec3 uBase;
          uniform vec3 uDark;
          uniform float uTeethXZ;
          uniform float uTeethY;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          ${CLEANROOM_IBL_CHUNK}
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(vec3(-0.62, 0.74, 0.44));
            float ang = atan(vLocalPos.z, vLocalPos.x);
            float u = ang / 6.2831853 * uTeethXZ;
            float v = vLocalPos.y * uTeethY;
            // 交叉 45° 菱形金字塔齿高场 + 梯度法线
            float d1 = abs(fract(u + v) - 0.5) * 2.0;
            float d2 = abs(fract(u - v) - 0.5) * 2.0;
            float h = 1.0 - max(d1, d2);
            float s1 = sign(fract(u + v) - 0.5);
            float s2 = sign(fract(u - v) - 0.5);
            float w1 = step(d2, d1);
            float gx = mix(s2, s1, w1);
            float gy = mix(-s2, s1, w1);

            vec3 T = normalize(vec3(-sin(ang), 0.0, cos(ang)));
            vec3 B = normalize(cross(N, T));
            vec3 Np = normalize(N + T * (gx * 0.42) + B * (gy * 0.36));

            float ndl = max(0.0, dot(Np, L));
            vec3 H = normalize(L + V);
            float spec = pow(max(1e-4, dot(Np, H)), 42.0) * (0.28 + 0.58 * h);
            vec3 ibl = evalCleanroomIBL(Np, V, 0.24);
            float fres = 0.10 + 0.85 * pow(max(1e-4, 1.0 - max(0.0, dot(Np, V))), 3.8);
            float cavity = mix(0.32, 1.08, smoothstep(0.08, 0.86, h));

            vec3 col = mix(uDark, uBase, smoothstep(0.05, 0.92, ndl)) * cavity;
            col = mix(col, ibl * (uBase * 0.72 + vec3(0.22)), fres * 0.52 * cavity);
            col += vec3(0.98, 0.99, 1.0) * spec;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        uniforms: {
          uBase: { value: new THREE.Color(baseHex) },
          uDark: { value: new THREE.Color(darkHex) },
          uTeethXZ: { value: teethXZ },
          uTeethY: { value: teethY },
        },
      });

      // C) M6 真内六角沉头螺丝着色器（正六边形 SDF 凹槽 + 侧壁滚花微齿 + 倒角高光！）
      const hexBoltMat = new THREE.ShaderMaterial({
        vertexShader: COMMON_PBR_VERT,
        fragmentShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          varying vec3 vLocalNormal;
          ${CLEANROOM_IBL_CHUNK}
          float sdHex(vec2 p, float r) {
            const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
            p = abs(p);
            p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
            p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
            return length(p) * sign(p.y);
          }
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(vec3(-0.62, 0.74, 0.44));
            float r = length(vLocalPos.xz);
            float ang = atan(vLocalPos.z, vLocalPos.x);
            float isTop = smoothstep(0.55, 0.85, vLocalNormal.y);

            vec3 baseCol = vec3(0.18, 0.21, 0.26);
            vec3 darkCol = vec3(0.05, 0.07, 0.10);
            vec3 Np = N;
            float cavity = 1.0;

            if (isTop > 0.5) {
              // 顶部正六边形内六角扳手凹槽 SDF
              float hd = sdHex(vLocalPos.xz, 0.020);
              float inHex = smoothstep(0.0025, -0.0018, hd);
              float hexWall = smoothstep(0.004, 0.000, abs(hd));
              float outerChamfer = smoothstep(0.031, 0.044, r);
              // 六角内壁受光方向法线翻折
              vec2 hGrad = normalize(vLocalPos.xz + vec2(1e-5));
              Np = normalize(mix(N, vec3(-hGrad.x * 0.85, 0.35, -hGrad.y * 0.85), hexWall * 0.85));
              cavity = mix(1.0, 0.18, inHex) * (1.0 - outerChamfer * 0.25);
              // 顶部极细同心精车圈
              float ringTop = 0.94 + 0.06 * sin(r * 980.0);
              baseCol *= ringTop;
            } else {
              // 螺头外圆柱 24 齿微防滑竖纹
              float kn = sin(ang * 24.0);
              vec3 T = normalize(vec3(-sin(ang), 0.0, cos(ang)));
              Np = normalize(N + T * (kn * 0.26));
              cavity = 0.82 + 0.18 * kn;
            }

            float ndl = max(0.0, dot(Np, L));
            vec3 H = normalize(L + V);
            float spec = pow(max(1e-4, dot(Np, H)), 64.0) * 0.72 * cavity;
            vec3 ibl = evalCleanroomIBL(Np, V, 0.20);
            float fres = 0.12 + 0.84 * pow(max(1e-4, 1.0 - max(0.0, dot(Np, V))), 4.0);
            vec3 col = mix(darkCol, baseCol, smoothstep(0.0, 0.95, ndl)) * cavity;
            col = mix(col, ibl * 0.42, fres * 0.52 * cavity);
            col += vec3(0.98, 0.99, 1.0) * spec;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });

      const alumLight = makeLatheAlumShader('#BDC5CF', '#6D7684', 0.48, false);
      const alumMid   = makeLatheAlumShader('#9099A7', '#47505C', 0.42, true);
      const alumDark  = makeLatheAlumShader('#5B6472', '#202630', 0.36, false);
      const brassTrim = makeLatheAlumShader('#C9A86A', '#6A532A', 0.55, false);
      const knurlDark = makeKnurlShader('#6A7482', '#1C222B', 168.0, 38.0);
      const knurlFine = makeKnurlShader('#A6B0BD', '#3C4552', 184.0, 38.0);
      const knurlTop  = makeKnurlShader('#5B6472', '#1A2029', 128.0, 48.0);
      const knurlGrip = makeKnurlShader('#6A7482', '#1C222B', 18.0, 90.0);
      registerDisposable(alumLight); registerDisposable(alumMid); registerDisposable(alumDark);
      registerDisposable(brassTrim); registerDisposable(knurlDark); registerDisposable(knurlFine);
      registerDisposable(knurlTop); registerDisposable(knurlGrip);
      registerDisposable(hexBoltMat);

      const profile = [
        new THREE.Vector2(0.0, -2.25), new THREE.Vector2(1.12, -2.25), new THREE.Vector2(1.12, -2.14),
        new THREE.Vector2(1.02, -2.06), new THREE.Vector2(0.68, -2.06), new THREE.Vector2(0.68, -1.90),
        new THREE.Vector2(0.62, -1.86), new THREE.Vector2(0.62, -1.68), new THREE.Vector2(0.76, -1.62),
        new THREE.Vector2(0.76, -1.52), new THREE.Vector2(0.32, -1.42), new THREE.Vector2(0.24, -0.82),
        new THREE.Vector2(0.46, -0.66), new THREE.Vector2(0.38, -0.56), new THREE.Vector2(0.0, -0.60),
      ];
      const pedGeo = new THREE.LatheGeometry(profile, 128);
      galleryGroup.add(new THREE.Mesh(pedGeo, alumMid));
      registerDisposable(pedGeo);

      // 真实钻石滚花微调套环（替代原本光面 TorusGeometry！上托座沿斜坡使用精确锥台零穿模）
      const knurlSpecs = [
        { rt: 0.692, rb: 0.692, h: 0.088, y: -1.94, m: knurlDark },
        { rt: 0.774, rb: 0.774, h: 0.068, y: -1.57, m: knurlFine },
        { rt: 0.408, rb: 0.448, h: 0.048, y: -0.61, m: knurlTop },
      ];
      for (const ks of knurlSpecs) {
        const g = new THREE.CylinderGeometry(ks.rt, ks.rb, ks.h, 96, 1, true);
        const m = new THREE.Mesh(g, ks.m);
        m.position.y = ks.y;
        galleryGroup.add(m);
        registerDisposable(g);
      }
      const trimRings = [
        { r: 0.688, t: 0.011, y: -1.895, m: brassTrim },
        { r: 0.766, t: 0.012, y: -1.608, m: alumLight },
        { r: 0.766, t: 0.012, y: -1.532, m: alumLight },
        { r: 0.422, t: 0.010, y: -0.585, m: brassTrim },
      ];
      for (const rg of trimRings) {
        const g = new THREE.TorusGeometry(rg.r, rg.t, 14, 112);
        const m = new THREE.Mesh(g, rg.m);
        m.rotation.x = Math.PI * 0.5;
        m.position.y = rg.y;
        galleryGroup.add(m);
        registerDisposable(g);
      }

      // 6 颗真 M6 内六角沉头螺丝 + 底部垫圈暗环
      const boltGeo = new THREE.CylinderGeometry(0.040, 0.044, 0.044, 24);
      const washerGeo = new THREE.TorusGeometry(0.048, 0.008, 10, 28);
      registerDisposable(boltGeo); registerDisposable(washerGeo);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bx = Math.cos(a) * 0.88, bz = Math.sin(a) * 0.88;
        const w = new THREE.Mesh(washerGeo, alumDark);
        w.rotation.x = Math.PI * 0.5;
        w.position.set(bx, -2.058, bz);
        galleryGroup.add(w);
        const b = new THREE.Mesh(boltGeo, hexBoltMat);
        b.position.set(bx, -2.044, bz);
        galleryGroup.add(b);
      }

      // 三爪精密光学托爪（拉丝钛杆 + 两端黄铜/黑钛锁紧领圈 + 精密接触球垫，保留 quaternion 精确焊接！）
      const upVec = new THREE.Vector3(0, 1, 0);
      const armGeo = new THREE.CylinderGeometry(0.022, 0.032, 1.0, 20);
      const collarGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.052, 20);
      const gripGeo = new THREE.CylinderGeometry(0.031, 0.034, 0.16, 20);
      const tipGeo = new THREE.SphereGeometry(0.036, 16, 14);
      const padRingGeo = new THREE.TorusGeometry(0.028, 0.006, 10, 24);
      registerDisposable(armGeo); registerDisposable(collarGeo); registerDisposable(gripGeo);
      registerDisposable(tipGeo); registerDisposable(padRingGeo);
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const p0 = new THREE.Vector3(Math.cos(ang) * 0.74, -1.57, Math.sin(ang) * 0.74);
        const p1 = new THREE.Vector3(Math.cos(ang) * 0.42, -0.58, Math.sin(ang) * 0.42);
        const diff = new THREE.Vector3().subVectors(p1, p0);
        const dir = diff.clone().normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(upVec, dir);

        const arm = new THREE.Mesh(armGeo, alumDark);
        arm.scale.set(1, diff.length(), 1);
        arm.position.copy(p0).add(p1).multiplyScalar(0.5);
        arm.quaternion.copy(quat);
        galleryGroup.add(arm);

        const cBot = new THREE.Mesh(collarGeo, brassTrim);
        cBot.position.copy(p0).addScaledVector(dir, 0.06);
        cBot.quaternion.copy(quat);
        galleryGroup.add(cBot);

        const grip = new THREE.Mesh(gripGeo, knurlGrip);
        grip.position.copy(p0).addScaledVector(dir, diff.length() * 0.42);
        grip.quaternion.copy(quat);
        galleryGroup.add(grip);

        const cTop = new THREE.Mesh(collarGeo, alumLight);
        cTop.scale.set(0.84, 0.85, 0.84);
        cTop.position.copy(p1).addScaledVector(dir, -0.055);
        cTop.quaternion.copy(quat);
        galleryGroup.add(cTop);

        const tip = new THREE.Mesh(tipGeo, alumLight);
        tip.position.copy(p1);
        galleryGroup.add(tip);

        const pad = new THREE.Mesh(padRingGeo, brassTrim);
        pad.position.copy(p1).addScaledVector(dir, -0.018);
        pad.quaternion.copy(quat);
        galleryGroup.add(pad);
      }

      // 左侧银鞘白芯双层准直入射激光 + 右侧四色牛顿棱镜色散扇面
      const makeLaser = (pStart, pEnd, hex, radius, opacity) => {
        const v0 = new THREE.Vector3(...pStart), v1 = new THREE.Vector3(...pEnd);
        const dv = new THREE.Vector3().subVectors(v1, v0);
        const lg = new THREE.CylinderGeometry(radius, radius * 1.15, dv.length(), 12, 1, false);
        const lm = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, depthWrite: false });
        const lMesh = new THREE.Mesh(lg, lm);
        lMesh.position.copy(v0).add(v1).multiplyScalar(0.5);
        lMesh.quaternion.setFromUnitVectors(upVec, dv.clone().normalize());
        galleryGroup.add(lMesh);
        registerDisposable(lg); registerDisposable(lm);
      };
      makeLaser([-13.0, 1.05, 0.0], [-0.72, 0.42, 0.0], '#8D9AA8', 0.036, 0.34);
      makeLaser([-13.0, 1.05, 0.0], [-0.72, 0.42, 0.0], '#FFFFFF', 0.016, 0.94);
      makeLaser([0.66, 0.48, 0.02], [12.0, -2.55, 0.02], balmer.H_DELTA.hex, 0.020, 0.86);
      makeLaser([0.70, 0.44, 0.01], [12.0, -1.92, 0.01], balmer.H_GAMMA.hex, 0.022, 0.90);
      makeLaser([0.72, 0.40, 0.00], [12.0, -1.28, 0.00], balmer.H_BETA.hex,  0.025, 0.94);
      makeLaser([0.70, 0.36, -0.01], [12.0, -0.64, -0.01], balmer.H_ALPHA.hex, 0.024, 0.90);

      // 3 道深曜墨黑极简建筑环
      const specs = [
        { r: 2.25, tube: 0.0085, rx: 0.42, ry: 0.25, opacity: 0.42 },
        { r: 3.15, tube: 0.0065, rx: 1.12, ry: -0.35, opacity: 0.26 },
        { r: 4.35, tube: 0.0055, rx: -0.58, ry: 0.72, opacity: 0.16 },
      ];
      inkRings = specs.map((s, idx) => {
        const geo = new THREE.TorusGeometry(s.r, s.tube, 12, 220);
        const mat = new THREE.MeshBasicMaterial({ color: 0x11151E, transparent: true, opacity: s.opacity, depthWrite: false });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = 0.42;
        mesh.rotation.set(s.rx, s.ry, idx * 0.4);
        galleryGroup.add(mesh);
        registerDisposable(geo); registerDisposable(mat);
        return { mesh, mat, baseOpacity: s.opacity, rx: s.rx, ry: s.ry, idx };
      });
      group.add(galleryGroup);
    },

    update(state) {
      if (!group) return;
      const t = state.t ?? 0;
      const v2 = resolveV2Shot(state);
      const ph = v2.phase * 0.36;
      const kp = v2.kickPulse;
      const isChopPhase = v2.id === 'S54' || v2.id === 'S55';

      // 计算当前处于第几次 show-oh-oh 人声切片！
      const chopsObj = state.outroVocalChops || (state.data && state.data.outroVocalChops) || null;
      const mainChops = chopsObj && Array.isArray(chopsObj.main) ? chopsObj.main : [];
      let chopIdx = 0;
      let chopPulse = 0;
      for (let i = 0; i < mainChops.length; i++) {
        const ct = mainChops[i].time ?? mainChops[i];
        if (t >= ct) { chopIdx = i; chopPulse = Math.exp(-(t - ct) * 6.5); }
      }

      const cam = computeV2Camera(v2, t, 16 / 9);
      // S54 每次主切片触发硬切四色偏航机位！
      if (v2.id === 'S54') {
        const yaw = ((chopIdx * 83 + 22) % 360) * (Math.PI / 180);
        const r = chopIdx % 2 === 0 ? 11.2 : 6.4;
        cam.pos = [Math.sin(yaw) * r, (chopIdx % 3 - 1) * 1.4, Math.cos(yaw) * r];
        cam.fov = chopIdx % 2 === 0 ? 58 : 26;
        cam.dutchAngle = (chopIdx % 2 === 0 ? 1 : -1) * 0.24;
        cam.roll = cam.dutchAngle * 0.6;
        cam.useActCamera = true;
      }
      state.controls.setCamera(cam);

      if (isChopPhase) {
        // —— S54–S55 暗场四色巴耳末激光共振切片！S55 末 25% 白刃撕开过渡 ——
        const dawnReveal = v2.id === 'S55' ? smoothstep(0.68, 1.0, v2.progress) : 0.0;
        chopGroup.visible = true;
        galleryGroup.visible = dawnReveal > 0.05;
        if (mirrorMat) mirrorMat.uniforms.uDawn.value = dawnReveal;

        state.controls.setHero({
          visible: true,
          pos: [0, 0, 0],
          rot: [ph * 0.35 + chopIdx * 0.8, ph * 0.55 + chopIdx * 1.2, 0],
          scale: 1.08 + chopPulse * 0.14,
          orbital1s: 0.25,
          orbital2p: 0.55,
          orbital3d: 0.65,
          shellFold: 0.90,
          shellOpacity: 0.88,
          refractionStrength: 1.35,
          dispersion: 1.25 + chopPulse * 0.35,
          energy: 0.72 + chopPulse * 0.45, // 压柔中心粉白泛光团，留出深邃内部折光切面反差！
          ringSpeed: 0.85,
          ringTilt: 0.45 + (chopIdx % 3) * 0.4,
          ringScale: 1.18,
          ringVisible: true,
          accretionMode: 0.0,
          dropletMode: dawnReveal,
          fragmentBurst: (1 - dawnReveal) * 0.38,
          causticsIntensity: 0.95,
          raymarchSteps: 84,
        });

        state.controls.setParticles({
          visible: true,
          mode: dawnReveal > 0.5 ? 'dawn' : 'supernova',
          countRatio: 0.82 * (1 - dawnReveal * 0.7),
          spread: 1.35,
          swirl: 1.15,
          attractorStrength: 0.35,
          orbitalMix: 0.4,
          shockwave: chopPulse * 0.55,
          speed: 0.95,
          size: 1.05,
          opacity: 0.90,
          colorMode: 3,
          paletteMix: (chopIdx % 4) * 0.25,
          dawnLift: dawnReveal,
        });

        state.controls.setNebula({
          intensity: 0.36 * (1 - dawnReveal * 0.6),
          density: 0.44,
          warp: 0.5,
          hueShift: (chopIdx % 4) * 0.08,
          coreGlow: 0.24 + chopPulse * 0.24,
          starIntensity: 0.72 * (1 - dawnReveal),
          starWarp: 0.25,
          godRays: 0.32,
          godRayAngle: 0.3,
          dawnFactor: dawnReveal,
          dustAmount: 0.12,
        });

        state.controls.setPost({
          exposure: 0.98 + chopPulse * 0.12,
          bloomStrength: 0.18 + chopPulse * 0.06,
          bloomThreshold: 1.34,
          anamorphicStrength: 0.32 + chopPulse * 0.32,
          chromaticAberration: 0.0007 + chopPulse * 0.0009,
          radialBlur: chopPulse * 0.10,
          vignette: 0.48 * (1 - dawnReveal),
          grainStrength: 0.0,
          whiteFlash: v2.impact ? 0.32 : 0.0,
          vacuumDim: 0.0,
          planeBBlur: 0.06,
        });

        state.controls.setPaletteOverride({
          bg: dawnReveal > 0.5 ? '#EDEFF2' : '#02040A',
          isLight: dawnReveal > 0.5,
          dawnFactor: dawnReveal,
        });
        state.controls.setLetterbox(16 / 9, { frameStrokeAlpha: dawnReveal > 0.7 ? 0.14 : 0.0 });
        state.controls.setNarrative({ pDoomValue: 0.008, bloomMorph: 1.0 });

        group.userData.audioTrackPoints = {
          primary: { label: 'prism_core', pos: [0, 0, 0] },
          secondary: { label: 'chop_laser_rig', pos: [(chopIdx % 2 === 0 ? -1 : 1) * 3.8, 0.25, -2.5] },
          spreadDeg: 68,
          roomSize: 0.85,
        };

        for (const cl of chopLasers) {
          const isMatch = cl.colorIdx === (chopIdx % 4);
          cl.mat.opacity = (isMatch ? (0.46 + chopPulse * 0.26) : 0.08) * (1 - dawnReveal);
          cl.coreMat.opacity = (isMatch ? (0.94 + chopPulse * 0.06) : 0.12) * (1 - dawnReveal);
          cl.mesh.scale.set(isMatch ? 1.15 + chopPulse * 0.55 : 0.65, 1, 1);
          cl.mesh.rotation.z = (cl.idx % 2 === 0 ? 0.42 : -0.42) + (chopIdx % 3 - 1) * 0.25;
        }
      } else {
        // —— S56–S58 GALLERY_FINALE 三拍洁净室钛白精密光学实验台收官！ ——
        chopGroup.visible = false;
        galleryGroup.visible = true;
        const dawnFactor = 1.0;

        state.controls.setHero({
          visible: true,
          pos: [0, 0.42, 0],
          rot: [0.14, t * 0.12, 0.0],
          scale: 0.90,
          orbital1s: 0.55,
          orbital2p: 0.2,
          orbital3d: 0.1,
          shellFold: 0.45,
          shellOpacity: 0.78,
          refractionStrength: 1.05,
          dispersion: 0.95,
          energy: 0.48 + kp * 0.04,
          ringSpeed: 0.12,
          ringTilt: 0.35,
          ringScale: 0.96,
          ringVisible: false,
          accretionMode: 0.0,
          dropletMode: 1.0,
          fragmentBurst: 0.0,
          causticsIntensity: 0.65,
          raymarchSteps: 96,
        });

        state.controls.setParticles({
          visible: true,
          mode: 'dawn',
          countRatio: 0.10,
          spread: 1.4,
          swirl: 0.1,
          attractorStrength: 0.04,
          orbitalMix: 0.0,
          shockwave: 0.0,
          speed: 0.18,
          size: 0.75,
          opacity: 0.36,
          colorMode: 4,
          paletteMix: 0.5,
          dawnLift: 1.0,
        });

        state.controls.setNebula({
          intensity: 0.16, density: 0.22, warp: 0.12, hueShift: 0.0, coreGlow: 0.20,
          starIntensity: 0.0, starWarp: 0.0, godRays: 0.16, godRayAngle: -0.46, dawnFactor, horizonY: 0.42, dustAmount: 0.06,
        });

        state.controls.setPost({
          exposure: 0.98, bloomStrength: 0.14, bloomThreshold: 1.45, anamorphicStrength: 0.04,
          chromaticAberration: 0.0002, radialBlur: 0.0, vignette: 0.08, grainStrength: 0.0, whiteFlash: 0.0, vacuumDim: 0.0, planeBBlur: 0.0,
        });

        state.controls.setLetterbox(16 / 9, { frameStrokeAlpha: 0.14 });
        state.controls.setPaletteOverride({ dawnFactor, isLight: true, bg: '#EDEFF2', primary: '#11151E', secondary: '#26303F', accent: '#E00838' });
        state.controls.setNarrative({ pDoomValue: 0.006, bloomMorph: 1.0 });

        // 供 #173 3D 音频追踪导出：左侧入射白激光 vs 右侧四道巴耳末色散扇面真实世界坐标
        group.userData.audioTrackPoints = {
          primary: { label: 'incident_white_laser', pos: [-4.2, 0.62, 0.0] },
          secondary: { label: 'balmer_dispersion_fan', pos: [4.8, -0.82, 0.0] },
          anchor: { label: 'sapphire_prism_core', pos: [0.0, 0.42, 0.0] },
          spreadDeg: 42,
          roomSize: 0.45,
        };

        if (mirrorMat) { mirrorMat.uniforms.uTime.value = t; mirrorMat.uniforms.uDawn.value = dawnFactor; }
        for (const r of inkRings) {
          r.mesh.rotation.set(r.rx + Math.sin(t * 0.12 + r.idx) * 0.05, r.ry + t * 0.05 * (r.idx % 2 === 0 ? 1 : -1), r.idx * 0.4);
          r.mat.opacity = r.baseOpacity;
        }
      }
    },

    dispose() {
      inkRings = []; chopLasers = [];
      mirrorMat = null; galleryGroup = null; chopGroup = null; group = null;
    },
  };
}
