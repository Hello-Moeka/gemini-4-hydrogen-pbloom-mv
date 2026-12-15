/**
 * world_helpers.js
 * Shared pure-code procedural Three.js / GLSL utility library for V3 narrative worlds.
 *
 * Strict constraints:
 * - Zero external assets, zero textures, zero HTTP URLs.
 * - Zero film grain / random noise (optically pristine glass, obsidian & Rec.2020 lasers).
 * - Deterministic only: NO Math.random(), NO Date.now(), NO performance.now().
 * - Motion uses monotonic integrated state.energyPhase whenever available.
 */

export const WORLD_HEX = {
  VOID: 0x020408,
  VOID_WARM: 0x050103,
  OBSIDIAN: 0x070a12,
  TITANIUM: 0x6b7c96,
  STEEL: 0x8ea2ba,
  BRASS: 0xc99648,
  COPPER: 0xb86d3b,
  PORCELAIN: 0xedeaf0,
  H_ALPHA: 0xff0838,
  H_BETA: 0x00f6ff,
  H_GAMMA: 0x3b68ff,
  H_DELTA: 0x9b6bff,
  GOLD: 0xffc400,
  AMBER: 0xff8c1a,
  WHITE_HOT: 0xf4fbff,
  JADE: 0x4ae8c2,
};

export const WORLD_LINEAR = {
  H_ALPHA: [1.0, 0.012, 0.048],
  H_BETA: [0.0, 0.88, 1.0],
  H_GAMMA: [0.045, 0.14, 1.0],
  H_DELTA: [0.32, 0.15, 1.0],
  GOLD: [1.0, 0.56, 0.0],
  AMBER: [1.0, 0.28, 0.015],
  WHITE_HOT: [0.96, 0.99, 1.0],
  VOID: [0.0005, 0.0009, 0.002],
  OBSIDIAN: [0.003, 0.0045, 0.009],
};

// ---------------------------------------------------------------------------
// Deterministic math, PRNG & timing helpers
// ---------------------------------------------------------------------------

