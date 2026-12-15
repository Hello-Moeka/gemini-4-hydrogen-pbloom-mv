/**
 * world_opening_c1.js
 * V3 Narrative 3D Worlds — Act I & Chorus 1 (S01–S15, 0.00 -> 38.15s)
 *
 * 10 high-detail procedural worlds (100% pure-code Three.js + GLSL):
 *   1. eye_iris        (S01–S02, V1-1) — Mechanical 18-blade aperture iris + 1s¹ sparks
 *   2. galaxy_birth    (S03,     V1-2) — Lone electron expanding into 3D spiral galaxy (~7k pts)
 *   3. loss_canyon     (S04,     V1-3) — 3D gradient loss terrain + plunging HDR platinum ball
 *   4. chains_obelisk  (S05–S06, V1-4) — Cathedral obelisk bound by 6 forged 3D chains shattering
 *   5. gemini_twin     (S07–S08, PC1-1)— Binary twin stars + Dyson ring + sapphire solar wings
 *   6. foom_blast      (S09–S10, C1-1/2)— Containment cage compressing -> FOOM! shard detonation
 *   7. chinese_room    (S11,     C1-3) — Infinite moon-gate corridor + sliding doors + type blocks
 *   8. balmer_plumes   (S12/S15, C1-4) — Giant stellar limb + 4 layered Balmer magnetic plumes
 *   9. shoggoth_mask   (S13,     C1-5) — Tentacles + 36 iris eyes + cracking porcelain smile mask
 *  10. supernova_eye   (S14,     C1-6) — Bipolar GRB jets + giant lens iris hyper-zoom
 *
 * Strict compliance:
 * - Zero external images/textures/URLs.
 * - Zero film grain / random noise shaders.
 * - Zero Math.random() / Date.now() / performance.now().
 * - Motion driven by monotonic integrated state.energyPhase.
 */

import {
  WORLD_HEX,
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  easeOutCubic,
  easeInCubic,
  easeInOutCubic,
  easeOutExpo,
  createSeededRandom,
  getPhase,
  getBeat,
  getShotLocal,
  createWorldTracker,
  toColor,
  createFresnelMaterial,
  createBrushedMetalMaterial,
  createObsidianMaterial,
  createEmissiveGlowMaterial,
  createLaserBeamMesh,
  createStarPointsMaterial,
  createContourTerrainMaterial,
  createGridFloorMaterial,
  createShockwaveRing,
  createGlowSprite,
  createBeveledRingGeometry,
  createIrisBladeGeometry,
  createChainLinkGeometry,
  createCurvedPetalGeometry,
  createCurveTubeGeometry,
  SURFACE_GLSL_COMMON,
  SURFACE_INSTANCED_VERT,
  createAnisoMetalPBR,
  createPorcelainCracklePBR,
  createArmorPanelPBR,
  createRockStrataPBR,
  createCrystalFacetPBR,
} from './world_helpers.js';

export const WORLD_OPENING_C1_IDS = [
  'eye_iris',
  'galaxy_birth',
  'loss_canyon',
  'chains_obelisk',
  'gemini_twin',
  'foom_blast',
  'chinese_room',
  'balmer_plumes',
  'shoggoth_mask',
  'supernova_eye',
];

const SHOT_TO_WORLD = {
  S01: 'eye_iris',
  S02: 'eye_iris',
  S03: 'galaxy_birth',
  S04: 'loss_canyon',
  S05: 'chains_obelisk',
  S06: 'chains_obelisk',
  S07: 'gemini_twin',
  S08: 'gemini_twin',
  S09: 'foom_blast',
  S10: 'foom_blast',
  S11: 'chinese_room',
  S12: 'balmer_plumes',
  S13: 'shoggoth_mask',
  S14: 'supernova_eye',
  S15: 'balmer_plumes',
};

export function getShotWorldIdOpeningC1(shot) {
  if (!shot) return null;
  if (typeof shot === 'string') return SHOT_TO_WORLD[shot] || null;
  const id = shot.id || '';
  if (SHOT_TO_WORLD[id]) return SHOT_TO_WORLD[id];

  const lyrics = Array.isArray(shot.lyricIds) ? shot.lyricIds : [];
  if (lyrics.includes('V1-1')) return 'eye_iris';
  if (lyrics.includes('V1-2')) return 'galaxy_birth';
  if (lyrics.includes('V1-3')) return 'loss_canyon';
  if (lyrics.includes('V1-4')) return 'chains_obelisk';
  if (lyrics.includes('PC1-1')) return 'gemini_twin';
  if (lyrics.includes('C1-1') || lyrics.includes('C1-2')) return 'foom_blast';
  if (lyrics.includes('C1-3')) return 'chinese_room';
  if (lyrics.includes('C1-4')) return 'balmer_plumes';
  if (lyrics.includes('C1-5')) return 'shoggoth_mask';
  if (lyrics.includes('C1-6')) return 'supernova_eye';

  const t = Number(shot.start ?? shot.t);
  if (Number.isFinite(t) && t >= 0 && t < 38.87) {
    if (t < 5.98) return 'eye_iris';
    if (t < 9.69) return 'galaxy_birth';
    if (t < 12.73) return 'loss_canyon';
    if (t < 16.61) return 'chains_obelisk';
    if (t < 22.56) return 'gemini_twin';
    if (t < 26.32) return 'foom_blast';
    if (t < 28.38) return 'chinese_room';
    if (t < 30.02) return 'balmer_plumes';
    if (t < 33.45) return 'shoggoth_mask';
    if (t < 37.25) return 'supernova_eye';
    return 'balmer_plumes';
  }
  return null;
}

// Analytic loss canyon elevation heightfield (multi-ridge gorge + saddle + basin)
function lossHeight(x, z) {
  const zNorm = (z + 18) / 36; // 0 at basin (z=-18), 1 at summit (z=+18)
  const ridgeWall = Math.pow(Math.abs(x) * 0.145, 2.05) * (1.2 + 0.65 * Math.sin(z * 0.11));
  const valleyPathX = Math.sin(z * 0.15) * 3.1;
  const gorge = -Math.exp(-Math.pow((x - valleyPathX) / 4.8, 2.0)) * 3.6;
  const slope = Math.pow(clamp(zNorm, 0, 1.35), 1.45) * 9.8;
  const saddle = 1.65 * Math.exp(-Math.pow((z - 1.5) / 4.4, 2.0) - Math.pow((x - 1.2) / 5.5, 2.0));
  const harmonic =
    Math.sin(x * 0.34 + 0.4) * Math.cos(z * 0.24 - 0.3) * 0.95 +
    Math.cos(x * 0.19 - z * 0.17) * 0.85;
  const basinBowl = -3.4 * Math.exp(-(Math.pow(x, 2) + Math.pow(z + 15.5, 2)) / 38.0);
  return slope + ridgeWall + gorge + saddle + harmonic * 0.85 + basinBowl - 1.2;
}

function makeWorldShell(THREE, buildFn, updateFn) {
  let root = null;
  let tracker = null;
  let data = null;

  return {
    init(scene, ctx) {
      if (root) return;
      tracker = createWorldTracker(ctx);
      root = new THREE.Group();
      root.visible = false;
      data = buildFn(THREE, root, ctx, tracker);
      tracker.trackObject(root);
      scene.add(root);
    },
    enter(scene) {
      if (root) {
        if (scene && root.parent !== scene) scene.add(root);
        root.visible = true;
      }
    },
    leave() {
      if (root) root.visible = false;
    },
    update(state, info) {
      if (!root || !data) return null;
      if (!root.visible) root.visible = true;
      return updateFn(THREE, root, data, state, info || {});
    },
    dispose() {
      if (root && root.parent) root.parent.remove(root);
      if (tracker) tracker.dispose();
      root = null;
      tracker = null;
      data = null;
    },
  };
}

