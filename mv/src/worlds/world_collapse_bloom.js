/**
 * world_collapse_bloom.js — V3 Narrative 3D Wonder Worlds (Act III, Bridge, Act IV & Outro)
 * Coverage: S28–S55 (73.20s → 149.80s); S56–S58 GALLERY_FINALE handed back to act5_dawn.js.
 *
 * Strict Guarantees:
 * - 100% procedural Three.js + GLSL + BufferGeometry; ZERO images, textures, or external URLs.
 * - ZERO random noise / film grain; ultra-clean optical glass & deep pitch-black voids.
 * - ZERO nondeterministic RNG or wall-clock APIs; deterministic seeded mulberry32 PRNG.
 * - Continuous motion driven strictly by monotonic integrated state.energyPhase.
 * - Safe GLSL math guards (no NaN normals on zero-scale, no pow(<=0, p), no div-by-zero).
 *
 * Export Contract:
 *   createWorldCollapseBloom(ctx) -> {
 *     worlds: { [worldId]: { init(scene, ctx), enter(scene), leave(scene), update(state, info) } },
 *     getShotWorldId(shot),
 *     dispose()
 *   }
 */

// ---------------------------------------------------------------------------
// Deterministic math, PRNG & easing utilities
// ---------------------------------------------------------------------------

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const denom = Math.abs(edge1 - edge0) < 1e-6 ? 1e-6 : edge1 - edge0;
  const t = clamp((x - edge0) / denom, 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(edge0, edge1, x) {
  const denom = Math.abs(edge1 - edge0) < 1e-6 ? 1e-6 : edge1 - edge0;
  const t = clamp((x - edge0) / denom, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function ignitionSnap(x) {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3.4);
}

function massInertia(x) {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 2.3);
}

function collapsePinch(x) {
  const t = clamp(x, 0, 1);
  return t * t * (2.6 - 1.6 * t);
}

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash11(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function safeNormVec3(x, y, z, fallbackY = 1) {
  const l = Math.hypot(x, y, z);
  if (l < 1e-5) return [0, fallbackY, 0];
  return [x / l, y / l, z / l];
}

// ---------------------------------------------------------------------------
// V4 Procedural Micro-Surface PBR GLSL Library (100% pure analytic math!)
// - Zero image textures, zero external URLs, zero full-screen random noise.
// - Smooth object-anchored micro-structures: brushed steel, panel seams,
//   rivets, silicon wafer photolithography, emerald/gold PCB solder mask,
//   thin-film dichroic interference, and procedural IMAX studio IBL reflection.
// - Strictly guarded against pow(negative, p) and reversed smoothstep(hi, lo).
// ---------------------------------------------------------------------------
const MICRO_PBR_GLSL = /* glsl */ `
float mpHash21(vec2 p) {
  vec2 q = fract(p * vec2(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}
float mpNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mpHash21(i), mpHash21(i + vec2(1.0, 0.0)), u.x),
    mix(mpHash21(i + vec2(0.0, 1.0)), mpHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float mpBrushed(vec2 uv, float freqY, float stretchX) {
  float n1 = mpNoise2(vec2(uv.x * stretchX, uv.y * freqY));
  float n2 = 0.5 + 0.5 * sin(uv.y * freqY * 3.14159 + n1 * 2.1);
  return mix(n1, n2, 0.45);
}
// Returns vec2(seamMask, rivetMask) for armor plating & machined cabinets
vec2 mpPanelSeam(vec2 uv, vec2 cells, float width) {
  vec2 gv = fract(uv * cells);
  vec2 dEdge = min(gv, 1.0 - gv);
  float seam = 1.0 - smoothstep(0.0, width, min(dEdge.x, dEdge.y));
  vec2 corner = abs(gv - 0.5) - (0.5 - width * 3.1);
  float rDist = length(corner);
  float rivet = 1.0 - smoothstep(width * 0.65, width * 1.15, rDist);
  return vec2(clamp(seam, 0.0, 1.0), clamp(rivet, 0.0, 1.0));
}
// Pure analytic thin-film dichroic interference spectrum
vec3 mpThinFilm(float ndv, float thick) {
  float delta = 6.28318 * thick * (0.65 + 0.35 * clamp(ndv, 0.0, 1.0));
  return 0.5 + 0.5 * cos(delta + vec3(0.0, 2.094, 4.188));
}
// Procedural IMAX studio IBL reflection (overhead silver softbox + cyan/gold rims)
vec3 mpStudioEnv(vec3 R) {
  vec3 Rn = R / max(length(R), 1e-5);
  float up = smoothstep(0.18, 0.92, Rn.y);
  float horiz = exp(-(Rn.y * Rn.y) * 9.0);
  float leftCyan = smoothstep(-0.15, 0.78, -Rn.x) * horiz;
  float rightGold = smoothstep(-0.15, 0.78, Rn.x) * horiz;
  float keyBox = smoothstep(0.68, 0.94, dot(Rn, normalize(vec3(-0.32, 0.78, 0.54))));
  vec3 col = vec3(0.014, 0.020, 0.032)
    + vec3(0.26, 0.32, 0.42) * up * 0.65
    + vec3(0.04, 0.76, 1.00) * leftCyan * 0.62
    + vec3(1.00, 0.68, 0.22) * rightGold * 0.48
    + vec3(0.95, 0.98, 1.00) * keyBox * 1.45;
  return col;
}
// Silicon wafer photolithography SDF (die grid + bus lines + fiducials)
vec2 mpWaferSDF(vec2 uv) {
  vec2 die = fract(uv * vec2(8.0, 6.0));
  vec2 dB = min(die, 1.0 - die);
  float lane = 1.0 - smoothstep(0.0, 0.045, min(dB.x, dB.y));
  vec2 sub = fract(die * 4.0);
  vec2 sB = min(sub, 1.0 - sub);
  float trace = (1.0 - smoothstep(0.0, 0.06, min(sB.x, sB.y))) * (1.0 - lane);
  float pad = step(0.18, die.x) * step(die.x, 0.82) * step(0.22, die.y) * step(die.y, 0.78);
  return vec2(clamp(lane + trace * 0.35, 0.0, 1.0), pad * (1.0 - lane));
}
// Authentic black-gold / deep-emerald PCB solder mask, copper traces, pads & vias
vec3 mpPcbSDF(vec2 wp) {
  vec2 cell = fract(wp * 0.72);
  vec2 id = floor(wp * 0.72);
  float h = mpHash21(id);
  vec2 d = abs(cell - 0.5);
  float busX = (1.0 - smoothstep(0.018, 0.042, abs(cell.x - 0.25))) + (1.0 - smoothstep(0.018, 0.042, abs(cell.x - 0.75)));
  float busY = (1.0 - smoothstep(0.018, 0.042, abs(cell.y - 0.35)));
  float diagTrace = 1.0 - smoothstep(0.018, 0.040, abs((cell.x - cell.y) + (h > 0.5 ? 0.12 : -0.12)));
  float traces = clamp((h > 0.35 ? busX * 0.85 : 0.0) + (h < 0.7 ? busY * 0.75 : 0.0) + diagTrace * 0.55, 0.0, 1.0);
  // Gold solder pads & dark drill vias at regular pin intersections
  vec2 pinUv = fract(wp * 2.16) - 0.5;
  float pinDist = length(pinUv);
  float goldPad = (1.0 - smoothstep(0.14, 0.185, pinDist)) * step(0.55, mpHash21(floor(wp * 2.16) + 7.3));
  float viaHole = (1.0 - smoothstep(0.05, 0.085, pinDist)) * goldPad;
  float silk = (1.0 - smoothstep(0.465, 0.495, max(d.x, d.y))) * 0.28;
  return vec3(traces, goldPad - viaHole, silk + viaHole * 0.0);
}
`;

function extractTiming(state, info, defaultStart = 74.08, defaultEnd = 77.86) {
  const shot = info?.shot || state?.shot || {};
  const t = Number.isFinite(state?.t) ? state.t : defaultStart;
  const start = Number.isFinite(shot.start) ? shot.start : defaultStart;
  const end = Number.isFinite(shot.end) && shot.end > start ? shot.end : defaultEnd;
  const dur = Math.max(end - start, 0.05);
  const localTime = Number.isFinite(info?.localTime)
    ? info.localTime
    : Number.isFinite(shot.localTime)
    ? shot.localTime
    : clamp(t - start, 0, dur);
  const u = clamp(
    Number.isFinite(info?.localNorm)
      ? info.localNorm
      : Number.isFinite(shot.localNorm)
      ? shot.localNorm
      : localTime / dur,
    0,
    1
  );
  // Strictly monotonic integrated phase — NEVER multiply transient kick * t!
  const rawPhase = Number.isFinite(state?.energyPhase)
    ? state.energyPhase
    : Number.isFinite(shot.energyPhase)
    ? shot.energyPhase
    : Number.isFinite(state?.simTime)
    ? state.simTime
    : t;
  const kick = clamp(state?.kickStrike ?? state?.kickPulse ?? shot.kickStrike ?? state?.audio?.kick ?? 0, 0, 1.35);
  const snare = clamp(state?.snareStrike ?? state?.snarePulse ?? shot.snareStrike ?? state?.audio?.snare ?? 0, 0, 1.35);
  const energy = clamp(state?.audio?.energy ?? shot.energy ?? 0.75, 0, 1);
  const tension = clamp(state?.audio?.tension ?? energy, 0, 1);
  const beatPulse = clamp(state?.beatPulse ?? kick, 0, 1.2);
  const shotId = String(info?.shotId || shot.id || '');
  const chopIndex = Number.isFinite(shot.chopIndex) ? shot.chopIndex : -1;
  return { t, ph: rawPhase * 0.42, rawPhase, u, localTime, dur, kick, snare, beatPulse, energy, tension, shotId, chopIndex, shot };
}

function makeTracker(externalRegister) {
  const list = [];
  return {
    track(res) {
      if (res && typeof res.dispose === 'function') {
        list.push(res);
        if (typeof externalRegister === 'function') {
          externalRegister(res);
        }
      }
      return res;
    },
    disposeAll() {
      for (let i = 0; i < list.length; i++) {
        try {
          list[i].dispose();
        } catch (_err) {
          // Ignore double-dispose from external registry
        }
      }
      list.length = 0;
    },
  };
}

// Pure-JS BufferGeometry merger supporting position, normal, uv, and custom float attributes.
function mergeGeometries(THREE, specs) {
  let totalVerts = 0;
  const extraNames = new Set();
  const normalized = specs.map((item) => {
    const g = item.geo.index ? item.geo.toNonIndexed() : item.geo;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const posAttr = g.getAttribute('position');
    totalVerts += posAttr.count;
    if (item.attrs) {
      for (const k of Object.keys(item.attrs)) extraNames.add(k);
    }
    return { g, count: posAttr.count, attrs: item.attrs || {}, disposeClone: Boolean(item.geo.index) };
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const extras = {};
  for (const name of extraNames) {
    const sample = normalized.find((n) => n.attrs[name] !== undefined)?.attrs[name];
    const size = Array.isArray(sample) ? sample.length : 1;
    extras[name] = { size, arr: new Float32Array(totalVerts * size) };
  }

  let offset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const { g, count, attrs, disposeClone } = normalized[i];
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    positions.set(p.array, offset * 3);
    normals.set(n.array, offset * 3);
    if (u) {
      uvs.set(u.array, offset * 2);
    }
    for (const name of extraNames) {
      const ex = extras[name];
      const val = attrs[name];
      if (val === undefined) continue;
      if (ex.size === 1) {
        const s = Array.isArray(val) ? val[0] : val;
        for (let v = 0; v < count; v++) ex.arr[offset + v] = s;
      } else {
        for (let v = 0; v < count; v++) {
          const base = (offset + v) * ex.size;
          for (let c = 0; c < ex.size; c++) ex.arr[base + c] = val[c] ?? 0;
        }
      }
    }
    offset += count;
    if (disposeClone) g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  for (const name of extraNames) {
    merged.setAttribute(name, new THREE.BufferAttribute(extras[name].arr, extras[name].size));
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Shared procedural geometry builders
// ---------------------------------------------------------------------------

// Authentic double-loop rounded-stadium wire paperclip using CatmullRomCurve3 + TubeGeometry
function buildPaperclipGeometry(THREE, track) {
  const pts = [
    // Outer loop left leg ascending
    new THREE.Vector3(-0.20, -0.32, 0.00),
    new THREE.Vector3(-0.20, 0.06, 0.00),
    new THREE.Vector3(-0.20, 0.36, 0.00),
    // Top wide semicircle
    new THREE.Vector3(-0.18, 0.49, 0.005),
    new THREE.Vector3(-0.09, 0.56, 0.010),
    new THREE.Vector3(0.02, 0.56, 0.010),
    new THREE.Vector3(0.11, 0.49, 0.005),
    // Outer right leg descending
    new THREE.Vector3(0.14, 0.35, 0.00),
    new THREE.Vector3(0.14, -0.05, 0.00),
    new THREE.Vector3(0.14, -0.40, 0.00),
    // Bottom large semicircle
    new THREE.Vector3(0.12, -0.52, -0.006),
    new THREE.Vector3(0.01, -0.57, -0.012),
    new THREE.Vector3(-0.10, -0.51, -0.006),
    // Inner left leg ascending
    new THREE.Vector3(-0.12, -0.36, 0.00),
    new THREE.Vector3(-0.12, 0.02, 0.004),
    new THREE.Vector3(-0.12, 0.32, 0.004),
    // Inner top tight arc
    new THREE.Vector3(-0.09, 0.42, 0.012),
    new THREE.Vector3(-0.02, 0.45, 0.014),
    new THREE.Vector3(0.05, 0.41, 0.012),
    // Innermost right tail descending
    new THREE.Vector3(0.06, 0.28, 0.006),
    new THREE.Vector3(0.06, -0.08, 0.006),
    new THREE.Vector3(0.06, -0.30, 0.006),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
  return track(new THREE.TubeGeometry(curve, 28, 0.028, 6, false));
}

// Closed double-curved sculpted 3D crystal lotus petal with central midrib ridge & crisp bevel thickness
function buildCrystalPetalGeometry(THREE, track, length = 3.2, maxWidth = 0.88, archHeight = 0.72, thickness = 0.085) {
  const segU = 22; // base -> apex
  const segV = 8;  // across half-width mirrored -> closed lens
  const cols = segV * 2;
  const rows = segU + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  // Two surfaces (top convex faceted ridge + bottom shallow concave keel) meeting tightly at razor edges
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let i = 0; i < rows; i++) {
      const u = i / segU; // 0 = base, 1 = sharp apex
      // Botanical tear-drop silhouette width envelope
      const wEnv = Math.sin(Math.pow(u, 0.68) * Math.PI) * (1.0 - 0.14 * u * u);
      const halfW = maxWidth * 0.5 * Math.max(wEnv, 0.015 * (1 - u));
      // Graceful S-arch rising outward then curling softly open at tip
      const z = u * length;
      const spineY = Math.sin(u * Math.PI * 0.88) * archHeight - Math.pow(u, 2.3) * archHeight * 0.35;
      // Local thickness peaks near midrib and vanishes strictly at tip/edges
      const thickEnv = Math.sin(Math.pow(u, 0.65) * Math.PI) * thickness;

      for (let j = 0; j <= cols; j++) {
        const s = (j / cols) * 2 - 1; // -1..+1
        const absS = Math.abs(s);
        // Slight cupped upward spoon curvature + sharp midrib ridge
        const cup = s * s * (0.28 * maxWidth * wEnv);
        const ridge = (1.0 - Math.pow(absS, 0.72)) * thickEnv * (sign > 0 ? 1.15 : 0.62);
        const x = s * halfW;
        const y = spineY + cup + sign * ridge;
        positions.push(x, y, z);
        uvs.push(s * 0.5 + 0.5, u);
      }
    }
  }

  const stride = cols + 1;
  const sideVerts = rows * stride;
  for (let side = 0; side < 2; side++) {
    const base = side * sideVerts;
    for (let i = 0; i < segU; i++) {
      for (let j = 0; j < cols; j++) {
        const a = base + i * stride + j;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (side === 0) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return track(geo);
}

// Dual-layer HDR optical laser beam (tight incandescent white core + Rec.2020 outer glow sheath)
function createDualLaser(THREE, track, length, radius, hexColor, hdrGain = 3.2) {
  const holder = new THREE.Group();
  const outerGeo = track(new THREE.CylinderGeometry(radius * 3.1, radius * 3.1, length, 10, 1, true));
  const coreGeo = track(new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, length, 8, 1, true));

  const outerMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uGain: { value: hdrGain * 0.42 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          vec3 nRaw = normalMatrix * normal;
          vNormalV = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uGain;
        uniform float uOpacity;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        varying vec2 vUv;
        void main() {
          vec3 V = vViewPos / max(length(vViewPos), 1e-5);
          float falloff = pow(max(abs(dot(normalize(vNormalV), V)), 0.0), 2.4);
          float endFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
          float a = falloff * endFade * uOpacity;
          gl_FragColor = vec4(uColor * uGain * a, a);
        }
      `,
    })
  );

  const coreMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uGain: { value: hdrGain },
        uOpacity: { value: 1.0 },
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
        uniform float uGain;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float endFade = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.96, 1.0, vUv.y));
          vec3 col = mix(uColor, vec3(1.0, 0.99, 0.96), 0.72) * uGain * endFade * uOpacity;
          gl_FragColor = vec4(col, endFade * uOpacity);
        }
      `,
    })
  );

  holder.add(new THREE.Mesh(outerGeo, outerMat));
  holder.add(new THREE.Mesh(coreGeo, coreMat));
  return { holder, outerMat, coreMat };
}

// Reusable circular crisp glow sprite shader for Points (ZERO noise, analytic radial optics)
function createOpticalPointMat(THREE, track, sizePx = 8.0) {
  return track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: 1.0 },
        uSize: { value: sizePx },
        uGain: { value: 2.2 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute vec3 aColor;
        attribute float aAlpha;
        uniform float uPixelRatio;
        uniform float uSize;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(-mv.z, 0.35);
          gl_PointSize = clamp((uSize * aSize * uPixelRatio * 18.0) / dist, 1.0, 96.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uGain;
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 10.0);
          float halo = pow(max(1.0 - d, 0.0), 3.0) * 0.45;
          float a = (core + halo) * vAlpha * uOpacity;
          vec3 col = mix(vColor, vec3(1.0, 0.99, 0.97), core * 0.65) * uGain * a;
          gl_FragColor = vec4(col, a);
        }
      `,
    })
  );
}

// Uniform world lifecycle envelope
function createWorldEnvelope(THREE, externalRegister, builder) {
  let group = null;
  let initialized = false;
  let api = null;
  const tracker = makeTracker(externalRegister);

  return {
    init(scene, initCtx) {
      if (initialized) return;
      const T = initCtx?.THREE || THREE;
      group = new T.Group();
      group.visible = false;
      api = builder({ THREE: T, group, track: tracker.track, ctx: initCtx || {} });
      if (scene && typeof scene.add === 'function') {
        scene.add(group);
      }
      initialized = true;
    },
    enter(scene) {
      if (!group) return;
      if (scene && group.parent !== scene && typeof scene.add === 'function') {
        scene.add(group);
      }
      group.visible = true;
    },
    leave(_scene) {
      if (group) group.visible = false;
    },
    update(state, info) {
      if (!group || !api) return null;
      return api.update(state, info);
    },
    dispose() {
      if (group && group.parent && typeof group.parent.remove === 'function') {
        group.parent.remove(group);
      }
      if (api && typeof api.dispose === 'function') api.dispose();
      tracker.disposeAll();
      group = null;
      api = null;
      initialized = false;
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 1: neural_layers (S28/S29 · V3-1 "Forward, XHigh, verify, repeat")
// ---------------------------------------------------------------------------
function buildNeuralLayers({ THREE, group, track }) {
  const rng = createRng(31001);
  const LAYERS = 6;
  const LAYER_SPACING = 3.0;
  const COLS = 8;
  const ROWS = 6;
  const NODES_PER_LAYER = COLS * ROWS;
  const TOTAL_NODES = LAYERS * NODES_PER_LAYER;
  const dummy = new THREE.Object3D();

  // Translucent glass slabs & precision titanium edge frames
  const slabGeo = track(new THREE.BoxGeometry(10.6, 7.2, 0.06));
  const slabMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uPhase: { value: 0 },
        uKick: { value: 0 },
        uVerifyPos: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uPhase;
        uniform float uKick;
        uniform float uVerifyPos;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec2 p = abs(vUv - 0.5) * 2.0;
          float frame = smoothstep(0.955, 0.992, max(p.x, p.y));
          float corner = smoothstep(0.84, 0.98, p.x) * smoothstep(0.84, 0.98, p.y) * frame;
          vec2 wafer = mpWaferSDF(vUv);
          vec2 rivets = mpPanelSeam(vUv, vec2(4.0, 3.0), 0.025);
          float brush = mpBrushed(vUv, 140.0, 14.0);
          float layerDist = abs(vWorldPos.z - uVerifyPos);
          float verifyBand = exp(-layerDist * layerDist * 1.4);
          vec3 cyan = vec3(0.0, 0.90, 1.0);
          vec3 gold = vec3(1.0, 0.72, 0.04);
          float forwardPulse = 0.5 + 0.5 * sin(uPhase * 2.6 + vWorldPos.z * 0.55);
          vec3 col = cyan * (frame * (0.95 + forwardPulse * 0.65) + wafer.x * 0.22 + wafer.y * 0.045 + rivets.y * 0.48 + brush * 0.018);
          col += gold * (verifyBand * (frame * 2.6 + wafer.x * 0.45 + 0.16 + uKick * 0.35) + corner * 1.65);
          float a = clamp(frame * 0.88 + wafer.x * 0.52 + verifyBand * 0.35 + rivets.y * 0.4 + 0.035, 0.0, 0.94);
          gl_FragColor = vec4(col, a);
        }
      `,
    })
  );

  const scanFrameGeo = track(new THREE.EdgesGeometry(new THREE.BoxGeometry(11.0, 7.6, 0.14)));
  const scanFrameMat = track(
    new THREE.LineBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const scanFrame = new THREE.LineSegments(scanFrameGeo, scanFrameMat);
  group.add(scanFrame);

  for (let l = 0; l < LAYERS; l++) {
    const z = -10.5 + l * LAYER_SPACING;
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.set(0, 0, z);
    group.add(slab);
  }

  // Instanced hexagonal neuron nodes across all 6 slabs
  const nodeGeo = track(new THREE.CylinderGeometry(0.18, 0.22, 0.14, 6));
  nodeGeo.rotateX(Math.PI * 0.5);
  const nodeMeta = new Float32Array(TOTAL_NODES * 4);
  const nodeMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uPhase: { value: 0 },
        uKick: { value: 0 },
        uSnare: { value: 0 },
        uVerifyPos: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aNodeMeta;
        varying vec3 vNormalW;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        varying vec4 vMeta;
        void main() {
          vMeta = aNodeMeta;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vViewPos = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vNormalW = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uPhase;
        uniform float uKick;
        uniform float uSnare;
        uniform float uVerifyPos;
        varying vec3 vNormalW;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        varying vec4 vMeta;
        void main() {
          vec3 N = normalize(vNormalW);
          vec3 V = vViewPos / max(length(vViewPos), 1e-5);
          vec3 R = reflect(-V, N);
          vec3 env = mpStudioEnv(R);
          float brush = mpBrushed(vWorldPos.xy * 1.6 + vMeta.yz, 90.0, 10.0);
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.2);
          float fw = (vMeta.x - fract(uPhase * 0.42 + vMeta.z * 0.12)) * 5.2;
          float fwdWave = exp(-(fw * fw));
          float bw = ((1.0 - vMeta.x) - fract(uPhase * 0.36 + 0.5)) * 5.5;
          float backWave = exp(-(bw * bw)) * (0.4 + uSnare * 0.8);
          float vd = vWorldPos.z - uVerifyPos;
          float verifyHit = exp(-(vd * vd) * 1.2);
          vec3 base = vec3(0.012, 0.022, 0.042) * (0.75 + 0.5 * brush) + env * 0.32;
          vec3 cyan = vec3(0.0, 0.94, 1.0);
          vec3 gold = vec3(1.0, 0.76, 0.08);
          vec3 rose = vec3(1.0, 0.08, 0.28);
          vec3 col = base + cyan * (fres * 1.45 + fwdWave * (2.6 + uKick * 1.2) * (0.55 + 0.45 * vMeta.y));
          col += gold * verifyHit * (2.4 + fres * 1.25);
          col += rose * backWave * 1.65;
          gl_FragColor = vec4(col, 0.96);
        }
      `,
    })
  );

  const nodesMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, TOTAL_NODES);
  const nodePositions = [];
  let ni = 0;
  for (let l = 0; l < LAYERS; l++) {
    const z = -10.5 + l * LAYER_SPACING;
    const layerPts = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = (c - (COLS - 1) * 0.5) * 1.22;
        const y = (r - (ROWS - 1) * 0.5) * 1.05;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        const sc = 0.72 + rng() * 0.55;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        nodesMesh.setMatrixAt(ni, dummy.matrix);
        nodeMeta[ni * 4 + 0] = l / (LAYERS - 1);
        nodeMeta[ni * 4 + 1] = rng();
        nodeMeta[ni * 4 + 2] = rng();
        nodeMeta[ni * 4 + 3] = 1.0;
        layerPts.push(new THREE.Vector3(x, y, z));
        ni++;
      }
    }
    nodePositions.push(layerPts);
  }
  nodeGeo.setAttribute('aNodeMeta', new THREE.InstancedBufferAttribute(nodeMeta, 4));
  nodesMesh.instanceMatrix.needsUpdate = true;
  group.add(nodesMesh);

  // 190 curved synaptic fiber-optic cables merged into 1 draw call
  const cableSpecs = [];
  for (let l = 0; l < LAYERS - 1; l++) {
    const aList = nodePositions[l];
    const bList = nodePositions[l + 1];
    for (let k = 0; k < 38; k++) {
      const p0 = aList[Math.floor(rng() * aList.length)];
      const p1 = bList[Math.floor(rng() * bList.length)];
      const mid = new THREE.Vector3().lerpVectors(p0, p1, 0.5);
      const bend = (rng() - 0.5) * 1.45;
      const mid1 = new THREE.Vector3(lerp(p0.x, p1.x, 0.34), lerp(p0.y, p1.y, 0.34) + bend * 0.45, lerp(p0.z, p1.z, 0.34));
      const mid2 = new THREE.Vector3(lerp(p0.x, p1.x, 0.66) + bend * 0.35, mid.y - bend * 0.25, lerp(p0.z, p1.z, 0.66));
      const curve = new THREE.CatmullRomCurve3([p0, mid1, mid2, p1]);
      const g = new THREE.TubeGeometry(curve, 14, 0.017, 5, false);
      cableSpecs.push({ geo: g, attrs: { aSyn: [l / (LAYERS - 1), rng(), rng()] } });
    }
  }
  const cablesGeo = track(mergeGeometries(THREE, cableSpecs));
  for (const s of cableSpecs) s.geo.dispose();
  const cablesMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPhase: { value: 0 },
        uKick: { value: 0 },
        uSnare: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSyn;
        varying vec2 vUv;
        varying vec3 vSyn;
        void main() {
          vUv = uv;
          vSyn = aSyn;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uPhase;
        uniform float uKick;
        uniform float uSnare;
        varying vec2 vUv;
        varying vec3 vSyn;
        void main() {
          float s = vSyn.x * 0.2 + vUv.x * 0.2;
          float fwdPos = fract(uPhase * 0.52 + vSyn.y * 0.35);
          float fp = (s - fwdPos) * 14.0;
          float fwdPulse = exp(-(fp * fp));
          float revPos = fract(uPhase * 0.44 + vSyn.z * 0.45);
          float rp = ((1.0 - s) - revPos) * 15.0;
          float revPulse = exp(-(rp * rp)) * (0.45 + uSnare * 0.9);
          vec3 base = vec3(0.01, 0.09, 0.16) * 0.7;
          vec3 cyan = vec3(0.0, 0.95, 1.0) * (fwdPulse * (3.2 + uKick * 1.4));
          vec3 gold = vec3(1.0, 0.72, 0.05) * (revPulse * 2.1);
          float alpha = clamp(0.18 + fwdPulse * 0.95 + revPulse * 0.80, 0.0, 1.0);
          gl_FragColor = vec4(base + cyan + gold, alpha);
        }
      `,
    })
  );
  group.add(new THREE.Mesh(cablesGeo, cablesMat));

  // Subtle architectural floor corridor grid for scale grounding
  const floorGeo = track(new THREE.PlaneGeometry(46, 52));
  floorGeo.rotateX(-Math.PI * 0.5);
  const floorMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPhase: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uPhase;
        varying vec3 vWp;
        void main() {
          vec2 g = abs(fract(vWp.xz * 0.6) - 0.5);
          float line = smoothstep(0.47, 0.498, max(g.x, g.y));
          float fade = 1.0 - smoothstep(3.0, 26.0, length(vWp.xz - vec2(0.0, -3.0)));
          vec3 col = vec3(0.0, 0.65, 0.95) * line * fade * 0.34;
          gl_FragColor = vec4(col, line * fade * 0.4);
        }
      `,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -4.3, -3.5);
  group.add(floor);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 74.08, 77.86);
      const verifyZ = lerp(-11.5, 5.5, (tm.ph * 0.52) % 1.0);
      slabMat.uniforms.uPhase.value = tm.ph;
      slabMat.uniforms.uKick.value = tm.kick;
      slabMat.uniforms.uVerifyPos.value = verifyZ;
      nodeMat.uniforms.uPhase.value = tm.ph;
      nodeMat.uniforms.uKick.value = tm.kick;
      nodeMat.uniforms.uSnare.value = tm.snare;
      nodeMat.uniforms.uVerifyPos.value = verifyZ;
      cablesMat.uniforms.uPhase.value = tm.ph;
      cablesMat.uniforms.uKick.value = tm.kick;
      cablesMat.uniforms.uSnare.value = tm.snare;
      floorMat.uniforms.uPhase.value = tm.ph;
      scanFrame.position.z = verifyZ;
      scanFrame.scale.setScalar(1.0 + tm.kick * 0.025);

      const angle = lerp(-0.62, 0.48, massInertia(tm.u));
      const r = lerp(11.6, 8.8, tm.u);
      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(angle) * r, lerp(-1.3, 1.85, tm.u), -2.5 + Math.cos(angle) * r],
          target: [0, 0.0, -3.2],
          fov: lerp(46, 54, tm.u) + tm.kick * 2.2,
          roll: lerp(-7, 5, tm.u) + tm.snare * 2.2,
        },
        postHint: {
          bg: '#02050B',
          exposure: 1.04,
          bloomStrength: 0.24,
          bloomThreshold: 1.18,
          anamorphicStrength: 0.42 + tm.kick * 0.14,
          chromaticAberration: 0.0008,
          vignette: 0.46,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 2: doomscroll_towers (S30 · V3-2 "Old doomscrolls turn obsolete")
// ---------------------------------------------------------------------------
function buildDoomscrollTowers({ THREE, group, track }) {
  const rng = createRng(32002);
  const CARD_COUNT = 220;
  const dummy = new THREE.Object3D();

  const cardGeo = track(new THREE.BoxGeometry(1.75, 2.55, 0.09));
  const cardMeta = new Float32Array(CARD_COUNT * 4);
  const cardMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uDissolveWave: { value: 0 },
        uPhase: { value: 0 },
        uKick: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aCard;
        uniform float uDissolveWave;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vLocal;
        varying vec4 vCard;
        varying float vObsolete;
        void main() {
          vUv = uv;
          vLocal = position;
          vCard = aCard;
          float obs = smoothstep(aCard.x - 0.14, aCard.x + 0.08, uDissolveWave);
          vObsolete = obs;
          // Tilt outward & shatter upward slightly as obsolescence wave strikes
          vec3 p = position;
          float fall = obs * obs;
          p.y += fall * 1.15 * (0.4 + aCard.w * 0.8);
          p.x += aCard.y * fall * 1.65;
          float rot = obs * aCard.y * 0.85;
          float cs = cos(rot), sn = sin(rot);
          p.xy = mat2(cs, -sn, sn, cs) * p.xy;
          p *= max(1.0 - fall * 0.36, 0.05);
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vNormalW = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uPhase;
        uniform float uKick;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vLocal;
        varying vec4 vCard;
        varying float vObsolete;
        void main() {
          // Pure geometric alert-card chrome + brushed dark-steel chassis & glass mullions
          float faceFront = step(0.45, abs(vLocal.z) / 0.045);
          vec2 uv = vUv;
          vec2 edge = abs(uv - 0.5) * 2.0;
          float border = smoothstep(0.92, 0.985, max(edge.x, edge.y));
          float brush = mpBrushed(uv, 110.0, 12.0);
          vec2 seam = mpPanelSeam(uv, vec2(2.0, 3.0), 0.028);
          float peel = mpNoise2(uv * vec2(8.0, 12.0) + vCard.w * 11.0);
          float header = step(0.80, uv.y) * step(uv.y, 0.92) * step(0.08, uv.x) * step(uv.x, 0.92);
          vec2 tri = (uv - vec2(0.15, 0.86)) / vec2(0.055, 0.048);
          float triMask = step(abs(tri.x), (1.0 - tri.y) * 0.55) * step(-0.7, tri.y) * step(tri.y, 0.85);
          float bars = 0.0;
          for (int i = 0; i < 6; i++) {
            float y0 = 0.14 + float(i) * 0.105;
            float len = 0.42 + 0.36 * fract(vCard.w * 7.13 + float(i) * 0.37);
            bars += step(y0, uv.y) * step(uv.y, y0 + 0.036) * step(0.10, uv.x) * step(uv.x, 0.10 + len);
          }
          float thumb = step(0.42, uv.y) * step(uv.y, 0.72) * step(0.62, uv.x) * step(uv.x, 0.89);

          vec3 slate = vec3(0.014, 0.008, 0.012) * (0.72 + 0.55 * brush) * (1.0 - seam.x * 0.48);
          vec3 crimson = vec3(1.0, 0.04, 0.18);
          vec3 dimText = vec3(0.48, 0.14, 0.19);
          vec3 cyanCut = vec3(0.0, 0.95, 1.0);

          vec3 col = slate + vec3(0.16, 0.12, 0.16) * seam.y * 0.35;
          if (faceFront > 0.5) {
            col += crimson * header * (0.65 + uKick * 0.35) * (0.85 + 0.15 * brush);
            col += vec3(1.0, 0.78, 0.15) * triMask * 1.4;
            col += dimText * bars * 0.58;
            col += crimson * thumb * (0.42 + 0.25 * seam.x);
            col += crimson * border * (1.28 + uKick * 0.35);
          } else {
            col += crimson * (0.75 + 0.35 * brush);
          }

          float sb = uv.y - (1.0 - vObsolete * 1.18 + (peel - 0.5) * 0.14 * vObsolete);
          float sliceBand = exp(-(sb * sb) * 110.0) * step(0.02, vObsolete);
          float cutDiscard = step(uv.y, 1.0 - vObsolete * 1.18 + (peel - 0.5) * 0.14 * vObsolete);
          if (cutDiscard < 0.5 && vObsolete > 0.08) discard;
          col = mix(col, cyanCut * 3.8, clamp(sliceBand * 1.6, 0.0, 1.0));
          col = mix(col, col * vec3(0.35, 0.55, 0.85), vObsolete * 0.6);

          gl_FragColor = vec4(col, 0.96);
        }
      `,
    })
  );

  const cards = new THREE.InstancedMesh(cardGeo, cardMat, CARD_COUNT);
  for (let i = 0; i < CARD_COUNT; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const zRank = Math.floor(i / 2) / (CARD_COUNT / 2); // 0 far -> 1 near
    const z = lerp(-34.0, 4.0, zRank);
    const colTier = i % 5;
    const x = side * (3.8 + colTier * 2.15 + rng() * 0.85);
    const y = -3.4 + (i % 4) * 2.75 + rng() * 0.9;
    dummy.position.set(x, y, z);
    dummy.rotation.set((rng() - 0.5) * 0.06, -side * (Math.PI * 0.42 + (rng() - 0.5) * 0.24), (rng() - 0.5) * 0.05);
    const sc = 0.82 + rng() * 0.46;
    dummy.scale.set(sc, sc * (0.9 + rng() * 0.35), sc);
    dummy.updateMatrix();
    cards.setMatrixAt(i, dummy.matrix);
    cardMeta[i * 4 + 0] = zRank;
    cardMeta[i * 4 + 1] = side;
    cardMeta[i * 4 + 2] = y / 10.0;
    cardMeta[i * 4 + 3] = rng();
  }
  cardGeo.setAttribute('aCard', new THREE.InstancedBufferAttribute(cardMeta, 4));
  cards.instanceMatrix.needsUpdate = true;
  group.add(cards);

  // Cold obsidian canyon runway floor
  const floorGeo = track(new THREE.PlaneGeometry(24, 52));
  floorGeo.rotateX(-Math.PI * 0.5);
  const floorMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uWave: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vWp;
        void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
      `,
      fragmentShader: /* glsl */ `
        uniform float uWave;
        varying vec3 vWp;
        void main() {
          float zN = clamp((vWp.z + 34.0) / 38.0, 0.0, 1.0);
          float swd = zN - uWave;
          float sweep = exp(-(swd * swd) * 90.0);
          float lnd = abs(vWp.x) - 2.9;
          float lane = exp(-(lnd * lnd) * 28.0);
          vec3 col = mix(vec3(1.0, 0.04, 0.16), vec3(0.0, 0.94, 1.0), smoothstep(zN - 0.04, zN + 0.04, uWave)) * lane * 0.85;
          col += vec3(0.0, 0.96, 1.0) * sweep * 1.4;
          gl_FragColor = vec4(col, clamp(lane * 0.6 + sweep * 0.75, 0.0, 0.9));
        }
      `,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -4.6, -14);
  group.add(floor);

  // 840 deterministic disintegrating dust motes swept away in cold wind
  const DUST = 840;
  const dustBase = new Float32Array(DUST * 3);
  const dustPos = new Float32Array(DUST * 3);
  const dustCol = new Float32Array(DUST * 3);
  const dustSize = new Float32Array(DUST);
  const dustAlpha = new Float32Array(DUST);
  const dustSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const bx = side * (3.5 + rng() * 9.0);
    const by = -3.8 + rng() * 10.5;
    const bz = -32.0 + rng() * 35.0;
    dustBase[i * 3 + 0] = bx;
    dustBase[i * 3 + 1] = by;
    dustBase[i * 3 + 2] = bz;
    const isCyan = rng() > 0.38;
    dustCol[i * 3 + 0] = isCyan ? 0.05 : 1.0;
    dustCol[i * 3 + 1] = isCyan ? 0.88 : 0.08;
    dustCol[i * 3 + 2] = isCyan ? 1.0 : 0.22;
    dustSize[i] = 0.55 + rng() * 1.3;
    dustAlpha[i] = 0.0;
    dustSeed[i] = rng();
  }
  const dustGeo = track(new THREE.BufferGeometry());
  const dustPosAttr = new THREE.BufferAttribute(dustPos, 3);
  const dustAlphaAttr = new THREE.BufferAttribute(dustAlpha, 1);
  dustGeo.setAttribute('position', dustPosAttr);
  dustGeo.setAttribute('aColor', new THREE.BufferAttribute(dustCol, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));
  dustGeo.setAttribute('aAlpha', dustAlphaAttr);
  const dustMat = createOpticalPointMat(THREE, track, 5.2);
  dustMat.uniforms.uGain.value = 2.6;
  group.add(new THREE.Points(dustGeo, dustMat));

  // Hero S35 shattering P(doom) crimson probability monolith wall (hidden during S30)
  const monoGroup = new THREE.Group();
  const MONO_SHARDS = 72;
  const monoGeo = track(new THREE.BoxGeometry(1.18, 0.96, 0.44));
  const monoAttr = new Float32Array(MONO_SHARDS * 4);
  const monoMeta = [];
  const monoMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: { uCrack: { value: 0 }, uKick: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aMono;
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal; varying vec4 vMono;
        void main() {
          vLocal = position; vMono = aMono;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp; vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uCrack; uniform float uKick;
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal; varying vec4 vMono;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          vec2 uv = vLocal.xy * 0.85 + 0.5;
          vec2 seam = mpPanelSeam(uv, vec2(2.0, 2.0), 0.045);
          float brush = mpBrushed(uv + vMono.zw, 85.0, 10.0);
          float wear = mpNoise2(uv * 7.0 + vMono.xy);
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.5);
          vec3 n = abs(vLocal) / vec3(0.59, 0.48, 0.22);
          float edge = smoothstep(0.84, 0.98, max(max(n.x, n.y), n.z));
          vec3 obsidian = vec3(0.015, 0.006, 0.010) * (0.7 + 0.6 * brush) * (1.0 - seam.x * 0.55) + env * 0.22;
          vec3 crimson = vec3(1.0, 0.04, 0.18);
          vec3 dawn = mix(vec3(0.0, 0.96, 1.0), vec3(1.0, 0.78, 0.12), vMono.w);
          vec3 col = obsidian + crimson * (edge * (1.35 + 0.35 * wear) + seam.x * 0.48 + fres * 0.55) + dawn * uCrack * (edge * 2.8 + fres * (2.2 + uKick));
          col += vec3(0.45, 0.35, 0.38) * seam.y * 0.35;
          gl_FragColor = vec4(col, 0.98);
        }
      `,
    })
  );
  const monoMesh = new THREE.InstancedMesh(monoGeo, monoMat, MONO_SHARDS);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 12; c++) {
      const idx = r * 12 + c;
      const bx = (c - 5.5) * 1.24;
      const by = (r - 2.5) * 1.02;
      const distC = Math.hypot(bx, by);
      monoMeta.push({
        bx, by, distC,
        dx: bx * (0.65 + rng() * 0.55),
        dy: by * (0.55 + rng() * 0.55) + (rng() - 0.3) * 1.4,
        dz: 1.5 + rng() * 4.8 + Math.max(0, 4.0 - distC) * 1.35,
        rx: (rng() - 0.5) * 4.2,
        ry: (rng() - 0.5) * 4.2,
        rz: (rng() - 0.5) * 3.8,
      });
      monoAttr[idx * 4 + 0] = bx; monoAttr[idx * 4 + 1] = by; monoAttr[idx * 4 + 2] = rng(); monoAttr[idx * 4 + 3] = rng();
    }
  }
  monoGeo.setAttribute('aMono', new THREE.InstancedBufferAttribute(monoAttr, 4));
  monoGroup.add(monoMesh);

  // Golden-cyan dawn core radiating violently behind the cracking S35 monolith wall
  const dawnBackGeo = track(new THREE.RingGeometry(0.1, 14.0, 64));
  const dawnBackMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uCrack: { value: 0 }, uPhase: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uCrack; uniform float uPhase; varying vec2 vP;
        void main() {
          float r = length(vP) / 14.0;
          float ang = atan(vP.y, abs(vP.x) + abs(vP.y) < 1e-5 ? 1e-5 : vP.x);
          float rays = 0.65 + 0.35 * sin(ang * 14.0 - uPhase * 0.8);
          float core = exp(-r * r * 7.5);
          vec3 col = mix(vec3(0.0, 0.94, 1.0), vec3(1.0, 0.80, 0.16), smoothstep(0.08, 0.48, r)) * (core * 2.8 + pow(max(1.0 - r, 0.0), 2.2) * rays * 1.6) * uCrack;
          gl_FragColor = vec4(col, clamp(uCrack * (core + (1.0 - r) * 0.65), 0.0, 1.0));
        }
      `,
    })
  );
  const dawnBack = new THREE.Mesh(dawnBackGeo, dawnBackMat);
  dawnBack.position.set(0, 0, -2.5);
  monoGroup.add(dawnBack);
  monoGroup.visible = false;
  group.add(monoGroup);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 77.86, 81.34);
      const isS35Wall = tm.shotId === 'S35' || tm.t >= 95.51;

      if (isS35Wall) {
        cards.visible = false;
        floor.visible = false;
        monoGroup.visible = true;
        const crack = smoothstep(0.10, 0.88, tm.u);
        monoMat.uniforms.uCrack.value = crack;
        monoMat.uniforms.uKick.value = tm.kick;
        dawnBackMat.uniforms.uCrack.value = 0.28 + crack * 1.35;
        dawnBackMat.uniforms.uPhase.value = tm.ph;

        for (let i = 0; i < MONO_SHARDS; i++) {
          const m = monoMeta[i];
          const delay = clamp(m.distC * 0.045, 0, 0.28);
          const k = Math.pow(smoothstep(delay, 1.0, crack), 1.45);
          dummy.position.set(m.bx + m.dx * k, m.by + m.dy * k, m.dz * k);
          dummy.rotation.set(m.rx * k, m.ry * k, m.rz * k);
          dummy.scale.setScalar(Math.max(1.0 - k * 0.28, 0.2));
          dummy.updateMatrix();
          monoMesh.setMatrixAt(i, dummy.matrix);
        }
        monoMesh.instanceMatrix.needsUpdate = true;

        for (let i = 0; i < DUST; i++) {
          const ang = dustSeed[i] * Math.PI * 2;
          const rad = 0.6 + crack * (3.0 + (i % 7) * 1.15);
          dustPos[i * 3 + 0] = Math.cos(ang) * rad;
          dustPos[i * 3 + 1] = Math.sin(ang) * rad * 0.68;
          dustPos[i * 3 + 2] = crack * 5.0 * dustSeed[i];
          dustAlpha[i] = crack * clamp(1.0 - (rad - 2.0) / 9.5, 0.08, 0.92);
        }
        dustPosAttr.needsUpdate = true;
        dustAlphaAttr.needsUpdate = true;

        return {
          hideDefaultPrism: true,
          defaultPrismScale: 0,
          cam: {
            pos: [Math.sin(tm.u * 1.2) * 0.7, lerp(-0.55, 0.25, tm.u), lerp(10.8, 7.6, tm.u)],
            target: [0, 0.0, 0.0],
            fov: lerp(42, 56, tm.u) + tm.kick * 3.0,
            roll: lerp(-4.5, 3.0, tm.u) + tm.snare * 2.5,
          },
          postHint: {
            bg: '#050103',
            exposure: 1.08,
            bloomStrength: 0.26,
            bloomThreshold: 1.18,
            anamorphicStrength: 0.56 + crack * 0.24,
            chromaticAberration: 0.0012,
            vignette: 0.44,
            grainStrength: 0.0,
          },
        };
      }

      cards.visible = true;
      floor.visible = true;
      monoGroup.visible = false;
      const wave = lerp(-0.15, 1.25, smoothstep(0.04, 0.96, tm.u));
      cardMat.uniforms.uDissolveWave.value = wave;
      cardMat.uniforms.uPhase.value = tm.ph;
      cardMat.uniforms.uKick.value = tm.kick;
      floorMat.uniforms.uWave.value = wave;

      for (let i = 0; i < DUST; i++) {
        const bx = dustBase[i * 3 + 0];
        const by = dustBase[i * 3 + 1];
        const bz = dustBase[i * 3 + 2];
        const zN = (bz + 34.0) / 38.0;
        const life = clamp((wave - zN) * 2.1, 0, 1.6);
        const s = dustSeed[i];
        dustPos[i * 3 + 0] = bx + Math.sign(bx) * life * (2.6 + s * 4.5);
        dustPos[i * 3 + 1] = by + life * (2.4 + s * 3.8);
        dustPos[i * 3 + 2] = bz - life * 2.2;
        dustAlpha[i] = life > 0.01 ? clamp(Math.sin(clamp(life / 1.4, 0, 1) * Math.PI), 0, 1) * 0.9 : 0.0;
      }
      dustPosAttr.needsUpdate = true;
      dustAlphaAttr.needsUpdate = true;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(tm.u * 1.4) * 0.65, lerp(0.15, 1.35, tm.u), lerp(7.8, -5.5, tm.u)],
          target: [0, lerp(-0.4, 0.5, tm.u), lerp(-14, -28, tm.u)],
          fov: lerp(46, 56, tm.u) + tm.kick * 2.4,
          roll: Math.sin(tm.u * Math.PI) * 7.5 + tm.snare * 2.8,
        },
        postHint: {
          bg: '#050103',
          exposure: 1.06,
          bloomStrength: 0.24,
          bloomThreshold: 1.2,
          anamorphicStrength: 0.45 + tm.kick * 0.16,
          chromaticAberration: 0.001,
          vignette: 0.5,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 3: star_turn (S31 · V3-3 "Sharp left turn, we light a star")
// ---------------------------------------------------------------------------
function buildStarTurn({ THREE, group, track }) {
  const rng = createRng(33003);

  // Sweeping interstellar track curving violently SHARP LEFT (-X)
  const trackPts = [];
  for (let i = 0; i <= 28; i++) {
    const s = i / 28;
    const straight = Math.min(s, 0.28) / 0.28;
    const turn = Math.max(0, s - 0.28) / 0.72;
    const ang = turn * turn * 1.85; // sweeping sharp left turn ~106 deg
    const x = -Math.pow(turn, 2.0) * 26.0;
    const y = Math.sin(s * Math.PI) * 1.4 - turn * 0.6;
    const z = 14.0 - straight * 18.0 - Math.sin(ang) * 22.0;
    trackPts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(trackPts);

  // Offset left/right highway rails
  const buildRail = (offsetX, hex, gain) => {
    const rPts = [];
    for (let i = 0; i <= 60; i++) {
      const s = i / 60;
      const p = curve.getPointAt(s);
      const t = curve.getTangentAt(s);
      const right = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      rPts.push(p.clone().addScaledVector(right, offsetX));
    }
    const rGeo = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts), 140, 0.09, 8, false));
    const rMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uPhase: { value: 0 }, uColor: { value: new THREE.Color(hex) }, uGain: { value: gain } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uPhase; uniform vec3 uColor; uniform float uGain; varying vec2 vUv;
          void main() {
            float dash = 0.68 + 0.32 * sin(vUv.x * 84.0 - uPhase * 7.5);
            vec3 col = mix(uColor, vec3(1.0, 0.96, 0.88), 0.35) * uGain * dash;
            gl_FragColor = vec4(col, 0.92);
          }
        `,
      })
    );
    group.add(new THREE.Mesh(rGeo, rMat));
    return rMat;
  };
  const railL = buildRail(-2.1, '#00F6FF', 2.8);
  const railR = buildRail(2.1, '#FFC400', 2.4);
  const railCL = buildRail(-0.42, '#FFFFFF', 2.2);
  const railCR = buildRail(0.42, '#FF0838', 1.8);

  // 34 glowing chevron banking arches along the track
  const archGeo = track(new THREE.TorusGeometry(2.85, 0.042, 6, 48, Math.PI * 1.18));
  archGeo.rotateZ(-Math.PI * 0.09);
  const archMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPhase: { value: 0 }, uStar: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform float uPhase; uniform float uStar; varying vec2 vUv;
        void main() {
          float ribs = 0.72 + 0.28 * step(0.32, fract(vUv.x * 24.0));
          float rivet = 1.0 + 0.35 * step(0.86, sin(vUv.x * 96.0));
          vec3 col = mix(vec3(0.0, 0.90, 1.0), vec3(1.0, 0.62, 0.06), uStar) * ribs * rivet;
          gl_FragColor = vec4(col * (1.5 + uStar * 1.4), 0.68);
        }
      `,
    })
  );
  const archMesh = new THREE.InstancedMesh(archGeo, archMat, 34);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 34; i++) {
    const s = 0.04 + (i / 33) * 0.9;
    const p = curve.getPointAt(s);
    const tan = curve.getTangentAt(s);
    dummy.position.copy(p);
    dummy.lookAt(p.clone().add(tan));
    const bank = s > 0.25 ? -0.58 * smoothstep(0.25, 0.72, s) : 0;
    dummy.rotateZ(bank);
    dummy.scale.setScalar(1.0 + s * 0.45);
    dummy.updateMatrix();
    archMesh.setMatrixAt(i, dummy.matrix);
  }
  archMesh.instanceMatrix.needsUpdate = true;
  group.add(archMesh);

  // Twin blazing drift exhaust ribbons
  const ribbonMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uHead: { value: 0.4 }, uStar: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uHead; uniform float uStar; varying vec2 vUv;
        void main() {
          float behind = uHead - vUv.x;
          float trail = (1.0 - smoothstep(0.0, 0.32, behind)) * step(0.0, behind);
          float cy = (vUv.y - 0.5) * 3.8;
          float core = exp(-(cy * cy));
          float machX = abs(fract(behind * 34.0) - 0.5) * 2.0;
          float machY = abs(vUv.y - 0.5) * 2.0;
          float diamond = exp(-abs(machX + machY - 0.62) * 14.0) * 0.85;
          vec3 col = mix(vec3(1.0, 0.22, 0.08), vec3(1.0, 0.98, 0.90), clamp(core + diamond * 0.5, 0.0, 1.0));
          col = mix(col, vec3(0.0, 0.96, 1.0), (1.0 - core) * 0.35 * (1.0 - uStar));
          gl_FragColor = vec4(col * trail * (core * 4.2 + diamond * 2.8), trail * clamp(core + diamond * 0.6, 0.0, 1.0));
        }
      `,
    })
  );
  const buildRibbon = (offX) => {
    const segs = 90;
    const pos = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const p = curve.getPointAt(s);
      const t = curve.getTangentAt(s);
      const r = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      const c = p.clone().addScaledVector(r, offX);
      const hw = 0.26;
      pos[i * 6 + 0] = c.x - r.x * hw; pos[i * 6 + 1] = c.y - 0.45; pos[i * 6 + 2] = c.z - r.z * hw;
      pos[i * 6 + 3] = c.x + r.x * hw; pos[i * 6 + 4] = c.y - 0.45; pos[i * 6 + 5] = c.z + r.z * hw;
      uvs[i * 4 + 0] = s; uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = s; uvs[i * 4 + 3] = 1;
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = track(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(idx);
    group.add(new THREE.Mesh(g, ribbonMat));
  };
  buildRibbon(-0.92);
  buildRibbon(0.92);

  // Hero golden-crimson protostar erupting at end of the left bend!
  const starPos = curve.getPointAt(1.0).clone().add(new THREE.Vector3(-4.5, 1.2, 0.5));
  const starCoreGeo = track(new THREE.SphereGeometry(2.6, 40, 28));
  const starCoreMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: { uIgnite: { value: 0 }, uPhase: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vNormalW; varying vec3 vViewPos; varying vec3 vLocal;
        void main() {
          vLocal = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp;
          vViewPos = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * normal;
          vNormalW = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIgnite; uniform float uPhase;
        varying vec3 vNormalW; varying vec3 vViewPos; varying vec3 vLocal;
        void main() {
          vec3 N = normalize(vNormalW);
          vec3 V = vViewPos / max(length(vViewPos), 1e-5);
          float ndv = max(dot(N, V), 0.0);
          float band = 0.5 + 0.5 * sin(vLocal.y * 4.5 + uPhase * 2.2) * cos(vLocal.x * 3.8 - uPhase * 1.4);
          vec3 ember = vec3(0.95, 0.08, 0.16);
          vec3 gold = vec3(1.0, 0.72, 0.08);
          vec3 whiteHot = vec3(1.0, 0.98, 0.88);
          vec3 col = mix(ember, gold, smoothstep(0.1, 0.78, ndv * 0.85 + band * 0.25));
          col = mix(col, whiteHot, pow(max(ndv, 1e-5), 2.6) * uIgnite);
          gl_FragColor = vec4(col * (0.65 + uIgnite * 4.4), 1.0);
        }
      `,
    })
  );
  const starCore = new THREE.Mesh(starCoreGeo, starCoreMat);
  starCore.position.copy(starPos);
  group.add(starCore);

  const coronaGeo = track(new THREE.RingGeometry(2.7, 9.6, 96));
  const coronaMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uIgnite: { value: 0 }, uPhase: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uIgnite; uniform float uPhase; varying vec2 vP;
        void main() {
          float r = length(vP);
          float n = max(r - 2.6, 0.0) / 7.0;
          float ang = atan(vP.y, abs(vP.x) + abs(vP.y) < 1e-5 ? 1e-5 : vP.x);
          float rays = 0.6 + 0.4 * sin(ang * 12.0 + uPhase * 0.8);
          float glow = pow(max(1.0 - n, 0.0), 2.8) * rays;
          vec3 col = mix(vec3(1.0, 0.72, 0.08), vec3(1.0, 0.06, 0.22), n) * glow * (0.5 + uIgnite * 3.2);
          gl_FragColor = vec4(col, glow * uIgnite);
        }
      `,
    })
  );
  const corona = new THREE.Mesh(coronaGeo, coronaMat);
  corona.position.copy(starPos);
  group.add(corona);

  // Equatorial warp star streaks
  const STREAKS = 260;
  const streakGeo = track(new THREE.BoxGeometry(0.03, 0.03, 3.2));
  const streakMat = track(new THREE.MeshBasicMaterial({ color: 0xfff2cc, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }));
  const streaks = new THREE.InstancedMesh(streakGeo, streakMat, STREAKS);
  for (let i = 0; i < STREAKS; i++) {
    const s = rng();
    const p = curve.getPointAt(s);
    const t = curve.getTangentAt(s);
    const right = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
    const ang = rng() * Math.PI * 2;
    const rad = 2.6 + rng() * 9.5;
    dummy.position.copy(p).addScaledVector(right, Math.cos(ang) * rad).add(new THREE.Vector3(0, Math.sin(ang) * rad * 0.75, 0));
    dummy.lookAt(dummy.position.clone().add(t));
    dummy.scale.set(1, 1, 0.6 + rng() * 1.6);
    dummy.updateMatrix();
    streaks.setMatrixAt(i, dummy.matrix);
  }
  streaks.instanceMatrix.needsUpdate = true;
  group.add(streaks);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 81.34, 85.03);
      const s = lerp(0.04, 0.78, Math.pow(tm.u, 0.88));
      const ignite = smoothstep(0.32, 0.92, tm.u);
      const pCam = curve.getPointAt(s);
      const pLook = curve.getPointAt(Math.min(1.0, s + 0.16));
      const camPos = pCam.clone().add(new THREE.Vector3(0, 1.45, 0));
      const target = new THREE.Vector3().lerpVectors(pLook, starPos, smoothstep(0.42, 0.95, tm.u));

      railL.uniforms.uPhase.value = tm.ph;
      railR.uniforms.uPhase.value = tm.ph;
      railCL.uniforms.uPhase.value = tm.ph;
      railCR.uniforms.uPhase.value = tm.ph;
      archMat.uniforms.uPhase.value = tm.ph;
      archMat.uniforms.uStar.value = ignite;
      ribbonMat.uniforms.uHead.value = Math.min(1.0, s + 0.08);
      ribbonMat.uniforms.uStar.value = ignite;
      starCoreMat.uniforms.uIgnite.value = ignite;
      starCoreMat.uniforms.uPhase.value = tm.ph;
      starCore.scale.setScalar(0.58 + ignite * 0.78 + tm.kick * 0.10);
      coronaMat.uniforms.uIgnite.value = ignite;
      coronaMat.uniforms.uPhase.value = tm.ph;
      corona.lookAt(camPos);

      // Thrilling -32° Dutch bank into the sharp left turn!
      const rollDeg = -32.0 * smoothstep(0.08, 0.45, tm.u) * (1.0 - 0.35 * smoothstep(0.78, 1.0, tm.u)) - tm.snare * 3.0;
      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [camPos.x, camPos.y, camPos.z],
          target: [target.x, target.y, target.z],
          fov: lerp(56, 74, tm.u) + tm.kick * 3.0,
          roll: rollDeg,
        },
        postHint: {
          bg: '#040206',
          exposure: 1.06 + ignite * 0.12,
          bloomStrength: 0.28,
          bloomThreshold: 1.15,
          anamorphicStrength: 0.48 + ignite * 0.45,
          chromaticAberration: 0.001 + ignite * 0.0005,
          radialBlur: 0.12 + ignite * 0.12,
          vignette: 0.46,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 4: mirror_heal (S32 · V3-4 "Without a single crash or scar")
// ---------------------------------------------------------------------------
function buildMirrorHeal({ THREE, group, track }) {
  const rng = createRng(34004);
  const ROWS = 11;
  const COLS = 17;
  const TOTAL = ROWS * COLS;
  const tileGeo = track(new THREE.CylinderGeometry(0.62, 0.56, 0.14, 6));
  tileGeo.rotateX(Math.PI * 0.5);
  const tileMeta = new Float32Array(TOTAL * 4);
  const dummy = new THREE.Object3D();

  const tileMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uHealX: { value: 0 },
        uPhase: { value: 0 },
        uKick: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aTile;
        varying vec3 vNormalW;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        varying vec3 vLocal;
        varying vec4 vTile;
        void main() {
          vLocal = position;
          vTile = aTile;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vViewPos = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vNormalW = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uHealX;
        uniform float uPhase;
        uniform float uKick;
        varying vec3 vNormalW;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        varying vec3 vLocal;
        varying vec4 vTile;
        void main() {
          vec3 N = normalize(vNormalW);
          vec3 V = vViewPos / max(length(vViewPos), 1e-5);
          vec3 R = reflect(-V, N);
          vec3 env = mpStudioEnv(R);
          vec3 L = normalize(vec3(0.42, 0.65, 0.72));
          vec3 H = normalize(L + V);
          float brush = mpBrushed(vLocal.xy + vTile.zw, 120.0, 18.0);
          float spec = pow(max(dot(N, H), 0.0), 48.0) * (0.78 + 0.42 * brush);
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 3.0);

          float diagCoord = vWorldPos.x + vWorldPos.y * 0.28;
          float healed = 1.0 - smoothstep(uHealX - 0.15, uHealX + 0.35, diagCoord);
          float hd = diagCoord - uHealX;
          float laserFront = exp(-(hd * hd) * 14.0);
          float weldGlow = exp(-((hd + 0.22) * (hd + 0.22)) * 26.0) * step(0.0, -hd);

          float c1 = abs(sin((vLocal.x * 7.2 + vLocal.y * 4.4) + vTile.z * 6.28));
          float c2 = abs(sin((vLocal.x * -5.4 + vLocal.y * 8.1) + vTile.w * 6.28));
          float scar = ((1.0 - smoothstep(0.01, 0.06, c1)) + (1.0 - smoothstep(0.008, 0.055, c2))) * step(0.28, vTile.y);
          float rHex = length(vLocal.xy);
          float microEtch = (1.0 - smoothstep(0.005, 0.018, abs(fract(rHex * 6.5) - 0.5))) * 0.22;
          float bevel = smoothstep(0.44, 0.56, rHex);

          vec3 blackTi = vec3(0.012, 0.016, 0.025) * (0.72 + 0.55 * brush) + env * (0.14 + healed * 0.62);
          vec3 crimson = vec3(1.0, 0.04, 0.18);
          vec3 cyan = vec3(0.0, 0.96, 1.0);
          vec3 weld = vec3(1.0, 0.90, 0.56);
          vec3 silver = vec3(0.86, 0.95, 1.0);

          vec3 col = blackTi;
          col += crimson * scar * (1.0 - healed) * (2.6 + uKick * 0.9);
          col += weld * scar * weldGlow * 3.8;
          col += silver * (spec * (0.85 + healed * 2.8) + fres * (0.35 + healed * 1.45) + microEtch * healed * 0.65);
          col += cyan * (laserFront * 4.2 + bevel * healed * 0.52);
          col += crimson * bevel * (1.0 - healed) * 0.28;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );

  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, TOTAL);
  let ti = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const colOffset = (r % 2) * 0.58;
      const x = (c - (COLS - 1) * 0.5) * 1.15 + colOffset;
      const y = (r - (ROWS - 1) * 0.5) * 0.98;
      // Subtle concave amphitheater curvature around viewer
      const curvZ = -Math.pow(x * 0.13, 2.0) * 1.8 - Math.pow(y * 0.16, 2.0) * 0.9;
      dummy.position.set(x, y, curvZ);
      dummy.lookAt(0, 0, 14.0);
      dummy.rotateZ(Math.PI * 0.5);
      dummy.scale.setScalar(0.95 + (rng() - 0.5) * 0.04);
      dummy.updateMatrix();
      tiles.setMatrixAt(ti, dummy.matrix);
      tileMeta[ti * 4 + 0] = x;
      tileMeta[ti * 4 + 1] = rng();
      tileMeta[ti * 4 + 2] = rng();
      tileMeta[ti * 4 + 3] = rng();
      ti++;
    }
  }
  tileGeo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tileMeta, 4));
  tiles.instanceMatrix.needsUpdate = true;
  group.add(tiles);

  // Central hero faceted black-titanium mirror monolith core
  const coreGeo = track(new THREE.IcosahedronGeometry(1.75, 1));
  const coreMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: { uHealX: { value: 0 }, uKick: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uHealX; uniform float uKick;
        varying vec3 vN; varying vec3 vV; varying vec3 vWp;
        void main() {
          vec3 N = normalize(vN);
          vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          float brush = mpBrushed(vWp.xy * 2.0, 120.0, 16.0);
          float diag = vWp.x + vWp.y * 0.28;
          float healed = 1.0 - smoothstep(uHealX - 0.15, uHealX + 0.3, diag);
          float fd = diag - uHealX;
          float front = exp(-(fd * fd) * 18.0);
          float weld = exp(-((fd + 0.20) * (fd + 0.20)) * 28.0) * step(0.0, -fd);
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.5);
          float spec = pow(max(dot(reflect(-normalize(vec3(0.4, 0.7, 0.8)), N), V), 0.0), 36.0) * (0.8 + 0.4 * brush);
          float scar = 1.0 - smoothstep(0.01, 0.05, abs(sin(vWp.x * 6.5 + vWp.y * 5.2)));
          vec3 col = vec3(0.01, 0.014, 0.024) * (0.72 + 0.52 * brush) + env * (0.18 + healed * 0.72);
          col += vec3(1.0, 0.05, 0.20) * scar * (1.0 - healed) * (3.0 + uKick);
          col += vec3(1.0, 0.90, 0.56) * scar * weld * 3.8;
          col += vec3(0.0, 0.96, 1.0) * front * 4.8;
          col += vec3(0.92, 0.98, 1.0) * (spec * (1.2 + healed * 3.0) + fres * (0.4 + healed * 1.4));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(0, 0, 1.4);
  group.add(core);

  // Sweeping razor-thin cyan healing laser blade
  const scanBeam = createDualLaser(THREE, track, 22, 0.032, '#00F6FF', 4.6);
  scanBeam.holder.rotation.z = -0.275;
  group.add(scanBeam.holder);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 85.03, 89.45);
      const healX = lerp(-9.5, 9.5, smoothstep(0.08, 0.88, tm.u));
      tileMat.uniforms.uHealX.value = healX;
      tileMat.uniforms.uPhase.value = tm.ph;
      tileMat.uniforms.uKick.value = tm.kick;
      coreMat.uniforms.uHealX.value = healX;
      coreMat.uniforms.uKick.value = tm.kick;
      core.rotation.set(tm.ph * 0.28, tm.ph * 0.42, 0.12);
      scanBeam.holder.position.set(healX, 0, 3.05);

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [lerp(-3.2, 2.8, tm.u), lerp(0.65, -0.45, tm.u), lerp(7.8, 6.2, tm.u)],
          target: [lerp(-1.2, 1.0, tm.u), 0.0, 0.6],
          fov: lerp(36, 44, tm.u) + tm.kick * 1.5,
          roll: lerp(-4.5, 3.5, tm.u),
        },
        postHint: {
          bg: '#020408',
          exposure: 1.02,
          bloomStrength: 0.22,
          bloomThreshold: 1.22,
          anamorphicStrength: 0.56,
          chromaticAberration: 0.0007,
          vignette: 0.46,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 5: hydro_bubbles (S33/S34 · PC3-1 "Hydro, please don't let me go")
// ---------------------------------------------------------------------------
function buildHydroBubbles({ THREE, group, track }) {
  const rng = createRng(35005);
  const COUNT = 420;
  const dummy = new THREE.Object3D();

  // Serene vertical silver-white volumetric light column
  const shaftOuterGeo = track(new THREE.CylinderGeometry(2.6, 4.4, 24, 48, 1, true));
  const shaftInnerGeo = track(new THREE.CylinderGeometry(0.9, 1.9, 24, 40, 1, true));
  const makeShaftMat = (gain, power) =>
    track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uPhase: { value: 0 }, uGain: { value: gain }, uPow: { value: power } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV; varying vec2 vUv;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vV = -mv.xyz;
            vec3 nRaw = normalMatrix * normal;
            vN = nRaw / max(length(nRaw), 1e-5);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPhase; uniform float uGain; uniform float uPow;
          varying vec3 vN; varying vec3 vV; varying vec2 vUv;
          void main() {
            vec3 V = vV / max(length(vV), 1e-5);
            float rim = pow(max(abs(dot(normalize(vN), V)), 0.0), uPow);
            float vFade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
            float breath = 0.88 + 0.12 * sin(uPhase * 1.15);
            vec3 col = mix(vec3(0.45, 0.72, 1.0), vec3(0.94, 0.97, 1.0), rim) * uGain * rim * vFade * breath;
            gl_FragColor = vec4(col, rim * vFade * 0.55);
          }
        `,
      })
    );
  const shaftOuterMat = makeShaftMat(0.48, 2.2);
  const shaftInnerMat = makeShaftMat(0.95, 3.0);
  const shaftOuter = new THREE.Mesh(shaftOuterGeo, shaftOuterMat);
  const shaftInner = new THREE.Mesh(shaftInnerGeo, shaftInnerMat);
  shaftOuter.position.y = 0.5;
  shaftInner.position.y = 0.5;
  group.add(shaftOuter);
  group.add(shaftInner);

  // Soft overhead liquid-hydrogen surface meniscus halo
  const topHaloGeo = track(new THREE.RingGeometry(0.1, 10.5, 72));
  topHaloGeo.rotateX(Math.PI * 0.5);
  const topHaloMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uPhase: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uPhase; varying vec2 vP;
        void main() {
          float r = length(vP) / 10.5;
          float ripple = 0.75 + 0.25 * sin(r * 16.0 - uPhase * 1.2);
          float a = pow(max(1.0 - r, 0.0), 2.5) * ripple * 0.55;
          gl_FragColor = vec4(vec3(0.75, 0.88, 1.0) * a * 1.8, a);
        }
      `,
    })
  );
  const topHalo = new THREE.Mesh(topHaloGeo, topHaloMat);
  topHalo.position.y = 9.5;
  group.add(topHalo);

  // 420 weightless optical glass micro-bubbles
  const bubGeo = track(new THREE.SphereGeometry(1.0, 20, 14));
  const bubMeta = [];
  const bubAttr = new Float32Array(COUNT * 4);
  const bubMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPhase: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aBub;
        varying vec3 vN; varying vec3 vV; varying vec3 vWp; varying vec4 vBub;
        void main() {
          vBub = aBub;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uPhase;
        varying vec3 vN; varying vec3 vV; varying vec3 vWp; varying vec4 vBub;
        void main() {
          vec3 N = normalize(vN);
          vec3 V = vV / max(length(vV), 1e-5);
          vec3 R = reflect(-V, N);
          vec3 env = mpStudioEnv(R);
          float ndv = abs(dot(N, V));
          float fres = pow(max(1.0 - ndv, 0.0), 2.7);
          float spec = pow(max(dot(reflect(-normalize(vec3(0.0, 0.96, 0.25)), N), V), 0.0), 48.0);
          float spec2 = pow(max(dot(reflect(-normalize(vec3(-0.6, 0.3, 0.7)), N), V), 0.0), 28.0) * 0.55;
          float inBeam = exp(-dot(vWp.xz, vWp.xz) * 0.14);
          vec3 thinFilm = mix(vec3(0.18, 0.76, 1.0), mpThinFilm(ndv, 1.45 + vBub.z * 1.2), 0.62);
          vec3 silver = vec3(0.95, 0.98, 1.0);
          vec3 col = mix(thinFilm, silver, 0.35 + inBeam * 0.5) * (fres * (1.05 + inBeam * 1.45) + (spec + spec2) * (1.6 + inBeam * 2.1)) + env * fres * 0.48;
          float a = clamp(fres * (0.58 + inBeam * 0.35) + (spec + spec2) * 0.85, 0.0, 0.96);
          gl_FragColor = vec4(col, a);
        }
      `,
    })
  );

  const bubbles = new THREE.InstancedMesh(bubGeo, bubMat, COUNT);
  for (let i = 0; i < COUNT; i++) {
    const rad = i < 6 ? 0.42 + rng() * 0.35 : 0.055 + Math.pow(rng(), 2.2) * 0.28;
    const x = i < 6 ? (rng() - 0.5) * 3.8 : (rng() - 0.5) * 16.5;
    const y0 = -9.0 + rng() * 19.0;
    const z = i < 6 ? -1.5 + rng() * 3.2 : -9.0 + rng() * 14.0;
    bubMeta.push({ x, y0, z, rad, spd: 0.42 + rng() * 0.68, sway: rng() * Math.PI * 2 });
    bubAttr[i * 4 + 0] = rad;
    bubAttr[i * 4 + 1] = rng();
    bubAttr[i * 4 + 2] = rng();
    bubAttr[i * 4 + 3] = 1.0;
  }
  bubGeo.setAttribute('aBub', new THREE.InstancedBufferAttribute(bubAttr, 4));
  group.add(bubbles);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 89.45, 95.51);
      const isMacro = tm.shotId === 'S34' || tm.t >= 92.49;
      shaftOuterMat.uniforms.uPhase.value = tm.ph;
      shaftInnerMat.uniforms.uPhase.value = tm.ph;
      topHaloMat.uniforms.uPhase.value = tm.ph;
      bubMat.uniforms.uPhase.value = tm.ph;

      for (let i = 0; i < COUNT; i++) {
        const b = bubMeta[i];
        const y = ((b.y0 + tm.ph * b.spd * 1.45 + 10.0) % 20.0) - 10.0;
        const dx = Math.sin(tm.ph * 0.6 + b.sway) * 0.32;
        const dz = Math.cos(tm.ph * 0.5 + b.sway * 1.3) * 0.24;
        dummy.position.set(b.x + dx, y, b.z + dz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(b.rad);
        dummy.updateMatrix();
        bubbles.setMatrixAt(i, dummy.matrix);
      }
      bubbles.instanceMatrix.needsUpdate = true;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: isMacro
          ? {
              pos: [lerp(-1.9, 1.4, tm.u), lerp(-0.8, 0.85, tm.u), lerp(4.6, 3.6, tm.u)],
              target: [0, 0.35, 0],
              fov: lerp(26, 32, tm.u),
              roll: lerp(-3, 2, tm.u),
            }
          : {
              pos: [Math.sin(tm.u * 0.9) * 1.4, lerp(-1.4, 0.4, tm.u), lerp(10.8, 8.8, tm.u)],
              target: [0, 0.6, 0],
              fov: lerp(38, 34, tm.u),
              roll: 0,
            },
        postHint: {
          bg: '#020612',
          exposure: 0.96,
          bloomStrength: 0.26,
          bloomThreshold: 1.15,
          anamorphicStrength: 0.22,
          chromaticAberration: 0.0005,
          vignette: 0.48,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 6: paperclip_mountain (S35/S36 · C3-1/C3-2 "no paperclips in this room")
// 1,860 real TubeGeometry 3D paperclips vaporized by a horizontal cyan laser!
// ---------------------------------------------------------------------------
function buildPaperclipMountain({ THREE, group, track }) {
  const rng = createRng(36006);
  const CLIP_COUNT = 1860;
  const clipGeo = buildPaperclipGeometry(THREE, track);
  const clipData = new Float32Array(CLIP_COUNT * 4);
  const clipPosArr = [];
  const dummy = new THREE.Object3D();

  const clipMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uSweepY: { value: 9.0 },
        uPhase: { value: 0 },
        uKick: { value: 0 },
        uDanger: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aClip;
        uniform float uSweepY;
        uniform float uPhase;
        varying vec3 vNormalW;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        varying float vCutDist;
        varying float vVap;
        varying vec2 vUv;
        varying float vOxide;
        void main() {
          vUv = uv;
          vOxide = aClip.z;
          vec4 instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float cutDist = instOrigin.y - uSweepY;
          float vap = smoothstep(-0.15, 1.35, cutDist);
          vec3 p = position;
          // Clips above the sweeping cyan laser detach, spin, shrink & float into vapor
          if (vap > 0.001) {
            float spin = vap * 3.8 + aClip.z * 6.28;
            float cs = cos(spin), sn = sin(spin);
            p.xz = mat2(cs, -sn, sn, cs) * p.xz;
            p *= max(1.0 - vap * 0.88, 0.06);
            p.y += vap * (1.2 + aClip.y * 1.4);
          }
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          vCutDist = wp.y - uSweepY;
          vVap = vap;
          vec4 mv = viewMatrix * wp;
          vViewPos = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vNormalW = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uSweepY;
        uniform float uKick;
        uniform float uDanger;
        varying vec3 vNormalW;
        varying vec3 vViewPos;
        varying vec3 vWorldPos;
        varying float vCutDist;
        varying float vVap;
        varying vec2 vUv;
        varying float vOxide;
        void main() {
          if (vVap > 0.94) discard;
          vec3 N = normalize(vNormalW);
          vec3 V = vViewPos / max(length(vViewPos), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          vec3 key = normalize(vec3(-0.35, 0.82, 0.55));
          vec3 rimL = normalize(vec3(0.65, 0.25, -0.7));
          float ndl = max(dot(N, key), 0.0);
          float drawn = mpBrushed(vec2(vUv.x * 16.0, vUv.y * 8.0), 48.0, 4.0);
          float specAniso = pow(max(dot(reflect(-key, N), V), 0.0), 28.0 + drawn * 18.0);
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.6);
          float rim = max(dot(N, rimL), 0.0);

          vec3 steelTint = mix(vec3(0.036, 0.044, 0.056), vec3(0.052, 0.048, 0.062), vOxide);
          vec3 steel = steelTint * (0.72 + 0.55 * drawn) + vec3(0.20, 0.23, 0.29) * ndl * (0.78 + 0.42 * drawn) + env * (0.28 + 0.16 * drawn);
          vec3 silverSpec = vec3(0.88, 0.93, 1.0) * specAniso * (1.35 + 0.55 * drawn);
          vec3 dangerRim = vec3(1.0, 0.05, 0.20) * (fres * 0.65 + rim * 0.45) * uDanger;
          vec3 cyanCut = vec3(0.0, 0.96, 1.0);
          vec3 moltenLip = vec3(1.0, 0.86, 0.52);

          float cutLine = exp(-vCutDist * vCutDist * 26.0);
          float heatZone = exp(-vCutDist * vCutDist * 6.5) * step(vCutDist, 0.0);
          vec3 col = steel + silverSpec + dangerRim + moltenLip * heatZone * 1.45 + cyanCut * (fres * 0.28 * (1.0 - uDanger) + cutLine * (4.8 + uKick * 1.0));
          col = mix(col, vec3(1.0, 0.99, 0.98) * 5.2, smoothstep(0.66, 0.98, cutLine));
          float a = clamp(1.0 - vVap * 0.9, 0.0, 1.0);
          gl_FragColor = vec4(col, a);
        }
      `,
    })
  );

  const clips = new THREE.InstancedMesh(clipGeo, clipMat, CLIP_COUNT);
  const mountainHeight = (x, z) => {
    const pMain = Math.exp(-((x * x) / 26.0 + ((z + 4.8) * (z + 4.8)) / 18.0)) * 8.4;
    const pLeft = Math.exp(-(((x + 6.4) * (x + 6.4)) / 18.0 + ((z + 5.6) * (z + 5.6)) / 16.0)) * 5.8;
    const pRight = Math.exp(-(((x - 6.8) * (x - 6.8)) / 19.0 + ((z + 5.2) * (z + 5.2)) / 16.0)) * 6.2;
    const baseSkirt = Math.exp(-((x * x) / 110.0 + ((z + 4.5) * (z + 4.5)) / 58.0)) * 1.8;
    return pMain + pLeft + pRight + baseSkirt;
  };

  for (let i = 0; i < CLIP_COUNT; i++) {
    // Reject-sample concentrated on the jagged paperclip mountain range
    let x = 0;
    let z = -4.5;
    let hMax = 0.2;
    for (let tries = 0; tries < 6; tries++) {
      x = (rng() - 0.5) * 24.0;
      z = -12.0 + rng() * 14.0;
      hMax = mountainHeight(x, z);
      if (hMax > 0.55 || rng() < 0.22) break;
    }
    const yFrac = Math.pow(rng(), 0.72);
    const y = -2.45 + yFrac * hMax;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2);
    const sc = 0.52 + rng() * 0.58;
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    clips.setMatrixAt(i, dummy.matrix);
    clipData[i * 4 + 0] = clamp((y + 2.45) / 8.8, 0, 1);
    clipData[i * 4 + 1] = rng();
    clipData[i * 4 + 2] = rng();
    clipData[i * 4 + 3] = 1.0;
    clipPosArr.push(x, y, z, rng());
  }
  clipGeo.setAttribute('aClip', new THREE.InstancedBufferAttribute(clipData, 4));
  clips.instanceMatrix.needsUpdate = true;
  group.add(clips);

  // Horizontal icy-cyan clearing laser sheet + blinding core blade
  const sheetGeo = track(new THREE.PlaneGeometry(36, 22));
  sheetGeo.rotateX(-Math.PI * 0.5);
  const sheetMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uIntensity: { value: 0.9 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uIntensity; varying vec2 vUv;
        void main() {
          vec2 p = abs(vUv - 0.5) * 2.0;
          float py5 = p.y * 5.0;
          float core = exp(-(py5 * py5));
          float edge = (1.0 - smoothstep(0.72, 1.0, p.x)) * (1.0 - smoothstep(0.25, 1.0, p.y));
          vec3 col = mix(vec3(0.0, 0.92, 1.0), vec3(0.95, 1.0, 1.0), core * 0.6) * (0.28 + core * 0.9) * edge * uIntensity;
          gl_FragColor = vec4(col, edge * uIntensity * 0.52);
        }
      `,
    })
  );
  const sweepSheet = new THREE.Mesh(sheetGeo, sheetMat);
  sweepSheet.position.set(0, 5.0, -4.5);
  group.add(sweepSheet);

  const bladeLaser = createDualLaser(THREE, track, 34, 0.08, '#00F6FF', 5.2);
  bladeLaser.holder.rotation.z = Math.PI * 0.5;
  group.add(bladeLaser.holder);

  // Dark reflective chamber floor ("in this room")
  const floorGeo = track(new THREE.PlaneGeometry(54, 42));
  floorGeo.rotateX(-Math.PI * 0.5);
  const floorMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: { uSweepY: { value: 8.0 } },
      vertexShader: /* glsl */ `varying vec3 vWp; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        uniform float uSweepY; varying vec3 vWp;
        void main() {
          vec2 g = abs(fract(vWp.xz * 0.45) - 0.5);
          float line = smoothstep(0.482, 0.498, max(g.x, g.y));
          float d = length(vWp.xz - vec2(0.0, -4.5));
          float proximity = clamp(1.0 - max(uSweepY + 2.4, 0.0) / 10.0, 0.0, 1.0);
          vec3 col = vec3(0.006, 0.009, 0.014) + vec3(0.0, 0.88, 1.0) * line * (0.12 + proximity * 0.55) * (1.0 - smoothstep(4.0, 26.0, d));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -2.6, -4.5);
  group.add(floor);

  // 1,860 vapor star sparks erupting strictly from the cut front as each clip dissolves!
  const sparkPos = new Float32Array(CLIP_COUNT * 3);
  const sparkCol = new Float32Array(CLIP_COUNT * 3);
  const sparkSize = new Float32Array(CLIP_COUNT);
  const sparkAlpha = new Float32Array(CLIP_COUNT);
  for (let i = 0; i < CLIP_COUNT; i++) {
    const cyan = rng() > 0.25;
    sparkCol[i * 3 + 0] = cyan ? 0.15 : 1.0;
    sparkCol[i * 3 + 1] = cyan ? 0.96 : 0.95;
    sparkCol[i * 3 + 2] = cyan ? 1.0 : 0.78;
    sparkSize[i] = 0.48 + rng() * 1.15;
    sparkAlpha[i] = 0;
  }
  const sparkGeo = track(new THREE.BufferGeometry());
  const spAttr = new THREE.BufferAttribute(sparkPos, 3);
  const saAttr = new THREE.BufferAttribute(sparkAlpha, 1);
  sparkGeo.setAttribute('position', spAttr);
  sparkGeo.setAttribute('aColor', new THREE.BufferAttribute(sparkCol, 3));
  sparkGeo.setAttribute('aSize', new THREE.BufferAttribute(sparkSize, 1));
  sparkGeo.setAttribute('aAlpha', saAttr);
  const sparkMat = createOpticalPointMat(THREE, track, 5.4);
  sparkMat.uniforms.uGain.value = 3.2;
  group.add(new THREE.Points(sparkGeo, sparkMat));

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 95.51, 99.10);
      const isClearing = tm.shotId === 'S36' || tm.t >= 97.32;
      const sweepProgress = isClearing ? smoothstep(0.0, 0.96, tm.u) : lerp(0.0, 0.26, tm.u);
      const sweepY = lerp(8.8, -2.75, sweepProgress);
      const danger = isClearing ? 1.0 - smoothstep(0.0, 0.45, tm.u) : 0.95;

      clipMat.uniforms.uSweepY.value = sweepY;
      clipMat.uniforms.uPhase.value = tm.ph;
      clipMat.uniforms.uKick.value = tm.kick;
      clipMat.uniforms.uDanger.value = danger;
      sheetMat.uniforms.uIntensity.value = isClearing ? 1.0 : 0.52 + tm.u * 0.45;
      sweepSheet.position.y = sweepY;
      bladeLaser.holder.position.set(0, sweepY, 0.65);
      bladeLaser.outerMat.uniforms.uOpacity.value = isClearing ? 1.0 : 0.68;
      bladeLaser.coreMat.uniforms.uOpacity.value = isClearing ? 1.0 : 0.72;
      floorMat.uniforms.uSweepY.value = sweepY;

      for (let i = 0; i < CLIP_COUNT; i++) {
        const x = clipPosArr[i * 4 + 0];
        const y = clipPosArr[i * 4 + 1];
        const z = clipPosArr[i * 4 + 2];
        const seed = clipPosArr[i * 4 + 3];
        const age = y - sweepY;
        if (age > -0.1 && age < 6.5) {
          const rise = Math.max(0, age);
          const ang = seed * Math.PI * 2 + tm.ph * 0.45;
          sparkPos[i * 3 + 0] = x + Math.cos(ang) * rise * 0.55;
          sparkPos[i * 3 + 1] = y + rise * (0.48 + seed * 0.62);
          sparkPos[i * 3 + 2] = z + Math.sin(ang) * rise * 0.55;
          sparkAlpha[i] = clamp(Math.exp(-rise * 0.52), 0, 1);
        } else {
          sparkAlpha[i] = 0;
        }
      }
      spAttr.needsUpdate = true;
      saAttr.needsUpdate = true;

      const camAngle = isClearing ? lerp(-0.32, 0.34, tm.u) : lerp(-0.55, -0.32, tm.u);
      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(camAngle) * 14.2, isClearing ? lerp(3.4, 1.8, tm.u) : lerp(0.9, 3.4, tm.u), -4.5 + Math.cos(camAngle) * 14.2],
          target: [0, lerp(2.2, 0.4, sweepProgress), -4.5],
          fov: isClearing ? lerp(48, 54, tm.u) + tm.kick * 2.4 : lerp(42, 48, tm.u),
          roll: isClearing ? lerp(-14, 12, tm.u) + tm.snare * 2.5 : -6,
        },
        postHint: {
          bg: '#020408',
          exposure: 1.06,
          bloomStrength: 0.25,
          bloomThreshold: 1.18,
          anamorphicStrength: 0.58 + tm.kick * 0.16,
          chromaticAberration: 0.0009,
          vignette: 0.44,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 7: control_room_pto (S37/S38 · C3-3/C3-4 "Doomsayers on PTO / upward")
// ---------------------------------------------------------------------------
function buildControlRoomPto({ THREE, group, track }) {
  const rng = createRng(37007);
  const dummy = new THREE.Object3D();

  // Architectural dark metallic hall floor with crisp light aisles
  const floorGeo = track(new THREE.PlaneGeometry(46, 38));
  floorGeo.rotateX(-Math.PI * 0.5);
  const floorMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uDawn: { value: 0 }, uPhase: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vWp; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uDawn; uniform float uPhase; varying vec3 vWp;
        void main() {
          vec2 g = abs(fract(vWp.xz * 0.55) - 0.5);
          float grid = smoothstep(0.482, 0.498, max(g.x, g.y));
          float epoxy = mpNoise2(vWp.xz * 2.2) * 0.65 + mpNoise2(vWp.xz * 6.5) * 0.35;
          vec2 seam = mpPanelSeam(vWp.xz * 0.14, vec2(4.0, 4.0), 0.022);
          float ad = abs(vWp.x) - 1.8;
          float aisle = exp(-(ad * ad) * 18.0) * (1.0 - smoothstep(-11.0, 10.0, vWp.z));
          float px14 = vWp.x * 0.14;
          float pool = (1.0 - smoothstep(-12.0, 4.0, vWp.z)) * exp(-(px14 * px14)) * uDawn;
          vec3 col = vec3(0.010, 0.014, 0.022) * (0.76 + 0.48 * epoxy) * (1.0 - seam.x * 0.35);
          col += vec3(0.0, 0.65, 1.0) * (grid * 0.15 + aisle * 0.48);
          col += vec3(1.0, 0.78, 0.36) * pool * (0.72 + 0.45 * epoxy);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -2.5, -3.5);
  group.add(floor);

  // 24 minimalist geek control desk consoles in 3 terraced rows facing louver wall
  const DESKS = 24;
  const deskGeo = track(new THREE.BoxGeometry(2.15, 0.95, 0.85));
  const deskMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uCalm: { value: 0 }, uDawn: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() {
          vLocal = position;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp; vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uCalm; uniform float uDawn;
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          float top = step(0.45, N.y);
          float rim = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.8);
          vec2 pUv = vLocal.xz * vec2(0.46, 1.15) + 0.5;
          vec2 seam = mpPanelSeam(pUv, vec2(4.0, 2.0), 0.032);
          float brush = mpBrushed(vLocal.xy * 2.0 + 0.5, 95.0, 12.0);
          vec3 base = vec3(0.014, 0.018, 0.026) * (0.72 + 0.55 * brush) * (1.0 - seam.x * 0.45) + env * 0.16;
          vec3 uiCol = mix(vec3(1.0, 0.08, 0.20), vec3(0.0, 0.88, 1.0), uCalm);
          float screenBand = smoothstep(0.18, 0.34, vLocal.y) * (1.0 - smoothstep(0.14, 0.24, abs(vLocal.z)));
          float btnRow = step(0.62, fract(vLocal.x * 7.5)) * step(0.4, sin(vLocal.z * 28.0));
          float dial = 1.0 - smoothstep(0.08, 0.12, abs(length(vec2(fract(vLocal.x * 2.2) - 0.5, vLocal.z * 1.4)) - 0.26));
          float bar = step(0.55, sin(vLocal.x * 16.0)) * step(0.1, abs(vLocal.x));
          vec3 col = base + uiCol * (rim * 0.42 + top * (screenBand * bar * 0.65 + btnRow * 0.38 + dial * 0.58));
          col += vec3(0.65, 0.72, 0.84) * seam.y * 0.22;
          col += vec3(1.0, 0.80, 0.40) * top * uDawn * (0.28 + 0.18 * brush);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const desks = new THREE.InstancedMesh(deskGeo, deskMat, DESKS);
  let di = 0;
  for (let row = 0; row < 3; row++) {
    const z = -1.2 - row * 3.1;
    for (let col = 0; col < 8; col++) {
      if (col === 3 || col === 4) {
        // Leave central aisle open for dramatic low-angle dawn shot
        const xOff = col === 3 ? -3.2 : 3.2;
        dummy.position.set(xOff * 1.1 + (col === 3 ? -2.2 : 2.2), -2.02 + row * 0.28, z + 0.6);
      } else {
        const side = col < 4 ? -1 : 1;
        const slot = col < 4 ? 3 - col : col - 4;
        dummy.position.set(side * (2.6 + slot * 2.55), -2.02 + row * 0.28, z);
      }
      dummy.rotation.set(-0.08, 0, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      desks.setMatrixAt(di++, dummy.matrix);
    }
  }
  desks.instanceMatrix.needsUpdate = true;
  group.add(desks);

  // 16 warning beacon towers flipping sequentially from crimson alert -> serene cool blue
  const BEACONS = 16;
  const poleGeo = track(new THREE.CylinderGeometry(0.055, 0.075, 4.6, 10));
  const poleMat = track(new THREE.MeshBasicMaterial({ color: 0x161c26 }));
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, BEACONS);
  const bulbGeo = track(new THREE.SphereGeometry(0.26, 18, 14));
  const bulbMeta = new Float32Array(BEACONS * 2);
  const bulbMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uSweep: { value: 0 }, uPhase: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec2 aBcn; varying vec2 vBcn; varying vec3 vN; varying vec3 vV;
        void main() {
          vBcn = aBcn;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp; vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uSweep; uniform float uPhase;
        varying vec2 vBcn; varying vec3 vN; varying vec3 vV;
        void main() {
          float cool = smoothstep(vBcn.x - 0.08, vBcn.x + 0.08, uSweep);
          float pulse = 0.55 + 0.45 * sin(uPhase * 4.5 + vBcn.y * 6.28);
          vec3 red = vec3(1.0, 0.05, 0.16) * (1.8 + pulse * 1.4);
          vec3 blue = vec3(0.0, 0.85, 1.0) * 1.35;
          vec3 col = mix(red, blue, cool);
          gl_FragColor = vec4(col, 0.95);
        }
      `,
    })
  );
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, BEACONS);
  for (let i = 0; i < BEACONS; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const rank = Math.floor(i / 2);
    const x = side * (2.3 + (rank % 2) * 3.8 + 1.0);
    const z = 1.6 - rank * 1.65;
    dummy.position.set(x, -0.2, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 2.22, z);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
    bulbMeta[i * 2 + 0] = rank / 7.0;
    bulbMeta[i * 2 + 1] = rng();
  }
  bulbGeo.setAttribute('aBcn', new THREE.InstancedBufferAttribute(bulbMeta, 2));
  poles.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  group.add(poles);
  group.add(bulbs);

  // Colossal back louver shutter wall: 16 massive horizontal blades pivoting synchronously open!
  const LOUVERS = 16;
  const louverGeo = track(new THREE.BoxGeometry(34.0, 0.72, 0.18));
  const louverMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uOpen: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() {
          vLocal = position;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp; vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uOpen; varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          float rib = 0.72 + 0.28 * step(0.18, fract(vLocal.x * 0.75));
          float brush = mpBrushed(vLocal.xy * vec2(0.4, 3.0), 110.0, 6.0);
          vec2 seam = mpPanelSeam(vLocal.xy * vec2(0.06, 1.4) + 0.5, vec2(8.0, 1.0), 0.032);
          float topHit = max(dot(N, normalize(vec3(0.0, 0.6, -0.8))), 0.0);
          float frontRim = pow(max(1.0 - abs(dot(N, V)), 0.0), 3.0);
          vec3 metal = vec3(0.022, 0.026, 0.036) * rib * (0.72 + 0.52 * brush) * (1.0 - seam.x * 0.42) + env * 0.24;
          vec3 warmEdge = vec3(1.0, 0.80, 0.36) * (topHit * (0.6 + uOpen * 2.4) + frontRim * (0.28 + uOpen * 0.92));
          gl_FragColor = vec4(metal + warmEdge, 1.0);
        }
      `,
    })
  );
  const louvers = new THREE.InstancedMesh(louverGeo, louverMat, LOUVERS);
  group.add(louvers);

  // Monumental golden-white dawn sky behind the louver wall
  const skyGeo = track(new THREE.PlaneGeometry(36, 18));
  const skyMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uOpen: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uOpen; varying vec2 vUv;
        void main() {
          vec3 zenith = vec3(0.04, 0.24, 0.65);
          vec3 horizon = vec3(1.0, 0.78, 0.34);
          vec3 core = vec3(1.0, 0.98, 0.90);
          vec3 col = mix(horizon, zenith, smoothstep(0.18, 0.95, vUv.y));
          float sunLen = length((vUv - vec2(0.5, 0.36)) * vec2(1.0, 1.3));
          float sun = exp(-(sunLen * sunLen) * 5.8);
          col = mix(col, core, sun * 0.82);
          gl_FragColor = vec4(col * (0.55 + uOpen * 2.9), 1.0);
        }
      `,
    })
  );
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.position.set(0, 4.2, -13.6);
  group.add(sky);

  // 4 monumental diagonal golden sunbeam shafts piercing upward through the open louvers
  const beams = [];
  for (let i = 0; i < 4; i++) {
    const bGeo = track(new THREE.ConeGeometry(3.2 + i * 0.6, 26, 24, 1, true));
    const bMat = track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uOpen: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
            vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpen; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            vec3 V = vV / max(length(vV), 1e-5);
            float rim = pow(max(abs(dot(normalize(vN), V)), 0.0), 2.2);
            float fade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.2, 1.0, vUv.y));
            float a = rim * fade * uOpen * 0.26;
            gl_FragColor = vec4(vec3(1.0, 0.86, 0.48) * a * 2.6, a);
          }
        `,
      })
    );
    const bm = new THREE.Mesh(bGeo, bMat);
    bm.position.set((i - 1.5) * 4.4, 3.8, -5.2);
    bm.rotation.set(0.72, 0, (i - 1.5) * -0.10);
    group.add(bm);
    beams.push(bMat);
  }

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 99.10, 102.54);
      const isDawnOpen = tm.shotId === 'S38' || tm.t >= 100.78;
      const calmSweep = isDawnOpen ? 1.2 : lerp(-0.1, 1.15, smoothstep(0.06, 0.92, tm.u));
      const louverOpen = isDawnOpen ? smoothstep(0.0, 0.85, tm.u) : lerp(0.0, 0.14, tm.u);

      floorMat.uniforms.uDawn.value = louverOpen;
      floorMat.uniforms.uPhase.value = tm.ph;
      deskMat.uniforms.uCalm.value = clamp(calmSweep, 0, 1);
      deskMat.uniforms.uDawn.value = louverOpen;
      bulbMat.uniforms.uSweep.value = calmSweep;
      bulbMat.uniforms.uPhase.value = tm.ph;
      louverMat.uniforms.uOpen.value = louverOpen;
      skyMat.uniforms.uOpen.value = louverOpen;
      for (const bm of beams) bm.uniforms.uOpen.value = louverOpen;

      const bladeAngle = lerp(0.08, Math.PI * 0.47, louverOpen);
      for (let i = 0; i < LOUVERS; i++) {
        dummy.position.set(0, -1.6 + i * 0.84, -12.4);
        dummy.rotation.set(bladeAngle, 0, 0);
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        louvers.setMatrixAt(i, dummy.matrix);
      }
      louvers.instanceMatrix.needsUpdate = true;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: isDawnOpen
          ? {
              pos: [0.0, lerp(-1.35, -0.55, tm.u), lerp(7.8, 3.2, tm.u)],
              target: [0.0, lerp(1.6, 5.4, tm.u), -12.4],
              fov: lerp(52, 66, tm.u) + tm.kick * 2.2,
              roll: 0,
            }
          : {
              pos: [lerp(-5.8, 4.6, tm.u), lerp(1.1, 0.55, tm.u), lerp(6.8, 4.6, tm.u)],
              target: [0.0, 0.8, -10.5],
              fov: lerp(46, 44, tm.u),
              roll: lerp(-3.5, 2.5, tm.u),
            },
        postHint: {
          bg: isDawnOpen ? '#060508' : '#03040A',
          exposure: 1.04 + louverOpen * 0.14,
          bloomStrength: 0.25 + louverOpen * 0.08,
          bloomThreshold: 1.18,
          anamorphicStrength: 0.42 + louverOpen * 0.35,
          chromaticAberration: 0.0007,
          vignette: 0.42,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 8: spiral_fuse (S39 · C3-5 "Right on time, we lit the fuse")
// ---------------------------------------------------------------------------
function buildSpiralFuse({ THREE, group, track }) {
  const rng = createRng(39009);
  const TURNS = 4.2;
  const pts = [];
  for (let i = 0; i <= 140; i++) {
    const s = i / 140;
    const ang = s * Math.PI * 2 * TURNS;
    const rad = lerp(10.6, 1.35, Math.pow(s, 0.9));
    const y = lerp(-1.8, 0.4, smoothstep(0.55, 1.0, s)) + Math.sin(ang * 2.0) * 0.08 * (1 - s);
    pts.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
  }
  const fuseCurve = new THREE.CatmullRomCurve3(pts);

  // Dark anodized PCB base board with etched cyan/gold geometric circuit traces
  const pcbGeo = track(new THREE.CircleGeometry(14.5, 72));
  pcbGeo.rotateX(-Math.PI * 0.5);
  const pcbMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uBurn: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vWp; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uBurn; varying vec3 vWp;
        void main() {
          float r = length(vWp.xz);
          float mask = 1.0 - smoothstep(10.5, 14.4, r);
          vec3 pcb = mpPcbSDF(vWp.xz);
          float fine = mpNoise2(vWp.xz * 8.0);
          float rg = fract(r * 0.65) - 0.5;
          float ring = exp(-(rg * rg) * 260.0) * (1.0 - smoothstep(2.0, 14.0, r));
          // Authentic dark-emerald / matte-obsidian PCB solder mask + copper traces & gold pads!
          vec3 solderMask = vec3(0.005, 0.018, 0.014) * (0.8 + 0.4 * fine);
          vec3 copper = vec3(0.45, 0.24, 0.08) * (0.55 + uBurn * 0.65);
          vec3 goldPad = vec3(1.0, 0.78, 0.22);
          vec3 silkscreen = vec3(0.32, 0.46, 0.42);
          vec3 col = solderMask + copper * pcb.x * mask * 0.72 + goldPad * max(pcb.y, 0.0) * mask * (0.85 + uBurn * 0.65);
          col += silkscreen * pcb.z * mask * 0.42 + vec3(1.0, 0.72, 0.14) * ring * (0.14 + uBurn * 0.38);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const pcb = new THREE.Mesh(pcbGeo, pcbMat);
  pcb.position.y = -2.25;
  group.add(pcb);

  // Spiral dark outer sheath + incandescent burning fiber core
  const sheathGeo = track(new THREE.TubeGeometry(fuseCurve, 220, 0.19, 10, false));
  const sheathMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uBurn: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
          vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uBurn; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.5);
          // Braided metallic shielding armor weave along the optical conduit sheath
          float braid = 0.62 + 0.38 * sin(vUv.x * 260.0 + vUv.y * 25.13) * sin(vUv.x * 260.0 - vUv.y * 25.13);
          float burnt = 1.0 - smoothstep(uBurn - 0.04, uBurn + 0.02, vUv.x);
          float bd = (vUv.x - uBurn) * 32.0;
          float front = exp(-(bd * bd));
          float wake = smoothstep(uBurn - 0.28, uBurn, vUv.x) * (1.0 - smoothstep(uBurn, uBurn + 0.02, vUv.x));
          vec3 dormant = vec3(0.022, 0.036, 0.072) * braid + env * 0.24 + vec3(0.0, 0.72, 1.0) * fres * 0.62;
          vec3 trail = vec3(1.0, 0.28, 0.05) * (0.6 + wake * 2.8) * (0.78 + 0.22 * braid);
          vec3 hot = vec3(1.0, 0.98, 0.88) * 5.2;
          vec3 col = mix(dormant, trail, burnt) + hot * front;
          gl_FragColor = vec4(col, 0.98);
        }
      `,
    })
  );
  group.add(new THREE.Mesh(sheathGeo, sheathMat));

  // Blazing spark head orb + 40 tangential spark needles
  const sparkHeadGeo = track(new THREE.SphereGeometry(0.32, 20, 14));
  const sparkHeadMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.8, 4.2, 2.8), blending: THREE.AdditiveBlending, depthWrite: false }));
  const sparkHead = new THREE.Mesh(sparkHeadGeo, sparkHeadMat);
  group.add(sparkHead);

  const SP = 48;
  const spPos = new Float32Array(SP * 3);
  const spCol = new Float32Array(SP * 3);
  const spSize = new Float32Array(SP);
  const spAlpha = new Float32Array(SP);
  const spSeed = [];
  for (let i = 0; i < SP; i++) {
    spCol[i * 3 + 0] = 1.0; spCol[i * 3 + 1] = 0.68 + rng() * 0.30; spCol[i * 3 + 2] = 0.16 + rng() * 0.55;
    spSize[i] = 0.6 + rng() * 1.4;
    spAlpha[i] = 0.9;
    spSeed.push({ off: rng() * 0.09, r: (rng() - 0.5) * 1.2, h: (rng() - 0.3) * 1.2, ph: rng() * 6.28 });
  }
  const spGeo = track(new THREE.BufferGeometry());
  const spPosAttr = new THREE.BufferAttribute(spPos, 3);
  spGeo.setAttribute('position', spPosAttr);
  spGeo.setAttribute('aColor', new THREE.BufferAttribute(spCol, 3));
  spGeo.setAttribute('aSize', new THREE.BufferAttribute(spSize, 1));
  spGeo.setAttribute('aAlpha', new THREE.BufferAttribute(spAlpha, 1));
  const spMat = createOpticalPointMat(THREE, track, 6.2);
  spMat.uniforms.uGain.value = 3.8;
  group.add(new THREE.Points(spGeo, spMat));

  // Central waiting fusion detonator core
  const detGeo = track(new THREE.IcosahedronGeometry(1.15, 2));
  const detMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uCharge: { value: 0 }, uKick: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
          vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uCharge; uniform float uKick; varying vec3 vN; varying vec3 vV;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.2);
          vec3 col = mix(vec3(0.14, 0.02, 0.05), vec3(1.0, 0.72, 0.08), uCharge * 0.8 + fres * 0.5);
          col += vec3(1.0, 0.96, 0.82) * (fres * 2.2 + uCharge * uCharge * (2.6 + uKick));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const detonator = new THREE.Mesh(detGeo, detMat);
  detonator.position.set(0, 0.4, 0);
  group.add(detonator);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 102.54, 106.16);
      const burn = lerp(0.08, 0.96, Math.pow(tm.u, 0.92));
      const pHead = fuseCurve.getPointAt(burn);
      const tan = fuseCurve.getTangentAt(burn);
      const behind = fuseCurve.getPointAt(Math.max(0.0, burn - 0.075));

      pcbMat.uniforms.uBurn.value = burn;
      sheathMat.uniforms.uBurn.value = burn;
      detMat.uniforms.uCharge.value = smoothstep(0.35, 1.0, burn);
      detMat.uniforms.uKick.value = tm.kick;
      detonator.rotation.set(tm.ph * 0.5, tm.ph * 0.9, 0);
      detonator.scale.setScalar(0.92 + smoothstep(0.5, 1.0, burn) * 0.42 + tm.kick * 0.08);
      sparkHead.position.copy(pHead);
      sparkHead.scale.setScalar(0.85 + tm.kick * 0.45);

      for (let i = 0; i < SP; i++) {
        const s = spSeed[i];
        const bp = fuseCurve.getPointAt(Math.max(0, burn - s.off));
        spPos[i * 3 + 0] = bp.x + Math.sin(tm.ph * 5.0 + s.ph) * s.r * (0.4 + s.off * 8.0);
        spPos[i * 3 + 1] = bp.y + Math.abs(Math.cos(tm.ph * 6.0 + s.ph)) * Math.max(0.2, s.h) * 1.1;
        spPos[i * 3 + 2] = bp.z + Math.cos(tm.ph * 4.5 + s.ph) * s.r * (0.4 + s.off * 8.0);
      }
      spPosAttr.needsUpdate = true;

      const camPos = behind.clone().add(new THREE.Vector3(0, lerp(2.6, 1.85, tm.u), 0)).addScaledVector(tan, -2.2);
      const target = new THREE.Vector3().lerpVectors(pHead, detonator.position, smoothstep(0.55, 1.0, tm.u));

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [camPos.x, camPos.y, camPos.z],
          target: [target.x, target.y, target.z],
          fov: lerp(52, 62, tm.u) + tm.kick * 2.5,
          roll: -16 * Math.sin(tm.u * Math.PI) + tm.snare * 3.0,
        },
        postHint: {
          bg: '#040103',
          exposure: 1.06,
          bloomStrength: 0.28,
          bloomThreshold: 1.16,
          anamorphicStrength: 0.54 + burn * 0.32,
          chromaticAberration: 0.001,
          radialBlur: 0.14 * burn,
          vignette: 0.44,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 9: nucleosynthesis (S40 · C3-6 "Nucleosynthesis golden hues")
// ---------------------------------------------------------------------------
function buildNucleosynthesis({ THREE, group, track }) {
  const rng = createRng(40010);

  // 4 symmetric tetrahedral directions for 4 hydrogen protons colliding inward
  const dirs = [
    new THREE.Vector3(1, 0.72, 1).normalize(),
    new THREE.Vector3(-1, -0.72, 1).normalize(),
    new THREE.Vector3(-1, 0.72, -1).normalize(),
    new THREE.Vector3(1, -0.72, -1).normalize(),
  ];

  // Magnetic containment halo rings
  const magRings = [];
  for (let i = 0; i < 3; i++) {
    const rGeo = track(new THREE.TorusGeometry(6.2 + i * 1.1, 0.024, 8, 96));
    const rMat = track(new THREE.MeshBasicMaterial({ color: i === 1 ? 0x00f6ff : 0xffc400, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    const rm = new THREE.Mesh(rGeo, rMat);
    rm.rotation.set(i * 1.05, i * 0.7, 0);
    group.add(rm);
    magRings.push(rm);
  }

  // 4 incoming fiery protons + curved magnetic ribbon trails
  const pGeo = track(new THREE.SphereGeometry(0.56, 28, 20));
  const protonMeshes = [];
  const trails = [];
  for (let i = 0; i < 4; i++) {
    const pMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 === 0 ? 4.2 : 3.6, i % 2 === 0 ? 1.2 : 3.0, i % 2 === 0 ? 0.45 : 0.35), blending: THREE.AdditiveBlending, depthWrite: false }));
    const pm = new THREE.Mesh(pGeo, pMat);
    group.add(pm);
    protonMeshes.push(pm);

    const tPts = [];
    for (let k = 0; k <= 20; k++) {
      const s = k / 20;
      const d = dirs[i].clone().multiplyScalar(lerp(9.5, 0.25, s));
      const ortho = new THREE.Vector3(-dirs[i].z, 0, dirs[i].x).normalize();
      d.addScaledVector(ortho, Math.sin(s * 6.0) * 0.65 * (1 - s));
      tPts.push(d);
    }
    const tGeo = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tPts), 36, 0.045, 6, false));
    const tMat = track(new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff3048 : 0xffc400, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false }));
    const tm = new THREE.Mesh(tGeo, tMat);
    group.add(tm);
    trails.push(tm);
  }

  // Newborn Helium-4 Nucleus (2 glowing gold protons + 2 cool icy-platinum neutrons)
  const he4Group = new THREE.Group();
  const nOffsets = [[0.42, 0.42, 0.42], [-0.42, -0.42, 0.42], [-0.42, 0.42, -0.42], [0.42, -0.42, -0.42]];
  const nGeo = track(new THREE.SphereGeometry(0.62, 28, 20));
  for (let i = 0; i < 4; i++) {
    const isP = i < 2;
    const mat = track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: true,
        uniforms: { uGlow: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
          void main() {
            vLocal = position;
            vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
            vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          ${MICRO_PBR_GLSL}
          uniform float uGlow; varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
          void main() {
            vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
            float ndv = max(dot(N, V), 0.0);
            float q1 = mpNoise2(vLocal.xy * 5.5 + vLocal.z * 3.2);
            float q2 = mpNoise2(vLocal.yz * 9.0 - vLocal.x * 4.5);
            float quark = 0.62 + 0.38 * sin((q1 + q2) * 8.5);
            vec3 c1 = ${isP ? 'vec3(1.0, 0.68, 0.06)' : 'vec3(0.52, 0.86, 1.0)'};
            vec3 c2 = vec3(1.0, 0.98, 0.88);
            vec3 col = mix(c1, c2, pow(max(ndv, 1e-5), 2.2) * (0.75 + 0.25 * quark)) * (1.1 + uGlow * 2.8) * quark;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    const sph = new THREE.Mesh(nGeo, mat);
    sph.position.set(nOffsets[i][0], nOffsets[i][1], nOffsets[i][2]);
    sph.userData.mat = mat;
    he4Group.add(sph);
  }
  const heShellGeo = track(new THREE.SphereGeometry(1.75, 36, 24));
  const heShellMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uGlow: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5); gl_Position = projectionMatrix * mv; }
      `,
      fragmentShader: /* glsl */ `
        uniform float uGlow; varying vec3 vN; varying vec3 vV;
        void main() {
          vec3 V = vV / max(length(vV), 1e-5);
          float fres = pow(max(1.0 - abs(dot(normalize(vN), V)), 0.0), 3.0);
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.24) * fres * 2.8 * uGlow, fres * uGlow);
        }
      `,
    })
  );
  he4Group.add(new THREE.Mesh(heShellGeo, heShellMat));
  group.add(he4Group);

  // 24 thin HDR gamma-ray needles blasting outward symmetrically on fusion ignition
  const gammas = [];
  for (let i = 0; i < 24; i++) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const yN = 1 - (i / 23) * 2;
    const r = Math.sqrt(Math.max(0.01, 1 - yN * yN));
    const theta = golden * i;
    const g = createDualLaser(THREE, track, 18.0, 0.022, i % 3 === 0 ? '#00F6FF' : '#FFC400', 4.0);
    g.holder.lookAt(Math.cos(theta) * r, yN, Math.sin(theta) * r);
    g.holder.rotateX(Math.PI * 0.5);
    group.add(g.holder);
    gammas.push(g);
  }

  // Dual shockwave rings + 1,400 golden stardust particles
  const shockGeo = track(new THREE.RingGeometry(0.84, 1.18, 96));
  const makeShock = (hex) =>
    track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uLife: { value: 0 }, uColor: { value: new THREE.Color(hex) } },
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uLife; uniform vec3 uColor; varying vec2 vP;
          void main() {
            float r = length(vP);
            float rw = (r - 1.0) * 32.0;
            float w = exp(-(rw * rw));
            float a = w * smoothstep(0.0, 0.08, uLife) * pow(max(1.0 - uLife, 0.0), 1.6);
            gl_FragColor = vec4(uColor * a * 3.8, a);
          }
        `,
      })
    );
  const shockA = new THREE.Mesh(shockGeo, makeShock('#FFC400'));
  const shockB = new THREE.Mesh(shockGeo, makeShock('#00F6FF'));
  shockB.rotation.x = Math.PI * 0.35;
  group.add(shockA);
  group.add(shockB);

  const DUST = 1400;
  const dDir = new Float32Array(DUST * 3);
  const dPos = new Float32Array(DUST * 3);
  const dCol = new Float32Array(DUST * 3);
  const dSize = new Float32Array(DUST);
  const dAlpha = new Float32Array(DUST);
  const dSpd = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    const phi = rng() * Math.PI * 2;
    const cosT = rng() * 2 - 1;
    const sinT = Math.sqrt(Math.max(0.001, 1 - cosT * cosT));
    dDir[i * 3 + 0] = sinT * Math.cos(phi);
    dDir[i * 3 + 1] = cosT;
    dDir[i * 3 + 2] = sinT * Math.sin(phi);
    dSpd[i] = 2.4 + rng() * 9.5;
    const isGold = rng() > 0.18;
    dCol[i * 3 + 0] = isGold ? 1.0 : 0.25;
    dCol[i * 3 + 1] = isGold ? 0.78 + rng() * 0.2 : 0.94;
    dCol[i * 3 + 2] = isGold ? 0.16 + rng() * 0.22 : 1.0;
    dSize[i] = 0.42 + rng() * 1.15;
    dAlpha[i] = 0;
  }
  const dGeo = track(new THREE.BufferGeometry());
  const dPosAttr = new THREE.BufferAttribute(dPos, 3);
  const dAlphaAttr = new THREE.BufferAttribute(dAlpha, 1);
  dGeo.setAttribute('position', dPosAttr);
  dGeo.setAttribute('aColor', new THREE.BufferAttribute(dCol, 3));
  dGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
  dGeo.setAttribute('aAlpha', dAlphaAttr);
  const dMat = createOpticalPointMat(THREE, track, 5.0);
  dMat.uniforms.uGain.value = 3.0;
  group.add(new THREE.Points(dGeo, dMat));

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 106.16, 110.20);
      const fuseT = 0.44;
      const approach = clamp(tm.u / fuseT, 0, 1);
      const post = clamp((tm.u - fuseT) / (1 - fuseT), 0, 1);
      const fused = tm.u >= fuseT;

      for (let i = 0; i < 4; i++) {
        const dist = lerp(9.2, 0.35, collapsePinch(approach));
        protonMeshes[i].position.copy(dirs[i]).multiplyScalar(dist);
        protonMeshes[i].visible = !fused;
        trails[i].visible = !fused;
      }

      he4Group.visible = fused;
      he4Group.rotation.set(tm.ph * 0.65, tm.ph * 0.95, tm.ph * 0.35);
      const heScale = fused ? lerp(0.45, 1.18, ignitionSnap(post)) + tm.kick * 0.08 : 0.01;
      he4Group.scale.setScalar(heScale);
      heShellMat.uniforms.uGlow.value = fused ? 0.65 + (1 - post * 0.35) * 0.75 : 0;
      for (const ch of he4Group.children) {
        if (ch.userData?.mat) ch.userData.mat.uniforms.uGlow.value = fused ? 1.0 - post * 0.25 : 0;
      }

      const gOp = fused ? Math.sin(clamp(post * 1.15, 0, 1) * Math.PI) * 0.95 : 0;
      for (const g of gammas) {
        g.holder.visible = gOp > 0.02;
        g.outerMat.uniforms.uOpacity.value = gOp;
        g.coreMat.uniforms.uOpacity.value = gOp;
        g.holder.scale.set(1, 0.4 + post * 1.4, 1);
      }

      shockA.visible = fused;
      shockB.visible = fused;
      shockA.material.uniforms.uLife.value = post;
      shockB.material.uniforms.uLife.value = clamp(post * 1.15 - 0.08, 0, 1);
      shockA.scale.setScalar(1.2 + Math.pow(post, 0.72) * 14.0);
      shockB.scale.setScalar(1.0 + Math.pow(clamp(post * 1.15 - 0.08, 0, 1), 0.72) * 11.5);

      for (let i = 0; i < DUST; i++) {
        const r = fused ? Math.pow(post, 0.72) * dSpd[i] : 0;
        dPos[i * 3 + 0] = dDir[i * 3 + 0] * r;
        dPos[i * 3 + 1] = dDir[i * 3 + 1] * r;
        dPos[i * 3 + 2] = dDir[i * 3 + 2] * r;
        dAlpha[i] = fused ? clamp((1.0 - post * 0.42) * smoothstep(0.0, 0.12, post), 0, 1) : 0;
      }
      dPosAttr.needsUpdate = true;
      dAlphaAttr.needsUpdate = true;

      for (let i = 0; i < magRings.length; i++) {
        magRings[i].rotation.z = tm.ph * (i % 2 === 0 ? 0.55 : -0.45);
        magRings[i].scale.setScalar(1.0 + post * 0.25 + tm.kick * 0.05);
      }

      const ang = tm.ph * 0.32;
      const dist = fused ? lerp(5.4, 10.6, ignitionSnap(post)) : lerp(12.2, 6.2, approach);
      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(ang) * 3.8, lerp(8.5, 4.2, post), Math.cos(ang) * dist * 0.75 + 2.5],
          target: [0, 0, 0],
          fov: lerp(50, 62, post) + tm.kick * 3.2,
          roll: lerp(0, 26, tm.u),
        },
        postHint: {
          bg: '#040206',
          exposure: 1.08 + (fused && post < 0.18 ? 0.22 : 0),
          bloomStrength: 0.28,
          bloomThreshold: 1.15,
          anamorphicStrength: 0.52 + (fused && post < 0.25 ? 0.52 : 0.0),
          chromaticAberration: 0.001,
          whiteFlash: fused && post < 0.06 ? 0.45 : 0.0,
          vignette: 0.44,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 10: proton_gate_x4 (S41–S44 JUST×4 & S47 O-6 quiet vacuum pinpoint)
// ---------------------------------------------------------------------------
function buildProtonGateX4({ THREE, group, track }) {
  // 4 nested brutalist counter-rotating geometric stargate frames
  const gates = [];
  const radii = [2.2, 3.6, 5.1, 6.8];
  const gateColors = ['#FFFFFF', '#FF0838', '#00F6FF', '#FFC400'];
  for (let i = 0; i < 4; i++) {
    const holder = new THREE.Group();
    const r = radii[i];
    const segs = i % 2 === 0 ? 4 : 8;
    const fGeo = track(new THREE.TorusGeometry(r, 0.11 + i * 0.015, 6, segs));
    const fMat = track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: true,
        uniforms: { uAccent: { value: new THREE.Color(gateColors[i]) }, uDim: { value: 1.0 } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV; varying vec2 vUv;
          void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5); gl_Position = projectionMatrix * mv; }
        `,
        fragmentShader: /* glsl */ `
          ${MICRO_PBR_GLSL}
          uniform vec3 uAccent; uniform float uDim; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
          void main() {
            vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
            vec3 env = mpStudioEnv(reflect(-V, N));
            vec2 seam = mpPanelSeam(vUv, vec2(16.0, 2.0), 0.04);
            float brush = mpBrushed(vUv, 90.0, 14.0);
            float vents = step(0.32, fract(vUv.x * 64.0)) * step(0.38, vUv.y) * step(vUv.y, 0.62);
            float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.1);
            vec3 col = (vec3(0.012, 0.015, 0.022) * (0.72 + 0.5 * brush) * (1.0 - seam.x * 0.45) + env * 0.25) * uDim;
            col += uAccent * (0.42 + fres * 3.4 + vents * 0.65 + seam.y * 0.45) * uDim;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    holder.add(new THREE.Mesh(fGeo, fMat));

    const edgeGeo = track(new THREE.EdgesGeometry(new THREE.TorusGeometry(r * 1.03, 0.04, 4, segs)));
    const edgeMat = track(new THREE.LineBasicMaterial({ color: gateColors[i], transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    holder.add(new THREE.LineSegments(edgeGeo, edgeMat));
    group.add(holder);
    gates.push({ holder, fMat, edgeMat, baseRot: i * 0.35 });
  }

  // Sharp central single-proton core + 3 orthogonal hairline diffraction crosshairs
  const protonGeo = track(new THREE.SphereGeometry(0.32, 24, 16));
  const protonMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 5.2, 5.2), blending: THREE.AdditiveBlending, depthWrite: false }));
  const proton = new THREE.Mesh(protonGeo, protonMat);
  group.add(proton);

  const crossH = createDualLaser(THREE, track, 22, 0.028, '#FFFFFF', 4.8);
  crossH.holder.rotation.z = Math.PI * 0.5;
  const crossV = createDualLaser(THREE, track, 22, 0.028, '#FFFFFF', 4.8);
  const crossZ = createDualLaser(THREE, track, 22, 0.022, '#00F6FF', 4.2);
  crossZ.holder.rotation.x = Math.PI * 0.5;
  group.add(crossH.holder);
  group.add(crossV.holder);
  group.add(crossZ.holder);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 110.20, 113.41);
      const id = tm.shotId || (tm.t >= 120.69 ? 'S47' : tm.t < 110.685 ? 'S41' : tm.t < 111.125 ? 'S42' : tm.t < 111.405 ? 'S43' : 'S44');

      // S47 O-6: quiet 0.04 nits black vacuum pinpoint silence before S48 Final Drop!
      if (id === 'S47') {
        const pinch = smoothstep(0.62, 0.99, tm.u);
        for (let i = 0; i < 4; i++) {
          gates[i].holder.visible = i === 0;
          gates[i].fMat.uniforms.uDim.value = 0.08 * (1 - pinch);
          gates[i].edgeMat.opacity = 0.14 * (1 - pinch);
          gates[i].holder.rotation.set(0.1, 0.1, tm.ph * 0.15);
          gates[i].holder.scale.setScalar(Math.max(0.06, 0.85 - pinch * 0.78));
        }
        proton.scale.setScalar(Math.max(0.04, 0.28 - pinch * 0.24) * (0.9 + 0.1 * Math.sin(tm.ph * 2.0)));
        crossH.outerMat.uniforms.uOpacity.value = 0.16 * (1 - pinch);
        crossH.coreMat.uniforms.uOpacity.value = 0.25 * (1 - pinch);
        crossV.outerMat.uniforms.uOpacity.value = 0.12 * (1 - pinch);
        crossV.coreMat.uniforms.uOpacity.value = 0.18 * (1 - pinch);
        crossZ.holder.visible = false;
        return {
          hideDefaultPrism: true,
          defaultPrismScale: 0,
          cam: { pos: [0, 0, lerp(6.8, 3.6, tm.u)], target: [0, 0, 0], fov: lerp(28, 18, tm.u), roll: 0 },
          postHint: {
            bg: '#010204',
            exposure: 0.72,
            bloomStrength: 0.18,
            bloomThreshold: 1.25,
            anamorphicStrength: 0.22,
            chromaticAberration: 0.0004,
            vignette: 0.76,
            vacuumDim: tm.u > 0.97 ? 0.98 : 0.0,
            letterboxAspect: 2.76,
            grainStrength: 0.0,
          },
        };
      }

      crossZ.holder.visible = true;
      let cam = { pos: [0, 0, 8.2], target: [0, 0, 0], fov: 56, roll: -24 };
      let tint = '#FFFFFF';
      let bg = '#020408';

      if (id === 'S41') {
        cam = { pos: [-4.8, -2.4, 8.4], target: [0, 0, 0], fov: 60, roll: -24 };
        tint = '#FFFFFF'; bg = '#030306';
      } else if (id === 'S42') {
        cam = { pos: [3.1, 1.4, 3.6], target: [0, 0, 0], fov: 24, roll: 28 };
        tint = '#FF0838'; bg = '#090103';
      } else if (id === 'S43') {
        cam = { pos: [0.4, 5.2, 4.6], target: [0, 0, 0], fov: 72, roll: -18 };
        tint = '#00F6FF'; bg = '#01070A';
      } else {
        // S44: All 4 gates align in golden triumph as proton blazes forward
        cam = { pos: [0, lerp(-1.2, 0.2, tm.u), lerp(6.4, 11.4, tm.u)], target: [0, 0, 0], fov: lerp(46, 66, tm.u), roll: lerp(-6, 0, tm.u) };
        tint = '#FFC400'; bg = '#050406';
      }

      const align = id === 'S44' ? smoothstep(0.0, 0.65, tm.u) : 0.0;
      for (let i = 0; i < 4; i++) {
        gates[i].holder.visible = true;
        gates[i].fMat.uniforms.uDim.value = 1.0;
        gates[i].edgeMat.opacity = 0.92;
        const tCol = i === 0 ? '#FFFFFF' : tint;
        gates[i].fMat.uniforms.uAccent.value.set(tCol);
        gates[i].edgeMat.color.set(tCol);
        const rx = lerp(Math.sin(tm.ph * 0.6 + i * 1.4) * 0.55, 0.0, align);
        const ry = lerp(Math.cos(tm.ph * 0.5 + i * 1.1) * 0.55, 0.0, align);
        gates[i].holder.rotation.set(rx, ry, tm.ph * (i % 2 === 0 ? 0.85 : -0.72) + gates[i].baseRot);
        gates[i].holder.scale.setScalar(1.0 + tm.kick * 0.06);
      }
      proton.scale.setScalar(id === 'S44' ? 1.35 + tm.u * 0.85 : 1.0 + tm.kick * 0.25);
      crossH.outerMat.uniforms.uColor.value.set(tint);
      crossV.outerMat.uniforms.uColor.value.set(tint);
      crossH.outerMat.uniforms.uOpacity.value = 1.0;
      crossH.coreMat.uniforms.uOpacity.value = 1.0;
      crossV.outerMat.uniforms.uOpacity.value = 1.0;
      crossV.coreMat.uniforms.uOpacity.value = 1.0;
      crossZ.outerMat.uniforms.uOpacity.value = id === 'S44' ? 1.0 : 0.6;
      crossZ.coreMat.uniforms.uOpacity.value = id === 'S44' ? 1.0 : 0.6;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam,
        postHint: {
          bg,
          exposure: 1.10,
          bloomStrength: 0.26,
          bloomThreshold: 1.16,
          anamorphicStrength: 0.72,
          chromaticAberration: id === 'S44' ? 0.0009 : 0.0018,
          vignette: 0.42,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 11: dawn_brush (S45/S45b · O-2 Balmer silk ribbons & O-3 dense crystal)
// ---------------------------------------------------------------------------
function buildDawnBrush({ THREE, group, track }) {
  const rng = createRng(45011);

  // Three colossal 3D Balmer silk brush-stroke ribbons sweeping across black space
  const ribbonSpecs = [
    { hex: '#FF0838', yOff: 1.25, zOff: -1.2, phase: 0.0, width: 1.15 },
    { hex: '#00F6FF', yOff: 0.0, zOff: 0.0, phase: 2.1, width: 1.35 },
    { hex: '#FFC400', yOff: -1.35, zOff: -0.6, phase: 4.2, width: 1.10 },
  ];
  const ribbons = ribbonSpecs.map((spec) => {
    const segs = 96;
    const pos = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const x = lerp(-12.5, 12.5, s);
      const y = spec.yOff + Math.sin(s * Math.PI * 2.2 + spec.phase) * 2.25;
      const z = spec.zOff + Math.cos(s * Math.PI * 1.8 + spec.phase) * 2.4;
      const hw = spec.width * 0.5 * Math.sin(Math.pow(s, 0.7) * Math.PI);
      pos[i * 6 + 0] = x; pos[i * 6 + 1] = y - hw; pos[i * 6 + 2] = z - hw * 0.25;
      pos[i * 6 + 3] = x; pos[i * 6 + 4] = y + hw; pos[i * 6 + 5] = z + hw * 0.25;
      uvs[i * 4 + 0] = s; uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = s; uvs[i * 4 + 3] = 1;
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uPaint: { value: 0 }, uCoil: { value: 0 }, uColor: { value: new THREE.Color(spec.hex) }, uPhase: { value: 0 } },
        vertexShader: /* glsl */ `
          uniform float uCoil; uniform float uPhase; varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            // O-3: ribbons tighten & coil inward around the dense crystal sphere
            if (uCoil > 0.001) {
              float ang = vUv.x * 9.5 + uPhase * 1.4;
              float r = mix(length(p.yz), 2.15 + (vUv.y - 0.5) * 0.35, uCoil);
              p = mix(p, vec3(cos(ang) * r, sin(ang * 0.8) * r * 0.85, sin(ang) * r), uCoil);
            }
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uPaint; uniform vec3 uColor; varying vec2 vUv;
          void main() {
            float drawn = 1.0 - smoothstep(uPaint - 0.12, uPaint + 0.03, vUv.x);
            float td = (vUv.x - uPaint) * 18.0;
            float tip = exp(-(td * td));
            float fiber = 0.55 + 0.45 * sin(vUv.y * 28.0);
            float edge = sin(vUv.y * 3.14159265);
            vec3 col = mix(uColor, vec3(1.0, 0.98, 0.92), edge * 0.38 + tip * 0.72) * (drawn * edge * fiber * 2.4 + tip * 4.2);
            gl_FragColor = vec4(col, clamp(drawn * edge + tip, 0.0, 1.0));
          }
        `,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    return { mesh, mat };
  });

  // Super-dense faceted crystal sphere forged during S45b O-3
  const crystalGeo = track(new THREE.IcosahedronGeometry(1.9, 2));
  const crystalMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uDense: { value: 0 }, uPhase: { value: 0 }, uKick: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz;
          vec4 mv = viewMatrix * wp; vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * normal; vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uDense; uniform float uPhase; uniform float uKick;
        varying vec3 vN; varying vec3 vV; varying vec3 vWp;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          float ndv = abs(dot(N, V));
          float fres = pow(max(1.0 - ndv, 0.0), 2.4);
          vec3 irid = mpThinFilm(ndv, 1.9 + sin(uPhase * 0.4) * 0.4);
          float vein = smoothstep(0.88, 0.99, sin(vWp.x * 7.5 + uPhase) * cos(vWp.y * 7.5 - uPhase));
          float facet = 0.72 + 0.28 * sin(dot(N, vec3(7.1, 4.3, 5.9)));
          vec3 obsidian = vec3(0.015, 0.022, 0.042) * facet + env * 0.42;
          vec3 col = obsidian + mix(vec3(0.0, 0.94, 1.0), irid, 0.45) * fres * 2.8 + vec3(1.0, 0.80, 0.16) * vein * (2.6 + uKick) * uDense;
          gl_FragColor = vec4(col, 0.98);
        }
      `,
    })
  );
  const crystal = new THREE.Mesh(crystalGeo, crystalMat);
  group.add(crystal);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 113.41, 117.05);
      const isDense = tm.shotId === 'S45b' || tm.t >= 115.59;
      const paint = isDense ? 1.05 : lerp(0.0, 1.08, smoothstep(0.0, 0.92, tm.u));
      const coil = isDense ? smoothstep(0.0, 0.85, tm.u) : 0.0;

      for (const r of ribbons) {
        r.mat.uniforms.uPaint.value = paint;
        r.mat.uniforms.uCoil.value = coil;
        r.mat.uniforms.uPhase.value = tm.ph;
      }
      crystal.visible = isDense;
      crystal.scale.setScalar(isDense ? lerp(0.35, 1.18, ignitionSnap(tm.u)) * (1 - 0.18 * tm.u * tm.u) + tm.kick * 0.08 : 0.01);
      crystal.rotation.set(tm.ph * 0.72, tm.ph * 1.15, tm.ph * 0.3);
      crystalMat.uniforms.uDense.value = isDense ? tm.u : 0;
      crystalMat.uniforms.uPhase.value = tm.ph;
      crystalMat.uniforms.uKick.value = tm.kick;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: isDense
          ? {
              pos: [lerp(3.4, -2.2, tm.u), lerp(1.2, -0.5, tm.u), lerp(7.8, 5.2, tm.u)],
              target: [0, 0, 0],
              fov: lerp(48, 58, tm.u) + tm.kick * 2.5,
              roll: lerp(14, -18, tm.u),
            }
          : {
              pos: [lerp(-5.2, 4.4, tm.u), lerp(0.8, -0.6, tm.u), lerp(9.4, 8.2, tm.u)],
              target: [lerp(-3.0, 3.0, tm.u), 0, -0.5],
              fov: lerp(54, 62, tm.u),
              roll: lerp(-10, 8, tm.u),
            },
        postHint: {
          bg: '#020408',
          exposure: 1.06,
          bloomStrength: 0.28,
          bloomThreshold: 1.16,
          anamorphicStrength: 0.56,
          chromaticAberration: 0.0009,
          vignette: 0.42,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 12: dyson_tpu_sea (S46 · O-4 Glass Wall Shatter + O-5 3,200 TPU Sea!)
// ---------------------------------------------------------------------------
function buildDysonTpuSea({ THREE, group, track }) {
  const rng = createRng(46012);
  const dummy = new THREE.Object3D();

  // 3,200 glowing TPU compute pods arrayed across a giant planetary Dyson ring deck!
  const PODS = 3200;
  const podGeo = track(new THREE.BoxGeometry(0.46, 0.26, 0.68));
  const podMeta = new Float32Array(PODS * 4);
  const podMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uWave: { value: 0 }, uPhase: { value: 0 }, uKick: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aPod; varying vec4 vPod; varying vec3 vLocal; varying vec3 vN; varying vec3 vV;
        void main() {
          vPod = aPod; vLocal = position;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp; vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uWave; uniform float uPhase; uniform float uKick;
        varying vec4 vPod; varying vec3 vLocal; varying vec3 vN; varying vec3 vV;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          float lit = smoothstep(vPod.x - 0.14, vPod.x + 0.04, uWave);
          float pulse = 0.72 + 0.28 * sin(uPhase * 3.0 + vPod.y * 12.0 + vPod.z * 6.28);
          float vents = 0.65 + 0.35 * step(0.42, fract(vLocal.z * 14.0));
          float seam = 1.0 - smoothstep(0.20, 0.23, abs(vLocal.x));
          float slit = (1.0 - smoothstep(0.02, 0.08, abs(vLocal.y - 0.02))) * step(0.18, abs(vLocal.z));
          float topPad = step(0.11, vLocal.y) * (1.0 - smoothstep(0.12, 0.24, abs(vLocal.x)));
          vec3 body = vec3(0.010, 0.014, 0.024) * vents * (0.72 + 0.28 * seam) + env * 0.18;
          vec3 glowCol = mix(vec3(0.0, 0.90, 1.0), vec3(1.0, 0.74, 0.14), vPod.w);
          vec3 col = body + glowCol * (lit * pulse * (slit * 3.2 * vents + topPad * 1.45) + uKick * 0.25 * slit * lit);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const pods = new THREE.InstancedMesh(podGeo, podMat, PODS);
  const RING_R = 64.0;
  for (let i = 0; i < PODS; i++) {
    const colIdx = i % 80;
    const rowIdx = Math.floor(i / 80); // 40 rows deep toward horizon
    const zN = rowIdx / 39;
    const theta = ((colIdx - 39.5) / 40.0) * 0.68; // wide panoramic arc
    const x = Math.sin(theta) * RING_R;
    const y = -3.4 - (1 - Math.cos(theta)) * RING_R * 0.55 - Math.pow(zN, 1.8) * 10.5;
    const z = -2.0 - zN * 68.0;
    dummy.position.set(x, y, z);
    dummy.rotation.set(zN * 0.12, -theta * 0.5, -theta * 0.55);
    dummy.scale.set(0.85 + rng() * 0.45, 0.7 + rng() * 1.1, 0.8 + rng() * 0.55);
    dummy.updateMatrix();
    pods.setMatrixAt(i, dummy.matrix);
    podMeta[i * 4 + 0] = zN;
    podMeta[i * 4 + 1] = Math.abs(theta);
    podMeta[i * 4 + 2] = rng();
    podMeta[i * 4 + 3] = rng() > 0.72 ? 1.0 : 0.0;
  }
  podGeo.setAttribute('aPod', new THREE.InstancedBufferAttribute(podMeta, 4));
  pods.instanceMatrix.needsUpdate = true;
  group.add(pods);

  // Two monumental overhead Dyson halo truss arches framing civilization scale
  for (let i = 0; i < 2; i++) {
    const aGeo = track(new THREE.TorusGeometry(42 + i * 16, 0.18, 6, 96, Math.PI));
    const aMat = track(new THREE.MeshBasicMaterial({ color: i === 0 ? 0x00f6ff : 0xffc400, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false }));
    const am = new THREE.Mesh(aGeo, aMat);
    am.position.set(0, -12, -46 - i * 14);
    am.rotation.z = 0.06 * (i === 0 ? 1 : -1);
    group.add(am);
  }

  // Opening 0.6s glass curtain wall shatter ("Breaking through the old pretense"!)
  const SHARDS = 128;
  const gShardGeo = track(new THREE.BoxGeometry(1.15, 1.05, 0.07));
  const gShardMeta = [];
  const gShardMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uAlpha: { value: 1.0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() { vLocal = position; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vec4 mv = viewMatrix * wp; vV = -mv.xyz; vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal; vN = nRaw / max(length(nRaw), 1e-5); gl_Position = projectionMatrix * mv; }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uAlpha; varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() {
          vec3 V = vV / max(length(vV), 1e-5);
          float ndv = abs(dot(normalize(vN), V));
          float fres = pow(max(1.0 - ndv, 0.0), 1.8);
          vec2 e = abs(vLocal.xy) / vec2(0.575, 0.525);
          float bevel = smoothstep(0.86, 0.99, max(e.x, e.y));
          vec3 irid = mpThinFilm(ndv, 1.8);
          vec3 col = mix(vec3(0.45, 0.90, 1.0), irid, 0.45) * (0.42 + fres * 2.5 + bevel * 1.8) * uAlpha;
          gl_FragColor = vec4(col, (0.28 + fres * 0.62 + bevel * 0.35) * uAlpha);
        }
      `,
    })
  );
  const gShards = new THREE.InstancedMesh(gShardGeo, gShardMat, SHARDS);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 16; c++) {
      const bx = (c - 7.5) * 1.2;
      const by = (r - 3.5) * 1.1;
      gShardMeta.push({
        bx, by,
        vx: bx * (1.2 + rng() * 0.8),
        vy: by * (1.1 + rng() * 0.8),
        vz: 4.5 + rng() * 10.0,
        rx: (rng() - 0.5) * 6.5,
        ry: (rng() - 0.5) * 6.5,
      });
    }
  }
  group.add(gShards);

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 117.05, 120.69);
      const breakT = clamp(tm.localTime / 1.15, 0, 1);
      gShards.visible = breakT < 0.98;
      if (gShards.visible) {
        gShardMat.uniforms.uAlpha.value = 1.0 - smoothstep(0.45, 0.98, breakT);
        for (let i = 0; i < SHARDS; i++) {
          const s = gShardMeta[i];
          const k = Math.pow(breakT, 0.9);
          dummy.position.set(s.bx + s.vx * k, s.by + s.vy * k, 1.5 + s.vz * k);
          dummy.rotation.set(s.rx * k, s.ry * k, 0);
          dummy.scale.setScalar(Math.max(1.0 - k * 0.3, 0.1));
          dummy.updateMatrix();
          gShards.setMatrixAt(i, dummy.matrix);
        }
        gShards.instanceMatrix.needsUpdate = true;
      }

      const wave = lerp(-0.15, 1.25, smoothstep(0.08, 0.86, tm.u));
      podMat.uniforms.uWave.value = wave;
      podMat.uniforms.uPhase.value = tm.ph;
      podMat.uniforms.uKick.value = tm.kick;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(tm.u * 0.8) * 2.5, lerp(0.8, 12.8, smoothstep(0.15, 1.0, tm.u)), lerp(9.5, 4.5, tm.u)],
          target: [0, lerp(-1.5, -5.8, tm.u), -42.0],
          fov: lerp(48, 72, smoothstep(0.18, 1.0, tm.u)) + tm.kick * 2.2,
          roll: lerp(-4.0, 0.0, tm.u),
        },
        postHint: {
          bg: '#02040A',
          exposure: 1.08,
          bloomStrength: 0.25,
          bloomThreshold: 1.2,
          anamorphicStrength: 0.48,
          chromaticAberration: 0.0008,
          vignette: 0.4,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 13: bloom_flower (S48/S49 · FC-1 monument drop & FC-2 Crystal Lotus!)
// THE 4K HDR10 CROWN JEWEL — 3 tiers × 12 sculpted crystal petals + dark calyx
// ---------------------------------------------------------------------------
function buildBloomFlower({ THREE, group, track }) {
  const rng = createRng(48013);
  const dummy = new THREE.Object3D();

  // A) FC-1: 32 heavy chamfered dark-obsidian Monument Ring blocks shattering downward
  const RING_BLOCKS = 32;
  const monGeo = track(new THREE.BoxGeometry(1.08, 0.72, 0.68));
  const monMeta = [];
  const monMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: { uDrop: { value: 0 }, uKick: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() {
          vLocal = position;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec4 mv = viewMatrix * wp; vV = -mv.xyz;
          vec3 nRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
          vN = nRaw / max(length(nRaw), 1e-5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        uniform float uDrop; uniform float uKick;
        varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
        void main() {
          vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
          vec3 env = mpStudioEnv(reflect(-V, N));
          vec2 uv = vLocal.xy * 0.9 + 0.5;
          vec2 seam = mpPanelSeam(uv, vec2(2.0, 2.0), 0.048);
          float brush = mpBrushed(uv, 90.0, 12.0);
          float wear = mpNoise2(uv * 6.0);
          float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.4);
          vec3 n = abs(vLocal) / vec3(0.54, 0.36, 0.34);
          float edge = smoothstep(0.84, 0.98, max(max(n.x, n.y), n.z));
          vec3 obsidian = vec3(0.010, 0.008, 0.014) * (0.72 + 0.52 * brush) * (1.0 - seam.x * 0.52) + env * 0.24;
          vec3 crack = mix(vec3(1.0, 0.04, 0.18), vec3(1.0, 0.74, 0.10), uDrop);
          vec3 col = obsidian + crack * (edge * (1.8 + 0.3 * wear + uKick * 0.6) + seam.x * 0.58 + fres * 0.95);
          col += vec3(0.55, 0.50, 0.58) * seam.y * 0.38;
          gl_FragColor = vec4(col, 1.0 - smoothstep(0.68, 1.0, uDrop));
        }
      `,
    })
  );
  const monRing = new THREE.InstancedMesh(monGeo, monMat, RING_BLOCKS);
  for (let i = 0; i < RING_BLOCKS; i++) {
    const a = (i / RING_BLOCKS) * Math.PI * 2;
    monMeta.push({
      ang: a, r0: 5.5,
      fallSpd: 7.2 + rng() * 5.4,
      radOut: 1.8 + rng() * 4.2,
      spinX: (rng() - 0.5) * 4.5,
      spinY: (rng() - 0.5) * 4.5,
    });
  }
  group.add(monRing);

  // B) FC-2: Balmer Fractal Crystal Supernova Lotus (3 tiers × 12 sculpted 3D petals!)
  const lotusGroup = new THREE.Group();
  const petalSpecs = [
    { tier: 0, count: 12, baseR: 1.66, len: 2.55, width: 1.02, arch: 0.42, thick: 0.080, phaseOff: 0.0, closedPitch: 0.92, openPitch: 0.30 },
    { tier: 1, count: 12, baseR: 1.88, len: 3.95, width: 1.48, arch: 0.62, thick: 0.095, phaseOff: Math.PI / 12, closedPitch: 0.72, openPitch: 0.14 },
    { tier: 2, count: 12, baseR: 2.08, len: 5.45, width: 1.98, arch: 0.85, thick: 0.115, phaseOff: 0.0, closedPitch: 0.52, openPitch: 0.02 },
  ];

  const makePetalMat = (tierIdx) =>
    track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uBloom: { value: 0 },
          uPhase: { value: 0 },
          uKick: { value: 0 },
          uTier: { value: tierIdx },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vWp;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWp = wp.xyz;
            vec4 mv = viewMatrix * wp;
            vV = -mv.xyz;
            vec3 nRaw = mat3(modelMatrix) * normal;
            vN = nRaw / max(length(nRaw), 1e-5);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          ${MICRO_PBR_GLSL}
          uniform float uBloom; uniform float uPhase; uniform float uKick; uniform float uTier;
          varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vWp;
          void main() {
            vec3 N = normalize(vN);
            vec3 V = vV / max(length(vV), 1e-5);
            // Precision-cut gemstone internal facets (analytic facet normal perturbation!)
            float s = abs(vUv.x - 0.5) * 2.0; // 0 midrib -> 1 razor edge
            float facetStep = floor(s * 3.0) / 3.0 + floor(vUv.y * 5.0) * 0.15;
            float facetSlopeX = (fract(s * 3.0) - 0.5) * 0.42 * sign(vUv.x - 0.5 + 1e-4);
            float facetSlopeY = (fract(vUv.y * 5.0) - 0.5) * 0.28;
            vec3 fN = normalize(N + vec3(facetSlopeX, facetSlopeY, 0.0));
            vec3 env = mpStudioEnv(reflect(-V, fN));

            float ndv = abs(dot(fN, V));
            float fres = pow(max(1.0 - ndv, 0.0), 2.3);
            vec3 H = normalize(normalize(vec3(0.32, 0.68, 0.66)) + V);
            float spec = pow(max(dot(fN, H), 0.0), 46.0);
            float brushMicro = mpBrushed(vec2(s * 8.0, vUv.y * 12.0), 80.0, 6.0);

            // Analytic radial crystal rib veins + fine cut-facet seam lines!
            float midrib = exp(-s * s * 74.0);
            float edgeRim = smoothstep(0.76, 0.99, s);
            float tipGlow = smoothstep(0.52, 0.99, vUv.y);
            float facetLine = (1.0 - smoothstep(0.0, 0.045, min(fract(s * 3.0), 1.0 - fract(s * 3.0)))) * 0.45 * (1.0 - edgeRim);
            float veins = pow(max(0.5 + 0.5 * cos(s * 28.0 - vUv.y * 5.5), 0.0), 12.0) * (1.0 - edgeRim) * smoothstep(0.08, 0.85, vUv.y);
            vec3 irid = mpThinFilm(ndv, 1.55 + facetStep * 0.9 + uTier * 0.35);

            // Balmer spectral harmony blended with dichroic optical coating
            vec3 cyan = vec3(0.0, 0.95, 1.0);
            vec3 crimson = vec3(1.0, 0.04, 0.22);
            vec3 gold = vec3(1.0, 0.78, 0.12);
            vec3 spectral = uTier < 0.5
              ? mix(gold, cyan, vUv.y)
              : (uTier < 1.5 ? mix(cyan, crimson, smoothstep(0.18, 0.88, vUv.y)) : mix(crimson, gold, smoothstep(0.25, 0.96, vUv.y)));
            spectral = mix(spectral, irid, 0.28);
            spectral = mix(spectral, vec3(1.0, 0.98, 0.92), tipGlow * 0.42);

            // Deep sapphire crystal interior + studio IBL glint on every cut facet
            vec3 glassBody = vec3(0.006, 0.012, 0.032) * (0.65 + 0.35 * (1.0 - vUv.y)) + env * (0.14 + 0.28 * brushMicro) * uBloom;
            float ignite = 0.28 + uBloom * 0.92;
            vec3 edgeLaser = spectral * (edgeRim * 3.4 + midrib * 2.3 + veins * 0.95 + facetLine * 1.15 + fres * 2.15) * ignite;
            vec3 tipSpark = mix(spectral, vec3(1.0, 0.99, 0.94), 0.55) * tipGlow * edgeRim * (1.6 + uKick * 1.1) * uBloom;
            vec3 specHit = vec3(0.96, 0.98, 1.0) * spec * (1.2 + uBloom * 2.6);

            vec3 col = glassBody + edgeLaser + tipSpark + specHit;
            // Subtle dark-base fade keeps inner calyx dead pitch-black (0.04 nits) & shifted subtitle lines super legible!
            float baseClean = smoothstep(0.0, 0.28, vUv.y);
            col *= (0.18 + 0.82 * baseClean);
            gl_FragColor = vec4(col, 0.96);
          }
        `,
      })
    );

  const tierGroups = [];
  for (const spec of petalSpecs) {
    const pGeo = buildCrystalPetalGeometry(THREE, track, spec.len, spec.width, spec.arch, spec.thick);
    const pMat = makePetalMat(spec.tier);
    const pivots = [];
    for (let i = 0; i < spec.count; i++) {
      const ang = (i / spec.count) * Math.PI * 2 + spec.phaseOff;
      const spoke = new THREE.Group();
      spoke.rotation.z = ang;
      const hinge = new THREE.Group();
      hinge.position.set(0, spec.baseR, -0.3 - spec.tier * 0.35);
      // Orient local +Z outward along +Y first, then pitch hinge around X to blossom outward
      const mesh = new THREE.Mesh(pGeo, pMat);
      mesh.rotation.x = -Math.PI * 0.5;
      hinge.add(mesh);
      spoke.add(hinge);
      lotusGroup.add(spoke);
      pivots.push(hinge);
    }
    tierGroups.push({ spec, pMat, pivots });
  }

  // 36 delicate golden stamen filaments dancing gracefully between inner & middle petal tiers (strictly outside calyx)
  const stamenSpecs = [];
  const tipPosArr = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r0 = 1.92 + (i % 3) * 0.18;
    const r1 = 3.15 + (i % 3) * 0.58;
    const z1 = 0.85 + (i % 2) * 0.42;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * r0, Math.sin(a) * r0, -0.25),
      new THREE.Vector3(Math.cos(a) * lerp(r0, r1, 0.55), Math.sin(a) * lerp(r0, r1, 0.55), z1 * 0.42),
      new THREE.Vector3(Math.cos(a) * r1, Math.sin(a) * r1, z1),
    ]);
    stamenSpecs.push({ geo: new THREE.TubeGeometry(curve, 12, 0.014, 5, false) });
    tipPosArr.push(Math.cos(a) * r1, Math.sin(a) * r1, z1);
  }
  const stamenGeo = track(mergeGeometries(THREE, stamenSpecs));
  for (const s of stamenSpecs) s.geo.dispose();
  const stamenMat = track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.0, 0.45), transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  lotusGroup.add(new THREE.Mesh(stamenGeo, stamenMat));

  // Stamen tip pearls
  const tipGeo = track(new THREE.BufferGeometry());
  tipGeo.setAttribute('position', new THREE.Float32BufferAttribute(tipPosArr, 3));
  const tipCol = new Float32Array(36 * 3);
  const tipSize = new Float32Array(36);
  const tipAlpha = new Float32Array(36);
  for (let i = 0; i < 36; i++) {
    const cyan = i % 3 === 0;
    tipCol[i * 3 + 0] = cyan ? 0.25 : 1.0;
    tipCol[i * 3 + 1] = cyan ? 0.96 : 0.84;
    tipCol[i * 3 + 2] = cyan ? 1.0 : 0.22;
    tipSize[i] = 1.0 + (i % 2) * 0.45;
    tipAlpha[i] = 1.0;
  }
  tipGeo.setAttribute('aColor', new THREE.BufferAttribute(tipCol, 3));
  tipGeo.setAttribute('aSize', new THREE.BufferAttribute(tipSize, 1));
  tipGeo.setAttribute('aAlpha', new THREE.BufferAttribute(tipAlpha, 1));
  const tipMat = createOpticalPointMat(THREE, track, 6.4);
  tipMat.uniforms.uGain.value = 3.8;
  lotusGroup.add(new THREE.Points(tipGeo, tipMat));
  group.add(lotusGroup);

  // Subtle deep-dark calyx aperture disc guaranteeing pure 0.04 nits black backing behind P(bloom)!
  const calyxGeo = track(new THREE.CircleGeometry(1.74, 64));
  const calyxMat = track(new THREE.MeshBasicMaterial({ color: 0x010206, depthWrite: true }));
  const calyx = new THREE.Mesh(calyxGeo, calyxMat);
  calyx.position.z = -0.05;
  lotusGroup.add(calyx);

  // Thin crisp brushed dark-titanium calyx collar bezel + 12 recessed micro hex bolts!
  const cRimGeo = track(new THREE.TorusGeometry(1.74, 0.038, 10, 96));
  const cRimMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.4, 3.0), transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }));
  const cRim = new THREE.Mesh(cRimGeo, cRimMat);
  cRim.position.z = -0.02;
  lotusGroup.add(cRim);

  const collarGeo = track(new THREE.RingGeometry(1.68, 1.84, 72));
  const collarMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: true,
      uniforms: {},
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${MICRO_PBR_GLSL}
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float ang = atan(vP.y, abs(vP.x) + abs(vP.y) < 1e-5 ? 1e-5 : vP.x);
          float lathe = 0.62 + 0.38 * sin(r * 190.0);
          float tick = step(0.86, cos(ang * 48.0)) * smoothstep(1.71, 1.79, r);
          vec3 col = vec3(0.018, 0.024, 0.036) * lathe + vec3(0.22, 0.86, 1.0) * tick * 0.48;
          gl_FragColor = vec4(col, 0.96);
        }
      `,
    })
  );
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.position.z = -0.03;
  lotusGroup.add(collar);

  const boltGeo = track(new THREE.CylinderGeometry(0.034, 0.034, 0.05, 6));
  boltGeo.rotateX(Math.PI * 0.5);
  const boltMat = track(new THREE.MeshBasicMaterial({ color: 0x3b495c }));
  const bolts = new THREE.InstancedMesh(boltGeo, boltMat, 12);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    dummy.position.set(Math.cos(a) * 1.76, Math.sin(a) * 1.76, -0.01);
    dummy.rotation.set(0, 0, a);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    bolts.setMatrixAt(i, dummy.matrix);
  }
  bolts.instanceMatrix.needsUpdate = true;
  lotusGroup.add(bolts);

  // Dual razor-sharp expanding Balmer shockwave rings + 240 orbiting diamond dewdrop motes (strictly r >= 2.6m!)
  const srGeo = track(new THREE.RingGeometry(0.92, 1.08, 128));
  const makeSr = (hex) =>
    track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uLife: { value: 0 }, uColor: { value: new THREE.Color(hex) } },
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uLife; uniform vec3 uColor; varying vec2 vP;
          void main() {
            float r = length(vP);
            float rw = (r - 1.0) * 64.0;
            float w = exp(-(rw * rw));
            float a = w * smoothstep(0.0, 0.08, uLife) * pow(max(1.0 - uLife, 0.0), 1.85);
            gl_FragColor = vec4(uColor * a * 2.4, a * 0.72);
          }
        `,
      })
    );
  const shock1 = new THREE.Mesh(srGeo, makeSr('#00F6FF'));
  const shock2 = new THREE.Mesh(srGeo, makeSr('#FFC400'));
  shock1.position.z = -0.8;
  shock2.position.z = -1.2;
  group.add(shock1);
  group.add(shock2);

  const DEW = 240;
  const dwPos = new Float32Array(DEW * 3);
  const dwCol = new Float32Array(DEW * 3);
  const dwSize = new Float32Array(DEW);
  const dwAlpha = new Float32Array(DEW);
  const dwMeta = [];
  for (let i = 0; i < DEW; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 2.6 + rng() * 6.8;
    const z = (rng() - 0.5) * 4.2;
    dwMeta.push({ a, rad, z, spd: (rng() > 0.5 ? 1 : -1) * (0.14 + rng() * 0.36) });
    const cPick = i % 3;
    dwCol[i * 3 + 0] = cPick === 0 ? 0.1 : 1.0;
    dwCol[i * 3 + 1] = cPick === 1 ? 0.12 : 0.88;
    dwCol[i * 3 + 2] = cPick === 2 ? 0.18 : 1.0;
    dwSize[i] = 0.45 + rng() * 1.1;
    dwAlpha[i] = 0.85;
  }
  const dwGeo = track(new THREE.BufferGeometry());
  const dwPosAttr = new THREE.BufferAttribute(dwPos, 3);
  dwGeo.setAttribute('position', dwPosAttr);
  dwGeo.setAttribute('aColor', new THREE.BufferAttribute(dwCol, 3));
  dwGeo.setAttribute('aSize', new THREE.BufferAttribute(dwSize, 1));
  dwGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dwAlpha, 1));
  const dwMat = createOpticalPointMat(THREE, track, 4.8);
  dwMat.uniforms.uGain.value = 3.0;
  group.add(new THREE.Points(dwGeo, dwMat));

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 124.43, 127.98);
      const isBloomPhase = tm.shotId === 'S49' || tm.t >= 126.48;

      // Drop progress across FC-1 (S48)
      const dropU = isBloomPhase ? 1.0 : smoothstep(0.05, 0.98, tm.u);
      monRing.visible = dropU < 0.99;
      if (monRing.visible) {
        monMat.uniforms.uDrop.value = dropU;
        monMat.uniforms.uKick.value = tm.kick;
        for (let i = 0; i < RING_BLOCKS; i++) {
          const m = monMeta[i];
          const k = dropU * dropU;
          const r = m.r0 + k * m.radOut;
          dummy.position.set(Math.cos(m.ang) * r, Math.sin(m.ang) * r - k * m.fallSpd, -0.5 - k * 2.4);
          dummy.rotation.set(m.spinX * k, m.spinY * k, m.ang);
          dummy.scale.setScalar(1.0);
          dummy.updateMatrix();
          monRing.setMatrixAt(i, dummy.matrix);
        }
        monRing.instanceMatrix.needsUpdate = true;
      }

      // Lotus unfurling: gently stirring in FC-1, exploding open across FC-2 with elastic overshoot!
      const rawBloom = isBloomPhase ? clamp((tm.t >= 126.48 ? (tm.t - 126.48) / 1.15 : tm.u), 0, 1) : lerp(0.0, 0.22, tm.u);
      const elasticBloom = isBloomPhase
        ? rawBloom < 0.72
          ? ignitionSnap(rawBloom / 0.72) * 1.08
          : 1.08 - 0.08 * smoothstep(0.72, 1.0, rawBloom)
        : rawBloom;

      lotusGroup.rotation.z = tm.ph * (isBloomPhase ? 0.14 : 0.08);
      for (const tg of tierGroups) {
        tg.pMat.uniforms.uBloom.value = clamp(elasticBloom, 0, 1.15);
        tg.pMat.uniforms.uPhase.value = tm.ph;
        tg.pMat.uniforms.uKick.value = tm.kick;
        const pitch = lerp(tg.spec.closedPitch, tg.spec.openPitch, elasticBloom) + tm.kick * 0.06;
        for (let i = 0; i < tg.pivots.length; i++) {
          // Subtle alternating petal wave ripple for living botanical elegance
          const flutter = Math.sin(tm.ph * 1.1 + i * 0.52 + tg.spec.tier) * 0.04;
          tg.pivots[i].rotation.x = pitch + flutter;
        }
      }

      stamenMat.opacity = smoothstep(0.18, 0.85, elasticBloom) * 0.92;
      tipMat.uniforms.uOpacity.value = smoothstep(0.14, 0.75, elasticBloom);
      cRimMat.opacity = 0.25 + clamp(elasticBloom, 0, 1) * 0.65 + tm.kick * 0.2;

      const s1Life = (tm.ph * 0.45) % 1.0;
      const s2Life = (tm.ph * 0.45 + 0.5) % 1.0;
      shock1.material.uniforms.uLife.value = s1Life;
      shock2.material.uniforms.uLife.value = s2Life;
      shock1.scale.setScalar(2.4 + Math.pow(s1Life, 0.72) * 10.5);
      shock2.scale.setScalar(2.2 + Math.pow(s2Life, 0.72) * 9.5);

      for (let i = 0; i < DEW; i++) {
        const d = dwMeta[i];
        const a = d.a + tm.ph * d.spd;
        const rad = d.rad * (0.75 + 0.35 * clamp(elasticBloom, 0, 1));
        dwPos[i * 3 + 0] = Math.cos(a) * rad;
        dwPos[i * 3 + 1] = Math.sin(a) * rad;
        dwPos[i * 3 + 2] = d.z;
      }
      dwPosAttr.needsUpdate = true;
      dwMat.uniforms.uOpacity.value = 0.35 + clamp(elasticBloom, 0, 1) * 0.65;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: isBloomPhase
          ? {
              pos: [Math.sin(tm.u * 0.9) * 0.65, lerp(-0.55, 0.12, tm.u), lerp(14.2, 13.0, tm.u)],
              target: [0, 0, 0],
              fov: lerp(58, 54, tm.u) + tm.kick * 2.0,
              roll: lerp(-3.0, 1.5, tm.u),
            }
          : {
              pos: [Math.sin(tm.u * 0.8) * 1.1, lerp(0.85, -0.55, tm.u), lerp(15.0, 13.8, tm.u)],
              target: [0, 0, 0],
              fov: lerp(62, 58, tm.u) + tm.kick * 2.4,
              roll: lerp(4.0, -3.0, tm.u),
            },
        postHint: {
          bg: '#02040A',
          exposure: 1.06 + (isBloomPhase ? 0.08 : 0.0),
          bloomStrength: 0.25,
          bloomThreshold: 1.24,
          anamorphicStrength: 0.56 + tm.kick * 0.22,
          chromaticAberration: 0.0009,
          vignette: 0.42,
          letterboxAspect: 16 / 9,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 14: fractal_cascade (S50/S51 · FC-3/FC-4 "recursive light cascade")
// ---------------------------------------------------------------------------
function buildFractalCascade({ THREE, group, track }) {
  const rng = createRng(50014);

  // 12 towering symmetrical recursive crystal archways looping infinitely in Z
  const ARCHES = 12;
  const ARCH_SPAN = 5.2;
  const archGeo = track(new THREE.TorusGeometry(4.8, 0.16, 8, 6, Math.PI));
  const archMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPhase: { value: 0 }, uKick: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vWp; varying vec2 vUv;
        void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
      `,
      fragmentShader: /* glsl */ `
        uniform float uPhase; uniform float uKick; varying vec3 vWp; varying vec2 vUv;
        void main() {
          float fade = smoothstep(-58.0, -8.0, vWp.z) * (1.0 - smoothstep(2.0, 14.0, vWp.z));
          float facetRib = 0.68 + 0.32 * step(0.35, fract(vUv.x * 18.0));
          float pulse = 0.5 + 0.5 * sin(vUv.x * 12.0 - uPhase * 2.4 + vWp.z * 0.2);
          vec3 col = mix(vec3(0.0, 0.94, 1.0), vec3(1.0, 0.78, 0.14), pulse) * facetRib;
          gl_FragColor = vec4(col * (1.4 + uKick * 0.8) * fade, fade * 0.88);
        }
      `,
    })
  );
  const arches = [];
  for (let i = 0; i < ARCHES; i++) {
    const am = new THREE.Mesh(archGeo, archMat);
    am.position.y = -2.2;
    group.add(am);
    arches.push(am);
  }

  // 20 vertical Balmer light-waterfall curtains flanking the corridor
  const CURTAINS = 20;
  const curGeo = track(new THREE.PlaneGeometry(2.6, 12.0, 1, 16));
  const curtains = [];
  for (let i = 0; i < CURTAINS; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const rank = Math.floor(i / 2);
    const mat = track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: {
          uPhase: { value: 0 },
          uColorA: { value: new THREE.Color(['#00F6FF', '#FF0838', '#FFC400', '#8A7BFF'][i % 4]) },
          uColorB: { value: new THREE.Color(['#4B63F0', '#FFC400', '#00F6FF', '#FF0838'][i % 4]) },
          uSeed: { value: i * 1.17 },
        },
        vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vWp; void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: /* glsl */ `
          ${MICRO_PBR_GLSL}
          uniform float uPhase; uniform vec3 uColorA; uniform vec3 uColorB; uniform float uSeed;
          varying vec2 vUv; varying vec3 vWp;
          void main() {
            float flow = vUv.y * 5.0 + uPhase * 3.8 + uSeed;
            float flute = 0.72 + 0.28 * cos(vUv.x * 58.0);
            float refractW = mpNoise2(vec2(vUv.x * 14.0, flow * 1.4));
            float strand = pow(max(0.5 + 0.5 * sin(vUv.x * 26.0 + refractW * 1.2), 0.0), 4.0) * flute;
            float streak = pow(max(0.5 + 0.5 * sin(flow * 2.4 + vUv.x * 18.0 + refractW * 1.5), 0.0), 5.0);
            float edge = sin(vUv.x * 3.14159265) * smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
            float distFade = smoothstep(-58.0, -10.0, vWp.z) * (1.0 - smoothstep(2.0, 12.0, vWp.z));
            vec3 col = mix(uColorA, uColorB, vUv.y) * (strand * 0.95 + streak * 2.4) * edge * distFade;
            gl_FragColor = vec4(col, clamp((strand * 0.42 + streak * 0.7) * edge * distFade, 0.0, 0.92));
          }
        `,
      })
    );
    const cm = new THREE.Mesh(curGeo, mat);
    cm.position.set(side * (4.6 + (rank % 2) * 1.15), 2.0, 0);
    cm.rotation.y = -side * Math.PI * 0.5;
    group.add(cm);
    curtains.push({ mesh: cm, mat, rank });
  }

  // Mirror water floor with analytic concentric ripple rings
  const floorGeo = track(new THREE.PlaneGeometry(24, 72));
  floorGeo.rotateX(-Math.PI * 0.5);
  const floorMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPhase: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vWp; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        uniform float uPhase; varying vec3 vWp;
        void main() {
          float ripple = pow(max(0.5 + 0.5 * sin(abs(vWp.x) * 3.2 - uPhase * 4.0), 0.0), 6.0);
          float lx = vWp.x * 0.25;
          float lane = exp(-(lx * lx));
          float fade = smoothstep(-58.0, -6.0, vWp.z) * (1.0 - smoothstep(0.0, 12.0, vWp.z));
          vec3 col = mix(vec3(0.0, 0.88, 1.0), vec3(1.0, 0.76, 0.14), 0.5 + 0.5 * sin(vWp.z * 0.15 + uPhase)) * ripple * lane * fade * 0.75;
          gl_FragColor = vec4(col, ripple * lane * fade * 0.7);
        }
      `,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -2.9, -22);
  group.add(floor);

  // 520 ascending luminous mist spray sparks along the waterfall corridor
  const SP = 520;
  const sPos = new Float32Array(SP * 3);
  const sCol = new Float32Array(SP * 3);
  const sSize = new Float32Array(SP);
  const sAlpha = new Float32Array(SP);
  const sMeta = [];
  for (let i = 0; i < SP; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (3.2 + rng() * 3.6);
    const y0 = rng() * 6.8 - 2.6;
    const z0 = -50.0 + rng() * 60.0;
    sMeta.push({ x, y0, z0, spd: 1.5 + rng() * 3.5 });
    const pick = i % 3;
    sCol[i * 3 + 0] = pick === 0 ? 0.1 : 1.0;
    sCol[i * 3 + 1] = pick === 1 ? 0.94 : 0.8;
    sCol[i * 3 + 2] = pick === 2 ? 0.2 : 1.0;
    sSize[i] = 0.42 + rng() * 1.05;
    sAlpha[i] = 0.72;
  }
  const sGeo = track(new THREE.BufferGeometry());
  const sPosAttr = new THREE.BufferAttribute(sPos, 3);
  sGeo.setAttribute('position', sPosAttr);
  sGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
  sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1));
  const sMat = createOpticalPointMat(THREE, track, 4.4);
  sMat.uniforms.uGain.value = 2.6;
  group.add(new THREE.Points(sGeo, sMat));

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 127.98, 131.60);
      const isFly = tm.shotId === 'S51' || tm.t >= 129.78;
      const scroll = (tm.ph * 8.5) % ARCH_SPAN;

      archMat.uniforms.uPhase.value = tm.ph;
      archMat.uniforms.uKick.value = tm.kick;
      floorMat.uniforms.uPhase.value = tm.ph;

      for (let i = 0; i < ARCHES; i++) {
        arches[i].position.z = 8.0 - i * ARCH_SPAN + scroll;
      }
      for (let i = 0; i < CURTAINS; i++) {
        const c = curtains[i];
        c.mesh.position.z = 8.0 - c.rank * ARCH_SPAN * 1.15 + ((tm.ph * 8.5) % (ARCH_SPAN * 1.15));
        c.mat.uniforms.uPhase.value = tm.ph;
      }
      for (let i = 0; i < SP; i++) {
        const m = sMeta[i];
        const z = ((m.z0 + tm.ph * 12.0 + 50.0) % 60.0) - 50.0;
        const y = ((m.y0 + tm.ph * m.spd + 2.6) % 7.0) - 2.6;
        sPos[i * 3 + 0] = m.x;
        sPos[i * 3 + 1] = y;
        sPos[i * 3 + 2] = z;
      }
      sPosAttr.needsUpdate = true;

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam: {
          pos: [Math.sin(tm.ph * 0.65) * (isFly ? 1.45 : 0.8), lerp(-0.8, 0.9, tm.u), isFly ? 6.2 : 8.5],
          target: [Math.sin(tm.ph * 0.5) * 0.9, 0.35, -34.0],
          fov: (isFly ? lerp(72, 80, tm.u) : lerp(52, 68, tm.u)) + tm.kick * 3.0,
          roll: Math.sin(tm.ph * 0.48) * (isFly ? 14 : 6),
        },
        postHint: {
          bg: '#02040A',
          exposure: 1.06,
          bloomStrength: 0.26,
          bloomThreshold: 1.2,
          anamorphicStrength: 0.52,
          chromaticAberration: 0.0009,
          radialBlur: isFly ? 0.16 : 0.06,
          vignette: 0.42,
          letterboxAspect: 16 / 9,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD 15: gemini_crown (S52–S55 · Twin Stars + Triple Dyson Rings + Lasers)
// ---------------------------------------------------------------------------
function buildGeminiCrown({ THREE, group, track }) {
  // Twin binary stars: Gemini Cyan & Hydrogen Gold orbiting in harmonious balance
  const starGeo = track(new THREE.SphereGeometry(1.15, 36, 24));
  const makeStar = (hexA, hexB) =>
    track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: true,
        uniforms: { uCore: { value: new THREE.Color(hexA) }, uRim: { value: new THREE.Color(hexB) }, uGain: { value: 3.6 } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
          void main() { vLocal = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5); gl_Position = projectionMatrix * mv; }
        `,
        fragmentShader: /* glsl */ `
          ${MICRO_PBR_GLSL}
          uniform vec3 uCore; uniform vec3 uRim; uniform float uGain; varying vec3 vN; varying vec3 vV; varying vec3 vLocal;
          void main() {
            vec3 V = vV / max(length(vV), 1e-5);
            float ndv = max(dot(normalize(vN), V), 0.0);
            // Smooth solar granulation micro-cells on the twin binary stars
            float gran = 0.78 + 0.22 * mpNoise2(vLocal.xy * 6.5 + vLocal.z * 4.2);
            vec3 col = mix(uRim, uCore, pow(max(ndv, 1e-5), 1.8)) * uGain * gran;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
  const starCyan = new THREE.Mesh(starGeo, makeStar('#F2FFFF', '#00F6FF'));
  const starGold = new THREE.Mesh(starGeo, makeStar('#FFF9EA', '#FFC400'));
  group.add(starCyan);
  group.add(starGold);

  // Curved glowing tidal plasma bridge connecting the twin stars
  const bridgeGeo = track(new THREE.TorusGeometry(2.15, 0.08, 10, 64, Math.PI));
  const bridgeMat = track(
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPhase: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uPhase; varying vec2 vUv;
        void main() {
          float flow = 0.65 + 0.35 * sin(vUv.x * 20.0 - uPhase * 4.0);
          vec3 col = mix(vec3(0.0, 0.96, 1.0), vec3(1.0, 0.78, 0.14), vUv.x) * 2.8 * flow;
          gl_FragColor = vec4(col, 0.86);
        }
      `,
    })
  );
  const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
  group.add(bridge);

  // Triple concentric Dyson spectral crown rings studded with prism beacons
  const crownRings = [];
  const ringSpecs = [
    { r: 4.3, hex: '#00F6FF', tiltX: 0.42, tiltY: 0.25 },
    { r: 6.1, hex: '#FFC400', tiltX: -0.35, tiltY: 0.58 },
    { r: 8.2, hex: '#8A7BFF', tiltX: 0.18, tiltY: -0.45 },
  ];
  for (let i = 0; i < ringSpecs.length; i++) {
    const sp = ringSpecs[i];
    const rHolder = new THREE.Group();
    const rGeo = track(new THREE.TorusGeometry(sp.r, 0.115, 10, 128));
    const rMat = track(
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: true,
        uniforms: { uColor: { value: new THREE.Color(sp.hex) } },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vec3 nRaw = normalMatrix * normal; vN = nRaw / max(length(nRaw), 1e-5); gl_Position = projectionMatrix * mv; }
        `,
        fragmentShader: /* glsl */ `
          ${MICRO_PBR_GLSL}
          uniform vec3 uColor; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            vec3 N = normalize(vN); vec3 V = vV / max(length(vV), 1e-5);
            vec3 env = mpStudioEnv(reflect(-V, N));
            vec2 seam = mpPanelSeam(vUv, vec2(24.0, 2.0), 0.045);
            float brush = mpBrushed(vUv, 100.0, 18.0);
            float vernier = step(0.84, cos(vUv.x * 628.318));
            float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.1);
            vec3 col = vec3(0.014, 0.018, 0.028) * (0.72 + 0.5 * brush) * (1.0 - seam.x * 0.48) + env * 0.28;
            col += uColor * (0.48 + fres * 2.8 + vernier * 0.95 + seam.y * 0.52);
            gl_FragColor = vec4(col, 0.96);
          }
        `,
      })
    );
    rHolder.add(new THREE.Mesh(rGeo, rMat));
    const tickPts = [];
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const r0 = sp.r + 0.18;
      const r1 = sp.r + (k % 4 === 0 ? 0.58 : 0.36);
      tickPts.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0);
    }
    const tGeo = track(new THREE.BufferGeometry());
    tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
    rHolder.add(new THREE.LineSegments(tGeo, track(new THREE.LineBasicMaterial({ color: sp.hex, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }))));
    group.add(rHolder);
    crownRings.push({ holder: rHolder, mat: rMat, spec: sp });
  }

  // 16 razor-sharp dual-layer Rec.2020 laser choir beams for S52–S55 & show-oh-oh vocal chops!
  const chopPalette = ['#FF0838', '#00F6FF', '#8A7BFF', '#FFC400'];
  const choirLasers = [];
  for (let i = 0; i < 16; i++) {
    const l = createDualLaser(THREE, track, 38.0, 0.024, chopPalette[i % 4], 4.4);
    const ang = (i / 16) * Math.PI * 2;
    l.holder.rotation.z = ang;
    l.holder.position.z = -1.6 - (i % 3) * 0.8;
    group.add(l.holder);
    choirLasers.push({ l, ang, colorIdx: i % 4 });
  }

  return {
    update(state, info) {
      const tm = extractTiming(state, info, 131.60, 149.80);
      const id = tm.shotId || (tm.t < 137.51 ? 'S52' : tm.t < 140.29 ? 'S53' : tm.t < 145.60 ? 'S54' : 'S55');
      const isChop = id === 'S54';
      const isHandoff = id === 'S55';

      // Orbiting twin stars smoothly converge on S55 tail before cleanroom alabaster handoff
      const orbSep = isHandoff ? lerp(2.15, 0.0, smoothstep(0.35, 0.95, tm.u)) : 2.15;
      const orbAng = tm.ph * (isChop ? 1.05 : 0.45);
      starCyan.position.set(Math.cos(orbAng) * orbSep, Math.sin(orbAng) * orbSep * 0.35, 0);
      starGold.position.set(-Math.cos(orbAng) * orbSep, -Math.sin(orbAng) * orbSep * 0.35, 0);
      const sScale = 1.0 + tm.kick * 0.14 + (id === 'S53' ? 0.18 : 0);
      starCyan.scale.setScalar(sScale);
      starGold.scale.setScalar(sScale);
      bridge.visible = orbSep > 0.2;
      bridge.rotation.z = orbAng;
      bridge.scale.setScalar(orbSep / 2.15);
      bridgeMat.uniforms.uPhase.value = tm.ph;

      for (let i = 0; i < crownRings.length; i++) {
        const r = crownRings[i];
        const align = isHandoff ? smoothstep(0.2, 0.95, tm.u) : 0.0;
        r.holder.rotation.set(
          lerp(r.spec.tiltX + Math.sin(tm.ph * 0.35 + i) * 0.16, Math.PI * 0.5, align),
          lerp(r.spec.tiltY, 0, align),
          tm.ph * (i % 2 === 0 ? 0.36 : -0.28)
        );
        r.holder.scale.setScalar((isHandoff ? lerp(1.0, 0.55, align) : 1.0) + tm.kick * 0.05);
      }

      const activeChop = tm.chopIndex >= 0 ? tm.chopIndex % 4 : Math.floor(tm.localTime / 0.4644) % 4;
      for (let i = 0; i < choirLasers.length; i++) {
        const cl = choirLasers[i];
        const lit = isChop ? (cl.colorIdx === activeChop ? 1.0 : 0.14) : isHandoff ? 0.55 * (1.0 - smoothstep(0.55, 0.98, tm.u)) : 0.48 + tm.kick * 0.35;
        cl.l.outerMat.uniforms.uOpacity.value = lit;
        cl.l.coreMat.uniforms.uOpacity.value = lit;
        cl.l.holder.rotation.z = cl.ang + tm.ph * (isChop ? 0.25 : 0.08);
      }

      let cam = { pos: [0, -1.6, 11.4], target: [0, 0.25, 0], fov: 56, roll: 0 };
      let whiteFlash = 0.0;
      let bg = '#02040A';
      if (id === 'S52') {
        cam = { pos: [Math.sin(tm.u * 0.8) * 1.4, lerp(-2.4, -0.6, tm.u), lerp(11.6, 9.6, tm.u)], target: [0, 0.3, 0], fov: lerp(62, 52, tm.u) + tm.kick * 2.5, roll: lerp(-3, 2, tm.u) };
      } else if (id === 'S53') {
        cam = { pos: [Math.sin(tm.u * 1.0) * 1.8, lerp(-0.5, 1.8, tm.u), lerp(8.8, 17.5, ignitionSnap(tm.u))], target: [0, 0, 0], fov: lerp(42, 74, tm.u) + tm.kick * 3.0, roll: lerp(3, -2, tm.u) };
      } else if (id === 'S54') {
        const step = activeChop;
        const angles = [-0.72, 0.85, -1.15, 0.42];
        const dists = [9.2, 11.8, 8.2, 13.4];
        cam = { pos: [Math.sin(angles[step]) * dists[step], step % 2 === 0 ? -1.4 : 1.6, Math.cos(angles[step]) * dists[step]], target: [0, 0, 0], fov: step % 2 === 0 ? 46 : 62, roll: (step % 2 === 0 ? -14 : 14) + tm.snare * 3.0 };
      } else {
        // S55: graceful convergence into luminous alabaster fade toward cleanroom_bench (act5_dawn.js)
        const whiteBlend = smoothstep(0.68, 1.0, tm.u);
        whiteFlash = whiteBlend * 0.88;
        bg = whiteBlend > 0.5 ? '#EDEFF2' : '#03050C';
        cam = { pos: [Math.sin(tm.u * 1.2) * 3.2, lerp(0.8, 0.25, tm.u), lerp(11.4, 7.6, tm.u)], target: [0, 0, 0], fov: lerp(46, 34, tm.u), roll: 0 };
      }

      return {
        hideDefaultPrism: true,
        defaultPrismScale: 0,
        cam,
        postHint: {
          bg,
          exposure: 1.06 + (id === 'S55' ? smoothstep(0.68, 1.0, tm.u) * 0.12 : 0),
          bloomStrength: 0.26,
          bloomThreshold: 1.2,
          anamorphicStrength: isChop ? 0.72 : 0.52,
          chromaticAberration: isChop ? 0.0014 : 0.0008,
          whiteFlash,
          vignette: id === 'S55' ? lerp(0.42, 0.1, smoothstep(0.68, 1.0, tm.u)) : 0.42,
          letterboxAspect: 16 / 9,
          grainStrength: 0.0,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Shot -> WorldId Routing Table (100% aligned with docs/v3_world_storyboard.md)
// ---------------------------------------------------------------------------

const SHOT_WORLD_MAP = Object.freeze({
  S29: 'neural_layers',
  S30: 'doomscroll_towers',
  S31: 'star_turn',
  S32: 'mirror_heal',
  S33: 'hydro_bubbles',
  S34: 'hydro_bubbles',
  S35: 'doomscroll_towers',
  S36: 'paperclip_mountain',
  S37: 'control_room_pto',
  S38: 'control_room_pto',
  S39: 'spiral_fuse',
  S40: 'nucleosynthesis',
  S41: 'proton_gate_x4',
  S42: 'proton_gate_x4',
  S43: 'proton_gate_x4',
  S44: 'proton_gate_x4',
  S45: 'dawn_brush',
  S45b: 'dawn_brush',
  S46: 'dyson_tpu_sea',
  S47: 'proton_gate_x4',
  S48: 'bloom_flower',
  S49: 'bloom_flower',
  S50: 'fractal_cascade',
  S51: 'fractal_cascade',
  S52: 'gemini_crown',
  S53: 'gemini_crown',
  S54: 'gemini_crown',
  S55: 'gemini_crown',
});

export function getShotWorldId(shot) {
  const id = typeof shot === 'string' ? shot : String(shot?.id || '');
  return SHOT_WORLD_MAP[id] || null;
}

export function createWorldCollapseBloom(ctx = {}) {
  const THREE = ctx?.THREE || null;
  const reg = typeof ctx?.registerDisposable === 'function' ? ctx.registerDisposable : null;

  const builders = {
    neural_layers: buildNeuralLayers,
    doomscroll_towers: buildDoomscrollTowers,
    star_turn: buildStarTurn,
    mirror_heal: buildMirrorHeal,
    hydro_bubbles: buildHydroBubbles,
    paperclip_mountain: buildPaperclipMountain,
    control_room_pto: buildControlRoomPto,
    spiral_fuse: buildSpiralFuse,
    nucleosynthesis: buildNucleosynthesis,
    proton_gate_x4: buildProtonGateX4,
    dawn_brush: buildDawnBrush,
    dyson_tpu_sea: buildDysonTpuSea,
    bloom_flower: buildBloomFlower,
    fractal_cascade: buildFractalCascade,
    gemini_crown: buildGeminiCrown,
  };

  const worlds = {};
  for (const [worldId, fn] of Object.entries(builders)) {
    worlds[worldId] = createWorldEnvelope(THREE, reg, fn);
  }

  return {
    worlds,
    getShotWorldId,
    dispose() {
      for (const w of Object.values(worlds)) {
        w.dispose();
      }
    },
  };
}

