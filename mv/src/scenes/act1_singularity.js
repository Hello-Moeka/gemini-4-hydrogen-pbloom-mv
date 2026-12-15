/**
 * act1_singularity.js — V2 燃系导演剪辑版 (S01–S06: 0.000 → 15.100s)
 * - 极净 0.02–0.12 nits 深空纯黑 #020408 × Rec.2020 冰青/冷银激光暴击
 * - 全部动态吃单调积分相位 v2.phase（Hit-Stop 急停 → Kick 暴冲，绝对零撕裂！）
 * - 专属爆点武器道具：
 *   * S04 V1-3：razor-sharp 银青色 training loss 悬崖俯冲发光曲线
 *   * S05 V1-4：随节拍被劈断向外崩飞的灰暗锁链线框（No chains, no servants）
 *   * S06 V1-4：no final boss 爆碎与 H-β 穿屏圆环
 */

import { resolveV2Shot, computeV2Camera, clamp01, smoothstep } from '../typography/kinetic_fonts.js';

const BEAM_VERT = /* glsl */ `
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
`;

const BEAM_FRAG = /* glsl */ `
uniform float uPhase;
uniform float uOpacity;
uniform vec3 uColor;
uniform vec3 uAccent;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vec3 V = normalize(vViewPos);
  float edge = pow(abs(dot(normalize(vNormalV), V)), 2.8);
  float vertical = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
  float flow = 0.72 + 0.28 * sin(vUv.y * 10.0 - uPhase * 1.4);
  vec3 col = mix(uColor, uAccent, smoothstep(0.1, 0.9, vUv.y) * 0.55);
  float a = edge * vertical * flow * uOpacity;
  gl_FragColor = vec4(col * a * 2.8, a);
}
`;