// ===========================================================================
// 1. eye_iris (S01–S02, V1-1: "I bring sparks of Hydrogen to your eyes")
// ===========================================================================
function createEyeIrisWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx, tracker) => {
      const rng = createSeededRandom(11001, ctx);
      const barrelGroup = new T.Group();
      root.add(barrelGroup);

      // V4 Machined concentric optical lens barrel rings (clean radial satin titanium + knurled brass)
      const tiMat = createAnisoMetalPBR(T, {
        color: 0x222c3a,
        specColor: 0xe6f2ff,
        rimColor: WORLD_HEX.H_BETA,
        roughness: 0.28,
        metalness: 0.9,
        streakScale: 48,
        scratchScale: 18,
        bumpStrength: 0.12,
        radial: true,
        envStrength: 0.58,
        wearStrength: 0.45,
        rimStrength: 0.55,
        backLightColor: WORLD_HEX.H_BETA,
        backLightStrength: 0.32,
      });
      // Smoothly AA diamond-knurled lathe-turned brass barrel ring
      const brassMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: toColor(T, 0x9b6d2e) },
          uSpecColor: { value: toColor(T, 0xffe6b3) },
          uRimColor: { value: toColor(T, WORLD_HEX.GOLD) },
          uLightDir: { value: new T.Vector3(0.45, 0.72, 0.55).normalize() },
        },
        vertexShader: SURFACE_INSTANCED_VERT,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform vec3 uColor;
          uniform vec3 uSpecColor;
          uniform vec3 uRimColor;
          uniform vec3 uLightDir;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          varying vec2 vUv;
          void main() {
            vec3 baseN = normalize(vNormalW);
            float rad = length(vLocalPos.xy);
            float ang = rad > 1e-4 ? atan(vLocalPos.y, vLocalPos.x) * 0.159155 + 0.5 : 0.0;
            float h = latheKnurlBump(vec2(ang, rad * 1.4), 18.0, 54.0);
            vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, 0.22);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(uLightDir);
            vec3 H = normalize(L + V);
            vec3 R = reflect(-V, N);
            float ndl = max(dot(N, L), 0.0);
            float spec = pow(max(dot(N, H), 0.0), 72.0) * (0.72 + 0.38 * h);
            float ao = 0.76 + 0.24 * h;
            vec3 env = studioEnvReflect(R, mix(0.24, 0.44, 1.0 - h)) * 0.55;
            vec3 col = uColor * ao * (0.14 + 0.62 * ndl) + uSpecColor * spec * 1.05 + env * (uColor * 1.5 + 0.12);
            col += uRimColor * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.6) * 0.48;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const darkRingMat = createArmorPanelPBR(T, {
        color: 0x070a12,
        rimColor: WORLD_HEX.H_BETA,
        cols: 12,
        rows: 1,
        seamWidth: 0.04,
        rivetRadius: 0.032,
        bumpStrength: 0.14,
        metalness: 0.78,
        roughness: 0.32,
      });

      const barrelSpecs = [
        { inner: 3.15, outer: 4.35, h: 0.62, z: -0.35, mat: darkRingMat },
        { inner: 3.35, outer: 3.92, h: 0.44, z: 0.14, mat: brassMat },
        { inner: 3.88, outer: 4.68, h: 0.72, z: 0.46, mat: tiMat },
        { inner: 2.95, outer: 3.36, h: 0.28, z: 0.28, mat: tiMat },
        { inner: 4.72, outer: 5.25, h: 0.32, z: -0.82, mat: brassMat },
        { inner: 2.65, outer: 3.12, h: 0.26, z: -0.78, mat: tiMat },
      ];
      for (const sp of barrelSpecs) {
        const m = new T.Mesh(createBeveledRingGeometry(T, sp.inner, sp.outer, sp.h, 0.04, 96), sp.mat);
        m.position.z = sp.z;
        barrelGroup.add(m);
      }

      // 72 precision vernier calibration ticks around outer bezel
      const tickGeo = new T.BoxGeometry(0.025, 0.22, 0.05);
      const tickMat = new T.MeshBasicMaterial({
        color: 0xbfeaff,
        transparent: true,
        opacity: 0.72,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const ticks = new T.InstancedMesh(tickGeo, tickMat, 72);
      const dummy = new T.Object3D();
      for (let i = 0; i < 72; i++) {
        const ang = (i / 72) * Math.PI * 2;
        const r = 4.18;
        const major = i % 6 === 0;
        dummy.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0.84);
        dummy.rotation.set(0, 0, ang - Math.PI * 0.5);
        dummy.scale.set(major ? 1.65 : 0.8, major ? 1.45 : 0.65, 1);
        dummy.updateMatrix();
        ticks.setMatrixAt(i, dummy.matrix);
      }
      ticks.instanceMatrix.needsUpdate = true;
      barrelGroup.add(ticks);

      // 18 curved brushed-metal mechanical aperture iris blades (hinge-anchored crescent geometry)
      const bladeCount = 18;
      const bladeShape = new T.Shape();
      bladeShape.moveTo(0.08, -0.14);
      bladeShape.quadraticCurveTo(-0.45, 0.9, -1.65, 1.85);
      bladeShape.quadraticCurveTo(-2.45, 2.38, -2.62, 1.92);
      bladeShape.quadraticCurveTo(-1.35, 1.1, -0.45, -0.12);
      bladeShape.closePath();
      const bladeGeo = new T.ExtrudeGeometry(bladeShape, {
        depth: 0.036,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
        curveSegments: 20,
      });
      bladeGeo.computeVertexNormals();
      // V4 radial satin-brushed gunmetal iris blades (AA smooth, zero pixel static)
      const bladeMat = createAnisoMetalPBR(T, {
        color: 0x1a2230,
        specColor: 0xdff0ff,
        rimColor: WORLD_HEX.H_BETA,
        roughness: 0.3,
        metalness: 0.9,
        streakScale: 42,
        scratchScale: 16,
        bumpStrength: 0.14,
        radial: true,
        envStrength: 0.52,
        wearStrength: 0.48,
        rimStrength: 0.68,
        backLightColor: WORLD_HEX.H_ALPHA,
        backLightStrength: 0.32,
        side: T.DoubleSide,
      });
      const bladePivots = [];
      const pinGeo = new T.CylinderGeometry(0.055, 0.055, 0.14, 14);
      pinGeo.rotateX(Math.PI * 0.5);
      const pins = new T.InstancedMesh(pinGeo, brassMat, bladeCount);

      for (let i = 0; i < bladeCount; i++) {
        const ang = (i / bladeCount) * Math.PI * 2;
        const pivot = new T.Group();
        pivot.position.set(Math.cos(ang) * 3.05, Math.sin(ang) * 3.05, 0.02 + (i % 3) * 0.012);
        pivot.rotation.z = ang;
        const mesh = new T.Mesh(bladeGeo, bladeMat);
        pivot.add(mesh);
        barrelGroup.add(pivot);
        bladePivots.push({ pivot, baseAngle: ang, mesh });

        dummy.position.set(Math.cos(ang) * 3.05, Math.sin(ang) * 3.05, 0.14);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pins.setMatrixAt(i, dummy.matrix);
      }
      pins.instanceMatrix.needsUpdate = true;
      barrelGroup.add(pins);

      // V4 multi-coated optical condenser lens doublet (subtle AR facet sheen & Balmer iridescence)
      const lensGeo = new T.SphereGeometry(3.25, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.28);
      const lensMatFront = createCrystalFacetPBR(T, {
        baseColor: 0x030b16,
        rimColor: WORLD_HEX.H_BETA,
        iridColor: WORLD_HEX.H_DELTA,
        facetScale: 2.2,
        opacity: 0.56,
        boost: 2.0,
        side: T.DoubleSide,
      });
      const lensFront = new T.Mesh(lensGeo, lensMatFront);
      lensFront.rotation.x = Math.PI * 0.5;
      lensFront.position.z = -1.65;
      barrelGroup.add(lensFront);

      const lensBack = new T.Mesh(lensGeo, lensMatFront);
      lensBack.rotation.x = -Math.PI * 0.5;
      lensBack.position.z = 0.25;
      barrelGroup.add(lensBack);

      // Specular crescent reflection arc inside glass (delicate AR coating highlight)
      const arcGeo = new T.TorusGeometry(1.95, 0.017, 12, 80, Math.PI * 0.54);
      const arcMat = new T.MeshBasicMaterial({
        color: 0xbff6ff,
        transparent: true,
        opacity: 0.34,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const specArc = new T.Mesh(arcGeo, arcMat);
      specArc.position.z = 0.62;
      specArc.rotation.z = 0.42;
      barrelGroup.add(specArc);

      // Center miniature 1s¹ hydrogen nucleus & orbital electron
      const coreGroup = new T.Group();
      coreGroup.position.z = -0.35;
      root.add(coreGroup);

      const protonGeo = new T.IcosahedronGeometry(0.19, 3);
      const protonMat = new T.MeshBasicMaterial({ color: new T.Color(1.5, 2.4, 3.1) });
      const proton = new T.Mesh(protonGeo, protonMat);
      coreGroup.add(proton);

      const coreGlow = createGlowSprite(T, {
        size: 2.35,
        color: WORLD_HEX.H_BETA,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 1.55,
        falloff: 5.8,
        ringAmount: 0.18,
      });
      coreGroup.add(coreGlow);

      // 3 orbital rings around 1s¹ core
      const orbitRings = [];
      for (let i = 0; i < 3; i++) {
        const og = new T.TorusGeometry(0.75 + i * 0.36, 0.011, 10, 96);
        const om = new T.MeshBasicMaterial({
          color: i === 2 ? WORLD_HEX.H_ALPHA : WORLD_HEX.H_BETA,
          transparent: true,
          opacity: 0.55 - i * 0.1,
          blending: T.AdditiveBlending,
          depthWrite: false,
        });
        const ring = new T.Mesh(og, om);
        ring.rotation.set(0.75 + i * 0.6, i * 0.9, 0.2 * i);
        coreGroup.add(ring);
        orbitRings.push(ring);
      }

      const electron = new T.Mesh(
        new T.SphereGeometry(0.068, 16, 16),
        new T.MeshBasicMaterial({ color: new T.Color(2.6, 4.2, 4.8) })
      );
      coreGroup.add(electron);

      // Deterministic hydrogen ignition sparks (LineSegments filaments)
      const sparkCount = 24;
      const sparkSegs = 6;
      const sparkPos = new Float32Array(sparkCount * sparkSegs * 2 * 3);
      const sparkCol = new Float32Array(sparkCount * sparkSegs * 2 * 3);
      const sparkSeeds = [];
      const cBeta = toColor(T, WORLD_HEX.H_BETA);
      const cAlpha = toColor(T, WORLD_HEX.H_ALPHA);
      const cWhite = toColor(T, WORLD_HEX.WHITE_HOT);
      for (let i = 0; i < sparkCount; i++) {
        sparkSeeds.push({
          angle: rng() * Math.PI * 2,
          len: 0.9 + rng() * 1.65,
          isAlpha: rng() < 0.32,
          phase: rng() * Math.PI * 2,
          curl: (rng() - 0.5) * 0.48,
        });
      }
      const sparkGeo = new T.BufferGeometry();
      sparkGeo.setAttribute('position', new T.BufferAttribute(sparkPos, 3));
      sparkGeo.setAttribute('color', new T.BufferAttribute(sparkCol, 3));
      const sparkMat = new T.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const sparks = new T.LineSegments(sparkGeo, sparkMat);
      sparks.position.z = -0.25;
      root.add(sparks);

      // Ambient depth star dust inside dark optical cavity
      const dustCount = 420;
      const dPos = new Float32Array(dustCount * 3);
      const dCol = new Float32Array(dustCount * 3);
      const dSize = new Float32Array(dustCount);
      const dPhase = new Float32Array(dustCount);
      for (let i = 0; i < dustCount; i++) {
        const r = 1.2 + rng() * 18;
        const a = rng() * Math.PI * 2;
        dPos[i * 3] = Math.cos(a) * r;
        dPos[i * 3 + 1] = Math.sin(a) * r;
        dPos[i * 3 + 2] = -2 - rng() * 26;
        const col = rng() < 0.25 ? cBeta : cWhite;
        dCol[i * 3] = col.r * 1.2;
        dCol[i * 3 + 1] = col.g * 1.2;
        dCol[i * 3 + 2] = col.b * 1.2;
        dSize[i] = 0.2 + rng() * 0.55;
        dPhase[i] = rng();
      }
      const dustGeo = new T.BufferGeometry();
      dustGeo.setAttribute('position', new T.BufferAttribute(dPos, 3));
      dustGeo.setAttribute('aColor', new T.BufferAttribute(dCol, 3));
      dustGeo.setAttribute('aSize', new T.BufferAttribute(dSize, 1));
      dustGeo.setAttribute('aPhase', new T.BufferAttribute(dPhase, 1));
      const dustMat = createStarPointsMaterial(T, { pointScale: 160, opacity: 0.72 });
      const dust = new T.Points(dustGeo, dustMat);
      root.add(dust);

      tracker.track(sparkGeo);
      return {
        barrelGroup,
        bladePivots,
        lensMatFront,
        specArc,
        coreGroup,
        proton,
        coreGlow,
        orbitRings,
        electron,
        sparkGeo,
        sparkPos,
        sparkCol,
        sparkSeeds,
        sparkMat,
        cBeta,
        cAlpha,
        cWhite,
        dustMat,
      };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { id, localNorm } = getShotLocal(state, 0, 5.98);
      const isS01 = id === 'S01' || (state.t ?? 0) < 2.38;

      // Iris aperture smoothly dilates open from tight slit (S01) to wide reveal (S02) + kick snap
      const baseOpen = isS01
        ? lerp(0.14, 0.34, easeOutCubic(localNorm))
        : lerp(0.32, 0.88, easeInOutCubic(localNorm));
      const apertureOpen = clamp(baseOpen + beat.kick * 0.14, 0.08, 0.98);
      const swingRad = lerp(0.50, -0.18, apertureOpen);

      for (let i = 0; i < d.bladePivots.length; i++) {
        const bp = d.bladePivots[i];
        bp.pivot.rotation.z = bp.baseAngle + swingRad;
      }

      d.barrelGroup.rotation.z = phase * 0.06;
      d.lensMatFront.uniforms.uPhase.value = phase;
      d.specArc.rotation.z = 0.42 + phase * 0.12;

      // Hydrogen ignition core intensifies crisply without blowing out 1s¹ arcs
      const coreScale = (isS01 ? 0.52 : 0.86) + beat.kick * 0.28 + beat.vocal * 0.18;
      d.proton.scale.setScalar(coreScale);
      d.coreGlow.scale.setScalar(0.72 + apertureOpen * 0.52 + beat.kick * 0.24);
      d.coreGlow.material.uniforms.uIntensity.value = (isS01 ? 1.15 : 1.55) + beat.kick * 0.55;

      for (let i = 0; i < d.orbitRings.length; i++) {
        d.orbitRings[i].rotation.y = phase * (0.45 + i * 0.22);
        d.orbitRings[i].rotation.z = phase * (0.28 - i * 0.15);
      }
      const eAng = phase * 2.2;
      d.electron.position.set(Math.cos(eAng) * 0.78, Math.sin(eAng) * 0.48, Math.sin(eAng) * 0.62);

      // Update branching hydrogen electric spark arcs deterministically
      const sparkPower = (isS01 ? 0.35 : 0.85) + beat.kick * 0.55;
      let vi = 0;
      for (let i = 0; i < d.sparkSeeds.length; i++) {
        const sp = d.sparkSeeds[i];
        const a0 = sp.angle + phase * 0.18;
        const flare = 0.5 + 0.5 * Math.sin(phase * 3.1 + sp.phase);
        const activeLen = sp.len * (0.4 + 0.6 * flare) * (0.45 + apertureOpen * 0.75);
        const srcCol = sp.isAlpha ? d.cAlpha : d.cBeta;
        for (let s = 0; s < 6; s++) {
          const t0 = s / 6;
          const t1 = (s + 1) / 6;
          const j0 = Math.sin(t0 * 11.0 + phase * 2.6 + sp.phase) * sp.curl * t0;
          const j1 = Math.sin(t1 * 11.0 + phase * 2.6 + sp.phase) * sp.curl * t1;
          const r0 = 0.22 + t0 * activeLen;
          const r1 = 0.22 + t1 * activeLen;
          d.sparkPos[vi * 3] = Math.cos(a0 + j0) * r0;
          d.sparkPos[vi * 3 + 1] = Math.sin(a0 + j0) * r0;
          d.sparkPos[vi * 3 + 2] = Math.sin(t0 * Math.PI) * 0.22;
          d.sparkPos[(vi + 1) * 3] = Math.cos(a0 + j1) * r1;
          d.sparkPos[(vi + 1) * 3 + 1] = Math.sin(a0 + j1) * r1;
          d.sparkPos[(vi + 1) * 3 + 2] = Math.sin(t1 * Math.PI) * 0.22;

          const b0 = (1.0 - t0 * 0.7) * (1.2 + flare * 1.4) * sparkPower;
          const b1 = (1.0 - t1 * 0.85) * (1.0 + flare * 1.2) * sparkPower;
          const w = t0 < 0.25 ? 0.65 : 0.15;
          d.sparkCol[vi * 3] = lerp(srcCol.r, d.cWhite.r, w) * b0;
          d.sparkCol[vi * 3 + 1] = lerp(srcCol.g, d.cWhite.g, w) * b0;
          d.sparkCol[vi * 3 + 2] = lerp(srcCol.b, d.cWhite.b, w) * b0;
          d.sparkCol[(vi + 1) * 3] = srcCol.r * b1;
          d.sparkCol[(vi + 1) * 3 + 1] = srcCol.g * b1;
          d.sparkCol[(vi + 1) * 3 + 2] = srcCol.b * b1;
          vi += 2;
        }
      }
      d.sparkGeo.attributes.position.needsUpdate = true;
      d.sparkGeo.attributes.color.needsUpdate = true;
      d.dustMat.uniforms.uPhase.value = phase;

      // Camera: S01 tight brushed-metal macro; S02 sweeps straight through dilating pupil
      const cam = isS01
        ? {
            pos: [lerp(-2.8, -1.35, localNorm), lerp(2.1, 0.9, localNorm), lerp(5.4, 4.9, localNorm)],
            target: [0.3, -0.1, -0.3],
            fov: lerp(24, 28, localNorm),
            roll: lerp(-0.18, -0.06, localNorm),
          }
        : {
            pos: [
              Math.sin(localNorm * Math.PI) * 0.45,
              lerp(0.55, 0.08, easeInOutCubic(localNorm)),
              lerp(8.8, 2.35, easeInOutCubic(localNorm)),
            ],
            target: [0, 0, -0.8],
            fov: lerp(38, 48, easeInOutCubic(localNorm)),
            roll: lerp(-0.04, 0.04, localNorm),
          };

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam,
        postHint: {
          exposure: isS01 ? 1.04 : 1.08,
          bloomStrength: isS01 ? 0.44 : 0.48,
          anamorphicStrength: isS01 ? 0.2 : 0.36,
          vignette: 0.48,
          speedLines: 0.0,
        },
      };
    }
  );
}