export function clamp(x, min = 0, max = 1) {
  return x < min ? min : x > max ? max : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const denom = edge1 - edge0;
  const t = clamp(Math.abs(denom) > 1e-6 ? (x - edge0) / denom : 0, 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const denom = edge1 - edge0;
  const t = clamp(Math.abs(denom) > 1e-6 ? (x - edge0) / denom : 0, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeOutCubic(x) {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

export function easeInCubic(x) {
  const t = clamp(x, 0, 1);
  return t * t * t;
}

export function easeInOutCubic(x) {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutExpo(x) {
  const t = clamp(x, 0, 1);
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

export function easeOutBack(x, c1 = 1.70158) {
  const t = clamp(x, 0, 1);
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export function dampPulse(dt, tau = 0.14) {
  if (dt < 0) return 0;
  return Math.exp(-dt / Math.max(tau, 0.005));
}

export function createSeededRandom(seed = 1337, ctx = null) {
  if (ctx && typeof ctx.createSeededRandom === 'function') {
    return ctx.createSeededRandom(seed >>> 0);
  }
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash11(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function hash21(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function getPhase(state) {
  if (!state) return 0;
  if (Number.isFinite(state.energyPhase)) return state.energyPhase;
  if (Number.isFinite(state.simTime)) return state.simTime;
  return Number.isFinite(state.t) ? state.t : 0;
}

export function getBeat(state) {
  const audio = state?.audio || {};
  const kick = clamp(
    Number.isFinite(state?.kickPulse) ? state.kickPulse : (audio.kick ?? 0),
    0,
    1.5
  );
  const snare = clamp(
    Number.isFinite(state?.snarePulse) ? state.snarePulse : (audio.snare ?? 0),
    0,
    1.5
  );
  const beatPulse = clamp(state?.beatPulse ?? audio.beatPulse ?? 0, 0, 1.5);
  const vocal = clamp(audio.vocalRms ?? 0, 0, 1.5);
  const energy = clamp(state?.shot?.energy ?? audio.energy ?? 0.5, 0, 1.5);
  return { kick, snare, beatPulse, vocal, energy };
}

export function getShotLocal(state, fallbackStart = 0, fallbackEnd = 1) {
  const s = state?.shot;
  if (s && Number.isFinite(s.start) && Number.isFinite(s.end)) {
    const duration = Math.max(s.end - s.start, 0.04);
    const localTime = clamp((state?.t ?? s.start) - s.start, 0, duration);
    const localNorm = clamp(localTime / duration, 0, 1);
    return { id: s.id || '', localTime, localNorm, duration };
  }
  const duration = Math.max(fallbackEnd - fallbackStart, 0.04);
  const localTime = clamp((state?.t ?? fallbackStart) - fallbackStart, 0, duration);
  return { id: '', localTime, localNorm: clamp(localTime / duration, 0, 1), duration };
}

// ---------------------------------------------------------------------------
// Safe GPU resource lifecycle & disposal
// ---------------------------------------------------------------------------

export function disposeObject3D(root) {
  if (!root || typeof root.traverse !== 'function') return;
  const geos = new Set();
  const mats = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geos.add(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) {
          if (m) mats.add(m);
        }
      } else {
        mats.add(obj.material);
      }
    }
  });
  for (const g of geos) {
    try { g.dispose(); } catch { /* noop */ }
  }
  for (const m of mats) {
    try { m.dispose(); } catch { /* noop */ }
  }
}

export function createWorldTracker(ctx = null) {
  const resources = new Set();
  const register = (res) => {
    if (!res) return res;
    resources.add(res);
    if (ctx && typeof ctx.registerDisposable === 'function') {
      try { ctx.registerDisposable(res); } catch { /* noop */ }
    }
    return res;
  };
  return {
    track: register,
    trackObject(obj) {
      if (!obj || typeof obj.traverse !== 'function') return obj;
      obj.traverse((child) => {
        if (child.geometry) register(child.geometry);
        if (child.material) {
          if (Array.isArray(child.material)) {
            for (const m of child.material) register(m);
          } else {
            register(child.material);
          }
        }
      });
      return obj;
    },
    dispose() {
      for (const r of resources) {
        try {
          if (typeof r.dispose === 'function') r.dispose();
        } catch { /* noop */ }
      }
      resources.clear();
    },
  };
}

export function toColor(THREE, value, fallback = 0xffffff) {
  if (value && value.isColor) return value.clone();
  return new THREE.Color(value !== undefined ? value : fallback);
}

export function setVec3(target, x, y, z) {
  if (target && typeof target.set === 'function') target.set(x, y, z);
  return target;
}

export function orientBetween(THREE, obj, pA, pB, upHint = null) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  if (len < 1e-6) return 0;
  obj.position.copy(pA).addScaledVector(dir, 0.5);
  dir.multiplyScalar(1 / len);
  const up = upHint || new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
  obj.quaternion.copy(q);
  return len;
}

// ---------------------------------------------------------------------------
// Pure-code GLSL materials (NO noise, NO grain, NO external textures)
// ---------------------------------------------------------------------------

/**
 * Optical Fresnel / thin-film iridescence shader material.
 * Great for crystal petals, glass panes, Dyson shields, masks & energy shells.
 */
export function createFresnelMaterial(THREE, opts = {}) {
  const {
    baseColor = 0x050912,
    rimColor = WORLD_HEX.H_BETA,
    iridColor = WORLD_HEX.H_ALPHA,
    fresnelPower = 3.2,
    baseOpacity = 0.08,
    rimOpacity = 0.92,
    boost = 2.4,
    iridStrength = 0.35,
    blending = THREE.AdditiveBlending,
    side = THREE.FrontSide,
    depthWrite = false,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: toColor(THREE, baseColor) },
      uRimColor: { value: toColor(THREE, rimColor) },
      uIridColor: { value: toColor(THREE, iridColor) },
      uFresnelPower: { value: fresnelPower },
      uBaseOpacity: { value: baseOpacity },
      uRimOpacity: { value: rimOpacity },
      uBoost: { value: boost },
      uIridStrength: { value: iridStrength },
      uPhase: { value: 0 },
      uOpacityMul: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 localPos = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
          n = mat3(instanceMatrix) * n;
        #endif
        vec4 wp = modelMatrix * localPos;
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * n);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform vec3 uIridColor;
      uniform float uFresnelPower;
      uniform float uBaseOpacity;
      uniform float uRimOpacity;
      uniform float uBoost;
      uniform float uIridStrength;
      uniform float uPhase;
      uniform float uOpacityMul;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vec3 N = normalize(vNormalV);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewPos);
        float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fres = pow(1.0 - ndv, uFresnelPower);
        float band = 0.5 + 0.5 * sin(ndv * 9.0 + uPhase * 0.45 + vUv.y * 3.14159);
        vec3 rim = mix(uRimColor, uIridColor, band * uIridStrength);
        vec3 col = uBaseColor * (0.65 + 0.35 * ndv) + rim * fres * uBoost;
        float alpha = clamp(mix(uBaseOpacity, uRimOpacity, fres) * uOpacityMul, 0.0, 1.0);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    blending,
    side,
    depthWrite,
  });
}

/**
 * Analytic brushed metal shader material (zero texture, crisp anisotropic streaks).
 * Ideal for mechanical iris blades, chain links, Dyson trusses, obsidian bevels.
 */
export function createBrushedMetalMaterial(THREE, opts = {}) {
  const {
    color = 0x3a485e,
    specColor = 0xdbeeff,
    rimColor = WORLD_HEX.H_BETA,
    metalness = 0.88,
    sheenFreq = 120.0,
    sheenStrength = 0.14,
    rimPower = 3.6,
    rimStrength = 0.65,
    ambient = 0.08,
    lightDir = [0.45, 0.72, 0.52],
    lightColor = 0xf4f8ff,
    backLightDir = [-0.6, -0.25, -0.75],
    backLightColor = WORLD_HEX.H_BETA,
    backLightStrength = 0.45,
    side = THREE.FrontSide,
  } = opts;

  const l1 = new THREE.Vector3(...lightDir).normalize();
  const l2 = new THREE.Vector3(...backLightDir).normalize();

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uSpecColor: { value: toColor(THREE, specColor) },
      uRimColor: { value: toColor(THREE, rimColor) },
      uLightDir: { value: l1 },
      uLightColor: { value: toColor(THREE, lightColor) },
      uBackLightDir: { value: l2 },
      uBackLightColor: { value: toColor(THREE, backLightColor) },
      uBackLightStrength: { value: backLightStrength },
      uMetalness: { value: metalness },
      uSheenFreq: { value: sheenFreq },
      uSheenStrength: { value: sheenStrength },
      uRimPower: { value: rimPower },
      uRimStrength: { value: rimStrength },
      uAmbient: { value: ambient },
      uEmissive: { value: toColor(THREE, 0x000000) },
      uEmissiveStrength: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewPosW;
      varying vec3 vLocalPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vViewPosW = cameraPosition - wp.xyz;
        vec3 n = normal;
        #ifdef USE_INSTANCING
          n = mat3(instanceMatrix) * n;
          wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vViewPosW = cameraPosition - wp.xyz;
        #endif
        vNormalW = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uSpecColor;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
      uniform vec3 uLightColor;
      uniform vec3 uBackLightDir;
      uniform vec3 uBackLightColor;
      uniform float uBackLightStrength;
      uniform float uMetalness;
      uniform float uSheenFreq;
      uniform float uSheenStrength;
      uniform float uRimPower;
      uniform float uRimStrength;
      uniform float uAmbient;
      uniform vec3 uEmissive;
      uniform float uEmissiveStrength;
      varying vec3 vNormalW;
      varying vec3 vViewPosW;
      varying vec3 vLocalPos;
      varying vec2 vUv;
      void main() {
        vec3 N = normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewPosW);
        vec3 L1 = normalize(uLightDir);
        vec3 L2 = normalize(uBackLightDir);
        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);

        // Deterministic analytic brushing bands (NOT random noise)
        float brush = 0.5 + 0.5 * sin(vUv.y * uSheenFreq + vLocalPos.x * 8.0);
        float brushFine = 0.5 + 0.5 * cos(vUv.y * uSheenFreq * 0.43 + vUv.x * 6.28318);
        float anisoMod = 1.0 + uSheenStrength * (brush * 0.65 + brushFine * 0.35 - 0.5);

        float ndl1 = max(dot(N, L1), 0.0);
        float ndl2 = max(dot(N, L2), 0.0);
        float spec1 = pow(max(dot(N, H1), 0.0), mix(18.0, 96.0, uMetalness)) * anisoMod;
        float spec2 = pow(max(dot(N, H2), 0.0), 32.0);
        float fres = pow(1.0 - max(dot(N, V), 0.0), uRimPower);

        vec3 base = uColor * anisoMod;
        vec3 col = base * (uAmbient + ndl1 * uLightColor * (1.0 - uMetalness * 0.55));
        col += base * ndl2 * uBackLightColor * uBackLightStrength * 0.4;
        col += mix(uSpecColor, base * 1.4, uMetalness * 0.45) * spec1 * (1.1 + uMetalness * 1.6);
        col += uBackLightColor * spec2 * uBackLightStrength * 1.25;
        col += uRimColor * fres * uRimStrength;
        col += uEmissive * uEmissiveStrength;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * Architectural obsidian material with razor-sharp specular bevels & optional emissive fault cracks.
 */
export function createObsidianMaterial(THREE, opts = {}) {
  const {
    color = 0x05080f,
    rimColor = WORLD_HEX.H_BETA,
    crackColor = WORLD_HEX.GOLD,
    crackGlow = 0.0,
    crackScale = 3.2,
    seamScale = 0.0,
    rimStrength = 0.85,
    side = THREE.FrontSide,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uRimColor: { value: toColor(THREE, rimColor) },
      uCrackColor: { value: toColor(THREE, crackColor) },
      uCrackGlow: { value: crackGlow },
      uCrackScale: { value: crackScale },
      uSeamScale: { value: seamScale },
      uRimStrength: { value: rimStrength },
      uLightDir: { value: new THREE.Vector3(0.42, 0.78, 0.46).normalize() },
      uPhase: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewPosW;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          n = mat3(instanceMatrix) * n;
          wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #endif
        vNormalW = normalize(mat3(modelMatrix) * n);
        vViewPosW = cameraPosition - wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform vec3 uCrackColor;
      uniform float uCrackGlow;
      uniform float uCrackScale;
      uniform float uSeamScale;
      uniform float uRimStrength;
      uniform vec3 uLightDir;
      uniform float uPhase;
      varying vec3 vNormalW;
      varying vec3 vViewPosW;
      varying vec3 vLocalPos;
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewPosW);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);
        float ndl = max(dot(N, L), 0.0);
        float spec = pow(max(dot(N, H), 0.0), 110.0) * 1.45;
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.4);

        vec3 col = uColor * (0.35 + ndl * 0.85) + vec3(0.75, 0.88, 1.0) * spec + uRimColor * fres * uRimStrength;

        if (uSeamScale > 0.0) {
          vec3 gp = abs(fract(vLocalPos * uSeamScale - 0.5) - 0.5);
          float seam = 1.0 - smoothstep(0.015, 0.045, min(gp.x, min(gp.y, gp.z)));
          col += uRimColor * seam * 0.16;
        }

        if (uCrackGlow > 0.001) {
          // Analytic crystalline fault lines via warped trig waves (zero noise)
          vec3 p = vLocalPos * uCrackScale;
          float f1 = abs(sin(p.y * 2.1 + sin(p.x * 3.4) * 0.72 + cos(p.z * 2.8) * 0.55));
          float f2 = abs(sin(p.x * 2.8 - p.z * 2.3 + sin(p.y * 3.9) * 0.65));
          float crack = (1.0 - smoothstep(0.0, 0.095, f1)) + (1.0 - smoothstep(0.0, 0.08, f2));
          float pulse = 0.8 + 0.2 * sin(uPhase * 1.6 + vLocalPos.y * 2.4);
          col += uCrackColor * clamp(crack, 0.0, 1.5) * uCrackGlow * pulse;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * Pure radial optical flare / star glow billboard shader (Gaussian + subtle Airy ring).
 */
export function createEmissiveGlowMaterial(THREE, opts = {}) {
  const {
    color = WORLD_HEX.H_BETA,
    coreColor = WORLD_HEX.WHITE_HOT,
    intensity = 2.6,
    falloff = 4.2,
    ringAmount = 0.0,
    blending = THREE.AdditiveBlending,
    depthWrite = false,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uCoreColor: { value: toColor(THREE, coreColor) },
      uIntensity: { value: intensity },
      uFalloff: { value: falloff },
      uRingAmount: { value: ringAmount },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      uniform float uIntensity;
      uniform float uFalloff;
      uniform float uRingAmount;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float core = exp(-r * r * (uFalloff * 2.6));
        float halo = exp(-r * uFalloff * 0.72) * smoothstep(1.0, 0.12, r);
        float dRing = (r - 0.56) * 14.0;
        float ring = exp(-dRing * dRing) * uRingAmount;
        float alpha = clamp((core * 1.15 + halo * 0.55 + ring * 0.6) * smoothstep(1.02, 0.78, r), 0.0, 1.0);
        vec3 col = (uCoreColor * core * 1.35 + uColor * (halo * 0.85 + ring * 0.9)) * uIntensity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending,
    depthWrite,
    side: THREE.DoubleSide,
  });
}

