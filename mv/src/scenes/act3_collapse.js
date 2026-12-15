/**
 * act3_collapse.js — V2 燃系导演剪辑版 (S29–S47: 74.150 → 124.430s)
 * - 20 个高能分镜驱动！Rec.2020 H-α 绯红 #FF0838 × 熔金 #FFC400 × 纯黑底 #050103
 * - 专属燃系 3D 武器道具：
 *   * 黑洞级旋流吸积盘（全吃积分相位 v2.phase！S40 滚沸成熔金 #FFC400 核聚变漩涡！）
 *   * S39 C3-5：360° 炽白引信高速烧穿赤道轨道环
 *   * S41–S43 O-1 JUST×4 Stutter：反色爆框激光刃硬切
 *   * S47 O-6：2.76:1 极限窒息 0.04 nits 纯黑屏息 → 最后 2 帧缩至 2px 炽白针尖！
 */

import { resolveV2Shot, computeV2Camera, smoothstep } from '../typography/kinetic_fonts.js';

const DISK_VERT = /* glsl */ `
varying vec3 vLocal;
void main() {
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DISK_FRAG = /* glsl */ `
uniform float uPhase;
uniform float uTension;
uniform float uSilence;
uniform float uGoldMix;
uniform vec3 uCrimson;
uniform vec3 uCoral;
uniform vec3 uGold;
uniform vec3 uCyanCounter;
varying vec3 vLocal;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; }
  return v;
}