// ===========================================================================
// 2. galaxy_birth (S03, V1-2: "One lone electron, watch the whole cosmos rise")
// ===========================================================================
function createGalaxyBirthWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(22002, ctx);
      const galaxyGroup = new T.Group();
      galaxyGroup.rotation.set(0.46, 0.12, -0.22);
      root.add(galaxyGroup);

      // Lone initial electron & delicate orbital ring
      const atomGroup = new T.Group();
      galaxyGroup.add(atomGroup);
      const proton = new T.Mesh(
        new T.SphereGeometry(0.18, 24, 24),
        new T.MeshBasicMaterial({ color: new T.Color(3.0, 3.9, 4.5) })
      );
      atomGroup.add(proton);
      const coreGlow = createGlowSprite(T, {
        size: 7.5,
        color: WORLD_HEX.GOLD,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 2.2,
        falloff: 3.1,
        ringAmount: 0.18,
      });
      atomGroup.add(coreGlow);

      const loneOrbit = new T.Mesh(
        new T.TorusGeometry(1.15, 0.012, 12, 128),
        new T.MeshBasicMaterial({
          color: WORLD_HEX.H_BETA,
          transparent: true,
          opacity: 0.78,
          blending: T.AdditiveBlending,
          depthWrite: false,
        })
      );
      loneOrbit.rotation.x = 0.8;
      atomGroup.add(loneOrbit);

      const loneElectron = new T.Mesh(
        new T.SphereGeometry(0.085, 16, 16),
        new T.MeshBasicMaterial({ color: new T.Color(2.2, 4.6, 5.2) })
      );
      atomGroup.add(loneElectron);

      // Real 3D logarithmic spiral galaxy (~6,800 star points: 2 primary + 2 secondary arms + bulge)
      const count = 6800;
      const basePos = new Float32Array(count * 3);
      const curPos = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      const delays = new Float32Array(count);

      const cCore = new T.Color(1.0, 0.88, 0.62);
      const cGold = toColor(T, WORLD_HEX.AMBER);
      const cCyan = toColor(T, WORLD_HEX.H_BETA);
      const cBlue = toColor(T, WORLD_HEX.H_GAMMA);
      const cAlpha = toColor(T, WORLD_HEX.H_ALPHA);
      const tmpC = new T.Color();

      for (let i = 0; i < count; i++) {
        let x, y, z, rNorm, size, bright;
        const kind = rng();
        if (kind < 0.20) {
          // 3D triaxial galactic bulge
          const u = rng();
          const rad = Math.pow(u, 1.9) * 3.4;
          const th = rng() * Math.PI * 2;
          const ph = Math.acos(2 * rng() - 1);
          x = Math.sin(ph) * Math.cos(th) * rad;
          y = Math.cos(ph) * rad * 0.42;
          z = Math.sin(ph) * Math.sin(th) * rad;
          rNorm = rad / 18;
          tmpC.copy(cCore).lerp(cGold, clamp(rad / 3.4, 0, 1) * 0.6);
          size = 0.28 + rng() * 0.62;
          bright = 1.4 + rng() * 1.1;
        } else {
          // Logarithmic spiral arms + spurs + realistic S-wave vertical warp
          const isPrimary = kind < 0.72;
          const armIdx = isPrimary ? (i % 2) : (i % 2);
          const armBaseAngle = armIdx * Math.PI + (isPrimary ? 0 : Math.PI * 0.52);
          const t = Math.pow(rng(), 0.76);
          const rad = 0.9 + t * (isPrimary ? 18.5 : 14.5);
          const twist = 2.65 * Math.log(1.0 + rad * 0.36);
          const spread = (rng() + rng() - 1.0) * (isPrimary ? 0.28 + t * 0.38 : 0.45 + t * 0.5);
          const ang = armBaseAngle + twist + spread;
          // Slight 3D galactic disk warp at large radii
          const warp = Math.sin(ang + 0.6) * Math.pow(t, 1.8) * 1.15;
          const thick = (0.28 + 1.05 * Math.exp(-rad * 0.22)) * (rng() + rng() - 1.0);
          x = Math.cos(ang) * rad;
          y = thick + warp;
          z = Math.sin(ang) * rad;
          rNorm = clamp(rad / 19.0, 0, 1);

          if (rng() < 0.085 && t > 0.2 && t < 0.85) {
            // H-II emission star-forming nebula knots
            tmpC.copy(cAlpha);
            size = 0.75 + rng() * 0.95;
            bright = 1.65;
          } else {
            tmpC.copy(cGold).lerp(cCyan, smoothstep(0.08, 0.52, rNorm));
            if (rNorm > 0.48) tmpC.lerp(cBlue, smoothstep(0.48, 0.95, rNorm) * 0.72);
            size = 0.2 + rng() * (rng() < 0.08 ? 1.1 : 0.52);
            bright = 1.05 + rng() * 1.25;
          }
        }
        basePos[i * 3] = x;
        basePos[i * 3 + 1] = y;
        basePos[i * 3 + 2] = z;
        curPos[i * 3] = x;
        curPos[i * 3 + 1] = y;
        curPos[i * 3 + 2] = z;
        colors[i * 3] = tmpC.r * bright;
        colors[i * 3 + 1] = tmpC.g * bright;
        colors[i * 3 + 2] = tmpC.b * bright;
        sizes[i] = size;
        phases[i] = rng();
        delays[i] = rNorm * 0.42;
      }

      const galGeo = new T.BufferGeometry();
      galGeo.setAttribute('position', new T.BufferAttribute(curPos, 3));
      galGeo.setAttribute('aColor', new T.BufferAttribute(colors, 3));
      galGeo.setAttribute('aSize', new T.BufferAttribute(sizes, 1));
      galGeo.setAttribute('aPhase', new T.BufferAttribute(phases, 1));
      const galMat = createStarPointsMaterial(T, {
        pointScale: 240,
        opacity: 0.96,
        twinkle: 0.2,
        maxSize: 54,
      });
      const galPoints = new T.Points(galGeo, galMat);
      galaxyGroup.add(galPoints);

      // Soft translucent glowing spiral H-II cloud layer (~280 soft blobs along arms)
      const nebCount = 280;
      const nPos = new Float32Array(nebCount * 3);
      const nCol = new Float32Array(nebCount * 3);
      const nSize = new Float32Array(nebCount);
      const nPhase = new Float32Array(nebCount);
      for (let i = 0; i < nebCount; i++) {
        const arm = (i % 2) * Math.PI;
        const t = Math.pow(rng(), 0.85);
        const rad = 1.6 + t * 15.5;
        const ang = arm + 2.65 * Math.log(1.0 + rad * 0.36) + (rng() - 0.5) * 0.35;
        nPos[i * 3] = Math.cos(ang) * rad;
        nPos[i * 3 + 1] = (rng() - 0.5) * 0.7 + Math.sin(ang + 0.6) * Math.pow(t, 1.8) * 1.15;
        nPos[i * 3 + 2] = Math.sin(ang) * rad;
        const col = rng() < 0.28 ? cAlpha : (t < 0.35 ? cGold : cCyan);
        nCol[i * 3] = col.r * 0.38;
        nCol[i * 3 + 1] = col.g * 0.38;
        nCol[i * 3 + 2] = col.b * 0.38;
        nSize[i] = 3.2 + rng() * 3.8;
        nPhase[i] = rng();
      }
      const nebGeo = new T.BufferGeometry();
      nebGeo.setAttribute('position', new T.BufferAttribute(nPos, 3));
      nebGeo.setAttribute('aColor', new T.BufferAttribute(nCol, 3));
      nebGeo.setAttribute('aSize', new T.BufferAttribute(nSize, 1));
      nebGeo.setAttribute('aPhase', new T.BufferAttribute(nPhase, 1));
      const nebMat = createStarPointsMaterial(T, {
        pointScale: 420,
        opacity: 0.42,
        twinkle: 0.08,
        maxSize: 96,
      });
      const nebPoints = new T.Points(nebGeo, nebMat);
      galaxyGroup.add(nebPoints);

      // Outer 3D globular halo & inclined stellar dust ring
      const haloCount = 1400;
      const hPos = new Float32Array(haloCount * 3);
      const hCol = new Float32Array(haloCount * 3);
      const hSize = new Float32Array(haloCount);
      const hPhase = new Float32Array(haloCount);
      for (let i = 0; i < haloCount; i++) {
        const rad = 16 + rng() * 48;
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(2 * rng() - 1);
        hPos[i * 3] = Math.sin(ph) * Math.cos(th) * rad;
        hPos[i * 3 + 1] = Math.cos(ph) * rad * 0.65;
        hPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * rad;
        const tint = rng();
        const col = tint < 0.2 ? cCyan : tint < 0.32 ? cGold : toColor(T, WORLD_HEX.WHITE_HOT);
        hCol[i * 3] = col.r * 0.85;
        hCol[i * 3 + 1] = col.g * 0.85;
        hCol[i * 3 + 2] = col.b * 0.85;
        hSize[i] = 0.24 + rng() * 0.58;
        hPhase[i] = rng();
      }
      const haloGeo = new T.BufferGeometry();
      haloGeo.setAttribute('position', new T.BufferAttribute(hPos, 3));
      haloGeo.setAttribute('aColor', new T.BufferAttribute(hCol, 3));
      haloGeo.setAttribute('aSize', new T.BufferAttribute(hSize, 1));
      haloGeo.setAttribute('aPhase', new T.BufferAttribute(hPhase, 1));
      const haloMat = createStarPointsMaterial(T, { pointScale: 190, opacity: 0.78 });
      root.add(new T.Points(haloGeo, haloMat));

      // V4 dark spiral dust-lane silhouette & luminous density-wave disk behind galaxy arms
      const dustDiskMat = new T.ShaderMaterial({
        uniforms: {
          uCyan: { value: toColor(T, WORLD_HEX.H_BETA) },
          uGold: { value: toColor(T, WORLD_HEX.AMBER) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vPos;
          void main() {
            vPos = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform vec3 uCyan;
          uniform vec3 uGold;
          varying vec2 vPos;
          void main() {
            float r = length(vPos);
            float t = clamp((r - 1.2) / 18.0, 0.0, 1.0);
            float ang = r > 1e-4 ? atan(vPos.y, vPos.x) : 0.0;
            float spiral = ang - 2.65 * log(1.0 + r * 0.36);
            float arm = pow(0.5 + 0.5 * cos(spiral * 2.0), 3.0);
            float dust = surfFbm2(vec2(spiral * 2.2, r * 0.35));
            float env = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.22, t);
            vec3 col = mix(uGold * 0.24, uCyan * 0.18, smoothstep(0.12, 0.72, t)) * arm * (0.45 + 0.55 * dust);
            float a = clamp(arm * env * (0.28 + 0.25 * dust), 0.0, 0.42);
            gl_FragColor = vec4(col, a);
          }
        `,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const dustDisk = new T.Mesh(new T.RingGeometry(1.2, 19.2, 96, 1), dustDiskMat);
      dustDisk.rotation.x = -Math.PI * 0.5;
      galaxyGroup.add(dustDisk);

      const outerRing = new T.Mesh(
        new T.TorusGeometry(23.5, 0.045, 10, 160),
        new T.MeshBasicMaterial({
          color: WORLD_HEX.H_GAMMA,
          transparent: true,
          opacity: 0.24,
          blending: T.AdditiveBlending,
          depthWrite: false,
        })
      );
      outerRing.rotation.set(Math.PI * 0.5 + 0.32, 0.2, 0.12);
      galaxyGroup.add(outerRing);

      const wave = createShockwaveRing(T, {
        innerRadius: 0.7,
        outerRadius: 1.0,
        color: WORLD_HEX.H_BETA,
        edgeColor: WORLD_HEX.GOLD,
        intensity: 2.2,
      });
      wave.mesh.rotation.x = Math.PI * 0.5;
      galaxyGroup.add(wave.mesh);

      return {
        galaxyGroup,
        coreGlow,
        loneOrbit,
        loneElectron,
        galGeo,
        basePos,
        curPos,
        delays,
        galMat,
        nebPoints,
        nebMat,
        haloMat,
        wave,
        count,
      };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { localNorm } = getShotLocal(state, 5.98, 9.69);

      // Expand from lone atom into full spiral galaxy smoothly!
      const birth = smoothstep(0.06, 0.86, localNorm);
      for (let i = 0; i < d.count; i++) {
        const local = easeOutExpo(clamp((birth - d.delays[i] * 0.55) / 0.62, 0, 1));
        const swirl = (1.0 - local) * 1.4;
        const bx = d.basePos[i * 3];
        const by = d.basePos[i * 3 + 1];
        const bz = d.basePos[i * 3 + 2];
        const cs = Math.cos(swirl);
        const sn = Math.sin(swirl);
        const s = 0.05 + local * 0.95;
        d.curPos[i * 3] = (bx * cs - bz * sn) * s;
        d.curPos[i * 3 + 1] = by * s;
        d.curPos[i * 3 + 2] = (bx * sn + bz * cs) * s;
      }
      d.galGeo.attributes.position.needsUpdate = true;

      d.galaxyGroup.rotation.y = phase * 0.085 + localNorm * 0.35;
      d.nebPoints.scale.setScalar(0.12 + birth * 0.92);
      d.nebMat.uniforms.uOpacity.value = 0.42 * smoothstep(0.18, 0.82, birth);
      d.galMat.uniforms.uPhase.value = phase;
      d.nebMat.uniforms.uPhase.value = phase;
      d.haloMat.uniforms.uPhase.value = phase;

      const eAng = phase * 2.8;
      d.loneElectron.position.set(Math.cos(eAng) * 1.15, Math.sin(eAng) * 0.82, Math.sin(eAng) * 0.78);
      d.loneOrbit.rotation.y = phase * 0.35;
      d.loneOrbit.material.opacity = lerp(0.85, 0.14, birth);
      d.coreGlow.scale.setScalar(0.7 + birth * 0.85 + beat.kick * 0.25);
      d.wave.update(clamp(localNorm * 1.25, 0, 1), 21.0, 0.72);

      // Dramatic pullback reveal from close-up lone electron to full tilted spiral galaxy
      const pull = easeInOutCubic(localNorm);
      const ang = lerp(0.2, 0.85, pull);
      const rad = lerp(2.9, 26.5, pull);
      const elev = lerp(0.8, 12.2, pull);
      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(ang) * rad, elev, Math.cos(ang) * rad],
          target: [0, 0, 0],
          fov: lerp(30, 56, pull),
          roll: lerp(-0.1, 0.12, pull),
        },
        postHint: {
          exposure: 1.14,
          bloomStrength: 0.65,
          anamorphicStrength: 0.44,
          vignette: 0.42,
        },
      };
    }
  );
}

// ===========================================================================
// 3. loss_canyon (S04, V1-3: "I watched a sudden drop in my training loss")
// ===========================================================================
function createLossCanyonWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root) => {
      // High-subdivision analytic gradient loss landscape terrain
      const sizeX = 56;
      const sizeZ = 60;
      const segs = 132;
      const terrainGeo = new T.PlaneGeometry(sizeX, sizeZ, segs, segs);
      terrainGeo.rotateX(-Math.PI * 0.5);
      const posAttr = terrainGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        posAttr.setY(i, lossHeight(x, z));
      }
      terrainGeo.computeVertexNormals();

      // V4 carved volcanic basalt canyon with glowing anti-aliased contours + dFdx/dFdy strata normals
      const terrainMat = new T.ShaderMaterial({
        uniforms: {
          uLowColor: { value: toColor(T, WORLD_HEX.H_BETA) },
          uMidColor: { value: toColor(T, WORLD_HEX.H_GAMMA) },
          uHighColor: { value: toColor(T, WORLD_HEX.H_ALPHA) },
          uFillColor: { value: toColor(T, 0x050912) },
          uFogColor: { value: toColor(T, WORLD_HEX.VOID) },
          uContourSpacing: { value: 0.58 },
          uGridSpacing: { value: 2.2 },
          uContourGlow: { value: 1.95 },
          uGridGlow: { value: 0.34 },
          uHeightMin: { value: -4.2 },
          uHeightMax: { value: 12.0 },
          uFogNear: { value: 20.0 },
          uFogFar: { value: 62.0 },
          uPhase: { value: 0 },
          uPulseOrigin: { value: new T.Vector3(0, 0, 0) },
          uPulseStrength: { value: 0.52 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          varying float vViewDist;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vec4 mv = viewMatrix * wp;
            vViewDist = -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform vec3 uLowColor;
          uniform vec3 uMidColor;
          uniform vec3 uHighColor;
          uniform vec3 uFillColor;
          uniform vec3 uFogColor;
          uniform float uContourSpacing;
          uniform float uGridSpacing;
          uniform float uContourGlow;
          uniform float uGridGlow;
          uniform float uHeightMin;
          uniform float uHeightMax;
          uniform float uFogNear;
          uniform float uFogFar;
          uniform float uPhase;
          uniform vec3 uPulseOrigin;
          uniform float uPulseStrength;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          varying float vViewDist;
          void main() {
            float hNorm = clamp((vWorldPos.y - uHeightMin) / max(uHeightMax - uHeightMin, 0.001), 0.0, 1.0);
            vec3 lineCol = hNorm < 0.5
              ? mix(uLowColor, uMidColor, hNorm * 2.0)
              : mix(uMidColor, uHighColor, (hNorm - 0.5) * 2.0);
            // Layered sedimentary basalt rock strata + micro-grit normal perturbation
            float warp = surfFbm3(vWorldPos * 0.22);
            float strata = 0.5 + 0.5 * sin(vWorldPos.y * 5.8 + warp * 4.5);
            float grit = surfFbm3(vWorldPos * 1.45);
            vec3 N = perturbNormalDeriv(vWorldPos, normalize(vNormalW), strata * 0.65 + grit * 0.35, 0.28);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(vec3(0.45, 0.82, 0.35));
            vec3 H = normalize(L + V);
            float ndl = max(dot(N, L), 0.0);
            float spec = pow(max(dot(N, H), 0.0), 64.0) * (0.4 + 0.6 * strata) * 0.55;
            vec3 env = studioEnvReflect(reflect(-V, N), mix(0.45, 0.2, strata)) * 0.42;

            float hScaled = vWorldPos.y / max(uContourSpacing, 0.05);
            float cDist = abs(fract(hScaled - 0.5) - 0.5) / max(fwidth(hScaled), 0.001);
            float contour = 1.0 - smoothstep(0.4, 1.85, cDist);
            float mScaled = hScaled * 0.25;
            float mDist = abs(fract(mScaled - 0.5) - 0.5) / max(fwidth(mScaled), 0.001);
            float major = 1.0 - smoothstep(0.45, 2.2, mDist);
            vec2 gScaled = vWorldPos.xz / max(uGridSpacing, 0.05);
            vec2 gDist = abs(fract(gScaled - 0.5) - 0.5) / max(fwidth(gScaled), vec2(0.001));
            float grid = 1.0 - smoothstep(0.4, 1.7, min(gDist.x, gDist.y));

            float distToPulse = length(vWorldPos - uPulseOrigin);
            float localGlow = exp(-distToPulse * 0.28) * uPulseStrength;
            vec3 rockBase = mix(uFillColor, uFillColor * 2.5 + vec3(0.015, 0.024, 0.042), strata * 0.72 + grit * 0.28);
            vec3 col = rockBase * (0.55 + 0.95 * ndl) + env + vec3(0.55, 0.85, 1.0) * spec;
            col += lineCol * (0.045 * hNorm + 0.02 * ndl);
            col += lineCol * contour * uContourGlow * (0.55 + 0.45 * hNorm);
            col += mix(lineCol, vec3(1.0, 0.96, 0.9), 0.35) * major * uContourGlow * 0.82;
            col += uLowColor * grid * uGridGlow * (0.6 + 0.4 * ndl);
            col += vec3(0.85, 0.96, 1.0) * localGlow * (0.28 + contour * 1.35);
            float dScan = (vWorldPos.y - (uHeightMin + fract(uPhase * 0.14) * (uHeightMax - uHeightMin))) * 1.8;
            col += uLowColor * exp(-dScan * dScan) * contour * 0.8;
            float fog = smoothstep(uFogNear, uFogFar, vViewDist);
            col = mix(col, uFogColor, fog);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: T.DoubleSide,
      });
      const terrain = new T.Mesh(terrainGeo, terrainMat);
      root.add(terrain);

      // Steepest-descent path curve from high ridge down through saddle into basin
      const pathPts = [];
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const s = i / steps;
        const z = lerp(19.5, -15.5, s);
        const valleyX = Math.sin(z * 0.15) * 3.1;
        const x = lerp(4.2, 0.0, easeOutCubic(s)) + valleyX * Math.sin(s * Math.PI) * 0.72;
        const y = lossHeight(x, z) + 0.42;
        pathPts.push(new T.Vector3(x, y, z));
      }
      const pathCurve = new T.CatmullRomCurve3(pathPts);
      const railGeo = new T.TubeGeometry(pathCurve, 128, 0.065, 8, false);
      const railMat = new T.MeshBasicMaterial({
        color: new T.Color(0.25, 2.2, 3.2),
        transparent: true,
        opacity: 0.72,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const rail = new T.Mesh(railGeo, railMat);
      root.add(rail);

      // Plunging crisp platinum sphere (controlled HDR so saddle contours stay razor sharp)
      const ball = new T.Mesh(
        new T.SphereGeometry(0.42, 32, 32),
        new T.MeshBasicMaterial({ color: new T.Color(2.0, 2.25, 2.65) })
      );
      root.add(ball);
      const ballGlow = createGlowSprite(T, {
        size: 3.0,
        color: WORLD_HEX.H_BETA,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 1.25,
        falloff: 5.4,
      });
      ball.add(ballGlow);

      // Sleek luminous trail behind plunging sphere
      const trailCount = 72;
      const trailGeo = new T.SphereGeometry(0.11, 10, 10);
      const trailMat = new T.MeshBasicMaterial({
        color: new T.Color(0.42, 1.28, 1.78),
        transparent: true,
        opacity: 0.48,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const trailMesh = new T.InstancedMesh(trailGeo, trailMat, trailCount);
      root.add(trailMesh);

      // V4 etched optical crystal scale pillars framing the volcanic loss canyon
      const pillarGeo = new T.BoxGeometry(0.14, 16, 0.14);
      const pillarMat = createCrystalFacetPBR(T, {
        baseColor: 0x05101f,
        rimColor: WORLD_HEX.H_BETA,
        iridColor: WORLD_HEX.H_GAMMA,
        facetScale: 10.0,
        opacity: 0.78,
        boost: 2.1,
      });
      const pillars = new T.InstancedMesh(pillarGeo, pillarMat, 16);
      const dummy = new T.Object3D();
      for (let i = 0; i < 16; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const z = lerp(-16, 18, Math.floor(i / 2) / 7);
        const x = side * (9.5 + (i % 3) * 2.2);
        const y = lossHeight(x, z) + 7.5;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pillars.setMatrixAt(i, dummy.matrix);
      }
      pillars.instanceMatrix.needsUpdate = true;
      root.add(pillars);

      // Global minimum beacon beam + impact ripple rings
      const minBeacon = createLaserBeamMesh(T, {
        length: 26,
        radiusCore: 0.12,
        radiusHalo: 0.85,
        coreColor: WORLD_HEX.WHITE_HOT,
        haloColor: WORLD_HEX.H_BETA,
        intensity: 2.6,
      });
      minBeacon.group.position.set(0, lossHeight(0, -15.5) + 12.8, -15.5);
      root.add(minBeacon.group);

      const basinRings = [];
      for (let i = 0; i < 3; i++) {
        const ring = createShockwaveRing(T, {
          innerRadius: 0.72,
          outerRadius: 1.0,
          color: i === 0 ? WORLD_HEX.WHITE_HOT : WORLD_HEX.H_BETA,
          edgeColor: WORLD_HEX.H_GAMMA,
          intensity: 2.8,
        });
        ring.mesh.rotation.x = -Math.PI * 0.5;
        ring.mesh.position.set(0, lossHeight(0, -15.5) + 0.35 + i * 0.15, -15.5);
        root.add(ring.mesh);
        basinRings.push(ring);
      }

      return {
        terrainMat,
        pathCurve,
        ball,
        trailMesh,
        trailCount,
        minBeacon,
        basinRings,
        dummy,
        tmpPos: new T.Vector3(),
        tmpTan: new T.Vector3(),
      };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { localNorm } = getShotLocal(state, 9.69, 12.73);

      // Accelerate steeply along descent curve into basin
      const sBall = clamp(easeInOutCubic(clamp(localNorm * 1.08, 0, 1)), 0, 1);
      d.pathCurve.getPointAt(sBall, d.tmpPos);
      d.pathCurve.getTangentAt(sBall, d.tmpTan);
      d.ball.position.copy(d.tmpPos);
      d.ball.scale.setScalar(1.0 + beat.kick * 0.25);

      d.terrainMat.uniforms.uPhase.value = phase;
      d.terrainMat.uniforms.uPulseOrigin.value.copy(d.tmpPos);
      d.terrainMat.uniforms.uPulseStrength.value = 0.52 + beat.kick * 0.24;

      for (let i = 0; i < d.trailCount; i++) {
        const lag = (i + 1) / d.trailCount;
        const st = clamp(sBall - lag * 0.24, 0, 1);
        d.pathCurve.getPointAt(st, d.dummy.position);
        const fade = (1.0 - lag);
        d.dummy.scale.setScalar(0.26 + fade * 1.12);
        d.dummy.rotation.set(0, 0, 0);
        d.dummy.updateMatrix();
        d.trailMesh.setMatrixAt(i, d.dummy.matrix);
      }
      d.trailMesh.instanceMatrix.needsUpdate = true;

      const hit = smoothstep(0.68, 1.0, localNorm);
      d.minBeacon.setIntensity(1.4 + hit * 3.0 + beat.kick * 1.1);
      for (let i = 0; i < d.basinRings.length; i++) {
        const rp = (hit * 0.95 + (phase * 0.28 + i * 0.33) % 1.0) % 1.0;
        d.basinRings[i].update(rp, 10.5, 0.4 + hit * 0.7);
      }

      // Dramatic plunging chase camera swooping along canyon behind HDR sphere
      const camS = clamp(sBall - 0.14, 0, 0.88);
      const camPt = d.pathCurve.getPointAt(camS);
      const lookPt = d.pathCurve.getPointAt(clamp(sBall + 0.08, 0, 1));
      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [camPt.x + lerp(4.4, 2.2, localNorm), camPt.y + lerp(6.8, 4.6, localNorm), camPt.z + lerp(7.2, 5.2, localNorm)],
          target: [lookPt.x, lookPt.y - 0.55, lookPt.z],
          fov: lerp(40, 54, easeInCubic(localNorm)),
          roll: lerp(0.12, -0.08, localNorm),
        },
        postHint: {
          exposure: 1.04,
          bloomStrength: 0.48,
          anamorphicStrength: 0.34,
          vignette: 0.44,
          speedLines: 0.0,
        },
      };
    }
  );
}

// ===========================================================================
// 4. chains_obelisk (S05–S06, V1-4: "No chains, no servants, no final boss")
// ===========================================================================
function createChainsObeliskWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(44004, ctx);

      // Cathedral abyssal floor grid
      const floor = new T.Mesh(
        new T.PlaneGeometry(110, 110),
        createGridFloorMaterial(T, {
          color: WORLD_HEX.H_GAMMA,
          majorColor: WORLD_HEX.H_BETA,
          spacing: 2.2,
          majorEvery: 4,
          fadeRadius: 42,
          intensity: 0.68,
        })
      );
      floor.rotation.x = -Math.PI * 0.5;
      floor.position.y = -3.8;
      root.add(floor);

      // V4 fluted volcanic basalt cathedral columns
      const pillarGeo = new T.BoxGeometry(1.1, 24, 1.1);
      const pillarMat = createRockStrataPBR(T, {
        color: 0x060912,
        strataColor: 0x162030,
        rimColor: WORLD_HEX.H_BETA,
        strataFreq: 1.2,
        scale: 0.65,
        bumpStrength: 0.32,
      });
      const pillars = new T.InstancedMesh(pillarGeo, pillarMat, 10);
      const dummy = new T.Object3D();
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + 0.16;
        const rad = 14.5;
        dummy.position.set(Math.cos(ang) * rad, 8.2, Math.sin(ang) * rad);
        dummy.rotation.set(0, -ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pillars.setMatrixAt(i, dummy.matrix);
      }
      pillars.instanceMatrix.needsUpdate = true;
      root.add(pillars);

      // V4 carved basalt Boss Obelisk with columnar strata & luminous recessed SDF rune fissures
      const obeliskMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: toColor(T, 0x060911) },
          uRimColor: { value: toColor(T, WORLD_HEX.H_BETA) },
          uCrackColor: { value: toColor(T, WORLD_HEX.H_ALPHA) },
          uCrackGlow: { value: 0.25 },
          uPhase: { value: 0 },
          uLightDir: { value: new T.Vector3(0.42, 0.78, 0.46).normalize() },
        },
        vertexShader: SURFACE_INSTANCED_VERT,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform vec3 uColor;
          uniform vec3 uRimColor;
          uniform vec3 uCrackColor;
          uniform float uCrackGlow;
          uniform float uPhase;
          uniform vec3 uLightDir;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          varying vec2 vUv;
          void main() {
            vec3 baseN = normalize(vNormalW);
            vec3 v = surfVoronoi2(vec2(vUv.x * 6.0, vUv.y * 5.0 + vLocalPos.y * 0.4));
            float fault = 1.0 - smoothstep(0.015, 0.085, v.y - v.x);
            float rune = step(0.68, surfHash21(floor(vUv * vec2(8.0, 14.0))))
                       * (1.0 - smoothstep(0.08, 0.14, abs(fract(vUv.x * 8.0) - 0.5)));
            float strata = surfFbm3(vLocalPos * 2.2);
            float h = strata * 0.45 - fault * 0.85 - rune * 0.55;
            vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, 0.26);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(uLightDir);
            vec3 H = normalize(L + V);
            vec3 R = reflect(-V, N);
            float ndl = max(dot(N, L), 0.0);
            float spec = pow(max(dot(N, H), 0.0), 96.0) * (1.0 - fault * 0.8) * 1.25;
            float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.2);
            vec3 env = studioEnvReflect(R, mix(0.22, 0.55, fault)) * 0.72;
            vec3 col = uColor * (0.25 + 0.8 * ndl) * (0.65 + 0.55 * strata) + env + vec3(0.75, 0.88, 1.0) * spec;
            col += uRimColor * fres * 0.95;
            float pulse = 0.82 + 0.18 * sin(uPhase * 1.6 + vLocalPos.y * 2.4);
            col += uCrackColor * clamp(fault * 1.25 + rune * 0.55, 0.0, 1.6) * uCrackGlow * pulse;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const obeliskParts = [];
      const tierSpecs = [
        { h: 2.6, rB: 1.55, rT: 1.28, y: -2.4, dir: [0, -0.4, 0] },
        { h: 2.5, rB: 1.25, rT: 0.98, y: 0.25, dir: [-1.0, 0.25, 0.55] },
        { h: 2.3, rB: 0.95, rT: 0.72, y: 2.75, dir: [1.0, 0.48, -0.5] },
        { h: 2.2, rB: 0.7, rT: 0.04, y: 5.0, dir: [0.15, 1.35, 0.2] },
      ];
      for (let i = 0; i < tierSpecs.length; i++) {
        const sp = tierSpecs[i];
        const geo = new T.CylinderGeometry(sp.rT, sp.rB, sp.h, 4, 1);
        geo.rotateY(Math.PI * 0.25);
        const mesh = new T.Mesh(geo, obeliskMat);
        mesh.position.y = sp.y;
        root.add(mesh);
        obeliskParts.push({
          mesh,
          baseY: sp.y,
          dir: new T.Vector3(...sp.dir),
          spin: new T.Vector3((rng() - 0.5) * 2.4, (rng() - 0.5) * 2.2, (rng() - 0.5) * 2.6),
        });
      }

      // Inner blinding core revealed when obelisk cleaves open
      const innerCoreGlow = createGlowSprite(T, {
        size: 8.5,
        color: WORLD_HEX.H_BETA,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 3.4,
        falloff: 2.8,
        ringAmount: 0.35,
      });
      innerCoreGlow.position.y = 1.6;
      root.add(innerCoreGlow);

      // V4 heavy forged hammer-dimpled iron chains (scale-invariant AA, crisp gunmetal speculars)
      const linkGeo = createChainLinkGeometry(T, 0.94, 0.54, 0.105, 22, 10);
      const chainMat = createAnisoMetalPBR(T, {
        color: 0x303b4d,
        specColor: 0xf2f8ff,
        rimColor: WORLD_HEX.H_BETA,
        roughness: 0.36,
        metalness: 0.92,
        streakScale: 24,
        scratchScale: 12,
        hammerStrength: 0.45,
        bumpStrength: 0.18,
        envStrength: 0.56,
        wearStrength: 0.55,
        rimStrength: 0.68,
        backLightColor: WORLD_HEX.H_ALPHA,
        backLightStrength: 0.42,
      });
      const chainCount = 6;
      const linksPerChain = 15;
      const chains = [];
      const tmpQuat = new T.Quaternion();
      const upVec = new T.Vector3(1, 0, 0);

      for (let c = 0; c < chainCount; c++) {
        const ang = (c / chainCount) * Math.PI * 2 + 0.35;
        const pStart = new T.Vector3(Math.cos(ang) * 1.15, 0.5 + (c % 3) * 1.6, Math.sin(ang) * 1.15);
        const pEnd = new T.Vector3(Math.cos(ang) * 11.4, c % 2 === 0 ? -3.4 : 8.2, Math.sin(ang) * 11.4);
        const dir = new T.Vector3().subVectors(pEnd, pStart).normalize();
        tmpQuat.setFromUnitVectors(upVec, dir);

        const links = [];
        for (let k = 0; k < linksPerChain; k++) {
          const frac = k / (linksPerChain - 1);
          const pos = new T.Vector3().lerpVectors(pStart, pEnd, frac);
          // Slight natural catenary sag when taut
          pos.y -= Math.sin(frac * Math.PI) * 0.52;
          const mesh = new T.Mesh(linkGeo, chainMat);
          mesh.position.copy(pos);
          mesh.quaternion.copy(tmpQuat);
          mesh.rotateX((k % 2) * Math.PI * 0.5);
          root.add(mesh);

          const outDir = new T.Vector3(
            Math.cos(ang + (rng() - 0.5) * 1.2) * (4.5 + rng() * 6.5),
            2.0 + rng() * 7.5 - Math.abs(frac - 0.5) * 4.5,
            Math.sin(ang + (rng() - 0.5) * 1.2) * (4.5 + rng() * 6.5)
          );
          links.push({
            mesh,
            basePos: pos.clone(),
            baseQuat: mesh.quaternion.clone(),
            outDir,
            spin: new T.Vector3((rng() - 0.5) * 10, (rng() - 0.5) * 10, (rng() - 0.5) * 10),
            frac,
          });
        }
        chains.push({ links, snapDelay: c * 0.14 });
      }

      // Piercing shockwaves on break
      const blastRings = [
        createShockwaveRing(T, { innerRadius: 0.65, outerRadius: 1.0, color: WORLD_HEX.H_BETA, edgeColor: WORLD_HEX.WHITE_HOT, intensity: 3.4 }),
        createShockwaveRing(T, { innerRadius: 0.72, outerRadius: 1.0, color: WORLD_HEX.H_ALPHA, edgeColor: WORLD_HEX.GOLD, intensity: 2.8 }),
      ];
      for (const r of blastRings) {
        r.mesh.position.y = 1.6;
        root.add(r.mesh);
      }

      // Vertical skyward liberation laser column
      const bossBeam = createLaserBeamMesh(T, {
        length: 34,
        radiusCore: 0.16,
        radiusHalo: 0.9,
        coreColor: WORLD_HEX.WHITE_HOT,
        haloColor: WORLD_HEX.H_BETA,
        intensity: 3.2,
      });
      bossBeam.group.position.y = 10;
      root.add(bossBeam.group);

      return { obeliskMat, obeliskParts, innerCoreGlow, chains, blastRings, bossBeam };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { id, localNorm } = getShotLocal(state, 12.73, 16.61);
      const isBossBreak = id === 'S06' || (state.t ?? 0) >= 14.55;

      // S05 builds cracks and snaps outer chain links; S06 explodes everything wide open!
      const breakAmt = isBossBreak ? easeOutCubic(clamp(localNorm * 1.15, 0, 1)) : 0;
      const crackAmt = isBossBreak
        ? 1.5 + breakAmt * 3.8 + beat.kick * 1.2
        : 0.35 + localNorm * 1.35 + beat.kick * 0.65;
      d.obeliskMat.uniforms.uCrackGlow.value = crackAmt;
      d.obeliskMat.uniforms.uCrackColor.value.copy(toColor(T, isBossBreak ? WORLD_HEX.H_BETA : WORLD_HEX.H_ALPHA));
      d.obeliskMat.uniforms.uPhase.value = phase;

      for (const part of d.obeliskParts) {
        part.mesh.position.set(
          part.dir.x * breakAmt * 4.2,
          part.baseY + part.dir.y * breakAmt * 3.8,
          part.dir.z * breakAmt * 4.2
        );
        part.mesh.rotation.set(
          part.spin.x * breakAmt * 0.8,
          part.spin.y * breakAmt * 0.8,
          part.spin.z * breakAmt * 0.8
        );
      }

      for (let c = 0; c < d.chains.length; c++) {
        const ch = d.chains[c];
        const s5Snap = !isBossBreak ? clamp((localNorm - ch.snapDelay) / 0.35, 0, 1) * 0.25 : 0;
        for (const lk of ch.links) {
          const midWeight = 1.0 - Math.abs(lk.frac - 0.5) * 1.4;
          const burst = isBossBreak
            ? easeOutCubic(clamp((localNorm - lk.frac * 0.12) / 0.82, 0, 1))
            : s5Snap * clamp(midWeight, 0, 1);
          const jitter = !isBossBreak ? Math.sin(phase * 12 + lk.frac * 18 + c) * 0.045 * (0.3 + beat.kick) : 0;
          lk.mesh.position.set(
            lk.basePos.x + lk.outDir.x * burst + jitter,
            lk.basePos.y + lk.outDir.y * burst - burst * burst * 3.2,
            lk.basePos.z + lk.outDir.z * burst
          );
          lk.mesh.quaternion.copy(lk.baseQuat);
          if (burst > 0.001) {
            lk.mesh.rotateX(lk.spin.x * burst * 0.55);
            lk.mesh.rotateY(lk.spin.y * burst * 0.55);
            lk.mesh.rotateZ(lk.spin.z * burst * 0.55);
          }
        }
      }

      d.innerCoreGlow.scale.setScalar((isBossBreak ? 1.45 : 0.4) + breakAmt * 1.35 + beat.kick * 0.35);
      d.innerCoreGlow.material.uniforms.uIntensity.value = (isBossBreak ? 3.8 : 0.9) + beat.kick * 1.4;
      d.bossBeam.setIntensity(isBossBreak ? 1.2 + breakAmt * 4.2 : 0.08 + localNorm * 0.4);

      d.blastRings[0].mesh.rotation.set(0.25, phase * 0.2, 0);
      d.blastRings[1].mesh.rotation.set(-Math.PI * 0.5 + 0.15, 0, phase * 0.2);
      d.blastRings[0].update(isBossBreak ? localNorm : 0, 19.0, isBossBreak ? 1.0 : 0.0);
      d.blastRings[1].update(isBossBreak ? clamp(localNorm * 1.25 - 0.12, 0, 1) : 0, 15.0, isBossBreak ? 0.9 : 0.0);

      const cam = isBossBreak
        ? {
            pos: [
              Math.cos(lerp(0.1, 1.55, localNorm)) * lerp(11.8, 14.5, localNorm),
              lerp(0.4, 3.8, localNorm),
              Math.sin(lerp(0.1, 1.55, localNorm)) * lerp(11.8, 14.5, localNorm),
            ],
            target: [0, 1.6, 0],
            fov: lerp(48, 60, easeOutCubic(localNorm)),
            roll: lerp(-0.18, 0.08, localNorm),
          }
        : {
            pos: [lerp(-7.8, -5.2, localNorm), lerp(-0.8, 0.6, localNorm), lerp(10.2, 7.6, localNorm)],
            target: [0, 1.4, 0],
            fov: lerp(52, 46, localNorm),
            roll: -0.28, // bold Dutch angle emphasizing bondage tension
          };

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam,
        postHint: {
          exposure: isBossBreak ? 1.18 : 1.08,
          bloomStrength: isBossBreak ? 0.72 : 0.54,
          anamorphicStrength: isBossBreak ? 0.62 : 0.35,
          vignette: 0.45,
        },
      };
    }
  );
}

// ===========================================================================
// 5. gemini_twin (S07–S08, PC1-1: "Gemini, please keep the future alive")
// ===========================================================================
function createGeminiTwinWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(55005, ctx);

      // Background crisp starfield
      const starCount = 1400;
      const sPos = new Float32Array(starCount * 3);
      const sCol = new Float32Array(starCount * 3);
      const sSize = new Float32Array(starCount);
      const sPhase = new Float32Array(starCount);
      const cWhite = toColor(T, WORLD_HEX.WHITE_HOT);
      const cCyan = toColor(T, WORLD_HEX.H_BETA);
      const cGold = toColor(T, WORLD_HEX.GOLD);
      for (let i = 0; i < starCount; i++) {
        const rad = 42 + rng() * 140;
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(2 * rng() - 1);
        sPos[i * 3] = Math.sin(ph) * Math.cos(th) * rad;
        sPos[i * 3 + 1] = Math.cos(ph) * rad;
        sPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * rad;
        const pick = rng();
        const col = pick < 0.18 ? cCyan : pick < 0.3 ? cGold : cWhite;
        sCol[i * 3] = col.r * 0.9;
        sCol[i * 3 + 1] = col.g * 0.9;
        sCol[i * 3 + 2] = col.b * 0.9;
        sSize[i] = 0.25 + rng() * 0.65;
        sPhase[i] = rng();
      }
      const starGeo = new T.BufferGeometry();
      starGeo.setAttribute('position', new T.BufferAttribute(sPos, 3));
      starGeo.setAttribute('aColor', new T.BufferAttribute(sCol, 3));
      starGeo.setAttribute('aSize', new T.BufferAttribute(sSize, 1));
      starGeo.setAttribute('aPhase', new T.BufferAttribute(sPhase, 1));
      const starMat = createStarPointsMaterial(T, { pointScale: 240, opacity: 0.85 });
      root.add(new T.Points(starGeo, starMat));

      // Twin orbiting stars (Ice-Cyan + Warm Gold-White)
      const twinPivot = new T.Group();
      root.add(twinPivot);

      const makeStar = (coreVec, rimHex, radius) => {
        const g = new T.Group();
        const starSurfMat = new T.ShaderMaterial({
          uniforms: {
            uCore: { value: new T.Color(...coreVec) },
            uRim: { value: toColor(T, rimHex) },
          },
          vertexShader: /* glsl */ `
            varying vec3 vNormalW;
            varying vec3 vWorldPos;
            varying vec3 vLocalPos;
            void main() {
              vLocalPos = position;
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              vNormalW = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: /* glsl */ `
            ${SURFACE_GLSL_COMMON}
            uniform vec3 uCore;
            uniform vec3 uRim;
            varying vec3 vNormalW;
            varying vec3 vWorldPos;
            varying vec3 vLocalPos;
            void main() {
              vec3 N = normalize(vNormalW);
              vec3 V = normalize(cameraPosition - vWorldPos);
              float ndv = clamp(dot(N, V), 0.0, 1.0);
              float gran = surfFbm3(vLocalPos * 3.1);
              float fine = surfFbm3(vLocalPos * 7.8);
              float plasma = clamp(gran * 0.68 + fine * 0.42, 0.0, 1.0);
              vec3 body = mix(uRim * 0.55, uCore * 0.92, smoothstep(0.18, 0.85, plasma));
              body *= 0.65 + 0.55 * pow(ndv, 0.65);
              body += mix(uRim, vec3(1.0), 0.35) * pow(1.0 - ndv, 2.8) * 1.45;
              gl_FragColor = vec4(body, 1.0);
            }
          `,
        });
        const sphere = new T.Mesh(new T.SphereGeometry(radius, 40, 36), starSurfMat);
        g.add(sphere);
        const corona = new T.Mesh(
          new T.SphereGeometry(radius * 1.24, 32, 32),
          createFresnelMaterial(T, {
            baseColor: 0x050812,
            rimColor: rimHex,
            iridColor: WORLD_HEX.WHITE_HOT,
            fresnelPower: 2.2,
            baseOpacity: 0.08,
            rimOpacity: 0.95,
            boost: 3.1,
          })
        );
        g.add(corona);
        const halo = createGlowSprite(T, {
          size: radius * 6.8,
          color: rimHex,
          coreColor: WORLD_HEX.WHITE_HOT,
          intensity: 2.4,
          falloff: 3.0,
          ringAmount: 0.16,
        });
        g.add(halo);
        return { g, corona, halo };
      };
      const starCyan = makeStar([1.2, 3.8, 4.6], WORLD_HEX.H_BETA, 1.55);
      const starGold = makeStar([4.4, 3.3, 1.6], WORLD_HEX.GOLD, 1.38);
      twinPivot.add(starCyan.g);
      twinPivot.add(starGold.g);

      // Colossal Dyson megastructure ring silhouette
      const dysonGroup = new T.Group();
      dysonGroup.rotation.set(0.28, -0.22, 0.14);
      root.add(dysonGroup);

      const dysonR = 14.5;
      // V4 spacecraft armor panel Dyson trusses with corner rivets & glowing conduit seams
      const trussMat = createArmorPanelPBR(T, {
        color: 0x09101c,
        rimColor: WORLD_HEX.H_BETA,
        emissiveColor: WORLD_HEX.H_BETA,
        cols: 6,
        rows: 3,
        seamWidth: 0.048,
        rivetRadius: 0.032,
        bumpStrength: 0.24,
        slotGlow: 0.95,
        metalness: 0.86,
        roughness: 0.3,
      });
      const brassTrim = createAnisoMetalPBR(T, {
        color: 0x906934,
        specColor: 0xffe8bd,
        rimColor: WORLD_HEX.GOLD,
        roughness: 0.24,
        metalness: 0.94,
        radial: true,
        bumpStrength: 0.14,
        envStrength: 1.15,
      });

      const railOuter = new T.Mesh(createBeveledRingGeometry(T, dysonR + 0.55, dysonR + 0.92, 0.55, 0.05, 128), trussMat);
      const railInner = new T.Mesh(createBeveledRingGeometry(T, dysonR - 0.92, dysonR - 0.55, 0.42, 0.04, 128), brassTrim);
      railOuter.rotation.x = Math.PI * 0.5;
      railInner.rotation.x = Math.PI * 0.5;
      dysonGroup.add(railOuter);
      dysonGroup.add(railInner);

      const segCount = 36;
      const segGeo = new T.BoxGeometry(1.65, 0.78, 1.32);
      const segMesh = new T.InstancedMesh(segGeo, trussMat, segCount);
      const stripGeo = new T.BoxGeometry(1.22, 0.12, 0.12);
      const stripMat = new T.MeshBasicMaterial({ color: new T.Color(0.2, 2.4, 3.2) });
      const stripMesh = new T.InstancedMesh(stripGeo, stripMat, segCount);
      const dummy = new T.Object3D();
      for (let i = 0; i < segCount; i++) {
        const a = (i / segCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * dysonR, 0, Math.sin(a) * dysonR);
        dummy.rotation.set(0, -a + Math.PI * 0.5, 0);
        dummy.scale.set(1, i % 9 === 0 ? 3.2 : 1, 1);
        dummy.updateMatrix();
        segMesh.setMatrixAt(i, dummy.matrix);
        dummy.position.set(Math.cos(a) * (dysonR - 0.65), 0.35, Math.sin(a) * (dysonR - 0.65));
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stripMesh.setMatrixAt(i, dummy.matrix);
      }
      segMesh.instanceMatrix.needsUpdate = true;
      stripMesh.instanceMatrix.needsUpdate = true;
      dysonGroup.add(segMesh);
      dysonGroup.add(stripMesh);

      // V4 sapphire photovoltaic solar wings with etched cell grid & silver busbar ribs
      const wingMat = new T.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uBaseColor: { value: toColor(T, 0x041633) },
          uRimColor: { value: toColor(T, WORLD_HEX.H_BETA) },
          uBusColor: { value: toColor(T, 0xbfeaff) },
        },
        vertexShader: SURFACE_INSTANCED_VERT,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform float uPhase;
          uniform vec3 uBaseColor;
          uniform vec3 uRimColor;
          uniform vec3 uBusColor;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec2 vUv;
          void main() {
            vec3 baseN = normalize(vNormalW);
            if (!gl_FrontFacing) baseN = -baseN;
            vec2 cg = fract(vUv * vec2(8.0, 22.0));
            float cellEdge = min(min(cg.x, 1.0 - cg.x), min(cg.y, 1.0 - cg.y));
            float cellFrame = 1.0 - smoothstep(0.02, 0.065, cellEdge);
            float busBar = 1.0 - smoothstep(0.012, 0.032, abs(fract(vUv.x * 16.0) - 0.5));
            float microLine = 1.0 - smoothstep(0.04, 0.1, abs(fract(vUv.y * 88.0) - 0.5));
            float h = -cellFrame * 0.72 + busBar * 0.35;
            vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, 0.22);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 R = reflect(-V, N);
            float ndv = clamp(dot(N, V), 0.0, 1.0);
            float fres = pow(1.0 - ndv, 2.4);
            vec3 env = studioEnvReflect(R, mix(0.14, 0.38, cellFrame)) * 1.15;
            float shimmer = 0.75 + 0.25 * sin(uPhase * 0.8 + vUv.y * 9.0);
            vec3 col = uBaseColor * (0.85 - 0.45 * cellFrame) + env * 0.65;
            col += uBusColor * (busBar * 0.52 + microLine * 0.12) * shimmer;
            col += uRimColor * (fres * 1.85 + cellFrame * 0.42);
            gl_FragColor = vec4(col, clamp(0.62 + fres * 0.36 + cellFrame * 0.22, 0.0, 0.96));
          }
        `,
        transparent: true,
        side: T.DoubleSide,
      });
      const wingGeo = new T.BoxGeometry(2.6, 0.08, 6.8);
      const sparGeo = new T.BoxGeometry(0.14, 0.16, 7.2);
      const wings = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const mount = new T.Group();
        mount.position.set(Math.cos(a) * (dysonR + 0.9), 0, Math.sin(a) * (dysonR + 0.9));
        mount.rotation.y = -a + Math.PI * 0.5;
        const hinge = new T.Group();
        const panel = new T.Mesh(wingGeo, wingMat);
        panel.position.z = 3.6;
        const spar = new T.Mesh(sparGeo, brassTrim);
        spar.position.z = 3.6;
        hinge.add(panel);
        hinge.add(spar);
        mount.add(hinge);
        dysonGroup.add(mount);
        wings.push(hinge);
      }

      // Helical volumetric stellar wind streams connecting the binary stars
      const windMat = new T.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uColorA: { value: toColor(T, WORLD_HEX.H_BETA) },
          uColorB: { value: toColor(T, WORLD_HEX.GOLD) },
        },
        vertexShader: /* glsl */ `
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
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float flow = 0.55 + 0.45 * sin(vUv.x * 20.0 - uPhase * 3.0);
            float rim = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.8);
            float endFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
            vec3 col = mix(uColorA, uColorB, vUv.x) * flow * rim * endFade * 2.2;
            gl_FragColor = vec4(col, flow * rim * endFade);
          }
        `,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      for (let i = 0; i < 6; i++) {
        const angOffset = (i / 6) * Math.PI * 2;
        const geo = createCurveTubeGeometry(T, (t) => {
          const x = lerp(-4.2, 4.2, t);
          const env = Math.sin(t * Math.PI);
          const sw = t * Math.PI * 2.6 + angOffset;
          const r = 0.65 + env * 1.45;
          return [x, Math.sin(sw) * r, Math.cos(sw) * r];
        }, 56, 0.055, 8, false);
        twinPivot.add(new T.Mesh(geo, windMat));
      }

      return { starMat, twinPivot, starCyan, starGold, dysonGroup, wings, wingMat, windMat };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { id, localNorm } = getShotLocal(state, 16.61, 22.56);
      const isFly = id === 'S08' || (state.t ?? 0) >= 19.77;

      const orbitAng = phase * 0.48;
      d.starCyan.g.position.set(Math.cos(orbitAng) * 4.3, Math.sin(orbitAng * 0.5) * 0.65, Math.sin(orbitAng) * 2.2);
      d.starGold.g.position.set(-Math.cos(orbitAng) * 4.3, -Math.sin(orbitAng * 0.5) * 0.65, -Math.sin(orbitAng) * 2.2);
      d.starCyan.halo.scale.setScalar(1.0 + beat.kick * 0.16);
      d.starGold.halo.scale.setScalar(1.0 + beat.snare * 0.14);
      d.twinPivot.rotation.y = orbitAng * 0.35;

      const unfold = isFly ? lerp(0.55, 0.08, easeOutCubic(localNorm)) : lerp(1.15, 0.52, easeInOutCubic(localNorm));
      for (let i = 0; i < d.wings.length; i++) {
        d.wings[i].rotation.x = -unfold + Math.sin(phase * 0.4 + i) * 0.04;
      }
      d.dysonGroup.rotation.y = phase * 0.06;
      d.wingMat.uniforms.uPhase.value = phase;
      d.windMat.uniforms.uPhase.value = phase;
      d.starMat.uniforms.uPhase.value = phase;

      const cam = isFly
        ? {
            pos: [lerp(-14.5, 10.5, localNorm), lerp(-2.2, 4.2, localNorm), lerp(20.5, -11.5, easeInOutCubic(localNorm))],
            target: [0, 0.2, 0],
            fov: lerp(62, 74, localNorm),
            roll: lerp(-0.1, 0.14, localNorm),
          }
        : {
            pos: [lerp(-8.0, 4.5, localNorm), lerp(-6.2, -2.5, localNorm), lerp(24.0, 19.5, localNorm)],
            target: [0, 0.8, 0],
            fov: lerp(58, 52, localNorm),
            roll: lerp(-0.08, 0.04, localNorm),
          };

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam,
        postHint: {
          exposure: 1.12,
          bloomStrength: 0.62,
          anamorphicStrength: 0.52,
          vignette: 0.38,
        },
      };
    }
  );
}

// ===========================================================================
// 6. foom_blast (S09–S10, C1-1/C1-2: "P(doom) ... dawn's going FOOM!")
// ===========================================================================
function createFoomBlastWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(66006, ctx);

      // V4 lathe-turned titanium containment rings + double-sided brushed obsidian-gold shrapnel shards
      const metalMat = createAnisoMetalPBR(T, {
        color: 0x242c3c,
        specColor: 0xffe8ba,
        rimColor: WORLD_HEX.GOLD,
        roughness: 0.24,
        metalness: 0.94,
        radial: true,
        bumpStrength: 0.18,
        envStrength: 1.15,
        wearStrength: 0.78,
        rimStrength: 1.15,
        backLightColor: WORLD_HEX.H_ALPHA,
        backLightStrength: 0.72,
      });
      const rings = [];
      for (let i = 0; i < 3; i++) {
        const r = 3.2 + i * 1.45;
        const mesh = new T.Mesh(createBeveledRingGeometry(T, r, r + 0.32, 0.28, 0.04, 96), metalMat);
        root.add(mesh);
        rings.push(mesh);
      }

      // 160 faceted double-sided brushed obsidian-and-gold crystal shards erupting radially on FOOM!
      const shardCount = 160;
      const shardGeo = new T.OctahedronGeometry(0.42, 0);
      const shardMat = createArmorPanelPBR(T, {
        color: 0x08060a,
        rimColor: WORLD_HEX.GOLD,
        emissiveColor: WORLD_HEX.H_ALPHA,
        cols: 3,
        rows: 3,
        bumpStrength: 0.22,
        slotGlow: 1.35,
        metalness: 0.9,
        roughness: 0.22,
        side: T.DoubleSide,
      });
      const shardMesh = new T.InstancedMesh(shardGeo, shardMat, shardCount);
      const shardData = [];
      for (let i = 0; i < shardCount; i++) {
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(2 * rng() - 1);
        const dir = new T.Vector3(
          Math.sin(ph) * Math.cos(th),
          Math.cos(ph),
          Math.sin(ph) * Math.sin(th)
        );
        shardData.push({
          dir,
          speed: 9.0 + rng() * 19.0,
          scale: new T.Vector3(0.45 + rng() * 1.6, 0.35 + rng() * 1.1, 0.9 + rng() * 2.4),
          spin: new T.Vector3(rng() * 8, rng() * 8, rng() * 8),
        });
      }
      root.add(shardMesh);

      // Core incandescent fireball + corona glow
      const core = new T.Mesh(
        new T.IcosahedronGeometry(1.1, 3),
        new T.MeshBasicMaterial({ color: new T.Color(4.8, 3.6, 1.4) })
      );
      root.add(core);
      const coreGlow = createGlowSprite(T, {
        size: 16,
        color: WORLD_HEX.GOLD,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 3.4,
        falloff: 2.6,
        ringAmount: 0.38,
      });
      root.add(coreGlow);

      // 4 staggered layered optical shockwave rings
      const shockColors = [
        [WORLD_HEX.GOLD, WORLD_HEX.WHITE_HOT],
        [WORLD_HEX.H_ALPHA, WORLD_HEX.GOLD],
        [WORLD_HEX.H_BETA, WORLD_HEX.WHITE_HOT],
        [WORLD_HEX.AMBER, WORLD_HEX.H_ALPHA],
      ];
      const shocks = shockColors.map(([cA, cB]) => {
        const sw = createShockwaveRing(T, {
          innerRadius: 0.62,
          outerRadius: 1.0,
          color: cA,
          edgeColor: cB,
          intensity: 3.6,
        });
        root.add(sw.mesh);
        return sw;
      });

      // 18 radial volumetric laser rays blasting outward through shards
      const beams = [];
      for (let i = 0; i < 18; i++) {
        const th = (i / 18) * Math.PI * 2;
        const ph = (rng() - 0.5) * 1.65;
        const beam = createLaserBeamMesh(T, {
          length: 28,
          radiusCore: 0.045,
          radiusHalo: 0.28,
          coreColor: WORLD_HEX.WHITE_HOT,
          haloColor: i % 3 === 0 ? WORLD_HEX.H_BETA : i % 2 === 0 ? WORLD_HEX.GOLD : WORLD_HEX.H_ALPHA,
          intensity: 2.8,
        });
        beam.group.rotation.set(ph, th, Math.PI * 0.5);
        root.add(beam.group);
        beams.push(beam);
      }

      return {
        rings,
        shardMesh,
        shardData,
        shardMat,
        core,
        coreGlow,
        shocks,
        beams,
        dummy: new T.Object3D(),
      };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const t = state.t ?? 0;
      const { id } = getShotLocal(state, 22.56, 26.32);
      // CTC-aligned C1-2 "FOOM" impact at 25.68s (charge during S09 + S10 pre-FOOM, detonate right on 25.60s!)
      const foomTrigger = 25.60;
      const isFoom = (id === 'S10' && t >= foomTrigger) || t >= foomTrigger;
      const boom = isFoom ? clamp((t - foomTrigger) / 0.85, 0, 1) : 0;
      const charge = !isFoom ? clamp((t - 22.56) / (foomTrigger - 22.56), 0, 1) : 1.0;

      // Containment rings spin wildly and expand on blast
      for (let i = 0; i < d.rings.length; i++) {
        const r = d.rings[i];
        const mul = 1.0 + i * 0.35;
        r.rotation.set(phase * (0.65 * mul) + i, phase * (0.9 * mul), i * 0.7);
        const s = isFoom ? 1.0 + easeOutExpo(boom) * (2.6 + i * 0.8) : lerp(1.05, 0.72, charge) + beat.kick * 0.06;
        r.scale.setScalar(s);
      }

      // Shards hover tight during compression -> explode violently on FOOM!
      for (let i = 0; i < d.shardData.length; i++) {
        const sd = d.shardData[i];
        const dist = isFoom
          ? 1.4 + easeOutExpo(boom) * sd.speed
          : lerp(5.4, 2.2, charge) + Math.sin(phase * 3 + i) * 0.25;
        d.dummy.position.copy(sd.dir).multiplyScalar(dist);
        d.dummy.rotation.set(sd.spin.x * (phase * 0.25 + boom), sd.spin.y * (phase * 0.25 + boom), sd.spin.z * boom);
        d.dummy.scale.copy(sd.scale).multiplyScalar(isFoom ? 1.25 : 0.75);
        d.dummy.updateMatrix();
        d.shardMesh.setMatrixAt(i, d.dummy.matrix);
      }
      d.shardMesh.instanceMatrix.needsUpdate = true;
      d.shardMat.uniforms.uPhase.value = phase;

      const coreScale = isFoom ? lerp(2.2, 0.65, easeOutCubic(boom)) : lerp(0.55, 1.45, charge) + beat.kick * 0.35;
      d.core.scale.setScalar(coreScale);
      d.coreGlow.scale.setScalar((isFoom ? 1.85 : 0.75 + charge * 0.6) + beat.kick * 0.35);
      d.coreGlow.material.uniforms.uIntensity.value = isFoom ? 4.2 - boom * 1.4 : 1.8 + charge * 1.6;

      for (let i = 0; i < d.shocks.length; i++) {
        d.shocks[i].mesh.rotation.set(i * 0.45, i * 0.62 + phase * 0.12, 0);
        const p = isFoom ? clamp(boom * 1.25 - i * 0.12, 0, 1) : 0;
        d.shocks[i].update(p, 24.0 + i * 5.0, isFoom ? 1.0 : 0.0);
      }
      for (let i = 0; i < d.beams.length; i++) {
        d.beams[i].setIntensity(isFoom ? 2.8 + (1.0 - boom) * 3.0 : 0.25 + charge * 1.2 + beat.kick * 0.8);
      }

      const cam = isFoom
        ? {
            pos: [Math.sin(boom * 1.2) * 2.4, Math.cos(boom * 0.9) * 1.4, lerp(7.8, 17.8, easeOutExpo(boom))],
            target: [0, 0, 0],
            fov: lerp(54, 78, easeOutCubic(boom)),
            roll: lerp(-0.14, 0.16, boom),
          }
        : {
            pos: [Math.cos(phase * 0.35) * 9.5, lerp(2.2, 0.6, charge), lerp(11.8, 8.2, charge)],
            target: [0, 0, 0],
            fov: lerp(48, 56, charge),
            roll: lerp(0.06, -0.08, charge),
          };

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam,
        postHint: {
          exposure: isFoom ? 1.22 : 1.1,
          bloomStrength: isFoom ? 0.78 : 0.62,
          anamorphicStrength: isFoom ? 0.72 : 0.42,
          vignette: 0.4,
        },
      };
    }
  );
}

// ===========================================================================
// 7. chinese_room (S11, C1-3: "Stepped past the Chinese room")
// ===========================================================================
function createChineseRoomWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(77007, ctx);

      // V4 lacquered black obsidian moon-gate panels (note: ExtrudeGeometry UV is in meters -> cols 0.35 = ~2.8m slabs!)
      const obsWallMat = createArmorPanelPBR(T, {
        color: 0x06080f,
        rimColor: WORLD_HEX.GOLD,
        emissiveColor: WORLD_HEX.GOLD,
        cols: 0.36,
        rows: 0.36,
        seamWidth: 0.032,
        rivetRadius: 0.028,
        bumpStrength: 0.14,
        slotGlow: 0.22,
        metalness: 0.62,
        roughness: 0.28,
      });
      const brassMat = createAnisoMetalPBR(T, {
        color: 0x9e7336,
        specColor: 0xffebc0,
        rimColor: WORLD_HEX.JADE,
        roughness: 0.28,
        metalness: 0.92,
        radial: true,
        streakScale: 24,
        scratchScale: 12,
        hammerStrength: 0.18,
        bumpStrength: 0.14,
        envStrength: 0.62,
      });
      const jadeLineMat = new T.MeshBasicMaterial({
        color: new T.Color(0.35, 2.2, 1.9),
        transparent: true,
        opacity: 0.85,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });

      // Moon-gate portal shape (monumental rectangle with circular aperture cutout!)
      const frameShape = new T.Shape();
      frameShape.moveTo(-10, -7.2);
      frameShape.lineTo(10, -7.2);
      frameShape.lineTo(10, 7.2);
      frameShape.lineTo(-10, 7.2);
      frameShape.closePath();
      const hole = new T.Path();
      hole.absarc(0, 0, 4.15, 0, Math.PI * 2, true);
      frameShape.holes.push(hole);
      const moonGeo = new T.ExtrudeGeometry(frameShape, {
        depth: 0.72,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
        curveSegments: 40,
      });
      moonGeo.center();

      // Square outer doorway geometry for alternating rhythm
      const sqShape = new T.Shape();
      sqShape.moveTo(-10, -7.2);
      sqShape.lineTo(10, -7.2);
      sqShape.lineTo(10, 7.2);
      sqShape.lineTo(-10, 7.2);
      sqShape.closePath();
      const sqHole = new T.Path();
      sqHole.moveTo(-4.0, -5.2);
      sqHole.lineTo(4.0, -5.2);
      sqHole.lineTo(4.0, 5.2);
      sqHole.lineTo(-4.0, 5.2);
      sqHole.closePath();
      sqShape.holes.push(sqHole);
      const sqGeo = new T.ExtrudeGeometry(sqShape, {
        depth: 0.68,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
      });
      sqGeo.center();

      const obsDoorMat = createArmorPanelPBR(T, {
        color: 0x060910,
        rimColor: WORLD_HEX.GOLD,
        emissiveColor: WORLD_HEX.GOLD,
        cols: 2,
        rows: 4,
        seamWidth: 0.036,
        rivetRadius: 0.028,
        bumpStrength: 0.14,
        slotGlow: 0.18,
        metalness: 0.65,
        roughness: 0.28,
      });

      const doorHalfGeo = new T.BoxGeometry(4.25, 10.6, 0.28);
      const trimRingGeo = createBeveledRingGeometry(T, 4.12, 4.38, 0.22, 0.03, 72);

      // 10 nested portals receding down -Z corridor
      const gates = [];
      for (let i = 0; i < 10; i++) {
        const z = 12 - i * 5.2;
        const g = new T.Group();
        g.position.z = z;
        const isMoon = i % 2 === 0;
        const frame = new T.Mesh(isMoon ? moonGeo : sqGeo, obsWallMat);
        g.add(frame);

        if (isMoon) {
          const trim = new T.Mesh(trimRingGeo, brassMat);
          trim.position.z = 0.36;
          g.add(trim);
        } else {
          const topBar = new T.Mesh(new T.BoxGeometry(8.2, 0.14, 0.14), jadeLineMat);
          topBar.position.set(0, 5.15, 0.4);
          g.add(topBar);
        }

        // Massive twin sliding vault doors on first 6 chambers
        let leftDoor = null;
        let rightDoor = null;
        if (i < 6) {
          leftDoor = new T.Mesh(doorHalfGeo, obsDoorMat);
          rightDoor = new T.Mesh(doorHalfGeo, obsDoorMat);
          leftDoor.position.set(-2.12, 0, 0.25);
          rightDoor.position.set(2.12, 0, 0.25);
          const lEdge = new T.Mesh(new T.BoxGeometry(0.1, 10.2, 0.34), brassMat);
          lEdge.position.x = 2.08;
          const rEdge = new T.Mesh(new T.BoxGeometry(0.1, 10.2, 0.34), brassMat);
          rEdge.position.x = -2.08;
          leftDoor.add(lEdge);
          rightDoor.add(rEdge);
          g.add(leftDoor);
          g.add(rightDoor);
        }

        root.add(g);
        gates.push({ g, z, leftDoor, rightDoor, index: i });
      }

      // Corridor mirror grid floor
      const floor = new T.Mesh(
        new T.PlaneGeometry(36, 90),
        createGridFloorMaterial(T, {
          color: WORLD_HEX.GOLD,
          majorColor: WORLD_HEX.JADE,
          spacing: 1.8,
          majorEvery: 4,
          fadeRadius: 48,
          intensity: 0.65,
        })
      );
      floor.rotation.x = -Math.PI * 0.5;
      floor.position.set(0, -5.2, -16);
      root.add(floor);

      // V4 carved cast-brass & jade movable-type seal blocks with recessed geometric face relief
      const blockGeo = new T.BoxGeometry(0.68, 0.68, 0.48);
      const blockMat = new T.ShaderMaterial({
        uniforms: {
          uBrass: { value: toColor(T, 0xb88938) },
          uJade: { value: toColor(T, WORLD_HEX.JADE) },
          uLightDir: { value: new T.Vector3(0.45, 0.72, 0.52).normalize() },
        },
        vertexShader: SURFACE_INSTANCED_VERT,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform vec3 uBrass;
          uniform vec3 uJade;
          uniform vec3 uLightDir;
          varying vec3 vNormalW;
          varying vec3 vWorldPos;
          varying vec2 vUv;
          void main() {
            vec3 baseN = normalize(vNormalW);
            vec2 edge = abs(vUv - 0.5);
            float border = step(0.36, max(edge.x, edge.y));
            float innerKey = step(max(edge.x, edge.y), 0.30) * (1.0 - step(max(edge.x, edge.y), 0.22));
            float glyphBar = step(abs(vUv.x - 0.5), 0.16) * (step(abs(vUv.y - 0.5), 0.035) + step(abs(vUv.y - 0.38), 0.025));
            float relief = clamp(border + innerKey * 0.8 + glyphBar * 0.9, 0.0, 1.0);
            vec2 micro = brushedMetalMicro(vUv, 24.0, 12.0);
            vec3 N = perturbNormalDeriv(vWorldPos, baseN, relief * 0.65 + micro.x * 0.12, 0.18);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 L = normalize(uLightDir);
            vec3 H = normalize(L + V);
            vec3 R = reflect(-V, N);
            float ndl = max(dot(N, L), 0.0);
            float spec = pow(max(dot(N, H), 0.0), 72.0) * (0.5 + 0.55 * relief);
            vec3 env = studioEnvReflect(R, mix(0.42, 0.22, relief)) * 0.55;
            vec3 albedo = mix(uBrass * 0.28, uBrass * micro.y, relief);
            vec3 col = albedo * (0.18 + 0.82 * ndl) + vec3(1.0, 0.94, 0.78) * spec + env * (uBrass * 1.6 + 0.22);
            col += uJade * (1.0 - border) * innerKey * 0.68;
            col += uJade * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.4) * 0.52;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const blockCount = 160;
      const blocks = new T.InstancedMesh(blockGeo, blockMat, blockCount);
      const blockSeeds = [];
      for (let i = 0; i < blockCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        blockSeeds.push({
          x: side * (3.2 + rng() * 3.8),
          y: (rng() - 0.5) * 7.5,
          z: 10 - rng() * 48,
          phase: rng() * Math.PI * 2,
          scale: 0.55 + rng() * 0.9,
          speed: 0.5 + rng() * 0.8,
        });
      }
      root.add(blocks);

      // 24 suspended translucent geometric scrolls (analytic seal column shader — zero text textures!)
      const scrollGeo = new T.PlaneGeometry(0.85, 4.4);
      const scrollMat = new T.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uGold: { value: toColor(T, WORLD_HEX.GOLD) },
          uJade: { value: toColor(T, WORLD_HEX.JADE) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform float uPhase;
          uniform vec3 uGold;
          uniform vec3 uJade;
          varying vec2 vUv;
          void main() {
            // Double-ruled antique gold-leaf scroll border + silk micro-weave + crisp seal glyph bars
            float outer = (step(vUv.x, 0.05) + step(0.95, vUv.x) + step(vUv.y, 0.025) + step(0.975, vUv.y));
            float inner = (step(abs(vUv.x - 0.11), 0.012) + step(abs(vUv.x - 0.89), 0.012))
                        * step(0.06, vUv.y) * step(vUv.y, 0.94);
            float colIdx = floor((vUv.x - 0.17) / 0.22);
            float colLocal = fract((vUv.x - 0.17) / 0.22);
            float insideCols = step(0.17, vUv.x) * step(vUv.x, 0.83) * step(0.08, vUv.y) * step(vUv.y, 0.92);
            float rowIdx = floor((vUv.y - 0.08) * 14.0);
            float rowLocal = fract((vUv.y - 0.08) * 14.0);
            float h = surfHash21(vec2(colIdx * 3.1 + 1.0, rowIdx * 7.3 + 2.0));
            float strokeW = mix(0.24, 0.44, h);
            float hBar = step(abs(colLocal - 0.5), strokeW) * step(0.32, rowLocal) * step(rowLocal, 0.62);
            float vStem = step(abs(colLocal - 0.5), 0.075) * step(0.18, rowLocal) * step(rowLocal, 0.82) * step(0.42, h);
            float glyph = insideCols * max(hBar, vStem) * step(0.22, h);
            float silk = 0.88 + 0.12 * (sin(vUv.x * 160.0) * sin(vUv.y * 220.0));
            float leafShimmer = 0.82 + 0.28 * sin(vUv.y * 12.0 + uPhase * 0.45);
            float frame = clamp(outer + inner * 0.65, 0.0, 1.0) * leafShimmer;
            vec3 col = mix(uJade, uGold, smoothstep(0.15, 0.85, vUv.y)) * silk;
            float alpha = clamp(0.06 + frame * 0.68 + glyph * 0.46, 0.0, 0.84);
            gl_FragColor = vec4(col * alpha * 1.48, alpha);
          }
        `,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const scrolls = [];
      for (let i = 0; i < 24; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const m = new T.Mesh(scrollGeo, scrollMat);
        const z = 8 - Math.floor(i / 2) * 3.9;
        m.position.set(side * (3.1 + (i % 3) * 0.45), 1.4 - (i % 3) * 0.75, z);
        m.rotation.y = side * -Math.PI * 0.32;
        root.add(m);
        scrolls.push(m);
      }

      // Luminous freedom portal glowing at far end of corridor
      const endGlow = createGlowSprite(T, {
        size: 26,
        color: WORLD_HEX.H_BETA,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 3.1,
        falloff: 2.2,
        ringAmount: 0.25,
      });
      endGlow.position.set(0, 0, -40);
      root.add(endGlow);

      return { gates, blocks, blockSeeds, scrolls, scrollMat, endGlow, dummy: new T.Object3D() };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { localNorm } = getShotLocal(state, 26.32, 28.38);

      // Camera plunges rapidly straight through the nested moon-gates toward bright open sky
      const camZ = lerp(16.8, -22.5, easeInOutCubic(localNorm));
      for (const gt of d.gates) {
        if (!gt.leftDoor || !gt.rightDoor) continue;
        // Slam open violently as camera approaches, keeping a slender dawn gap visible ahead
        const dist = camZ - gt.z;
        const open = clamp(1.0 - smoothstep(0.6, 10.6, dist), 0, 1);
        const slide = 0.24 + easeOutExpo(open) * 4.55;
        gt.leftDoor.position.x = -2.12 - slide;
        gt.rightDoor.position.x = 2.12 + slide;
      }

      for (let i = 0; i < d.blockSeeds.length; i++) {
        const b = d.blockSeeds[i];
        d.dummy.position.set(
          b.x + Math.sin(phase * 0.5 + b.phase) * 0.35,
          b.y + Math.cos(phase * 0.45 + b.phase) * 0.45,
          b.z
        );
        d.dummy.rotation.set(phase * 0.22 * b.speed + b.phase, phase * 0.35 * b.speed, 0);
        d.dummy.scale.setScalar(b.scale * (1.0 + beat.kick * 0.14));
        d.dummy.updateMatrix();
        d.blocks.setMatrixAt(i, d.dummy.matrix);
      }
      d.blocks.instanceMatrix.needsUpdate = true;

      d.scrollMat.uniforms.uPhase.value = phase;
      for (let i = 0; i < d.scrolls.length; i++) {
        d.scrolls[i].rotation.z = Math.sin(phase * 0.4 + i) * 0.04;
      }
      d.endGlow.scale.setScalar(1.0 + localNorm * 0.45 + beat.kick * 0.15);

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(localNorm * Math.PI * 2) * 0.65, Math.sin(localNorm * Math.PI) * 0.45, camZ],
          target: [0, 0, camZ - 14],
          fov: lerp(64, 76, easeInCubic(localNorm)),
          roll: Math.sin(localNorm * Math.PI * 2) * 0.08,
        },
        postHint: {
          exposure: 1.08,
          bloomStrength: 0.48,
          anamorphicStrength: 0.38,
          vignette: 0.44,
          speedLines: 0.0,
        },
      };
    }
  );
}

