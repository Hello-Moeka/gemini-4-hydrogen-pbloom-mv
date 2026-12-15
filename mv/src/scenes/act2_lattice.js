/**
 * act2_lattice.js — V2 燃系导演剪辑版 (S07–S28: 15.100 → 74.150s)
 * - 22 个高能分镜驱动（彻底废除 59 秒固定长镜头！）
 * - Rec.2020 H-β 冰青 #00F6FF × 深空纯黑 #02060E × 炽金 #FFC400 伏笔
 * - 专属燃系 3D 武器道具：
 *   * 6 座沿 Z 轴高速穿飞的巴耳末光谱刻度拱门隧道（吃单调积分相位 v2.phase！）
 *   * S19 V2-4：4 道竖切光谱激光刃随 4 拍从左至右依次斩亮整屏！
 *   * S24 C2-3 TPU pods to the moon：120 道冰青仰角抛物火箭光柱刺破深空！
 *   * S26 C2-5 One million tokens/s：200 道超光速水平速度光刃擦脸狂飙！
 */

import { resolveV2Shot, computeV2Camera, smoothstep } from '../typography/kinetic_fonts.js';

const GLASS_VERT = /* glsl */ `
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

const GLASS_FRAG = /* glsl */ `
uniform float uPhase;
uniform float uEnergy;
uniform vec3 uCyan;
uniform vec3 uIndigo;
uniform vec3 uGold;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec2 vUv;
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewPos);
  float ndv = abs(dot(N, V));
  float fresnel = pow(1.0 - ndv, 3.0);
  vec2 bd = min(vUv, 1.0 - vUv);
  float border = 1.0 - smoothstep(0.0, 0.036, min(bd.x, bd.y));
  vec3 col = mix(uIndigo, uCyan, 0.72 + 0.28 * sin(vUv.y * 5.0 - uPhase * 0.5)) * (0.28 + fresnel * 1.45 + border * 1.65);
  col += uGold * border * smoothstep(0.75, 1.0, uEnergy) * 0.45;
  float alpha = (0.024 + fresnel * 0.14 + border * 0.34) * (0.7 + uEnergy * 0.3);
  gl_FragColor = vec4(col, alpha);
}
`;

export function createAct2Lattice() {
  let group = null;
  let arches = [];
  let polyCages = [];
  let glassBlades = [];
  let glassMat = null;
  let nodeInstanced = null;
  let nodePositions = [];
  let tpuMesh = null;
  let tpuData = [];
  let speedLines = null;
  let speedData = [];
  let slashLasers = [];
  let dummy = null;

  return {
    id: 'act2_lattice',
    name: 'ACT II · CRYSTALLINE LATTICE',
    startRatio: 0.1060,
    endRatio: 0.4728,
    paletteId: 'crystalline',
    transitionOut: 'prism_dive',
    transitionDuration: 0.28,

    init(scene, ctx) {
      const { THREE, createSeededRandom, registerDisposable } = ctx;
      group = scene;
      dummy = new THREE.Object3D();
      const rng = createSeededRandom(20202);

      // 1) 6 座高速穿飞巴耳末刻度拱门
      arches = [];
      for (let i = 0; i < 6; i++) {
        const archGroup = new THREE.Group();
        const radius = 5.8 + i * 1.35;
        const z = -12.0 + i * 4.2;
        const frameGeo = new THREE.EdgesGeometry(new THREE.RingGeometry(radius - 0.16, radius, 8, 1));
        const frameMat = new THREE.LineBasicMaterial({
          color: i % 2 === 0 ? 0x00F6FF : 0x2F55FF,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        archGroup.add(new THREE.LineSegments(frameGeo, frameMat));
        const tickCount = 24;
        const tickPositions = [];
        for (let k = 0; k < tickCount; k++) {
          const a = (k / tickCount) * Math.PI * 2;
          const r0 = radius - 0.48;
          const r1 = radius - (k % 3 === 0 ? 0.16 : 0.30);
          tickPositions.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0);
        }
        const tGeo = new THREE.BufferGeometry();
        tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPositions, 3));
        const tMat = new THREE.LineBasicMaterial({
          color: 0x00F6FF,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        archGroup.add(new THREE.LineSegments(tGeo, tMat));
        archGroup.position.z = z;
        archGroup.rotation.z = (i * Math.PI) / 16;
        group.add(archGroup);
        registerDisposable(frameGeo);
        registerDisposable(frameMat);
        registerDisposable(tGeo);
        registerDisposable(tMat);
        arches.push({ group: archGroup, baseZ: z, mat: frameMat, tickMat: tMat, idx: i });
      }

      // 2) 三层递归多面体线框穹顶 + 张量注意力连线光丝
      const cageSpecs = [
        { geo: new THREE.IcosahedronGeometry(3.8, 1), color: 0x00F6FF, opacity: 0.22 },
        { geo: new THREE.DodecahedronGeometry(5.8, 0), color: 0x2F55FF, opacity: 0.16 },
        { geo: new THREE.OctahedronGeometry(8.2, 2), color: 0x8AF2FF, opacity: 0.10 },
      ];
      polyCages = cageSpecs.map((spec, idx) => {
        const edges = new THREE.EdgesGeometry(spec.geo);
        const mat = new THREE.LineBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: spec.opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const lines = new THREE.LineSegments(edges, mat);
        group.add(lines);
        registerDisposable(spec.geo);
        registerDisposable(edges);
        registerDisposable(mat);
        return { lines, mat, baseOpacity: spec.opacity, idx };
      });

      // 柔边圆形光学 Bokeh 量子光珠
      const nodeGeo = new THREE.SphereGeometry(0.085, 14, 10);
      const nodeMat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalV = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float ndv = clamp(dot(normalize(vNormalV), normalize(vViewPos)), 0.0, 1.0);
            float core = pow(ndv, 2.2);
            vec3 col = mix(vec3(0.0, 0.96, 1.0), vec3(0.95, 0.99, 1.0), core);
            gl_FragColor = vec4(col * (0.8 + core * 1.4), clamp(core * 0.95 + pow(ndv, 0.9) * 0.3, 0.0, 1.0) * 0.85);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      nodePositions = [];
      const refGeo = new THREE.IcosahedronGeometry(4.4, 1);
      const refPos = refGeo.attributes.position;
      const seen = new Set();
      for (let i = 0; i < refPos.count; i++) {
        const x = refPos.getX(i), y = refPos.getY(i), z = refPos.getZ(i);
        const key = `${Math.round(x * 20)},${Math.round(y * 20)},${Math.round(z * 20)}`;
        if (!seen.has(key)) { seen.add(key); nodePositions.push({ x, y, z, phase: rng() * Math.PI * 2 }); }
      }
      refGeo.dispose();
      nodeInstanced = new THREE.InstancedMesh(nodeGeo, nodeMat, nodePositions.length);
      group.add(nodeInstanced);
      registerDisposable(nodeGeo);
      registerDisposable(nodeMat);

      // 18 条张量注意力连线光丝
      const attPts = [];
      for (let i = 0; i < Math.min(20, nodePositions.length); i++) {
        const a = nodePositions[i], b = nodePositions[(i * 7 + 5) % nodePositions.length];
        attPts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const attGeo = new THREE.BufferGeometry();
      attGeo.setAttribute('position', new THREE.Float32BufferAttribute(attPts, 3));
      const attMat = new THREE.LineBasicMaterial({ color: 0x00F6FF, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
      polyCages[0].lines.add(new THREE.LineSegments(attGeo, attMat));
      registerDisposable(attGeo);
      registerDisposable(attMat);

      // 3) 18 块悬浮玻璃折射板
      glassMat = new THREE.ShaderMaterial({
        vertexShader: GLASS_VERT,
        fragmentShader: GLASS_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uPhase: { value: 0 },
          uEnergy: { value: 0.6 },
          uCyan: { value: new THREE.Color('#00F6FF') },
          uIndigo: { value: new THREE.Color('#2F55FF') },
          uGold: { value: new THREE.Color('#FFC400') },
        },
      });
      const bladeGeo = new THREE.BoxGeometry(1.5, 2.2, 0.04);
      registerDisposable(glassMat);
      registerDisposable(bladeGeo);
      glassBlades = [];
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < 18; i++) {
        const yN = 1 - (i / 17) * 2;
        const r = Math.sqrt(Math.max(0.05, 1 - yN * yN)) * 6.8 + 1.4;
        const theta = goldenAngle * i * 2.1;
        const m = new THREE.Mesh(bladeGeo, glassMat);
        m.scale.set(0.65 + rng() * 0.5, 0.65 + rng() * 0.6, 1);
        group.add(m);
        glassBlades.push({ mesh: m, theta, r, y: yN * 3.8, phase: rng() * Math.PI * 2 });
      }

      // 4) S24 专属：120 道 TPU pods to the moon 仰角抛物火箭光柱！
      const tpuGeo = new THREE.BoxGeometry(0.06, 2.4, 0.06);
      const tpuMat = new THREE.MeshBasicMaterial({
        color: 0x00F6FF,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      tpuMesh = new THREE.InstancedMesh(tpuGeo, tpuMat, 120);
      tpuData = [];
      for (let i = 0; i < 120; i++) {
        tpuData.push({
          x0: (rng() - 0.5) * 14.0 - 2.0,
          z0: (rng() - 0.5) * 10.0 - 2.0,
          offset: rng(),
          spd: 0.8 + rng() * 0.9,
          sc: 0.5 + rng() * 1.1,
        });
      }
      group.add(tpuMesh);
      registerDisposable(tpuGeo);
      registerDisposable(tpuMat);

      // 5) S26 / PRISM_FLYTHROUGH 专属：200 道超光速径向速度拉伸光刃（Speed Lines）！
      const slGeo = new THREE.BoxGeometry(0.035, 0.035, 4.8);
      const slMat = new THREE.MeshBasicMaterial({
        color: 0x00F6FF,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      speedLines = new THREE.InstancedMesh(slGeo, slMat, 200);
      speedData = [];
      for (let i = 0; i < 200; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = 2.4 + rng() * 11.5;
        speedData.push({ x: Math.cos(ang) * rad, y: Math.sin(ang) * rad, offset: rng(), spd: 0.8 + rng() * 1.4 });
      }
      group.add(speedLines);
      registerDisposable(slGeo);
      registerDisposable(slMat);

      // 6) S19 专属：4 道巴耳末竖切光谱激光刃（410.2 / 434.0 / 486.1 / 656.3 nm）
      const sCols = [0x7B61FF, 0x2F55FF, 0x00F6FF, 0xFF0838];
      slashLasers = sCols.map((c, idx) => {
        const lg = new THREE.CylinderGeometry(0.055, 0.055, 28, 12);
        const lm = new THREE.MeshBasicMaterial({
          color: c,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const m = new THREE.Mesh(lg, lm);
        m.position.set(-5.4 + idx * 3.6, 0, -2.0);
        m.rotation.z = -0.18;
        group.add(m);
        registerDisposable(lg);
        registerDisposable(lm);
        return { mesh: m, mat: lm, idx };
      });
    },

    update(state) {
      if (!group) return;
      const t = state.t ?? 0;
      const v2 = resolveV2Shot(state);
      const ph = v2.phase * 0.42; // 积分相位驱动！
      const kp = v2.kickPulse;
      const sp = v2.snarePulse;
      const p = state.actLocalNorm ?? 0;

      const cam = computeV2Camera(v2, t, 2.10);
      state.controls.setCamera(cam);

      const isFly = v2.archetype === 'PRISM_FLYTHROUGH' || v2.id === 'S26';
      const isTPU = v2.id === 'S24';
      const isSlash = v2.id === 'S19';
      const isDive = v2.id === 'S28';
      const isImpact = !!v2.impact;
      const isBoom = v2.id === 'S23';

      state.controls.setHero({
        visible: true,
        pos: [0, 0, 0],
        rot: [ph * 0.28, ph * 0.44, ph * 0.14],
        scale: (v2.archetype === 'EXTREME_MACRO' ? 1.48 : (isBoom ? 1.38 : 1.12)) * (1 + kp * 0.08 + (isImpact ? 0.18 : 0)),
        orbital1s: 0.25,
        orbital2p: 0.85,
        orbital3d: 0.45 + p * 0.55,
        shellFold: 0.62 + Math.sin(ph * 0.4) * 0.24,
        shellOpacity: 0.90,
        refractionStrength: isDive ? 1.65 : 1.15,
        dispersion: 0.78 + sp * 0.24 + (isImpact ? 0.9 : 0) + (isDive ? 0.8 : 0),
        energy: 1.15 + kp * 0.35 + (isImpact ? 1.4 : 0) + (isBoom ? 0.65 : 0),
        ringSpeed: 0.72,
        ringTilt: 0.52 + Math.sin(ph * 0.32) * 0.32,
        ringScale: isBoom ? 1.35 : 1.12,
        ringVisible: true,
        accretionMode: 0.0,
        dropletMode: 0.0,
        fragmentBurst: isBoom ? smoothstep(0.35, 0.85, v2.progress) * 0.72 : 0.0,
        causticsIntensity: 0.95 + kp * 0.25,
        raymarchSteps: 84,
      });

      state.controls.setParticles({
        visible: true,
        mode: isFly ? 'supernova' : 'orbital',
        countRatio: isFly || isBoom ? 0.88 : 0.62,
        spread: isFly ? 1.45 : 1.12,
        swirl: 0.75 + (v2.id === 'S20' ? 0.9 : 0),
        attractorStrength: v2.id === 'S20' ? 0.92 : 0.65,
        orbitalMix: 0.75,
        shockwave: kp * 0.25 + (isBoom ? smoothstep(0.3, 0.8, v2.progress) * 0.9 : 0),
        speed: 0.85,
        size: 1.0,
        opacity: 0.88,
        colorMode: isBoom || v2.id === 'S25' ? 3 : 1,
        paletteMix: p * 0.6 + (v2.id === 'S25' || v2.id === 'S27' ? 0.5 : 0),
        dawnLift: 0.0,
      });

      // V2 纯黑深空衬底 0.02–0.12 nits！
      state.controls.setNebula({
        intensity: isImpact ? 0.95 : (v2.id === 'S25' ? 0.72 : 0.44),
        density: 0.52,
        warp: 0.52,
        hueShift: v2.id === 'S25' || v2.id === 'S27' ? 0.14 : 0.0,
        coreGlow: 0.52 + kp * 0.28 + (isBoom ? 0.85 : 0),
        starIntensity: 0.92,
        starWarp: isFly ? 0.95 : (isDive ? 0.9 : 0.08),
        godRays: isFly || v2.id === 'S21' || v2.id === 'S25' ? 0.82 : 0.48,
        godRayAngle: -0.35 + ph * 0.08,
        dawnFactor: 0.0,
        dustAmount: 0.16,
      });

      state.controls.setPost({
        exposure: 1.02 + kp * 0.08 + (isImpact ? 0.22 : 0),
        bloomStrength: 0.22 + (isImpact ? 0.10 : 0),
        bloomThreshold: 1.24,
        anamorphicStrength: 0.34 + sp * 0.16 + (isImpact ? 0.52 : 0),
        chromaticAberration: 0.0008 + (isFly || isDive ? 0.0014 : sp * 0.0005),
        radialBlur: isFly ? 0.22 : (isDive ? 0.38 : 0.0),
        vignette: 0.48,
        grainStrength: 0.0,
        whiteFlash: isImpact ? 0.48 : 0.0,
        vacuumDim: 0.0,
        planeBBlur: 0.06,
      });

      state.controls.setPaletteOverride({
        bg: v2.id === 'S25' || v2.id === 'S27' ? '#060308' : '#02060E',
        isLight: false,
        dawnFactor: 0.0,
      });
      state.controls.setLetterbox(v2.aspect || 2.10);
      state.controls.setNarrative({ pDoomValue: 0.24 + p * 0.38, bloomMorph: 0.0 });

      // 纵深拱门高速穿飞（全部吃积分相位 ph！）
      for (const a of arches) {
        const z = ((a.baseZ + ph * (isFly ? 6.5 : 2.8) + 14) % 26) - 14;
        a.group.position.z = z;
        a.group.rotation.z = (a.idx * Math.PI) / 16 + ph * 0.14 * (a.idx % 2 === 0 ? 1 : -1);
        const fade = 1 - Math.abs(z) / 14.5;
        a.mat.opacity = Math.max(0, fade * (isFly ? 0.72 : 0.36 + kp * 0.28));
        a.tickMat.opacity = Math.max(0, fade * 0.32);
      }

      // 递归晶格旋转
      for (const c of polyCages) {
        const sgn = c.idx % 2 === 0 ? 1 : -1;
        c.lines.rotation.set(ph * 0.14 * sgn, ph * (0.22 + c.idx * 0.08) * -sgn, ph * 0.08);
        c.lines.scale.setScalar(1 + kp * 0.06);
        c.mat.opacity = c.baseOpacity * (v2.id === 'S18' ? 1.4 : 0.85);
      }

      if (nodeInstanced) {
        nodeInstanced.rotation.copy(polyCages[0].lines.rotation);
        for (let i = 0; i < nodePositions.length; i++) {
          const np = nodePositions[i];
          dummy.position.set(np.x, np.y, np.z);
          dummy.scale.setScalar(0.82 + Math.sin(ph * 1.4 + np.phase) * 0.22 + kp * 0.35);
          dummy.updateMatrix();
          nodeInstanced.setMatrixAt(i, dummy.matrix);
        }
        nodeInstanced.instanceMatrix.needsUpdate = true;
      }

      if (glassMat) {
        glassMat.uniforms.uPhase.value = ph;
        glassMat.uniforms.uEnergy.value = 0.55 + kp * 0.45 + (v2.id === 'S25' ? 0.4 : 0);
      }
      for (let i = 0; i < glassBlades.length; i++) {
        const b = glassBlades[i];
        const ang = b.theta + ph * 0.22;
        const rad = b.r + Math.sin(ph * 0.5 + b.phase) * 0.3;
        b.mesh.position.set(Math.cos(ang) * rad, b.y + Math.sin(ph * 0.4 + b.phase) * 0.25, Math.sin(ang) * rad - 0.5);
        b.mesh.lookAt(0, 0, 0);
        b.mesh.visible = !isTPU && !isSlash;
      }

      // S24 TPU pods to the moon 仰角抛物火箭发射！
      if (tpuMesh) {
        tpuMesh.visible = isTPU;
        tpuMesh.material.opacity = isTPU ? 0.88 : 0.0;
        if (isTPU) {
          for (let i = 0; i < tpuData.length; i++) {
            const d = tpuData[i];
            const u = (v2.progress * 1.8 * d.spd + d.offset) % 1.0;
            const px = d.x0 + u * 8.5;
            const py = -7.0 + u * 16.5;
            const pz = d.z0 - u * 6.0;
            dummy.position.set(px, py, pz);
            dummy.rotation.set(0.28, 0, -0.46);
            dummy.scale.set(d.sc, 0.8 + u * 1.6, d.sc);
            dummy.updateMatrix();
            tpuMesh.setMatrixAt(i, dummy.matrix);
          }
          tpuMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // S26 / PRISM_FLYTHROUGH 超光速 Speed Lines！
      if (speedLines) {
        speedLines.visible = isFly;
        speedLines.material.opacity = isFly ? 0.72 : 0.0;
        if (isFly) {
          for (let i = 0; i < speedData.length; i++) {
            const d = speedData[i];
            const z = ((ph * 9.5 * d.spd + d.offset * 36.0) % 36.0) - 22.0;
            dummy.position.set(d.x, d.y, z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1.0, 1.0, 0.8 + kp * 1.2);
            dummy.updateMatrix();
            speedLines.setMatrixAt(i, dummy.matrix);
          }
          speedLines.instanceMatrix.needsUpdate = true;
        }
      }

      // S19 四道巴耳末竖切光谱激光刃随 4 拍依次斩亮！
      for (const sl of slashLasers) {
        if (!isSlash) {
          sl.mat.opacity = 0.0;
        } else {
          const hitAt = sl.idx * 0.22;
          const active = v2.progress >= hitAt ? Math.exp(-(v2.progress - hitAt) * 2.2) : 0;
          sl.mat.opacity = active * 0.96;
          sl.mesh.scale.set(1 + active * 2.4, 1, 1);
        }
      }
    },

    dispose() {
      arches = [];
      polyCages = [];
      glassBlades = [];
      nodePositions = [];
      tpuData = [];
      speedData = [];
      slashLasers = [];
      glassMat = null;
      nodeInstanced = null;
      tpuMesh = null;
      speedLines = null;
      group = null;
    },
  };
}