void main() {
  float r = length(vLocal.xy);
  float rNorm = clamp((r - 1.5) / (8.6 - 1.5), 0.0, 1.0);
  float ang = atan(vLocal.y, vLocal.x);
  float swirl = ang + (1.0 - rNorm) * 6.8 - uPhase * (0.95 + (1.0 - rNorm) * 1.15);
  float bands = fbm(vec2(rNorm * 8.0, swirl * 2.0));
  float density = pow(bands, 1.25);

  float innerFade = smoothstep(0.0, 0.14, rNorm);
  float outerFade = smoothstep(1.0, 0.34, rNorm);
  vec3 col = mix(uGold, uCoral, smoothstep(0.05, 0.42, rNorm));
  col = mix(col, uCrimson, smoothstep(0.32, 0.85, rNorm));
  col = mix(col, uGold * 1.35, uGoldMix * 0.72);
  float coldShock = smoothstep(0.90, 0.99, sin(swirl * 2.0 + rNorm * 4.5)) * (1.0 - uSilence);
  col = mix(col, uCyanCounter, coldShock * 0.45 * outerFade);

  float mask = innerFade * outerFade * density;
  float loneRing = exp(-pow((rNorm - 0.14) * 30.0, 2.0)) * uSilence;
  col = col * mask * (1.85 + uTension * 1.2) * (1.0 - uSilence * 0.88) + uCrimson * loneRing * 3.2;
  float alpha = clamp(mask * 0.92 * (1.0 - uSilence * 0.92) + loneRing * 0.95, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;

export function createAct3Collapse() {
  let group = null;
  let diskMat = null;
  let diskMesh = null;
  let loneRing = null;
  let loneRingMat = null;
  let fuseArc = null;
  let fuseMat = null;
  let geodesics = [];
  let cageMesh = null;
  let cageData = [];
  let dummy = null;

  return {
    id: 'act3_collapse',
    name: 'ACT III · CRITICAL COMPRESSION',
    startRatio: 0.4728,
    endRatio: 0.7942,
    paletteId: 'critical',
    transitionOut: 'fusion_pinch',
    transitionDuration: 0.25,

    init(scene, ctx) {
      const { THREE, createSeededRandom, registerDisposable } = ctx;
      group = scene;
      dummy = new THREE.Object3D();
      const rng = createSeededRandom(30303);

      // 1) 黑洞级旋流等离子吸积盘（Rec.2020 H-α #FF0838 → 炽金 #FFC400）
      const diskGeo = new THREE.RingGeometry(1.5, 8.6, 160, 16);
      diskMat = new THREE.ShaderMaterial({
        vertexShader: DISK_VERT,
        fragmentShader: DISK_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uPhase: { value: 0 },
          uTension: { value: 0.7 },
          uSilence: { value: 0.0 },
          uGoldMix: { value: 0.0 },
          uCrimson: { value: new THREE.Color('#FF0838') },
          uCoral: { value: new THREE.Color('#FF594F') },
          uGold: { value: new THREE.Color('#FFC400') },
          uCyanCounter: { value: new THREE.Color('#00F6FF') },
        },
      });
      diskMesh = new THREE.Mesh(diskGeo, diskMat);
      diskMesh.rotation.x = Math.PI * 0.43;
      diskMesh.rotation.y = 0.22;
      group.add(diskMesh);
      registerDisposable(diskGeo);
      registerDisposable(diskMat);

      // 2) PC3 / O-6 孤寂炽红干涉跃迁环
      const lrGeo = new THREE.TorusGeometry(2.8, 0.020, 16, 220);
      loneRingMat = new THREE.MeshBasicMaterial({
        color: 0xFF0838,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      loneRing = new THREE.Mesh(lrGeo, loneRingMat);
      const lTickPts = [];
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const r0 = 2.94, r1 = k % 4 === 0 ? 3.24 : 3.08;
        lTickPts.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0);
      }
      const ltGeo = new THREE.BufferGeometry();
      ltGeo.setAttribute('position', new THREE.Float32BufferAttribute(lTickPts, 3));
      loneRing.add(new THREE.LineSegments(ltGeo, new THREE.LineBasicMaterial({ color: 0xFFC400, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
      group.add(loneRing);
      registerDisposable(lrGeo);
      registerDisposable(loneRingMat);
      registerDisposable(ltGeo);

      // 3) S39 C3-5 专属：360° 炽白引信轨道弧
      const fg = new THREE.TorusGeometry(3.85, 0.075, 12, 160);
      fuseMat = new THREE.MeshBasicMaterial({ color: 0xFFF2B8, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false });
      fuseArc = new THREE.Mesh(fg, fuseMat);
      group.add(fuseArc);
      registerDisposable(fg);
      registerDisposable(fuseMat);

      // 4) 24 条引力漏斗测地线
      geodesics = [];
      for (let i = 0; i < 24; i++) {
        const phi = (i / 24) * Math.PI * 2;
        const pts = [];
        for (let k = 0; k <= 24; k++) {
          const u = k / 24;
          const rad = 1.45 + Math.pow(u, 1.45) * 9.8;
          const funnelY = -Math.pow(1 - u, 2.2) * 4.4 + (i % 2 === 0 ? 0.2 : -0.2);
          pts.push(new THREE.Vector3(Math.cos(phi + u * 1.15) * rad, funnelY, Math.sin(phi + u * 1.15) * rad));
        }
        const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 0.015, 6, false);
        const mat = new THREE.MeshBasicMaterial({
          color: i % 6 === 0 ? 0xFFC400 : (i === 5 || i === 17 ? 0x00F6FF : 0xFF0838),
          transparent: true,
          opacity: 0.30,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const m = new THREE.Mesh(geo, mat);
        group.add(m);
        registerDisposable(geo);
        registerDisposable(mat);
        geodesics.push({ mesh: m, mat, baseOpacity: 0.30 });
      }

      // 5) 64 块深碳化黑曜石金属块（NormalBlending 实体暗块 + 绯红/炽金斜边）
      const boxGeo = new THREE.BoxGeometry(0.16, 0.72, 0.30);
      const boxMat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec3 vLocal; varying vec3 vViewPos;
          void main() {
            vLocal = position;
            vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vLocal; varying vec3 vViewPos;
          void main() {
            vec3 n = abs(vLocal) / vec3(0.08, 0.36, 0.15);
            float mx = max(n.x, max(n.y, n.z));
            float sec = min(max(n.x, n.y), max(max(n.x, n.z), max(n.y, n.z)));
            float edge = smoothstep(0.84, 0.97, sec) * smoothstep(0.88, 0.98, mx);
            float distFade = smoothstep(30.0, 10.0, length(vViewPos));
            vec3 obsidian = vec3(0.014, 0.006, 0.009);
            vec3 rim = mix(vec3(1.0, 0.06, 0.24), vec3(1.0, 0.78, 0.0), smoothstep(-0.3, 0.9, vLocal.y / 0.36));
            gl_FragColor = vec4(mix(obsidian, rim * 1.4, edge * 0.92), (0.82 + edge * 0.18) * distFade);
          }
        `,
        transparent: true,
        depthWrite: true,
        blending: THREE.NormalBlending,
      });
      cageMesh = new THREE.InstancedMesh(boxGeo, boxMat, 64);
      cageData = [];
      for (let i = 0; i < 64; i++) {
        const layer = i % 2;
        cageData.push({
          ang: (i / 64) * Math.PI * 2 + layer * 0.2,
          rBase: 8.6 + rng() * 4.8 + layer * 1.6,
          y: (rng() - 0.5) * 5.4,
          spd: (layer === 0 ? 0.36 : -0.26) * (0.8 + rng() * 0.5),
          sc: 0.55 + rng() * 0.65,
        });
      }
      group.add(cageMesh);
      registerDisposable(boxGeo);
      registerDisposable(boxMat);
    },

    update(state) {
      if (!group) return;
      const t = state.t ?? 0;
      const v2 = resolveV2Shot(state);
      const ph = v2.phase * 0.40;
      const kp = v2.kickPulse;
      const sp = v2.snarePulse;
      const p = state.actLocalNorm ?? 0;
      const audio = state.audio || {};
      const tension = audio.tension ?? v2.energy;

      const isPC3 = v2.id === 'S33' || v2.id === 'S34';
      const isNucleo = v2.id === 'S40';
      const isJust = v2.id === 'S41' || v2.id === 'S42' || v2.id === 'S43';
      const isFuse = v2.id === 'S39';
      const isO6 = v2.id === 'S47';
      const isImpact = !!v2.impact;
      const vacuumPinch = isO6 ? smoothstep(0.65, 0.99, v2.progress) : 0;
      const silenceAmt = isO6 ? 0.98 : (isPC3 ? 0.85 : 0.0);

      const cam = computeV2Camera(v2, t, 2.39);
      state.controls.setCamera(cam);

      const coreScale = isO6
        ? Math.max(0.05, 0.68 - vacuumPinch * 0.62)
        : (isJust ? 1.45 : (1.12 - p * 0.16) * (1 + kp * 0.08));

      state.controls.setHero({
        visible: !isJust,
        pos: [0, 0, 0],
        rot: [ph * 0.35, ph * 0.52, ph * 0.18],
        scale: coreScale,
        orbital1s: silenceAmt > 0.5 ? 0.95 : 0.35,
        orbital2p: (1 - silenceAmt) * 0.45,
        orbital3d: (1 - silenceAmt) * 0.72,
        shellFold: 0.88,
        shellOpacity: isO6 ? 0.55 * (1 - vacuumPinch * 0.6) : 0.92,
        refractionStrength: 1.2,
        dispersion: isJust ? 1.5 : 0.95 + sp * 0.25,
        energy: isO6 ? (0.35 + vacuumPinch * 2.2) : (1.42 + (isNucleo ? 0.85 : 0) + kp * 0.35 + (isImpact ? 1.2 : 0)),
        ringSpeed: 0.85,
        ringTilt: 0.78 - silenceAmt * 0.68,
        ringScale: isO6 ? 0.92 - vacuumPinch * 0.72 : 1.05,
        ringVisible: !isJust,
        accretionMode: 1.0 - silenceAmt * 0.75,
        dropletMode: 0.0,
        fragmentBurst: v2.id === 'S30' || v2.id === 'S45' ? 0.42 : 0.0,
        causticsIntensity: 1.0 - silenceAmt * 0.7,
        raymarchSteps: 84,
      });

      state.controls.setParticles({
        visible: !isJust,
        mode: 'accretion',
        countRatio: isO6 ? 0.04 : (isPC3 ? 0.14 : 0.78),
        spread: isO6 ? 0.4 : (isNucleo ? 1.35 : 1.1),
        swirl: 1.45 + (isNucleo ? 0.6 : 0),
        attractorStrength: isO6 ? 1.0 : 0.82,
        orbitalMix: 0.2,
        shockwave: sp * 0.24 * (1 - silenceAmt) + (isNucleo ? 0.6 : 0),
        speed: 0.92,
        size: 1.04,
        opacity: isO6 ? 0.15 : (isPC3 ? 0.25 : 0.90),
        colorMode: isNucleo ? 3 : 2,
        paletteMix: isNucleo ? 1.0 : tension,
        dawnLift: 0.0,
      });

      state.controls.setNebula({
        intensity: isO6 ? 0.08 : (isPC3 ? 0.22 : (isJust ? 0.9 : 0.56)),
        density: 0.62,
        warp: 0.68,
        hueShift: isNucleo ? 0.08 : 0.18,
        coreGlow: isO6 ? (0.14 + vacuumPinch * 0.9) : (isNucleo ? 1.05 : 0.62 + kp * 0.24),
        starIntensity: isO6 ? 0.10 : 0.58,
        starWarp: isFuse || v2.id === 'S45' ? 0.78 : 0.15,
        godRays: isO6 ? 0.05 : 0.45,
        godRayAngle: 0.28,
        dawnFactor: 0.0,
        dustAmount: 0.16,
      });

      state.controls.setPost({
        exposure: isO6 ? 0.72 + vacuumPinch * 0.35 : (1.06 + (isImpact ? 0.22 : 0)),
        bloomStrength: isO6 ? 0.18 : (0.24 + (isImpact ? 0.12 : 0)),
        bloomThreshold: 1.24,
        anamorphicStrength: isO6 ? 0.12 + vacuumPinch * 0.6 : (0.38 + sp * 0.16 + (isImpact ? 0.55 : 0)),
        chromaticAberration: isO6 ? 0.0004 : (0.0009 + sp * 0.0007 + (isJust ? 0.0018 : 0)),
        radialBlur: isFuse ? 0.18 : (isO6 ? vacuumPinch * 0.38 : 0.0),
        vignette: isO6 ? 0.76 : 0.52,
        grainStrength: 0.0,
        whiteFlash: isImpact && v2.impact.style !== 'pure_black' ? 0.44 : 0.0,
        vacuumDim: isO6 && v2.progress > 0.97 ? 0.98 : 0.0,
        planeBBlur: 0.12,
      });

      state.controls.setPaletteOverride({
        bg: isO6 ? '#010204' : '#050103',
        isLight: false,
        dawnFactor: 0.0,
      });
      state.controls.setLetterbox(v2.aspect || (isO6 ? 2.76 : (isPC3 ? 2.55 : 2.39)));
      state.controls.setNarrative({ pDoomValue: isO6 ? 0.994 : (0.62 + p * 0.36), bloomMorph: 0.0 });

      if (diskMat && diskMesh) {
        diskMat.uniforms.uPhase.value = ph;
        diskMat.uniforms.uTension.value = tension;
        diskMat.uniforms.uSilence.value = silenceAmt;
        diskMat.uniforms.uGoldMix.value = isNucleo || v2.id === 'S44' ? 1.0 : 0.0;
        diskMesh.visible = !isJust;
        diskMesh.scale.setScalar(isO6 ? 1.0 - vacuumPinch * 0.55 : 1.0);
      }

      if (loneRing && loneRingMat) {
        loneRingMat.opacity = silenceAmt > 0.4 ? (0.92 - (v2.progress > 0.97 && isO6 ? 0.9 : 0)) : 0.0;
        loneRing.scale.setScalar(isO6 ? Math.max(0.04, 1.0 - vacuumPinch * 0.92) : 1.0);
        loneRing.rotation.set(0.22, Math.sin(ph * 0.3) * 0.14, ph * 0.25);
      }

      if (fuseArc && fuseMat) {
        fuseMat.opacity = isFuse ? 0.95 : 0.0;
        fuseArc.rotation.z = ph * 1.4;
        fuseArc.scale.setScalar(1.0 - v2.progress * 0.35);
      }

      for (const g of geodesics) {
        g.mesh.visible = !isJust;
        g.mesh.rotation.y = ph * 0.18;
        g.mat.opacity = g.baseOpacity * (1 - silenceAmt * 0.88);
      }

      if (cageMesh) {
        cageMesh.visible = !isO6 && !isPC3 && !isJust;
        if (cageMesh.visible) {
          for (let i = 0; i < cageData.length; i++) {
            const d = cageData[i];
            const a = d.ang + ph * d.spd;
            const r = Math.max(2.6, d.rBase * (1 - tension * 0.36));
            dummy.position.set(Math.cos(a) * r, d.y, Math.sin(a) * r);
            dummy.lookAt(0, 0, 0);
            dummy.scale.setScalar(d.sc);
            dummy.updateMatrix();
            cageMesh.setMatrixAt(i, dummy.matrix);
          }
          cageMesh.instanceMatrix.needsUpdate = true;
        }
      }
    },

    dispose() {
      geodesics = [];
      cageData = [];
      diskMat = null; diskMesh = null;
      loneRing = null; loneRingMat = null;
      fuseArc = null; fuseMat = null;
      cageMesh = null;
      group = null;
    },
  };
}