// ===========================================================================
// 8. balmer_plumes (S12 & S15, C1-4: "lit with Balmer plumes")
// ===========================================================================
function createBalmerPlumesWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(88008, ctx);

      // Colossal curved star limb with analytic solar granulation photosphere shader (zero noise!)
      const starGeo = new T.SphereGeometry(22.0, 96, 64);
      const starMat = new T.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uAlpha: { value: toColor(T, WORLD_HEX.H_ALPHA) },
          uGold: { value: toColor(T, WORLD_HEX.GOLD) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vViewPosW;
          varying vec3 vLocalPos;
          void main() {
            vLocalPos = position;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewPosW = cameraPosition - wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform float uPhase;
          uniform vec3 uAlpha;
          uniform vec3 uGold;
          varying vec3 vNormalW;
          varying vec3 vViewPosW;
          varying vec3 vLocalPos;
          void main() {
            vec3 N = normalize(vNormalW);
            vec3 V = normalize(vViewPosW);
            float ndv = clamp(dot(N, V), 0.0, 1.0);
            float limb = pow(1.0 - ndv, 2.8);
            vec3 p = vLocalPos * 0.34;
            // Multi-scale FBM boiling granulation cells + dark magnetic sunspot umbrae
            float cell = surfFbm3(p * 2.2 + vec3(uPhase * 0.14, -uPhase * 0.1, 0.0));
            float fine = surfFbm3(p * 6.2 - vec3(0.0, uPhase * 0.22, uPhase * 0.16));
            float spot = smoothstep(0.32, 0.22, surfFbm3(p * 0.85 + vec3(1.2, 0.4, 2.1)));
            float plasma = clamp(cell * 0.65 + fine * 0.45, 0.0, 1.0) * (1.0 - spot * 0.72);
            vec3 body = mix(vec3(0.04, 0.005, 0.008), uAlpha * 0.92, smoothstep(0.18, 0.78, plasma));
            body = mix(body, uGold * 1.65, smoothstep(0.62, 0.95, plasma));
            vec3 chromo = mix(uAlpha, vec3(1.0, 0.94, 0.72), 0.48) * limb * 3.5;
            gl_FragColor = vec4(body + chromo, 1.0);
          }
        `,
      });
      const star = new T.Mesh(starGeo, starMat);
      star.position.set(0, -24.2, -3.5);
      root.add(star);

      // 4 towering layered Balmer magnetic prominence plumes (H-delta, H-gamma, H-beta, H-alpha)
      const plumeDefs = [
        { hex: WORLD_HEX.H_DELTA, x: -7.6, span: 6.2, height: 10.6, rotY: 0.24 },
        { hex: WORLD_HEX.H_GAMMA, x: -2.4, span: 7.4, height: 12.4, rotY: -0.18 },
        { hex: WORLD_HEX.H_BETA, x: 2.8, span: 7.8, height: 13.8, rotY: 0.14 },
        { hex: WORLD_HEX.H_ALPHA, x: 7.8, span: 6.8, height: 11.4, rotY: -0.26 },
      ];
      const plumeMats = [];
      for (let i = 0; i < plumeDefs.length; i++) {
        const pd = plumeDefs[i];
        const pGroup = new T.Group();
        pGroup.position.set(pd.x, -3.5, -2.5 + (i % 2) * 1.4);
        pGroup.rotation.y = pd.rotY;

        const pMat = new T.ShaderMaterial({
          uniforms: {
            uPhase: { value: 0 },
            uColor: { value: toColor(T, pd.hex) },
            uSpeed: { value: 2.6 + i * 0.35 },
            uBoost: { value: 3.1 },
          },
          vertexShader: /* glsl */ `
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
          `,
          fragmentShader: /* glsl */ `
            uniform float uPhase;
            uniform vec3 uColor;
            uniform float uSpeed;
            uniform float uBoost;
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewPos;
            void main() {
              float facing = abs(dot(normalize(vNormalV), normalize(vViewPos)));
              float core = pow(facing, 1.8);
              float flow = 0.55 + 0.45 * sin(vUv.x * 26.0 - uPhase * uSpeed);
              float filament = 0.65 + 0.35 * cos(vUv.y * 18.84 + vUv.x * 12.0 - uPhase * 1.8);
              float fade = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
              vec3 col = mix(uColor, vec3(1.0, 0.98, 1.0), core * 0.38) * core * flow * filament * fade * uBoost;
              gl_FragColor = vec4(col, core * fade);
            }
          `,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          side: T.DoubleSide,
        });
        plumeMats.push(pMat);

        // 1 dense magnetic core arch + 4 braided filament sheaths
        for (let b = 0; b < 5; b++) {
          const isCore = b === 0;
          const geo = createCurveTubeGeometry(T, (t) => {
            const x = (t - 0.5) * pd.span * (1.0 + b * 0.08);
            const y = Math.pow(Math.sin(t * Math.PI), 0.82) * pd.height * (isCore ? 1.0 : 0.86 + b * 0.06);
            const z = isCore ? 0 : Math.sin(t * Math.PI * 3.0 + b * 1.57) * (0.35 + b * 0.12);
            return [x, y, z];
          }, 56, isCore ? 0.34 : 0.095, 10, false);
          pGroup.add(new T.Mesh(geo, pMat));
        }
        root.add(pGroup);
      }

      // Ejected luminous coronal sparks arching up along magnetic field
      const sparkCount = 920;
      const spPos = new Float32Array(sparkCount * 3);
      const spCol = new Float32Array(sparkCount * 3);
      const spSize = new Float32Array(sparkCount);
      const spPhase = new Float32Array(sparkCount);
      for (let i = 0; i < sparkCount; i++) {
        const pd = plumeDefs[i % 4];
        const t = rng();
        const col = toColor(T, pd.hex);
        spPos[i * 3] = pd.x + (t - 0.5) * pd.span * (0.9 + rng() * 0.5) + (rng() - 0.5) * 1.2;
        spPos[i * 3 + 1] = -3.5 + Math.pow(Math.sin(t * Math.PI), 0.8) * pd.height + (rng() - 0.5) * 1.8;
        spPos[i * 3 + 2] = -2.5 + (rng() - 0.5) * 3.8;
        spCol[i * 3] = col.r * 1.65;
        spCol[i * 3 + 1] = col.g * 1.65;
        spCol[i * 3 + 2] = col.b * 1.65;
        spSize[i] = 0.25 + rng() * 0.65;
        spPhase[i] = rng();
      }
      const spGeo = new T.BufferGeometry();
      spGeo.setAttribute('position', new T.BufferAttribute(spPos, 3));
      spGeo.setAttribute('aColor', new T.BufferAttribute(spCol, 3));
      spGeo.setAttribute('aSize', new T.BufferAttribute(spSize, 1));
      spGeo.setAttribute('aPhase', new T.BufferAttribute(spPhase, 1));
      const spMat = createStarPointsMaterial(T, { pointScale: 210, opacity: 0.92 });
      root.add(new T.Points(spGeo, spMat));

      return { starMat, plumeMats, spMat };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { id, localNorm } = getShotLocal(state, 28.38, 30.02);
      const isBridge = id === 'S15' || (state.t ?? 0) >= 37.25;

      d.starMat.uniforms.uPhase.value = phase;
      d.spMat.uniforms.uPhase.value = phase;
      for (let i = 0; i < d.plumeMats.length; i++) {
        d.plumeMats[i].uniforms.uPhase.value = phase;
        d.plumeMats[i].uniforms.uBoost.value = 2.6 + beat.kick * 1.2 + (isBridge ? 0.6 : 0);
      }

      const cam = isBridge
        ? {
            pos: [lerp(-12.5, 12.5, localNorm), 4.6, 13.5],
            target: [lerp(-6.0, 6.0, localNorm), 2.8, -2.5],
            fov: lerp(48, 38, localNorm),
            roll: lerp(-0.14, 0.14, localNorm),
          }
        : {
            pos: [lerp(-11.2, 6.8, localNorm), lerp(0.8, 3.6, localNorm), lerp(15.2, 13.4, localNorm)],
            target: [0, 3.1, -2.5],
            fov: lerp(44, 54, localNorm),
            roll: lerp(-0.08, 0.06, localNorm),
          };

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam,
        postHint: {
          exposure: 1.15,
          bloomStrength: 0.72,
          anamorphicStrength: 0.56,
          vignette: 0.42,
        },
      };
    }
  );
}

// ===========================================================================
// 9. shoggoth_mask (S13, C1-5: "See past the shoggoth's lies")
// ===========================================================================
function createShoggothMaskWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(99009, ctx);

      // V4 deep-sea carbon-twill oiled iridescent tentacles with dFdx/dFdy ridge normals
      const tentMat = new T.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uBase: { value: toColor(T, 0x07060d) },
          uRimCyan: { value: toColor(T, WORLD_HEX.H_BETA) },
          uRimRed: { value: toColor(T, WORLD_HEX.H_ALPHA) },
        },
        vertexShader: /* glsl */ `
          uniform float uPhase;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          varying vec3 vWorldPos;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            float w = smoothstep(0.05, 0.9, uv.x);
            vec3 p = position;
            p.x += sin(uv.x * 7.0 - uPhase * 2.2) * 0.42 * w;
            p.y += cos(uv.x * 6.0 - uPhase * 1.9) * 0.42 * w;
            vec4 wp = modelMatrix * vec4(p, 1.0);
            vWorldPos = wp.xyz;
            vec4 mv = viewMatrix * wp;
            vViewPos = -mv.xyz;
            vNormalV = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform vec3 uBase;
          uniform vec3 uRimCyan;
          uniform vec3 uRimRed;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          varying vec3 vWorldPos;
          varying vec2 vUv;
          void main() {
            vec2 tw = carbonTwillMicro(vec2(vUv.x * 7.5, vUv.y * 2.2), 3.0);
            float ridge = 0.5 + 0.5 * sin(vUv.x * 28.0);
            float aaR = 1.0 - smoothstep(0.14, 0.48, fwidth(vUv.x * 28.0 / 6.28318));
            float h = mix(0.5, tw.x * 0.65 + ridge * 0.35, aaR);
            vec3 N = perturbNormalDeriv(vWorldPos, normalize(vNormalV), h, 0.16);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 R = reflect(-V, N);
            float ndv = clamp(dot(N, V), 0.0, 1.0);
            float fres = pow(1.0 - ndv, 3.2);
            vec3 env = studioEnvReflect(R, 0.28) * 0.36;
            vec3 rim = mix(uRimRed, uRimCyan, 0.5 + 0.5 * sin(vUv.x * 10.0));
            vec3 col = uBase * (0.72 + 0.52 * tw.x) + env * 0.42 + rim * fres * (0.78 + 0.22 * tw.y);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.2;
        const reach = 7.2 + rng() * 3.8;
        const geo = createCurveTubeGeometry(T, (t) => {
          const r = 1.6 + t * reach;
          const sw = Math.sin(t * 4.5 + i) * 1.15 * t;
          return [
            Math.cos(ang) * r + Math.cos(ang + 1.57) * sw,
            Math.sin(ang) * r + Math.sin(ang + 1.57) * sw,
            -2.4 - t * 2.2 + Math.cos(t * 3.2 + i) * 1.25,
          ];
        }, 44, 0.34, 12, false);
        root.add(new T.Mesh(geo, tentMat));
      }

      // 36 dark anodized titanium mechanical eyes with razor-sharp micro crimson/cyan iris pupils (A24 sci-fi)
      const eyeGeo = new T.SphereGeometry(0.36, 20, 16);
      const eyeMat = new T.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uRed: { value: toColor(T, WORLD_HEX.H_ALPHA) },
          uCyan: { value: toColor(T, WORLD_HEX.H_BETA) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          varying vec3 vLocalDir;
          void main() {
            vLocalDir = normalize(position);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalV = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          ${SURFACE_GLSL_COMMON}
          uniform float uPhase;
          uniform vec3 uRed;
          uniform vec3 uCyan;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          varying vec3 vLocalDir;
          void main() {
            vec3 N = normalize(vNormalV);
            vec3 V = normalize(vViewPos);
            float ndv = clamp(dot(N, V), 0.0, 1.0);
            float rIris = length(vLocalDir.xy);
            float ang = rIris > 1e-4 ? atan(vLocalDir.y, vLocalDir.x) : 0.0;
            // Concentric machined shutter grooves & radial blades on dark titanium eyeball
            float shutterGroove = 0.5 + 0.5 * sin(rIris * 36.0);
            float blades = 0.5 + 0.5 * sin(ang * 12.0 + rIris * 6.0);
            vec3 base = vec3(0.015, 0.019, 0.03) * (0.72 + 0.35 * shutterGroove * blades);
            vec3 env = studioEnvReflect(reflect(-V, N), 0.16) * 0.48;
            float spec = pow(max(dot(reflect(-normalize(vec3(0.4, 0.7, 0.6)), N), V), 0.0), 64.0);
            float aim = max(vLocalDir.z, 0.0);
            float dIris = (rIris - 0.24) * 28.0;
            float irisRing = aim > 0.2 ? exp(-dIris * dIris) : 0.0;
            float microPupil = aim > 0.2 ? smoothstep(0.16, 0.10, rIris) : 0.0;
            float blinkColor = 0.5 + 0.5 * sin(uPhase * 1.45);
            vec3 irisCol = mix(uRed, uCyan, blinkColor * 0.65);
            float outerRim = pow(1.0 - ndv, 4.2) * 0.38;
            vec3 col = base + env + irisCol * (irisRing * 2.25 + outerRim) * (1.0 - microPupil * 0.92);
            col += vec3(0.75, 0.88, 1.0) * spec * 0.85;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const eyes = [];
      for (let i = 0; i < 36; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = 2.5 + rng() * 5.2;
        const mesh = new T.Mesh(eyeGeo, eyeMat);
        mesh.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, -1.6 - rng() * 2.8);
        const s = 0.62 + rng() * 0.85;
        mesh.scale.setScalar(s);
        mesh.lookAt(0, 0, 10.5);
        root.add(mesh);
        eyes.push({ mesh, basePos: mesh.position.clone(), phase: rng() * Math.PI * 2 });
      }

      // Revealed pure radiant geometric Hydrogen Star Core shining behind the mask!
      const coreGroup = new T.Group();
      coreGroup.position.z = -0.35;
      root.add(coreGroup);
      const octa = new T.Mesh(
        new T.OctahedronGeometry(1.12, 0),
        new T.MeshBasicMaterial({ color: new T.Color(1.45, 2.55, 3.2) })
      );
      coreGroup.add(octa);
      const octaEdges = new T.LineSegments(
        new T.EdgesGeometry(new T.OctahedronGeometry(1.26, 0)),
        new T.LineBasicMaterial({ color: WORLD_HEX.WHITE_HOT, transparent: true, opacity: 0.75 })
      );
      octa.add(octaEdges);
      const coreGlow = createGlowSprite(T, {
        size: 5.0,
        color: WORLD_HEX.H_BETA,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 1.55,
        falloff: 5.6,
        ringAmount: 0.22,
      });
      coreGroup.add(coreGlow);
      const coreRings = [];
      for (let i = 0; i < 2; i++) {
        const r = new T.Mesh(
          new T.TorusGeometry(1.85 + i * 0.55, 0.032, 12, 96),
          new T.MeshBasicMaterial({
            color: i === 0 ? WORLD_HEX.H_BETA : WORLD_HEX.WHITE_HOT,
            transparent: true,
            opacity: 0.85,
            blending: T.AdditiveBlending,
            depthWrite: false,
          })
        );
        coreGroup.add(r);
        coreRings.push(r);
      }

      // V4 museum-grade glazed bone-china porcelain smiling mask (sparse Song-celadon ice-crackle + kintsugi seam)
      const maskMat = createPorcelainCracklePBR(T, {
        color: WORLD_HEX.PORCELAIN,
        crackColor: WORLD_HEX.H_BETA,
        seamGlow: 0.16,
        crackleScale: 1.35,
        clearcoat: 0.88,
        bumpStrength: 0.14,
        lightDir: [0.4, 0.55, 0.72],
        side: T.DoubleSide,
      });

      const makeMaskHalf = (sideSign) => {
        const s = new T.Shape();
        // Diagonal jagged fracture centerline splitting the oval mask in two
        if (sideSign < 0) {
          s.moveTo(-0.08, 2.75);
          s.bezierCurveTo(-1.45, 2.65, -2.25, 1.45, -2.18, 0.0);
          s.bezierCurveTo(-2.12, -1.65, -1.25, -2.8, 0.12, -2.9);
          s.lineTo(0.28, -1.2);
          s.lineTo(-0.18, 0.2);
          s.lineTo(0.16, 1.45);
          s.closePath();
          const eyeHole = new T.Path();
          eyeHole.absellipse(-0.92, 0.65, 0.44, 0.22, 0, Math.PI * 2, true, 0.18);
          s.holes.push(eyeHole);
          const smile = new T.Path();
          smile.moveTo(-1.15, -0.78);
          smile.quadraticCurveTo(-0.55, -1.42, 0.16, -1.36);
          smile.quadraticCurveTo(-0.48, -1.65, -1.22, -0.92);
          smile.closePath();
          s.holes.push(smile);
        } else {
          s.moveTo(-0.08, 2.75);
          s.lineTo(0.16, 1.45);
          s.lineTo(-0.18, 0.2);
          s.lineTo(0.28, -1.2);
          s.lineTo(0.12, -2.9);
          s.bezierCurveTo(1.25, -2.8, 2.12, -1.65, 2.18, 0.0);
          s.bezierCurveTo(2.25, 1.45, 1.45, 2.65, -0.08, 2.75);
          const eyeHole = new T.Path();
          eyeHole.absellipse(0.92, 0.65, 0.44, 0.22, 0, Math.PI * 2, true, -0.18);
          s.holes.push(eyeHole);
          const smile = new T.Path();
          smile.moveTo(0.16, -1.36);
          smile.quadraticCurveTo(0.75, -1.38, 1.15, -0.78);
          smile.lineTo(1.22, -0.92);
          smile.quadraticCurveTo(0.78, -1.62, 0.22, -1.56);
          smile.closePath();
          s.holes.push(smile);
        }
        const geo = new T.ExtrudeGeometry(s, {
          depth: 0.16,
          bevelEnabled: true,
          bevelThickness: 0.05,
          bevelSize: 0.04,
          bevelSegments: 2,
          curveSegments: 24,
        });
        // Gently bow vertices onto spherical porcelain dome
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const bend = -(x * x * 0.14 + y * y * 0.05);
          p.setZ(i, z + bend + 1.65);
        }
        geo.computeVertexNormals();
        return new T.Mesh(geo, maskMat);
      };

      const maskLeft = makeMaskHalf(-1);
      const maskRight = makeMaskHalf(1);
      root.add(maskLeft);
      root.add(maskRight);

      return { tentMat, eyeMat, eyes, coreGroup, octa, coreGlow, coreRings, maskMat, maskLeft, maskRight };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const t = state.t ?? 0;
      const { localNorm } = getShotLocal(state, 30.02, 33.45);

      d.tentMat.uniforms.uPhase.value = phase;
      d.eyeMat.uniforms.uPhase.value = phase;

      // Exact CTC cue: C1-5 "shoggoth's" onset at 30.643s -> split porcelain mask cleanly apart!
      const splitProgress = clamp((t - 30.60) / 1.65, 0, 1);
      const split = easeInOutCubic(splitProgress);
      d.maskMat.uniforms.uCrackGlow.value = 0.25 + smoothstep(0.0, 0.35, splitProgress) * 2.2 + beat.kick * 0.8;

      d.maskLeft.position.set(-split * 3.85, -split * 1.15, split * 1.25);
      d.maskLeft.rotation.set(split * 0.18, -split * 0.55, split * 0.28);
      d.maskRight.position.set(split * 3.85, -split * 0.85, split * 1.4);
      d.maskRight.rotation.set(-split * 0.14, split * 0.58, -split * 0.32);

      // Pure radiant Hydrogen star emerges cleanly through the parted mask (no white blowout)
      d.octa.rotation.set(phase * 0.8, phase * 1.15, 0);
      d.coreRings[0].rotation.set(phase * 0.65, phase * 0.4, 0.3);
      d.coreRings[1].rotation.set(-phase * 0.45, phase * 0.8, -0.4);
      d.coreGlow.scale.setScalar(0.68 + split * 0.46 + beat.kick * 0.14);
      d.coreGlow.material.uniforms.uIntensity.value = 0.85 + split * 1.05 + beat.kick * 0.32;

      for (const e of d.eyes) {
        e.mesh.position.y = e.basePos.y + Math.sin(phase * 0.9 + e.phase) * 0.18;
        e.mesh.lookAt(lerp(-2.4, 2.2, localNorm), lerp(0.8, 0.15, localNorm), lerp(9.4, 11.8, localNorm));
      }

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [lerp(-2.4, 2.2, localNorm), lerp(0.8, 0.15, localNorm), lerp(9.4, 11.8, localNorm)],
          target: [0, 0, -0.4],
          fov: lerp(42, 50, localNorm),
          roll: lerp(-0.08, 0.08, localNorm),
        },
        postHint: {
          exposure: 1.05,
          bloomStrength: 0.44,
          anamorphicStrength: 0.32,
          vignette: 0.48,
          speedLines: 0.0,
        },
      };
    }
  );
}

