/**
 * act4_supernova.js — V2 燃系导演剪辑版 (S48–S53: 124.430 → 140.290s)
 * - 124.43s Drop 第一帧：2.76:1 → 16:9 满画幅暴力瞬弹！
 * - Rec.2020 巴耳末三色超级激光（H-α #FF0838 / H-β #00F6FF / 熔金 #FFC400）横贯整屏
 * - 180 枚 NormalBlending 黑曜石镜面碎片狂飙（严格避开中央 P(bloom)! 海报通道！）
 * - 全部动态吃单调积分相位 v2.phase（Hit-Stop 急停 → Drop 6.5× 暴冲，零撕裂！）
 * - 真实词爆时间：FC-1 124.43s → FC-2 126.28s (P-bloom! 127.36s) → FC-3 128.20s (1s¹ blaze) → FC-5 134.14s (Gemini 4) → FC-6 137.48s (SHOW!)
 */

import { resolveV2Shot, computeV2Camera, smoothstep } from '../typography/kinetic_fonts.js';

const SHARD_VERT = /* glsl */ `
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vViewPos = -mv.xyz;
  vNormalV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * mv;
}
`;

const SHARD_FRAG = /* glsl */ `
uniform float uPhase;
uniform float uPulse;
uniform vec3 uGold;
uniform vec3 uCyan;
uniform vec3 uRose;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorldPos;
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewPos);
  float ndv = abs(dot(N, V));
  float spec = pow(max(0.0, dot(reflect(-normalize(vec3(0.4, 0.8, 0.6)), N), V)), 26.0);
  float ph = dot(vWorldPos, vec3(0.18, 0.27, 0.14)) + uPhase * 0.45 + ndv * 3.8;
  vec3 spectral = mix(uCyan, uRose, 0.5 + 0.5 * sin(ph));
  spectral = mix(spectral, uGold, 0.35 + 0.35 * cos(ph * 0.7));
  vec3 darkBody = vec3(0.008, 0.012, 0.022);
  float edgeSpark = pow(1.0 - ndv, 3.0);
  vec3 col = darkBody + spectral * (0.12 + edgeSpark * 2.6 + uPulse * 0.35) + vec3(1.0, 0.96, 0.84) * spec * 3.2;
  gl_FragColor = vec4(col, 0.96);
}
`;