/**
 * Dual-layer crisp optical laser beam (white-hot filament core + tight Rec.2020 outer halo).
 * Default axis is +Y from -0.5 to +0.5; use setEndpoints(pA, pB) to position cleanly.
 */
export function createLaserBeamMesh(THREE, opts = {}) {
  const {
    length = 10,
    radiusCore = 0.025,
    radiusHalo = 0.14,
    coreColor = WORLD_HEX.WHITE_HOT,
    haloColor = WORLD_HEX.H_BETA,
    intensity = 2.8,
    radialSegments = 16,
  } = opts;

  const group = new THREE.Group();
  const coreGeo = new THREE.CylinderGeometry(radiusCore, radiusCore, 1, radialSegments, 1, true);
  const haloGeo = new THREE.CylinderGeometry(radiusHalo, radiusHalo, 1, radialSegments, 1, true);

  const makeBeamMat = (colHex, power, mult) => new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, colHex) },
      uIntensity: { value: intensity * mult },
      uPower: { value: power },
      uPhase: { value: 0 },
      uPulseSpeed: { value: 0 },
    },
    vertexShader: /* glsl */ `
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
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uPower;
      uniform float uPhase;
      uniform float uPulseSpeed;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        float facing = abs(dot(normalize(vNormalV), normalize(vViewPos)));
        float radial = pow(facing, uPower);
        float endFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        float pulse = uPulseSpeed > 0.0 ? (0.78 + 0.22 * sin(vUv.y * 16.0 - uPhase * uPulseSpeed)) : 1.0;
        float a = radial * endFade * pulse;
        gl_FragColor = vec4(uColor * a * uIntensity, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const coreMat = makeBeamMat(coreColor, 1.4, 1.35);
  const haloMat = makeBeamMat(haloColor, 3.1, 0.72);
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  group.add(haloMesh);
  group.add(coreMesh);
  group.scale.set(1, length, 1);

  return {
    group,
    coreMesh,
    haloMesh,
    coreMat,
    haloMat,
    setIntensity(v) {
      coreMat.uniforms.uIntensity.value = v * 1.35;
      haloMat.uniforms.uIntensity.value = v * 0.72;
    },
    setPhase(p, speed = 0) {
      coreMat.uniforms.uPhase.value = p;
      haloMat.uniforms.uPhase.value = p;
      coreMat.uniforms.uPulseSpeed.value = speed;
      haloMat.uniforms.uPulseSpeed.value = speed;
    },
    setColors(newCore, newHalo) {
      coreMat.uniforms.uColor.value.copy(toColor(THREE, newCore));
      haloMat.uniforms.uColor.value.copy(toColor(THREE, newHalo));
    },
    setEndpoints(pA, pB, radiusScale = 1) {
      const len = orientBetween(THREE, group, pA, pB);
      group.scale.set(radiusScale, Math.max(len, 0.001), radiusScale);
      return len;
    },
  };
}

/**
 * Crisp HDR circular star / spark Points ShaderMaterial reading aSize, aColor, aPhase.
 */
export function createStarPointsMaterial(THREE, opts = {}) {
  const {
    pointScale = 220.0,
    opacity = 1.0,
    twinkle = 0.16,
    maxSize = 64.0,
    minSize = 1.0,
    blending = THREE.AdditiveBlending,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uPointScale: { value: pointScale },
      uOpacity: { value: opacity },
      uPhase: { value: 0 },
      uTwinkle: { value: twinkle },
      uMaxSize: { value: maxSize },
      uMinSize: { value: minSize },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aPhase;
      uniform float uPointScale;
      uniform float uPhase;
      uniform float uTwinkle;
      uniform float uMaxSize;
      uniform float uMinSize;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = aColor;
        vTwinkle = 1.0 - uTwinkle * 0.5 + uTwinkle * 0.5 * sin(uPhase * 1.4 + aPhase * 6.28318);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 0.15);
        gl_PointSize = clamp(aSize * uPointScale / dist, uMinSize, uMaxSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 10.5);
        float halo = exp(-r2 * 2.8) * (1.0 - r2);
        float intensity = (core * 1.35 + halo * 0.55) * vTwinkle * uOpacity;
        gl_FragColor = vec4(vColor * intensity, intensity);
      }
    `,
    transparent: true,
    blending,
    depthWrite: false,
  });
}

/**
 * Analytic glowing contour-line + coordinate-grid terrain shader (zero random noise).
 * Ideal for Gradient Loss Landscapes, gravity wells, and architectural heightfields.
 */