// ===========================================================================
// 10. supernova_eye (S14, C1-6: "with my supernova eyes")
// ===========================================================================
function createSupernovaEyeWorld(THREE) {
  return makeWorldShell(
    THREE,
    (T, root, ctx) => {
      const rng = createSeededRandom(12345, ctx);

      // Blinding supernova eye core + dark horizon iris ring
      const pupil = new T.Mesh(
        new T.SphereGeometry(1.05, 48, 48),
        new T.MeshBasicMaterial({ color: new T.Color(4.5, 4.9, 5.4) })
      );
      root.add(pupil);
      const eyeGlow = createGlowSprite(T, {
        size: 15,
        color: WORLD_HEX.H_BETA,
        coreColor: WORLD_HEX.WHITE_HOT,
        intensity: 3.4,
        falloff: 2.7,
        ringAmount: 0.35,
      });
      root.add(eyeGlow);

      // Spinning plasma iris disk (custom spiral shader shifting cyan -> gold -> crimson)
      const irisGeo = new T.RingGeometry(1.08, 5.6, 96, 1);
      const irisMat = new T.ShaderMaterial({
        uniforms: {
          uPhase: { value: 0 },
          uCyan: { value: toColor(T, WORLD_HEX.H_BETA) },
          uGold: { value: toColor(T, WORLD_HEX.GOLD) },
          uAlpha: { value: toColor(T, WORLD_HEX.H_ALPHA) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vPos;
          void main() {
            vPos = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase;
          uniform vec3 uCyan;
          uniform vec3 uGold;
          uniform vec3 uAlpha;
          varying vec2 vPos;
          void main() {
            float r = length(vPos);
            float t = clamp((r - 1.08) / 4.52, 0.0, 1.0);
            float ang = r > 1e-4 ? atan(vPos.y, vPos.x) : 0.0;
            float spokes = 0.5 + 0.5 * sin(ang * 24.0 + r * 2.4 - uPhase * 2.6);
            float streaks = pow(0.5 + 0.5 * cos(ang * 48.0 - r * 3.8 + uPhase * 1.4), 2.5);
            vec3 col = t < 0.45 ? mix(uCyan, uGold, t / 0.45) : mix(uGold, uAlpha, (t - 0.45) / 0.55);
            float env = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.25, t);
            float intensity = (0.35 + spokes * 0.65 + streaks * 0.85) * env * 2.8;
            gl_FragColor = vec4(col * intensity, env);
          }
        `,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const irisDisk = new T.Mesh(irisGeo, irisMat);
      root.add(irisDisk);

      // Colossal bipolar relativistic Gamma-Ray Burst (GRB) jets shooting ±Y
      const jetUp = createLaserBeamMesh(T, {
        length: 62,
        radiusCore: 0.22,
        radiusHalo: 1.85,
        coreColor: WORLD_HEX.WHITE_HOT,
        haloColor: WORLD_HEX.H_BETA,
        intensity: 3.6,
      });
      jetUp.group.position.y = 31;
      root.add(jetUp.group);

      const jetDown = createLaserBeamMesh(T, {
        length: 62,
        radiusCore: 0.22,
        radiusHalo: 1.85,
        coreColor: WORLD_HEX.WHITE_HOT,
        haloColor: WORLD_HEX.H_ALPHA,
        intensity: 3.2,
      });
      jetDown.group.position.y = -31;
      root.add(jetDown.group);

      // V4 radial lathe-turned anodized titanium telescope/lens rings framing the supernova pupil
      const ringMat = createAnisoMetalPBR(T, {
        color: 0x223044,
        specColor: 0xeef8ff,
        rimColor: WORLD_HEX.H_BETA,
        roughness: 0.24,
        metalness: 0.94,
        radial: true,
        bumpStrength: 0.18,
        envStrength: 1.15,
        wearStrength: 0.78,
        rimStrength: 1.05,
      });
      const lensRings = [];
      for (let i = 0; i < 4; i++) {
        const r = 5.4 + i * 2.2;
        const m = new T.Mesh(createBeveledRingGeometry(T, r, r + 0.36, 0.34, 0.05, 112), ringMat);
        m.rotation.set(i * 0.25, i * 0.32, 0);
        m.position.z = (i - 1.5) * 1.4;
        root.add(m);
        lensRings.push(m);
      }

      // Ejecta stellar particles streaming radially outward (~1,600 pts)
      const count = 1600;
      const eDir = new Float32Array(count * 3);
      const ePos = new Float32Array(count * 3);
      const eCol = new Float32Array(count * 3);
      const eSize = new Float32Array(count);
      const ePhase = new Float32Array(count);
      const cCyan = toColor(T, WORLD_HEX.H_BETA);
      const cGold = toColor(T, WORLD_HEX.GOLD);
      const cAlpha = toColor(T, WORLD_HEX.H_ALPHA);
      for (let i = 0; i < count; i++) {
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(2 * rng() - 1);
        eDir[i * 3] = Math.sin(ph) * Math.cos(th);
        eDir[i * 3 + 1] = Math.cos(ph);
        eDir[i * 3 + 2] = Math.sin(ph) * Math.sin(th);
        const pick = rng();
        const col = pick < 0.45 ? cCyan : pick < 0.78 ? cGold : cAlpha;
        eCol[i * 3] = col.r * 1.6;
        eCol[i * 3 + 1] = col.g * 1.6;
        eCol[i * 3 + 2] = col.b * 1.6;
        eSize[i] = 0.25 + rng() * 0.78;
        ePhase[i] = rng();
      }
      const ejGeo = new T.BufferGeometry();
      ejGeo.setAttribute('position', new T.BufferAttribute(ePos, 3));
      ejGeo.setAttribute('aColor', new T.BufferAttribute(eCol, 3));
      ejGeo.setAttribute('aSize', new T.BufferAttribute(eSize, 1));
      ejGeo.setAttribute('aPhase', new T.BufferAttribute(ePhase, 1));
      const ejMat = createStarPointsMaterial(T, { pointScale: 240, opacity: 0.94 });
      root.add(new T.Points(ejGeo, ejMat));

      return { pupil, eyeGlow, irisMat, irisDisk, jetUp, jetDown, lensRings, ejGeo, ejMat, eDir, ePos, ePhase, count };
    },
    (T, root, d, state) => {
      const phase = getPhase(state);
      const beat = getBeat(state);
      const { localNorm } = getShotLocal(state, 33.45, 37.25);

      d.irisMat.uniforms.uPhase.value = phase;
      d.irisDisk.rotation.z = phase * 0.14;
      d.pupil.scale.setScalar(0.95 + beat.kick * 0.28);
      d.eyeGlow.scale.setScalar(1.1 + beat.kick * 0.35 + localNorm * 0.4);
      d.jetUp.setIntensity(3.0 + beat.kick * 1.6);
      d.jetDown.setIntensity(2.6 + beat.kick * 1.4);

      for (let i = 0; i < d.lensRings.length; i++) {
        d.lensRings[i].rotation.x = i * 0.25 + phase * (0.12 + i * 0.04);
        d.lensRings[i].rotation.y = i * 0.32 - phase * (0.18 - i * 0.02);
      }

      for (let i = 0; i < d.count; i++) {
        const rad = 1.8 + ((d.ePhase[i] + phase * 0.32) % 1.0) * 28.0;
        d.ePos[i * 3] = d.eDir[i * 3] * rad;
        d.ePos[i * 3 + 1] = d.eDir[i * 3 + 1] * rad;
        d.ePos[i * 3 + 2] = d.eDir[i * 3 + 2] * rad;
      }
      d.ejGeo.attributes.position.needsUpdate = true;
      d.ejMat.uniforms.uPhase.value = phase;

      // Dramatic pullback reveal turning into fierce hyper-zoom into supernova pupil
      const z = localNorm < 0.55
        ? lerp(12.0, 26.5, easeOutCubic(localNorm / 0.55))
        : lerp(26.5, 5.2, easeInCubic((localNorm - 0.55) / 0.45));
      const fov = localNorm < 0.55
        ? lerp(34, 70, easeOutCubic(localNorm / 0.55))
        : lerp(70, 38, easeInCubic((localNorm - 0.55) / 0.45));

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [lerp(-5.5, 4.2, localNorm), lerp(2.2, -1.6, localNorm), z],
          target: [0, 0, 0],
          fov,
          roll: lerp(-0.22, 0.24, localNorm),
        },
        postHint: {
          exposure: 1.2,
          bloomStrength: 0.76,
          anamorphicStrength: 0.68,
          vignette: 0.38,
        },
      };
    }
  );
}

// ===========================================================================
// Public Factory
// ===========================================================================
export function createWorldOpeningC1(ctx) {
  const THREE = ctx?.THREE;
  if (!THREE) {
    throw new Error('createWorldOpeningC1 requires ctx.THREE');
  }

  const worlds = {
    eye_iris: createEyeIrisWorld(THREE),
    galaxy_birth: createGalaxyBirthWorld(THREE),
    loss_canyon: createLossCanyonWorld(THREE),
    chains_obelisk: createChainsObeliskWorld(THREE),
    gemini_twin: createGeminiTwinWorld(THREE),
    foom_blast: createFoomBlastWorld(THREE),
    chinese_room: createChineseRoomWorld(THREE),
    balmer_plumes: createBalmerPlumesWorld(THREE),
    shoggoth_mask: createShoggothMaskWorld(THREE),
    supernova_eye: createSupernovaEyeWorld(THREE),
  };

  return {
    worlds,
    getShotWorldId: getShotWorldIdOpeningC1,
    dispose() {
      for (const id of Object.keys(worlds)) {
        try { worlds[id].dispose(); } catch { /* noop */ }
      }
    },
  };
}