const SHOCK_VERT = /* glsl */ `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHOCK_FRAG = /* glsl */ `
uniform float uLife;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vLocal;
void main() {
  float r = length(vLocal);
  float ring = exp(-pow((r - 1.0) * 38.0, 2.0));
  float halo = exp(-pow((r - 1.0) * 14.0, 2.0)) * 0.10;
  vec3 col = mix(uColorA, uColorB, smoothstep(0.95, 1.05, r));
  float a = (ring + halo) * smoothstep(0.0, 0.08, uLife) * pow(1.0 - uLife, 1.75);
  gl_FragColor = vec4(col * a * 1.15, a * 0.65);
}
`;

export function createAct4Supernova() {
  let group = null;
  let shardMesh = null;
  let shardMat = null;
  let shardData = [];
  let shockRings = [];
  let heroLasers = [];
  let dummy = null;

  return {
    id: 'act4_supernova',
    name: 'ACT IV · SUPERNOVA AWAKENING',
    startRatio: 0.7942,
    endRatio: 0.8954,
    paletteId: 'supernova',
    transitionOut: 'luminance_veil',
    transitionDuration: 0.35,

    init(scene, ctx) {
      const { THREE, createSeededRandom, registerDisposable } = ctx;
      group = scene;
      dummy = new THREE.Object3D();
      const rng = createSeededRandom(40404);

      // 1) 180 枚镜面黑曜棱镜碎片（Rec.2020 金/青/绯红菲涅耳边缘爆发）
      const sGeo = new THREE.OctahedronGeometry(0.46, 0);
      sGeo.scale(0.38, 1.95, 0.26);
      shardMat = new THREE.ShaderMaterial({
        vertexShader: SHARD_VERT,
        fragmentShader: SHARD_FRAG,
        transparent: true,
        depthWrite: true,
        blending: THREE.NormalBlending,
        uniforms: {
          uPhase: { value: 0 },
          uPulse: { value: 0 },
          uGold: { value: new THREE.Color('#FFC400') },
          uCyan: { value: new THREE.Color('#00F6FF') },
          uRose: { value: new THREE.Color('#FF0838') },
        },
      });
      shardMesh = new THREE.InstancedMesh(sGeo, shardMat, 180);
      shardData = [];
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < 180; i++) {
        const yN = 1 - (i / 179) * 2;
        const rSph = Math.sqrt(Math.max(0.01, 1 - yN * yN));
        const theta = goldenAngle * i;
        shardData.push({
          dir: [Math.cos(theta) * rSph, yN, Math.sin(theta) * rSph],
          dist: 4.2 + rng() * 9.8,
          sc: 0.48 + rng() * 1.12,
          rotSpeed: [0.35 + rng() * 1.1, 0.28 + rng() * 0.9, rng() * 0.8],
          phase: rng() * Math.PI * 2,
        });
      }
      group.add(shardMesh);
      registerDisposable(sGeo);
      registerDisposable(shardMat);

      // 2) 5 圈随积分相位爆开的锐利聚变激波锋
      const ringColors = [['#FFF2B8', '#FFC400'], ['#00F6FF', '#2F55FF'], ['#FF0838', '#FFC400'], ['#8AF2FF', '#FFF9EE'], ['#FFC400', '#FF0838']];
      const srGeo = new THREE.RingGeometry(0.76, 1.24, 128);
      registerDisposable(srGeo);
      shockRings = ringColors.map((pair, i) => {
        const mat = new THREE.ShaderMaterial({
          vertexShader: SHOCK_VERT,
          fragmentShader: SHOCK_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: { uLife: { value: 0 }, uColorA: { value: new THREE.Color(pair[0]) }, uColorB: { value: new THREE.Color(pair[1]) } },
        });
        const mesh = new THREE.Mesh(srGeo, mat);
        mesh.rotation.set((i - 2) * 0.16, (i % 2 === 0 ? 1 : -1) * 0.22, 0);
        group.add(mesh);
        registerDisposable(mat);
        return { mesh, mat, offset: i * 0.2 };
      });

      // 3) 6 道横贯整屏 16:9 的 Rec.2020 双层激光刃（窄白炽芯 + Rec.2020 色晕，避开上下英文/中文笔画！）
      const beamSpecs = [
        { hex: 0xFFC400, y: 0.08,  z: -2.6, rotZ: Math.PI * 0.5 + 0.02, r: 0.018 },
        { hex: 0x00F6FF, y: -0.22, z: -2.8, rotZ: Math.PI * 0.5 - 0.02, r: 0.016 },
        { hex: 0xFF0838, y: 3.10,  z: -3.4, rotZ: Math.PI * 0.5 - 0.14, r: 0.015 },
        { hex: 0xFFC400, y: -3.25, z: -3.6, rotZ: Math.PI * 0.5 + 0.12, r: 0.016 },
        { hex: 0x00F6FF, x: -7.8, y: 0.0, z: -4.2, rotZ: 0.34, r: 0.015 },
        { hex: 0xFF0838, x:  7.8, y: 0.0, z: -4.4, rotZ: -0.34, r: 0.015 },
      ];
      heroLasers = beamSpecs.map((b) => {
        const holder = new THREE.Group();
        const outerGeo = new THREE.CylinderGeometry(b.r * 3.2, b.r * 3.2, 42, 12);
        const outerMat = new THREE.MeshBasicMaterial({ color: b.hex, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
        const coreGeo = new THREE.CylinderGeometry(b.r * 0.85, b.r * 0.85, 42, 10);
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xFFFBF2, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
        holder.add(new THREE.Mesh(outerGeo, outerMat));
        holder.add(new THREE.Mesh(coreGeo, coreMat));
        holder.position.set(b.x || 0, b.y, b.z);
        holder.rotation.z = b.rotZ;
        group.add(holder);
        registerDisposable(outerGeo); registerDisposable(outerMat);
        registerDisposable(coreGeo); registerDisposable(coreMat);
        return { mesh: holder, mat: outerMat, coreMat, baseRot: b.rotZ, baseY: b.y, baseX: b.x || 0 };
      });
    },

    update(state) {
      if (!group) return;
      const t = state.t ?? 0;
      const localT = state.actLocalTime ?? Math.max(0, t - 124.43);
      const v2 = resolveV2Shot(state);
      const ph = v2.phase * 0.42;
      const kp = v2.kickPulse;
      const sp = v2.snarePulse;

      const isDrop = v2.id === 'S48';
      const isBloom = v2.id === 'S49';
      const isFly = v2.id === 'S51';
      const isCrown = v2.id === 'S52';
      const isShow = v2.id === 'S53';
      const isImpact = !!v2.impact;

      // 精确咬合最新 CTC FC-1 (124.43–126.48s) → FC-2 (126.48–127.98s, P-bloom! 127.26s!)
      const bloomMorph = Math.min(1, Math.max(0, (t - 126.48) / 0.78));

      const cam = computeV2Camera(v2, t, 16 / 9);
      state.controls.setCamera(cam);

      const burst = 1 - Math.exp(-Math.max(0, localT) * 3.0);
      // S48–S49 full_takeover 核爆海报中隐藏中央大球（已物理爆裂为周围 180 枚碎片+激波环！彻底消灭灰团黏土感！）
      const hideCoreForPoster = isDrop || isBloom;
      state.controls.setHero({
        visible: !hideCoreForPoster,
        pos: [0, 0, 0],
        rot: [ph * 0.30, ph * 0.48, ph * 0.16],
        scale: (isCrown ? 1.52 : (isShow ? 1.05 : 1.30)) * (1 + kp * 0.08 + (isImpact ? 0.14 : 0)),
        orbital1s: v2.id === 'S50' ? 0.85 : 0.40,
        orbital2p: 0.88,
        orbital3d: 1.0,
        shellFold: 0.92,
        shellOpacity: 0.94,
        refractionStrength: 1.35,
        dispersion: 1.15 + sp * 0.25 + (isImpact ? 0.95 : 0),
        energy: 1.55 + kp * 0.38 + (isImpact ? 1.4 : 0) + (isBloom ? 0.5 : 0),
        ringSpeed: 0.95,
        ringTilt: 0.44 + Math.sin(ph * 0.3) * 0.28,
        ringScale: 1.28 + burst * 0.20,
        ringVisible: !hideCoreForPoster,
        accretionMode: 0.0,
        dropletMode: 0.0,
        fragmentBurst: 0.72 + burst * 0.28,
        causticsIntensity: 1.25,
        raymarchSteps: 84,
      });

      state.controls.setParticles({
        visible: true,
        mode: 'supernova',
        countRatio: 1.0,
        spread: isFly ? 1.65 : (isShow ? 2.15 : 1.48),
        swirl: 1.2 + (isFly ? 0.5 : 0),
        attractorStrength: 0.28,
        orbitalMix: 0.45,
        shockwave: Math.max(kp * 0.30, (1 - burst) * 0.9),
        speed: 1.05,
        size: 1.12,
        opacity: 0.96,
        colorMode: 3,
        paletteMix: v2.progress,
        dawnLift: 0.0,
      });

      // V2 极纯黑午夜靛黑 0.02–0.10 nits 暗底！把金/青/绯红 HDR 爆发力拉到 10000:1！
      state.controls.setNebula({
        intensity: isImpact ? 0.85 : 0.42,
        density: 0.48,
        warp: 0.58,
        hueShift: 0.04,
        coreGlow: 0.48 + kp * 0.22 + (isImpact ? 0.55 : 0),
        starIntensity: 1.0,
        starWarp: isFly || isShow ? 0.95 : (1 - burst) * 0.85,
        godRays: 0.68 + (isCrown ? 0.35 : 0),
        godRayAngle: Math.sin(ph * 0.16) * 0.32,
        dawnFactor: 0.0,
        dustAmount: 0.14,
      });

      state.controls.setPost({
        exposure: 1.04 + (isImpact ? 0.24 : 0),
        bloomStrength: 0.20 + (isImpact ? 0.10 : 0),
        bloomThreshold: 1.32,
        anamorphicStrength: 0.36 + sp * 0.18 + (isImpact ? 0.58 : 0),
        chromaticAberration: 0.0008 + (isImpact ? 0.0016 : sp * 0.0006),
        radialBlur: isFly || isShow ? 0.20 : (1 - burst) * 0.16,
        vignette: 0.44,
        grainStrength: 0.0,
        whiteFlash: isImpact && v2.impact.style !== 'pure_black' ? 0.48 : 0.0,
        vacuumDim: 0.0,
        planeBBlur: 0.05,
      });

      state.controls.setPaletteOverride({ bg: '#02040A', isLight: false, dawnFactor: 0.0 });
      state.controls.setLetterbox(16 / 9); // Drop 第一帧暴力弹开满画幅！
      state.controls.setNarrative({
        pDoomValue: Math.max(0.008, 0.994 * (1 - bloomMorph)),
        bloomMorph,
      });

      // 碎片狂飙（保留中心主字安全排除锥，绝不横切 P(bloom)!/GEMINI 4！）
      if (shardMesh && shardMat) {
        shardMat.uniforms.uPhase.value = ph;
        shardMat.uniforms.uPulse.value = kp;
        const expand = 0.36 + burst * 0.98 + (isShow ? v2.progress * 0.65 : 0);
        for (let i = 0; i < shardData.length; i++) {
          const d = shardData[i];
          const r = d.dist * expand + Math.sin(ph * 0.6 + d.phase) * 0.48;
          const swirlA = ph * 0.18 + d.phase * 0.2;
          const cs = Math.cos(swirlA), sn = Math.sin(swirlA);
          let px = (d.dir[0] * cs - d.dir[2] * sn) * r;
          let py = d.dir[1] * r * 0.74 + Math.cos(ph * 0.5 + d.phase) * 0.28;
          let pz = (d.dir[0] * sn + d.dir[2] * cs) * r;
          if (Math.abs(px) < 6.2 && Math.abs(py) < 3.0 && pz > -3.5) {
            px += (px >= 0 ? 1 : -1) * 3.8;
            py += (py >= 0 ? 1 : -1) * 1.4;
          }
          dummy.position.set(px, py, pz);
          dummy.rotation.set(ph * d.rotSpeed[0] + d.phase, ph * d.rotSpeed[1], ph * d.rotSpeed[2]);
          dummy.scale.setScalar(d.sc * (0.85 + kp * 0.12));
          dummy.updateMatrix();
          shardMesh.setMatrixAt(i, dummy.matrix);
        }
        shardMesh.instanceMatrix.needsUpdate = true;
      }

      // 激波锋随单调积分相位爆开
      for (const r of shockRings) {
        const life = ((ph * 0.42) + r.offset) % 1.0;
        r.mat.uniforms.uLife.value = life;
        r.mesh.scale.setScalar(1.1 + Math.pow(life, 0.72) * 17.5);
        r.mesh.rotation.z = ph * 0.22 + r.offset * 6.0;
      }

      // 6 道双层细锐 Rec.2020 巴耳末激光束（炽白光芯 + 光学外晕，避让主字上下笔画！）
      for (let i = 0; i < heroLasers.length; i++) {
        const l = heroLasers[i];
        const boost = isDrop || isBloom || isImpact ? 1.0 : 0.48;
        l.mat.opacity = boost * (0.36 + kp * 0.22);
        l.coreMat.opacity = boost * (0.85 + kp * 0.15);
        l.mesh.position.x = l.baseX;
        l.mesh.position.y = l.baseY + Math.sin(ph * 0.45 + i * 1.3) * 0.22;
        l.mesh.rotation.z = l.baseRot + Math.sin(ph * 0.25 + i) * 0.025;
      }
    },

    dispose() {
      shardData = [];
      shockRings = [];
      heroLasers = [];
      shardMesh = null;
      shardMat = null;
      group = null;
    },
  };
}