export function createContourTerrainMaterial(THREE, opts = {}) {
  const {
    lowColor = WORLD_HEX.H_BETA,
    midColor = WORLD_HEX.H_GAMMA,
    highColor = WORLD_HEX.H_ALPHA,
    fillColor = 0x030712,
    contourSpacing = 0.55,
    gridSpacing = 2.0,
    contourGlow = 2.4,
    gridGlow = 0.45,
    heightMin = -2.0,
    heightMax = 8.0,
    fogNear = 18.0,
    fogFar = 95.0,
    fogColor = WORLD_HEX.VOID,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uLowColor: { value: toColor(THREE, lowColor) },
      uMidColor: { value: toColor(THREE, midColor) },
      uHighColor: { value: toColor(THREE, highColor) },
      uFillColor: { value: toColor(THREE, fillColor) },
      uFogColor: { value: toColor(THREE, fogColor) },
      uContourSpacing: { value: contourSpacing },
      uGridSpacing: { value: gridSpacing },
      uContourGlow: { value: contourGlow },
      uGridGlow: { value: gridGlow },
      uHeightMin: { value: heightMin },
      uHeightMax: { value: heightMax },
      uFogNear: { value: fogNear },
      uFogFar: { value: fogFar },
      uPhase: { value: 0 },
      uPulseOrigin: { value: new THREE.Vector3(0, 0, 0) },
      uPulseStrength: { value: 0.0 },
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

        // Anti-aliased elevation contours
        float hScaled = vWorldPos.y / max(uContourSpacing, 0.05);
        float cDist = abs(fract(hScaled - 0.5) - 0.5) / max(fwidth(hScaled), 0.001);
        float contour = 1.0 - smoothstep(0.4, 1.85, cDist);

        // Major contour every 4 levels
        float mScaled = hScaled * 0.25;
        float mDist = abs(fract(mScaled - 0.5) - 0.5) / max(fwidth(mScaled), 0.001);
        float major = 1.0 - smoothstep(0.45, 2.2, mDist);

        // Subtle XZ coordinate grid
        vec2 gScaled = vWorldPos.xz / max(uGridSpacing, 0.05);
        vec2 gDist = abs(fract(gScaled - 0.5) - 0.5) / max(fwidth(gScaled), vec2(0.001));
        float grid = 1.0 - smoothstep(0.4, 1.7, min(gDist.x, gDist.y));

        vec3 N = normalize(vNormalW);
        vec3 L = normalize(vec3(0.45, 0.82, 0.35));
        float ndl = max(dot(N, L), 0.0);
        float distToPulse = length(vWorldPos - uPulseOrigin);
        float localGlow = exp(-distToPulse * 0.28) * uPulseStrength;

        vec3 col = uFillColor * (0.65 + 0.55 * ndl) + lineCol * (0.045 * hNorm + 0.025 * ndl);
        col += lineCol * contour * uContourGlow * (0.55 + 0.45 * hNorm);
        col += mix(lineCol, vec3(1.0, 0.96, 0.9), 0.35) * major * uContourGlow * 0.85;
        col += uLowColor * grid * uGridGlow * (0.6 + 0.4 * ndl);
        col += vec3(0.85, 0.96, 1.0) * localGlow * (0.35 + contour * 1.45);

        // Subtle traveling contour scan wave driven by uPhase
        float dScan = (vWorldPos.y - (uHeightMin + fract(uPhase * 0.14) * (uHeightMax - uHeightMin))) * 1.8;
        float scan = exp(-dScan * dScan);
        col += uLowColor * scan * contour * 0.85;

        float fog = smoothstep(uFogNear, uFogFar, vViewDist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

/**
 * Crisp anti-aliased infinite-style coordinate grid plane fading into deep void.
 */
export function createGridFloorMaterial(THREE, opts = {}) {
  const {
    color = WORLD_HEX.H_BETA,
    majorColor = WORLD_HEX.WHITE_HOT,
    spacing = 2.0,
    majorEvery = 5.0,
    fadeRadius = 48.0,
    intensity = 0.75,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uMajorColor: { value: toColor(THREE, majorColor) },
      uSpacing: { value: spacing },
      uMajorEvery: { value: majorEvery },
      uFadeRadius: { value: fadeRadius },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uMajorColor;
      uniform float uSpacing;
      uniform float uMajorEvery;
      uniform float uFadeRadius;
      uniform float uIntensity;
      varying vec3 vWorldPos;
      void main() {
        vec2 p = vWorldPos.xz / max(uSpacing, 0.05);
        vec2 d = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), vec2(0.001));
        float minor = 1.0 - smoothstep(0.4, 1.65, min(d.x, d.y));
        vec2 pm = p / max(uMajorEvery, 1.0);
        vec2 dm = abs(fract(pm - 0.5) - 0.5) / max(fwidth(pm), vec2(0.001));
        float major = 1.0 - smoothstep(0.45, 2.0, min(dm.x, dm.y));
        float r = length(vWorldPos.xz);
        float fade = smoothstep(uFadeRadius, uFadeRadius * 0.16, r);
        vec3 col = (uColor * minor * 0.65 + uMajorColor * major * 1.15) * fade * uIntensity;
        float a = clamp(max(minor * 0.55, major) * fade * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Expanding optical shockwave ring with crisp chromatic leading edge.
 */
export function createShockwaveRing(THREE, opts = {}) {
  const {
    innerRadius = 0.62,
    outerRadius = 1.0,
    color = WORLD_HEX.GOLD,
    edgeColor = WORLD_HEX.H_BETA,
    segments = 96,
    intensity = 3.2,
  } = opts;

  const geo = new THREE.RingGeometry(innerRadius, outerRadius, segments, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uEdgeColor: { value: toColor(THREE, edgeColor) },
      uIntensity: { value: intensity },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uEdgeColor;
      uniform float uIntensity;
      uniform float uOpacity;
      varying vec2 vPos;
      void main() {
        float r = length(vPos);
        float t = clamp((r - ${innerRadius.toFixed(4)}) / ${Math.max(outerRadius - innerRadius, 0.001).toFixed(4)}, 0.0, 1.0);
        float sharp = pow(t, 3.8) * smoothstep(1.0, 0.90, t);
        float dInner = (t - 0.72) * 5.2;
        float inner = exp(-dInner * dInner) * 0.65;
        vec3 col = mix(uEdgeColor, uColor, smoothstep(0.25, 0.88, t));
        float a = clamp((sharp * 1.4 + inner) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col * a * uIntensity, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return {
    mesh,
    mat,
    update(progress, scaleMax = 14.0, opacityMul = 1.0) {
      const p = clamp(progress, 0, 1);
      const s = 0.25 + easeOutExpo(p) * scaleMax;
      mesh.scale.set(s, s, s);
      const fade = (1 - smoothstep(0.18, 1.0, p)) * opacityMul;
      mat.uniforms.uOpacity.value = fade;
      mesh.visible = fade > 0.005;
    },
  };
}

/**
 * Convenience additive radial glow billboard mesh.
 */
export function createGlowSprite(THREE, opts = {}) {
  const { size = 4.0, ...rest } = opts;
  const geo = new THREE.PlaneGeometry(size, size);
  const mat = createEmissiveGlowMaterial(THREE, rest);
  const mesh = new THREE.Mesh(geo, mat);
  return mesh;
}

// ---------------------------------------------------------------------------
// Pure-code procedural geometry builders
// ---------------------------------------------------------------------------

/**
 * Machined bevelled optical ring / lens barrel / Dyson flange via LatheGeometry.
 */
export function createBeveledRingGeometry(THREE, innerR, outerR, height, bevel = 0.04, segments = 96) {
  const h2 = height * 0.5;
  const b = Math.min(bevel, (outerR - innerR) * 0.28, h2 * 0.45);
  const pts = [
    new THREE.Vector2(innerR + b, -h2),
    new THREE.Vector2(outerR - b, -h2),
    new THREE.Vector2(outerR, -h2 + b),
    new THREE.Vector2(outerR, h2 - b),
    new THREE.Vector2(outerR - b, h2),
    new THREE.Vector2(innerR + b, h2),
    new THREE.Vector2(innerR, h2 - b),
    new THREE.Vector2(innerR, -h2 + b),
    new THREE.Vector2(innerR + b, -h2),
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.rotateX(Math.PI * 0.5); // align aperture facing +Z
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved scimitar blade geometry for mechanical camera iris diaphragm.
 */
export function createIrisBladeGeometry(THREE, innerR = 0.65, outerR = 3.25, arcRad = 0.92, thickness = 0.032) {
  const shape = new THREE.Shape();
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * arcRad;
    const r = lerp(innerR, outerR, Math.pow(t, 0.72));
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const tipAngle = arcRad + 0.34;
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const a = t * tipAngle;
    const r = lerp(innerR + 0.25, outerR * 1.01, Math.pow(t, 0.45)) * (1.0 - 0.14 * Math.sin(t * Math.PI));
    shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.28,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Elongated forged stadium-oval chain link via closed CatmullRomCurve3 TubeGeometry.
 */
export function createChainLinkGeometry(THREE, length = 0.72, width = 0.42, tubeR = 0.085, tubularSegs = 28, radialSegs = 10) {
  const hx = length * 0.5 - width * 0.5;
  const ry = width * 0.5;
  const pts = [];
  const capSteps = 6;
  for (let i = 0; i <= capSteps; i++) {
    const a = -Math.PI * 0.5 + (i / capSteps) * Math.PI;
    pts.push(new THREE.Vector3(hx + Math.cos(a) * ry, Math.sin(a) * ry, 0));
  }
  for (let i = 0; i <= capSteps; i++) {
    const a = Math.PI * 0.5 + (i / capSteps) * Math.PI;
    pts.push(new THREE.Vector3(-hx + Math.cos(a) * ry, Math.sin(a) * ry, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.25);
  return new THREE.TubeGeometry(curve, tubularSegs, tubeR, radialSegs, true);
}

/**
 * Parametric curved petal / wing / shell surface with exact vertex normals.
 */
export function createCurvedPetalGeometry(THREE, opts = {}) {
  const {
    length = 2.6,
    width = 0.95,
    arch = 0.55,
    cup = 0.26,
    tipTaper = 1.35,
    uSegs = 12,
    vSegs = 20,
  } = opts;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    const widthProfile = Math.sin(Math.pow(v, 0.72) * Math.PI) * (1.0 - 0.18 * Math.pow(v, tipTaper));
    const y = v * length;
    const zArch = Math.sin(v * Math.PI * 0.85) * arch - v * v * arch * 0.42;

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const sx = (u - 0.5) * 2.0;
      const x = sx * width * 0.5 * Math.max(widthProfile, 0.02);
      const z = zArch + (1.0 - sx * sx) * -cup * Math.sin(v * Math.PI);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const row = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to fill a BufferGeometry vertex attribute with deterministic ribbon points
 * from a sampling function fn(t) -> [x, y, z].
 */
export function createCurveTubeGeometry(THREE, sampleFn, steps = 48, radius = 0.04, radialSegs = 8, closed = false) {
  const pts = [];
  const denom = closed ? steps : Math.max(steps - 1, 1);
  for (let i = 0; i < steps; i++) {
    const t = i / denom;
    const p = sampleFn(t);
    pts.push(new THREE.Vector3(p[0], p[1], p[2]));
  }
  const curve = new THREE.CatmullRomCurve3(pts, closed);
  return new THREE.TubeGeometry(curve, steps, radius, radialSegs, closed);
}


// ===========================================================================
// V4 Pure-Code Procedural PBR Micro-Surface & Greeble Library
// All math is locked strictly to 3D surface/UV coordinates (ZERO film grain,
// ZERO screen-space noise, ZERO external textures, WebGL2 dFdx/dFdy safe).
// ===========================================================================

export const SURFACE_GLSL_COMMON = /* glsl */ `
float surfHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float surfHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float surfValueNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = surfHash21(i);
  float b = surfHash21(i + vec2(1.0, 0.0));
  float c = surfHash21(i + vec2(0.0, 1.0));
  float d = surfHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float surfFbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * surfValueNoise2(p);
    p = rot * p * 2.03;
    a *= 0.5;
  }
  return v;
}

float surfValueNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = surfHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = surfHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = surfHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = surfHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = surfHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = surfHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = surfHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = surfHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

float surfFbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * surfValueNoise3(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v;
}

// Returns vec3(f1, f2, cellId) — (f2 - f1) yields sharp porcelain crackle / basalt joints
vec3 surfVoronoi2(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float md1 = 8.0;
  float md2 = 8.0;
  float cid = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      float hx = surfHash21(n + g);
      float hy = surfHash21(n + g + vec2(17.13, 3.71));
      vec2 o = vec2(hx, hy) * 0.78 + 0.11;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
        cid = hx;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  return vec3(sqrt(md1), sqrt(md2), cid);
}

// Scale-invariant, bounded derivative bump mapping (ZERO explosion on close-up triangles)
vec3 perturbNormalDeriv(vec3 surfPos, vec3 surfNorm, float h, float strength) {
  float nLen = length(surfNorm);
  vec3 N = nLen > 1e-6 ? surfNorm / nLen : vec3(0.0, 1.0, 0.0);
  vec3 dPdx = dFdx(surfPos);
  vec3 dPdy = dFdy(surfPos);
  vec3 tX = dPdx - N * dot(dPdx, N);
  vec3 tY = dPdy - N * dot(dPdy, N);
  float lX = length(tX);
  float lY = length(tY);
  vec3 dirX = lX > 1e-5 ? tX / lX : vec3(0.0);
  vec3 dirY = lY > 1e-5 ? tY / lY : vec3(0.0);
  float gX = clamp(dFdx(h), -0.35, 0.35);
  float gY = clamp(dFdy(h), -0.35, 0.35);
  vec3 surfGrad = gX * dirX + gY * dirY;
  float gl = length(surfGrad);
  if (gl > 0.45) surfGrad *= (0.45 / gl);
  return normalize(N - surfGrad * clamp(strength, 0.0, 0.65));
}

// Anisotropic brushed metal height + sheen variation (fwidth Nyquist AA -> ZERO moire)
vec2 brushedMetalMicro(vec2 uv, float streakScale, float scratchScale) {
  float fU = max(fwidth(uv.x), 1e-5);
  float fV = max(fwidth(uv.y), 1e-5);
  float aa1 = 1.0 - smoothstep(0.10, 0.42, max(fU * 4.5, fV * streakScale));
  float aa2 = 1.0 - smoothstep(0.10, 0.42, max(fU * 11.0, fV * streakScale * 2.1));
  float aa3 = 1.0 - smoothstep(0.10, 0.42, max(fU * 2.2, fV * scratchScale));
  float s1 = mix(0.5, surfValueNoise2(vec2(uv.x * 4.5, uv.y * streakScale)), aa1);
  float s2 = mix(0.5, surfValueNoise2(vec2(uv.x * 11.0 + 3.1, uv.y * streakScale * 2.1)), aa2);
  float rawScratch = smoothstep(0.84, 0.98, surfValueNoise2(vec2(uv.x * 2.2, uv.y * scratchScale)));
  float scratch = mix(0.0, rawScratch, aa3);
  float h = (s1 * 0.6 + s2 * 0.4) * 0.78 + scratch * 0.22;
  float sheen = 0.86 + 0.28 * (s1 * 0.65 + s2 * 0.35 - 0.5) * 2.0 + scratch * 0.14;
  return vec2(h, sheen);
}

// Spacecraft armor seams + corner micro-rivets + per-panel ID (fwidth AA -> ZERO moire)
vec3 panelSeamsAndRivets(vec2 uv, float cols, float rows, float seamWidth, float rivetRadius) {
  vec2 g = uv * vec2(cols, rows);
  vec2 fw = max(fwidth(g), vec2(1e-5));
  float aaSeam = 1.0 - smoothstep(0.12, 0.48, max(fw.x, fw.y));
  float aaRivet = 1.0 - smoothstep(0.06, 0.22, max(fw.x, fw.y));
  vec2 id = floor(g);
  vec2 f = fract(g);
  float cellId = mix(0.5, surfHash21(id), aaSeam);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float sw = max(seamWidth, max(fw.x, fw.y) * 1.15);
  float seam = (1.0 - smoothstep(sw * 0.25, sw, edge)) * aaSeam;
  float inset = 0.11;
  vec2 rPos = abs(f - 0.5) - (0.5 - inset);
  float rd = length(rPos);
  float rivet = (1.0 - smoothstep(rivetRadius * 0.5, rivetRadius, rd)) * step(seam, 0.1) * aaRivet;
  return vec3(seam, rivet, cellId);
}

// 2x2 diagonal twill carbon fiber weave (smooth AA -> ZERO jagged moire)
vec2 carbonTwillMicro(vec2 uv, float scale) {
  vec2 g = uv * scale;
  float fw = max(fwidth(g.x), fwidth(g.y));
  float aa = 1.0 - smoothstep(0.14, 0.46, fw);
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float diag = mod(cell.x + cell.y, 4.0);
  float horiz = mix(0.5, step(diag, 1.5), aa);
  float sH = sin(f.y * 3.14159265) * (0.78 + 0.22 * cos(f.x * 3.14159265));
  float sV = sin(f.x * 3.14159265) * (0.78 + 0.22 * cos(f.y * 3.14159265));
  float strand = mix(0.55, horiz > 0.5 ? sH : sV, aa);
  return vec2(clamp(strand, 0.0, 1.0), horiz);
}

// Analytical PCB solder mask + copper traces + gold pads + via holes (fwidth AA)
vec3 pcbTraceSDF(vec2 uv, float scale) {
  vec2 g = uv * scale;
  float fw = max(fwidth(g.x), fwidth(g.y));
  float aa = 1.0 - smoothstep(0.16, 0.52, fw);
  vec2 id = floor(g);
  vec2 f = fract(g);
  float h = surfHash21(id);
  float pad = step(0.84, h) * (1.0 - smoothstep(0.18, 0.24, length(f - 0.5))) * aa;
  float viaHole = pad * (1.0 - smoothstep(0.06, 0.10, length(f - 0.5)));
  float traceH = step(0.28, h) * (1.0 - smoothstep(0.035, 0.075, abs(f.y - 0.5)));
  float traceV = step(0.56, h) * (1.0 - smoothstep(0.035, 0.075, abs(f.x - 0.5)));
  float diag = step(0.45, h) * step(h, 0.62) * (1.0 - smoothstep(0.035, 0.075, abs(f.x - f.y)));
  float copper = clamp(max(max(traceH, traceV), diag), 0.0, 1.0) * (1.0 - pad) * aa;
  return vec3(copper, pad, viaHole);
}

// Concentric CNC lathe turning grooves + optional diamond knurling (fwidth AA)
float latheKnurlBump(vec2 uv, float latheRings, float knurlCells) {
  float fU = max(fwidth(uv.x), 1e-5);
  float fV = max(fwidth(uv.y), 1e-5);
  float aaGroove = 1.0 - smoothstep(0.12, 0.42, fV * latheRings);
  float aaFine = 1.0 - smoothstep(0.12, 0.42, fV * latheRings * 2.4);
  float groove = mix(0.5, 0.5 + 0.5 * sin(uv.y * latheRings * 6.2831853), aaGroove);
  float fine = mix(0.5, 0.5 + 0.5 * sin(uv.y * latheRings * 15.0 + 1.3), aaFine);
  float lathe = groove * 0.72 + fine * 0.28;
  if (knurlCells <= 0.01) {
    return lathe;
  }
  float aaKnurl = 1.0 - smoothstep(0.12, 0.40, max(fU, fV * 0.6) * knurlCells);
  float d1 = abs(fract((uv.x + uv.y * 0.5) * knurlCells) - 0.5);
  float d2 = abs(fract((uv.x - uv.y * 0.5) * knurlCells) - 0.5);
  float knurl = mix(0.5, smoothstep(0.06, 0.40, min(d1, d2)), aaKnurl);
  return mix(lathe, knurl, 0.68);
}

// Analytic HDR studio light-box environment reflection (no external cube texture)
vec3 studioEnvReflect(vec3 R, float roughness) {
  vec3 r = normalize(R);
  float gloss = clamp(1.0 - roughness, 0.05, 1.0);
  float sharp = mix(2.5, 42.0, gloss * gloss);
  // Overhead cool silver skylight strip
  float sky = pow(max(r.y, 0.0), mix(1.4, 7.0, gloss)) * (0.45 + 0.55 * smoothstep(0.2, 0.9, 1.0 - abs(r.z)));
  // Left H-beta cyan softbox strip
  float cyanBox = pow(max(dot(r, normalize(vec3(-0.82, 0.36, 0.44))), 0.0), sharp * 0.45);
  // Right warm gold rim strip
  float goldBox = pow(max(dot(r, normalize(vec3(0.84, 0.24, -0.48))), 0.0), sharp * 0.52);
  // Overhead razor specular bar
  float topBar = pow(max(dot(r, normalize(vec3(0.12, 0.94, 0.32))), 0.0), sharp);
  // Subtle horizon line reflection (ground trough obsidian)
  float hor = exp(-(r.y * r.y) * mix(6.0, 28.0, gloss)) * 0.22;
  vec3 col = vec3(0.012, 0.018, 0.032) * (0.5 + 0.5 * r.y);
  col += vec3(0.55, 0.68, 0.88) * sky * 0.75;
  col += vec3(0.04, 0.85, 1.05) * cyanBox * mix(0.6, 1.45, gloss);
  col += vec3(1.15, 0.72, 0.26) * goldBox * mix(0.45, 1.15, gloss);
  col += vec3(1.4, 1.48, 1.6) * topBar * mix(0.5, 1.85, gloss);
  col += vec3(0.18, 0.34, 0.48) * hor;
  return col;
}
`;

export const SURFACE_INSTANCED_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 localP = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      localP = instanceMatrix * localP;
      n = mat3(instanceMatrix) * n;
    #endif
    vec4 wp = modelMatrix * localP;
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * V4 Anisotropic Brushed Metal PBR (titanium, forged steel, brass, lathe-turned rings).
 * Features directional micro-scratches, optional hammer dimples, radial brushing,
 * dFdx/dFdy bump mapping, analytical studio HDR softbox reflections & Fresnel edge wear.
 */
export function createAnisoMetalPBR(THREE, opts = {}) {
  const {
    color = 0x3b495d,
    specColor = 0xe8f4ff,
    rimColor = WORLD_HEX.H_BETA,
    roughness = 0.28,
    metalness = 0.92,
    streakScale = 220.0,
    scratchScale = 64.0,
    bumpStrength = 0.08,
    radial = false,
    hammerStrength = 0.0,
    envStrength = 0.95,
    wearStrength = 0.45,
    rimStrength = 0.72,
    ambient = 0.06,
    emissive = 0x000000,
    emissiveStrength = 0.0,
    side = THREE.FrontSide,
    backLightColor = WORLD_HEX.H_ALPHA,
    backLightStrength = 0.35,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uSpecColor: { value: toColor(THREE, specColor) },
      uRimColor: { value: toColor(THREE, rimColor) },
      uBackLightColor: { value: toColor(THREE, backLightColor) },
      uBackLightStrength: { value: backLightStrength },
      uRoughness: { value: roughness },
      uMetalness: { value: metalness },
      uStreakScale: { value: streakScale },
      uScratchScale: { value: scratchScale },
      uBumpStrength: { value: bumpStrength },
      uRadial: { value: radial ? 1.0 : 0.0 },
      uHammerStrength: { value: hammerStrength },
      uEnvStrength: { value: envStrength },
      uWearStrength: { value: wearStrength },
      uRimStrength: { value: rimStrength },
      uAmbient: { value: ambient },
      uEmissive: { value: toColor(THREE, emissive) },
      uEmissiveStrength: { value: emissiveStrength },
      uLightDir: { value: new THREE.Vector3(0.45, 0.76, 0.50).normalize() },
      uBackLightDir: { value: new THREE.Vector3(-0.62, -0.25, -0.74).normalize() },
    },
    vertexShader: SURFACE_INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${SURFACE_GLSL_COMMON}
      uniform vec3 uColor;
      uniform vec3 uSpecColor;
      uniform vec3 uRimColor;
      uniform vec3 uBackLightColor;
      uniform float uBackLightStrength;
      uniform float uRoughness;
      uniform float uMetalness;
      uniform float uStreakScale;
      uniform float uScratchScale;
      uniform float uBumpStrength;
      uniform float uRadial;
      uniform float uHammerStrength;
      uniform float uEnvStrength;
      uniform float uWearStrength;
      uniform float uRimStrength;
      uniform float uAmbient;
      uniform vec3 uEmissive;
      uniform float uEmissiveStrength;
      uniform vec3 uLightDir;
      uniform vec3 uBackLightDir;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec2 vUv;
      void main() {
        vec3 baseN = normalize(vNormalW);
        if (!gl_FrontFacing) baseN = -baseN;

        vec2 microUv = uRadial > 0.5
          ? vec2(length(vLocalPos.xy) > 1e-4 ? atan(vLocalPos.y, vLocalPos.x) * 0.95 : 0.0, length(vLocalPos.xy) * 2.4)
          : vUv;
        vec2 brush = brushedMetalMicro(microUv, uStreakScale, uScratchScale);
        float h = brush.x;
        if (uHammerStrength > 0.001) {
          vec2 hp = vLocalPos.xy * 6.0 + vLocalPos.z * 4.2;
          float aaH = 1.0 - smoothstep(0.14, 0.48, max(fwidth(hp.x), fwidth(hp.y)));
          vec3 hv = surfVoronoi2(hp);
          h = mix(h, 1.0 - hv.x * 1.25, uHammerStrength * aaH);
        }
        vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, uBumpStrength * 0.65);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);
        vec3 L1 = normalize(uLightDir);
        vec3 L2 = normalize(uBackLightDir);
        vec3 H1 = normalize(L1 + V);

        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float ndl1 = max(dot(N, L1), 0.0);
        float ndl2 = max(dot(N, L2), 0.0);
        float rough = clamp(uRoughness + (0.5 - brush.x) * 0.14, 0.08, 0.92);
        float specPow = mix(14.0, 128.0, (1.0 - rough) * (1.0 - rough));
        float spec1 = pow(max(dot(N, H1), 0.0), specPow) * brush.y;
        float fres = pow(1.0 - ndv, 3.2);
        float edgeWear = pow(1.0 - clamp(dot(baseN, V), 0.0, 1.0), 4.0) * uWearStrength;
        float cavityAo = 0.72 + 0.28 * brush.x;

        vec3 env = studioEnvReflect(R, rough) * uEnvStrength;
        vec3 albedo = mix(uColor, uSpecColor, edgeWear * 0.35) * brush.y * cavityAo;
        vec3 col = albedo * (uAmbient + ndl1 * (1.0 - uMetalness * 0.58));
        col += mix(uSpecColor, albedo * 1.6, uMetalness * 0.5) * spec1 * (0.95 + uMetalness * 1.35);
        col += env * mix(vec3(0.45), albedo * 2.2 + vec3(0.32), uMetalness);
        col += uBackLightColor * ndl2 * uBackLightStrength * 0.45;
        col += uRimColor * fres * uRimStrength * 0.65;
        col += uEmissive * uEmissiveStrength;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * V4 Glazed Bone-China Porcelain with Voronoi Ice-Crackle Relief & Kintsugi Seam Glow.
 */
export function createPorcelainCracklePBR(THREE, opts = {}) {
  const {
    color = WORLD_HEX.PORCELAIN,
    crackColor = WORLD_HEX.H_BETA,
    seamGlow = 0.35,
    crackleScale = 4.2,
    clearcoat = 0.92,
    bumpStrength = 0.14,
    lightDir = [0.42, 0.58, 0.70],
    side = THREE.DoubleSide,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uCrackColor: { value: toColor(THREE, crackColor) },
      uCrackGlow: { value: seamGlow },
      uCrackleScale: { value: crackleScale },
      uClearcoat: { value: clearcoat },
      uBumpStrength: { value: bumpStrength },
      uLightDir: { value: new THREE.Vector3(...lightDir).normalize() },
    },
    vertexShader: SURFACE_INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${SURFACE_GLSL_COMMON}
      uniform vec3 uColor;
      uniform vec3 uCrackColor;
      uniform float uCrackGlow;
      uniform float uCrackleScale;
      uniform float uClearcoat;
      uniform float uBumpStrength;
      uniform vec3 uLightDir;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec2 vUv;
      void main() {
        vec3 baseN = normalize(vNormalW);
        if (!gl_FrontFacing) baseN = -baseN;

        // Dual-scale Voronoi glaze ice-crackle (sparse museum-grade Song celadon porcelain, fwidth AA)
        vec2 p = vLocalPos.xy * uCrackleScale + vLocalPos.z * 0.9;
        float fwC = max(fwidth(p.x), fwidth(p.y));
        float aaC = 1.0 - smoothstep(0.12, 0.42, fwC);
        vec3 v1 = surfVoronoi2(p);
        float cWidth = max(0.032, fwC * 1.4);
        float crack = (1.0 - smoothstep(cWidth * 0.25, cWidth, v1.y - v1.x)) * aaC;
        float glazeRipple = surfFbm2(p * 0.95) * 0.06;
        float h = glazeRipple - crack * 0.45;

        vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, uBumpStrength * 0.65);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);
        vec3 R = reflect(-V, N);

        float ndl = max(dot(N, L), 0.0);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float diffuse = 0.14 + 0.72 * ndl;
        // Clearcoat glossy ceramic reflection (sharp secondary specular over matte clay crack)
        float coatSpec = pow(max(dot(N, H), 0.0), 140.0) * (1.0 - crack * 0.65) * uClearcoat * 1.5;
        vec3 env = studioEnvReflect(R, mix(0.08, 0.58, crack)) * uClearcoat * (1.0 - crack * 0.5);
        float sss = pow(1.0 - ndv, 3.0) * 0.25;
        float cellTint = 0.94 + 0.08 * v1.z;

        // Subtle warm-ivory/cool-porcelain micro tonal variation across crazed glaze cells
        vec3 baseCol = uColor * cellTint * mix(1.0, 0.78, crack * 0.55);
        vec3 col = baseCol * diffuse + env * 0.42 + vec3(1.0, 0.98, 0.96) * coatSpec;
        col += mix(uColor, uCrackColor, 0.35) * sss;
        // Restrained kintsugi / optical fracture inner glow along crackle + central split plane
        float splitEdge = 1.0 - smoothstep(0.0, 0.14, abs(vLocalPos.x));
        col += uCrackColor * (crack * uCrackGlow * 0.28 + splitEdge * uCrackGlow * 1.35);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * V4 Spacecraft / Architectural Armor Panel Cladding (seams, corner micro-rivets,
 * edge wear, cavity AO, subtle per-panel albedo variance & optional conduit slots).
 */
export function createArmorPanelPBR(THREE, opts = {}) {
  const {
    color = 0x0b101b,
    rimColor = WORLD_HEX.H_BETA,
    emissiveColor = WORLD_HEX.GOLD,
    cols = 4.0,
    rows = 3.0,
    seamWidth = 0.045,
    rivetRadius = 0.032,
    bumpStrength = 0.18,
    slotGlow = 0.0,
    metalness = 0.78,
    roughness = 0.34,
    side = THREE.FrontSide,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uRimColor: { value: toColor(THREE, rimColor) },
      uEmissiveColor: { value: toColor(THREE, emissiveColor) },
      uCols: { value: cols },
      uRows: { value: rows },
      uSeamWidth: { value: seamWidth },
      uRivetRadius: { value: rivetRadius },
      uBumpStrength: { value: bumpStrength },
      uSlotGlow: { value: slotGlow },
      uMetalness: { value: metalness },
      uRoughness: { value: roughness },
      uLightDir: { value: new THREE.Vector3(0.45, 0.76, 0.46).normalize() },
      uPhase: { value: 0 },
    },
    vertexShader: SURFACE_INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${SURFACE_GLSL_COMMON}
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform vec3 uEmissiveColor;
      uniform float uCols;
      uniform float uRows;
      uniform float uSeamWidth;
      uniform float uRivetRadius;
      uniform float uBumpStrength;
      uniform float uSlotGlow;
      uniform float uMetalness;
      uniform float uRoughness;
      uniform vec3 uLightDir;
      uniform float uPhase;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec2 vUv;
      void main() {
        vec3 baseN = normalize(vNormalW);
        if (!gl_FrontFacing) baseN = -baseN;

        vec3 pan = panelSeamsAndRivets(vUv, uCols, uRows, uSeamWidth, uRivetRadius);
        vec2 micro = brushedMetalMicro(vUv, 140.0, 42.0);
        float h = (micro.x * 0.16) - pan.x * 0.85 + pan.y * 0.52;
        vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, uBumpStrength);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);
        vec3 R = reflect(-V, N);

        float ndl = max(dot(N, L), 0.0);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float rough = clamp(uRoughness + (pan.z - 0.5) * 0.12, 0.14, 0.85);
        float spec = pow(max(dot(N, H), 0.0), mix(18.0, 96.0, 1.0 - rough)) * (1.0 - pan.x * 0.8);
        float fres = pow(1.0 - ndv, 3.2);
        float ao = mix(1.0, 0.25, pan.x);

        vec3 base = uColor * (0.78 + 0.44 * pan.z) * ao;
        vec3 env = studioEnvReflect(R, rough) * mix(0.35, 0.92, uMetalness) * ao;
        vec3 col = base * (0.18 + 0.82 * ndl) + env + vec3(0.75, 0.88, 1.0) * spec * 1.15;
        col += uRimColor * fres * 0.72;
        // Edge-bright highlight on raised rivets
        col += vec3(0.55, 0.65, 0.8) * pan.y * (0.35 + ndl * 0.65);

        if (uSlotGlow > 0.001) {
          float pulse = 0.75 + 0.25 * sin(uPhase * 1.2 + pan.z * 6.28318);
          float litSeam = pan.x * step(0.66, pan.z);
          col += uEmissiveColor * litSeam * uSlotGlow * pulse;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * V4 2x2 Diagonal Twill Carbon Fiber Weave PBR (high-gloss clearcoat resin + orthogonal sheen).
 */
export function createCarbonFiberPBR(THREE, opts = {}) {
  const {
    baseColor = 0x0c0e14,
    weaveScale = 28.0,
    rimColor = WORLD_HEX.H_BETA,
    bumpStrength = 0.14,
    clearcoat = 0.88,
    side = THREE.FrontSide,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: toColor(THREE, baseColor) },
      uWeaveScale: { value: weaveScale },
      uRimColor: { value: toColor(THREE, rimColor) },
      uBumpStrength: { value: bumpStrength },
      uClearcoat: { value: clearcoat },
      uLightDir: { value: new THREE.Vector3(0.4, 0.72, 0.56).normalize() },
    },
    vertexShader: SURFACE_INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${SURFACE_GLSL_COMMON}
      uniform vec3 uBaseColor;
      uniform float uWeaveScale;
      uniform vec3 uRimColor;
      uniform float uBumpStrength;
      uniform float uClearcoat;
      uniform vec3 uLightDir;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vec3 baseN = normalize(vNormalW);
        if (!gl_FrontFacing) baseN = -baseN;
        vec2 tw = carbonTwillMicro(vUv, uWeaveScale);
        vec3 N = perturbNormalDeriv(vWorldPos, baseN, tw.x, uBumpStrength);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);
        vec3 R = reflect(-V, N);
        float ndl = max(dot(N, L), 0.0);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float specFiber = pow(max(dot(N, H), 0.0), 42.0) * (tw.y > 0.5 ? 1.2 : 0.45);
        float coat = pow(max(dot(baseN, H), 0.0), 120.0) * uClearcoat * 1.1;
        vec3 env = studioEnvReflect(R, 0.14) * uClearcoat * 0.65;
        vec3 albedo = uBaseColor * (0.48 + 0.92 * tw.x);
        vec3 col = albedo * (0.2 + 0.8 * ndl) + vec3(0.45, 0.55, 0.72) * specFiber + vec3(0.9, 0.96, 1.0) * coat + env;
        col += uRimColor * pow(1.0 - ndv, 3.4) * 0.62;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * V4 Layered Basalt / Canyon Rock Strata PBR with Dual-Scale Sedimentary Micro-Normals.
 */
export function createRockStrataPBR(THREE, opts = {}) {
  const {
    color = 0x0b0e14,
    strataColor = 0x1a2433,
    rimColor = WORLD_HEX.H_BETA,
    strataFreq = 1.6,
    scale = 1.2,
    bumpStrength = 0.24,
    side = THREE.FrontSide,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: toColor(THREE, color) },
      uStrataColor: { value: toColor(THREE, strataColor) },
      uRimColor: { value: toColor(THREE, rimColor) },
      uStrataFreq: { value: strataFreq },
      uScale: { value: scale },
      uBumpStrength: { value: bumpStrength },
      uLightDir: { value: new THREE.Vector3(0.45, 0.75, 0.48).normalize() },
    },
    vertexShader: SURFACE_INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${SURFACE_GLSL_COMMON}
      uniform vec3 uColor;
      uniform vec3 uStrataColor;
      uniform vec3 uRimColor;
      uniform float uStrataFreq;
      uniform float uScale;
      uniform float uBumpStrength;
      uniform vec3 uLightDir;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      void main() {
        vec3 baseN = normalize(vNormalW);
        vec3 p = vLocalPos * uScale;
        float warp = surfFbm3(p * 1.15);
        float layer = 0.5 + 0.5 * sin(p.y * uStrataFreq * 6.28318 + warp * 5.0);
        float grit = surfFbm3(p * 4.5);
        float h = layer * 0.65 + grit * 0.35;
        vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, uBumpStrength);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);
        float ndl = max(dot(N, L), 0.0);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float mineral = pow(max(dot(N, H), 0.0), 48.0) * step(0.62, grit) * 0.75;
        vec3 albedo = mix(uColor, uStrataColor, layer * 0.75 + grit * 0.25);
        vec3 col = albedo * (0.14 + 0.86 * ndl) + vec3(0.55, 0.78, 1.0) * mineral;
        col += uRimColor * pow(1.0 - ndv, 3.6) * 0.55;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * V4 Optical Precision PCB Micro-Surface (matte solder mask + etched copper + gold pads/vias).
 */
export function createPCBMicroPBR(THREE, opts = {}) {
  const {
    maskColor = 0x051814,
    copperColor = 0xc88838,
    padColor = WORLD_HEX.GOLD,
    scale = 12.0,
    bumpStrength = 0.16,
    pulseStrength = 0.4,
    side = THREE.FrontSide,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uMaskColor: { value: toColor(THREE, maskColor) },
      uCopperColor: { value: toColor(THREE, copperColor) },
      uPadColor: { value: toColor(THREE, padColor) },
      uScale: { value: scale },
      uBumpStrength: { value: bumpStrength },
      uPulseStrength: { value: pulseStrength },
      uPhase: { value: 0 },
      uLightDir: { value: new THREE.Vector3(0.38, 0.82, 0.42).normalize() },
    },
    vertexShader: SURFACE_INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${SURFACE_GLSL_COMMON}
      uniform vec3 uMaskColor;
      uniform vec3 uCopperColor;
      uniform vec3 uPadColor;
      uniform float uScale;
      uniform float uBumpStrength;
      uniform float uPulseStrength;
      uniform float uPhase;
      uniform vec3 uLightDir;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vec3 baseN = normalize(vNormalW);
        vec3 pcb = pcbTraceSDF(vUv, uScale);
        float h = pcb.x * 0.42 + pcb.y * 0.72 - pcb.z * 0.95;
        vec3 N = perturbNormalDeriv(vWorldPos, baseN, h, uBumpStrength);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);
        vec3 R = reflect(-V, N);
        float ndl = max(dot(N, L), 0.0);
        vec3 albedo = mix(uMaskColor, uCopperColor, pcb.x * 0.82);
        albedo = mix(albedo, uPadColor, pcb.y * (1.0 - pcb.z));
        albedo = mix(albedo, vec3(0.01, 0.01, 0.015), pcb.z);
        float rough = mix(0.45, 0.16, max(pcb.x, pcb.y));
        float spec = pow(max(dot(N, H), 0.0), mix(24.0, 120.0, 1.0 - rough));
        vec3 env = studioEnvReflect(R, rough) * mix(0.28, 0.95, max(pcb.x, pcb.y));
        float pulse = 0.5 + 0.5 * sin(vUv.x * 16.0 - uPhase * 2.5);
        vec3 col = albedo * (0.18 + 0.82 * ndl) + env + vec3(1.0, 0.92, 0.72) * spec * 1.1;
        col += uPadColor * pcb.x * pulse * uPulseStrength;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
  });
}

/**
 * V4 Cut Gemstone / Optical Glass Facet Micro-Striation PBR (subtle thin-film iridescence).
 */
export function createCrystalFacetPBR(THREE, opts = {}) {
  const {
    baseColor = 0x051022,
    rimColor = WORLD_HEX.H_BETA,
    iridColor = WORLD_HEX.H_ALPHA,
    facetScale = 9.0,
    opacity = 0.72,
    boost = 1.9,
    side = THREE.DoubleSide,
    blending = THREE.AdditiveBlending,
    depthWrite = false,
  } = opts;

  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: toColor(THREE, baseColor) },
      uRimColor: { value: toColor(THREE, rimColor) },
      uIridColor: { value: toColor(THREE, iridColor) },
      uFacetScale: { value: facetScale },
      uOpacity: { value: opacity },
      uBoost: { value: boost },
      uPhase: { value: 0 },
    },
    vertexShader: SURFACE_INSTANCED_VERT,
    fragmentShader: /* glsl */ `
      ${SURFACE_GLSL_COMMON}
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform vec3 uIridColor;
      uniform float uFacetScale;
      uniform float uOpacity;
      uniform float uBoost;
      uniform float uPhase;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec2 vUv;
      void main() {
        vec3 baseN = normalize(vNormalW);
        if (!gl_FrontFacing) baseN = -baseN;
        vec3 fv = surfVoronoi2(vUv * uFacetScale);
        float rib = 1.0 - smoothstep(0.01, 0.08, fv.y - fv.x);
        float striation = sin((vUv.y * 28.0 + vUv.x * 8.0) * 6.28318) * 0.12;
        vec3 N = perturbNormalDeriv(vWorldPos, baseN, fv.x * 0.5 + rib * 0.4 + striation, 0.18);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(1.0 - ndv, 2.6);
        vec3 irid = mix(uRimColor, uIridColor, 0.5 + 0.5 * sin(ndv * 11.0 + fv.z * 6.283 + uPhase * 0.4));
        vec3 env = studioEnvReflect(R, 0.12) * 0.85;
        vec3 col = uBaseColor * 0.6 + env * 0.55 + irid * (fres * uBoost + rib * 0.9);
        float a = clamp((0.18 + fres * 0.78 + rib * 0.25) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col * a, a);
      }
    `,
    transparent: true,
    blending,
    depthWrite,
    side,
  });
}