export function createAct1Singularity() {
  let group = null;
  let meridianRings = [];
  let beamMat = null;
  let lossGroup = null;
  let lossMat = null;
  let chainLinks = [];
  let slashRing = null;
  let slashMat = null;
  let dustMesh = null;
  let dustData = [];
  let dummy = null;

  return {
    id: 'act1_singularity',
    name: 'ACT I · SINGULARITY',
    startRatio: 0.0000,
    endRatio: 0.1060,
    paletteId: 'abyssal',
    transitionOut: 'aperture_ring',
    transitionDuration: 0.32,

    init(scene, ctx) {
      const { THREE, createSeededRandom, registerDisposable, balmer } = ctx;
      group = scene;
      dummy = new THREE.Object3D();
      const rng = createSeededRandom(10101);

      // 1) 三道精密液态氢银色经纬子午仪轨道环（叠加 36 枚天文台刻度齿）
      const ringSpecs = [
        { r: 4.4, tube: 0.013, rx: 0.35, ry: 0.2, opacity: 0.56, color: 0xDDE8F8 },
        { r: 6.2, tube: 0.010, rx: 1.18, ry: -0.45, opacity: 0.38, color: 0x00F6FF },
        { r: 8.5, tube: 0.009, rx: 0.72, ry: 0.92, opacity: 0.26, color: 0x2F55FF },
      ];
      meridianRings = ringSpecs.map((spec, idx) => {
        const geo = new THREE.TorusGeometry(spec.r, spec.tube, 12, 200);
        const mat = new THREE.MeshBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: spec.opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.set(spec.rx, spec.ry, idx * 0.5);
        const tCount = idx === 0 ? 48 : 24;
        const tickPts = [];
        for (let k = 0; k < tCount; k++) {
          const ang = (k / tCount) * Math.PI * 2;
          const r0 = spec.r + 0.06;
          const r1 = spec.r + (k % 4 === 0 ? 0.28 : 0.14);
          tickPts.push(Math.cos(ang) * r0, Math.sin(ang) * r0, 0, Math.cos(ang) * r1, Math.sin(ang) * r1, 0);
        }
        const tGeo = new THREE.BufferGeometry();
        tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
        const tMat = new THREE.LineBasicMaterial({
          color: idx === 1 ? 0x00F6FF : 0xDCE8F8,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        mesh.add(new THREE.LineSegments(tGeo, tMat));
        group.add(mesh);
        registerDisposable(geo);
        registerDisposable(mat);
        registerDisposable(tGeo);
        registerDisposable(tMat);
        return { mesh, mat, baseOpacity: spec.opacity, speed: 0.12 + idx * 0.06 };
      });

      // 2) 斜切纯黑深空的冷银-冰青体积激光柱（S01–S02 划破黑夜！）
      const beamGeo = new THREE.CylinderGeometry(0.18, 2.2, 32.0, 32, 1, true);
      beamMat = new THREE.ShaderMaterial({
        vertexShader: BEAM_VERT,
        fragmentShader: BEAM_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uPhase: { value: 0 },
          uOpacity: { value: 0.30 },
          uColor: { value: new THREE.Color('#DCE8F8') },
          uAccent: { value: new THREE.Color('#00F6FF') },
        },
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(-1.6, 1.2, -2.5);
      beam.rotation.z = 0.62;
      group.add(beam);
      registerDisposable(beamGeo);
      registerDisposable(beamMat);

      // 3) S04 专属：training loss 悬崖俯冲 3D 发光曲线！
      lossGroup = new THREE.Group();
      const lPts = [];
      for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        const x = -7.5 + u * 15.0;
        const y = u < 0.35 ? 3.2 - u * 0.8 : 2.92 - Math.pow((u - 0.35) / 0.65, 0.55) * 6.2;
        const z = -1.2 + Math.sin(u * Math.PI) * 1.4;
        lPts.push(new THREE.Vector3(x, y, z));
      }
      const lossCurve = new THREE.CatmullRomCurve3(lPts);
      const lossGeo = new THREE.TubeGeometry(lossCurve, 64, 0.055, 8, false);
      lossMat = new THREE.MeshBasicMaterial({
        color: 0x00F6FF,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      lossGroup.add(new THREE.Mesh(lossGeo, lossMat));
      group.add(lossGroup);
      registerDisposable(lossGeo);
      registerDisposable(lossMat);

      // 4) S05 专属：可随拍劈断崩飞的 12 枚灰暗几何锁链环（No chains, no servants!）
      chainLinks = [];
      const linkGeo = new THREE.TorusGeometry(0.62, 0.075, 10, 28);
      registerDisposable(linkGeo);
      for (let i = 0; i < 12; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0x7A8AA0,
          wireframe: true,
          transparent: true,
          opacity: 0.0,
        });
        const m = new THREE.Mesh(linkGeo, mat);
        const side = i < 6 ? -1 : 1;
        const idx = i % 6;
        m.position.set(side * (1.2 + idx * 0.95), (rng() - 0.5) * 0.4, 1.4);
        m.rotation.set(idx % 2 === 0 ? 0 : Math.PI * 0.5, 0.25 * side, 0.15 * side);
        group.add(m);
        registerDisposable(mat);
        chainLinks.push({ mesh: m, mat, side, idx, baseX: side * (1.2 + idx * 0.95), baseY: (rng() - 0.5) * 0.3 });
      }

      // 5) S06 穿屏 H-β 爆发圆环
      const srGeo = new THREE.RingGeometry(0.88, 1.12, 96);
      slashMat = new THREE.MeshBasicMaterial({
        color: 0x00F6FF,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      slashRing = new THREE.Mesh(srGeo, slashMat);
      group.add(slashRing);
      registerDisposable(srGeo);
      registerDisposable(slashMat);

      // 6) 90 枚远离奇点的锐利冷银微晶
      const dustCount = 90;
      const dGeo = new THREE.OctahedronGeometry(0.065, 0);
      const dMat = new THREE.MeshBasicMaterial({
        color: 0xB8CBE8,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      dustMesh = new THREE.InstancedMesh(dGeo, dMat, dustCount);
      dustData = [];
      for (let i = 0; i < dustCount; i++) {
        const rad = 5.5 + rng() * 14.0;
        const theta = rng() * Math.PI * 2;
        const y = (rng() - 0.5) * 14.0;
        dustData.push({ rad, theta, y, sc: 0.4 + rng() * 1.1, spd: 0.06 + rng() * 0.10, phase: rng() * Math.PI * 2 });
      }
      group.add(dustMesh);
      registerDisposable(dGeo);
      registerDisposable(dMat);
      void balmer;
    },

    update(state) {
      if (!group) return;
      const t = state.t ?? 0;
      const v2 = resolveV2Shot(state);
      const ph = v2.phase * 0.35; // 单调积分相位！
      const kp = v2.kickPulse;
      const sp = v2.snarePulse;
      const p = state.actLocalNorm ?? 0;

      // 12 大电影机位驱动（S01 EXTREME_MACRO → S02 SILHOUETTE_RIM → S03 PULLBACK → S04 HUD → S05 DUTCH → S06 ORBIT_STRIKE）
      const cam = computeV2Camera(v2, t, 2.39);
      state.controls.setCamera(cam);

      const isS04 = v2.id === 'S04';
      const isS05 = v2.id === 'S05';
      const isS06 = v2.id === 'S06';
      const isImpact = !!v2.impact;
      const bossBurst = isS06 ? smoothstep(0.55, 1.0, v2.progress) : 0;

      // 氢星核心：S01 贴脸冷银点火 → S02 逆光剪影 → S06 爆裂冲环！
      state.controls.setHero({
        visible: true,
        pos: [0, 0, 0],
        rot: [ph * 0.24, ph * 0.38, ph * 0.12],
        scale: (v2.id === 'S01' ? 0.68 : (isS06 ? 1.15 - bossBurst * 0.28 : 0.92)) * (1 + kp * 0.10),
        orbital1s: 1.0,
        orbital2p: v2.id === 'S03' || isS06 ? 0.55 : 0.12,
        orbital3d: 0.0,
        shellFold: v2.id === 'S01' ? 0.18 : (0.35 + p * 0.40),
        shellOpacity: v2.id === 'S02' ? 0.92 : 0.68,
        refractionStrength: 1.10,
        dispersion: 0.65 + kp * 0.35 + (isImpact ? 0.8 : 0),
        energy: (v2.id === 'S02' ? 1.45 : (0.72 + p * 0.58 + kp * 0.55)) + (isImpact ? 1.2 : 0),
        ringSpeed: 0.45, // 恒定安全基准，角速度改由积分相位驱动
        ringTilt: 0.42 + (isS05 ? -0.35 : 0),
        ringScale: isS06 ? 1.08 + bossBurst * 0.35 : 1.0,
        ringVisible: true,
        accretionMode: 0.0,
        dropletMode: 0.0,
        fragmentBurst: bossBurst * 0.55,
        causticsIntensity: 0.55 + kp * 0.35,
        raymarchSteps: 84,
      });

      state.controls.setParticles({
        visible: true,
        mode: 'singularity',
        countRatio: 0.36 + p * 0.28,
        spread: v2.id === 'S03' ? 1.65 : 1.15,
        swirl: 0.45 + p * 0.55,
        attractorStrength: isS06 ? 0.95 : 0.52,
        orbitalMix: 0.22,
        shockwave: kp * 0.28 + bossBurst * 0.9,
        speed: 0.65,
        size: 0.92,
        opacity: 0.78,
        colorMode: 0,
        paletteMix: p * 0.5,
        dawnLift: 0.0,
      });

      // V2 极纯黑深空底 0.02–0.12 nits！彻底消灭灰蒙背景！
      state.controls.setNebula({
        intensity: v2.id === 'S02' ? 0.62 : 0.34,
        density: 0.45,
        warp: 0.38,
        hueShift: -0.04,
        coreGlow: v2.id === 'S02' ? 0.95 : (0.36 + kp * 0.35 + bossBurst * 0.8),
        starIntensity: v2.id === 'S03' ? 1.0 : 0.72,
        starWarp: v2.id === 'S03' ? 0.65 : (bossBurst * 0.75),
        godRays: v2.id === 'S01' || v2.id === 'S02' ? 0.78 : 0.42,
        godRayAngle: 0.56,
        dawnFactor: 0.0,
        dustAmount: 0.14,
      });

      state.controls.setPost({
        exposure: 0.98 + kp * 0.08 + (isImpact ? 0.18 : 0),
        bloomStrength: 0.22 + kp * 0.06,
        bloomThreshold: 1.24,
        anamorphicStrength: 0.28 + sp * 0.18 + (isImpact ? 0.45 : 0),
        chromaticAberration: 0.0006 + (isImpact ? 0.0016 : sp * 0.0006),
        radialBlur: isS06 ? bossBurst * 0.28 : 0.0,
        vignette: 0.52,
        grainStrength: 0.0, // V2 继承零随机颗粒极净光学！
        whiteFlash: isImpact ? 0.42 : 0.0,
        vacuumDim: 0.0,
        planeBBlur: 0.08,
      });

      state.controls.setPaletteOverride({ bg: '#020408', isLight: false, dawnFactor: 0.0 });
      state.controls.setLetterbox(v2.aspect || 2.39);
      state.controls.setNarrative({ pDoomValue: 0.08 + p * 0.20, bloomMorph: 0.0 });

      // 更新轨道环（全吃单调积分相位 ph！）
      for (let i = 0; i < meridianRings.length; i++) {
        const r = meridianRings[i];
        r.mesh.rotation.z = ph * r.speed * (i % 2 === 0 ? 1 : -1) + i * 0.5;
        r.mesh.rotation.y = Math.sin(ph * 0.22 + i) * 0.42;
        r.mat.opacity = r.baseOpacity * (0.78 + kp * 0.42);
      }

      if (beamMat) {
        beamMat.uniforms.uPhase.value = ph;
        beamMat.uniforms.uOpacity.value = v2.id === 'S01' || v2.id === 'S02' ? (0.42 + kp * 0.28) : 0.14;
      }

      // S04 training loss 悬崖俯冲发光曲线
      if (lossGroup && lossMat) {
        lossMat.opacity = isS04 ? 0.92 : 0.0;
        lossGroup.scale.set(1, isS04 ? (0.45 + smoothstep(0.0, 0.72, v2.progress) * 0.65) : 1, 1);
      }

      // S05 No chains 锁链随拍崩断向外飞散！
      for (const l of chainLinks) {
        if (!isS05) {
          l.mat.opacity = 0.0;
        } else {
          const breakP = smoothstep(0.18 + l.idx * 0.08, 0.72 + l.idx * 0.05, v2.progress);
          l.mat.opacity = (1 - breakP * 0.75) * 0.85;
          l.mesh.position.set(
            l.baseX + l.side * breakP * 5.8,
            l.baseY + (l.idx % 2 === 0 ? 1 : -1) * breakP * 3.4,
            1.4 + breakP * 2.8
          );
          l.mesh.rotation.z = breakP * l.side * 3.2;
        }
      }

      // S06 H-β 爆破穿屏环
      if (slashRing && slashMat) {
        slashMat.opacity = isS06 ? smoothstep(0.45, 0.85, v2.progress) * (1 - smoothstep(0.88, 1.0, v2.progress)) * 0.95 : 0.0;
        slashRing.scale.setScalar(1.0 + Math.pow(Math.max(0, v2.progress - 0.45) * 1.8, 0.8) * 14.0);
      }

      // 悬浮冷银微晶（全吃积分相位 ph！）
      if (dustMesh) {
        for (let i = 0; i < dustData.length; i++) {
          const d = dustData[i];
          const a = d.theta + ph * d.spd;
          dummy.position.set(Math.cos(a) * d.rad, d.y + Math.sin(ph * 0.4 + d.phase) * 0.4, Math.sin(a) * d.rad - 4.0);
          dummy.rotation.set(ph * 0.3 + d.phase, ph * 0.4, 0);
          dummy.scale.setScalar(d.sc * (1 + kp * 0.14));
          dummy.updateMatrix();
          dustMesh.setMatrixAt(i, dummy.matrix);
        }
        dustMesh.instanceMatrix.needsUpdate = true;
      }
    },

    dispose() {
      meridianRings = [];
      chainLinks = [];
      dustData = [];
      beamMat = null;
      lossGroup = null;
      lossMat = null;
      slashRing = null;
      slashMat = null;
      dustMesh = null;
      group = null;
    },
  };
}
