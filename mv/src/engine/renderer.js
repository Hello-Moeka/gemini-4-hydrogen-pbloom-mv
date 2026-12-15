/**
 * Gemini 4 Hydrogen (XHigh) 4K 纯代码渲染总引擎（MVEngine）
 * 集成：WebGL2 HDR RGBA16F + HydrogenPrism SDF Raymarcher + 1M 确定性 Curl 粒子
 *      + Plane B/M/F/HUD 四层合成 + 10 阶电影后处理 + 动态宽银幕遮幅 + 模块契约加载器
 */

import * as THREE from 'three';
import { COMMON_NOISE_GLSL } from '../shaders/common_noise.js';
import { BALMER_CONSTANTS, BALMER_SPECTRUM_GLSL } from '../shaders/balmer_spectrum.js';
import { NEBULA_VERT, NEBULA_FRAG } from '../shaders/nebula_volumetric.js';
import { HERO_PRISM_VERT, HERO_PRISM_FRAG } from '../shaders/hydrogen_prism.js';
import {
  PARTICLE_POINTS_VERT,
  PARTICLE_POINTS_FRAG,
  PARTICLE_STREAKS_VERT,
  PARTICLE_STREAKS_FRAG,
} from '../shaders/particle_field.js';
import { FULLSCREEN_VERT } from '../shaders/post_shaders.js';
import { clamp, lerp, smoothstep, createSeededRandom, hash11, hash21, easing } from './math_easing.js';
import { PALETTES, PaletteManager } from './palette_manager.js';
import { AudioDriver } from './audio_driver.js';
import { LetterboxController } from './letterbox.js';
import { CameraRig } from './camera_rig.js';
import { ShotDirector } from './shot_director.js';
import { evaluateTransition } from './transition_fx.js';
import { PostPipeline } from './post_pipeline.js';
import { createProceduralStudioEnv } from './procedural_env.js';

const POINT_COUNT = 1_000_000;
const STREAK_COUNT = 48_000;

const PARTICLE_MODE_MAP = {
  singularity: 0,
  orbital: 1,
  accretion: 2,
  supernova: 3,
  dawn: 4,
};

// 轻量拷贝 Shader（将 RT_Back 写入 RT_Scene 基底）
const COPY_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
void main() {
  fragColor = texture(uTex, vUv);
}
`;

// 兜底默认五幕剧本（仅当 scene-typo 的 registry.js 尚未到位时用于引擎自检）
function createFallbackActs() {
  return [
    {
      id: 'act1_singularity',
      name: 'ACT I · SINGULARITY',
      startRatio: 0.0,
      endRatio: 0.2,
      paletteId: 'abyssal',
      transitionOut: 'aperture_ring',
      transitionDuration: 0.65,
      init() {},
      update(s) {
        s.controls.setCamera({ pos: [0, 0.2, 8.2 - s.actLocalNorm * 1.4], target: [0, 0, 0], fov: 35 + s.actLocalNorm * 7 });
        s.controls.setHero({
          visible: true,
          scale: 0.92 + s.actLocalNorm * 0.14,
          orbital1s: 1.0,
          orbital2p: 0.0,
          orbital3d: 0.0,
          shellFold: 0.15,
          shellOpacity: 0.18 + s.actLocalNorm * 0.28,
          refractionStrength: 0.35,
          dispersion: 0.35,
          energy: 0.55 + s.audio.vocalRms * 0.35,
          ringVisible: 0.42 + s.actLocalNorm * 0.38,
          ringSpeed: 0.28,
          rot: [0.12, s.simTime * 0.15, 0],
        });
        s.controls.setNebula({ intensity: 0.72, density: 0.68, warp: 0.45, coreGlow: 0.85, godRays: 0.65, godRayAngle: 0.62 });
        s.controls.setParticles({ mode: 'singularity', countRatio: 0.32, spread: 1.0, swirl: 0.3, speed: 0.55, opacity: 0.58 });
      },
    },
    {
      id: 'act2_lattice',
      name: 'ACT II · LATTICE',
      startRatio: 0.2,
      endRatio: 0.42,
      paletteId: 'crystalline',
      transitionOut: 'prism_dive',
      transitionDuration: 0.55,
      init() {},
      update(s) {
        const ang = s.simTime * 0.22;
        s.controls.setCamera({ orbitAngle: ang * 0.45, orbitRadius: 6.8, orbitHeight: Math.sin(ang) * 0.7, target: [0, 0, 0], fov: 44 + s.actLocalNorm * 6 });
        s.controls.setHero({
          visible: true,
          scale: 1.15,
          orbital1s: 0.2,
          orbital2p: 0.85,
          orbital3d: 0.35,
          shellFold: 0.88,
          shellOpacity: 0.82,
          refractionStrength: 0.92,
          dispersion: 0.85,
          energy: 0.85 + s.audio.vocalRms * 0.4,
          ringVisible: 0.95,
          ringSpeed: 0.65,
          ringTilt: 0.35,
          rot: [s.simTime * 0.18, s.simTime * 0.32, 0.12],
        });
        s.controls.setNebula({ intensity: 0.95, density: 0.82, warp: 0.75, coreGlow: 1.0, godRays: 0.25 });
        s.controls.setParticles({ mode: 'orbital', countRatio: 0.62, spread: 1.05, swirl: 0.65, speed: 0.9, opacity: 0.78 });
      },
    },
    {
      id: 'act3_collapse',
      name: 'ACT III · COLLAPSE',
      startRatio: 0.42,
      endRatio: 0.68,
      paletteId: 'critical',
      transitionOut: 'fusion_pinch',
      transitionDuration: 0.75,
      init() {},
      update(s) {
        const bridge = smoothstep(0.68, 0.88, s.actLocalNorm);
        s.controls.setCamera({ pos: [0, -0.45 + bridge * 0.45, 7.2 - s.actLocalNorm * 1.1], target: [0, 0, 0], fov: 30 + (1 - bridge) * 5, dutchAngle: (1 - bridge) * 4.5 });
        s.controls.setHero({
          visible: true,
          scale: 1.12 - bridge * 0.28,
          orbital1s: 0.4,
          orbital2p: 0.3,
          orbital3d: 0.95,
          shellFold: 1.0,
          shellOpacity: 0.76 - bridge * 0.42,
          accretionMode: 1.0 - bridge * 0.72,
          refractionStrength: 1.0,
          dispersion: 1.0,
          energy: 1.15 - bridge * 0.45,
          ringVisible: 0.92,
          ringSpeed: 1.15 - bridge * 0.85,
          rot: [0.35, s.simTime * 0.42, -0.25],
        });
        s.controls.setNebula({ intensity: 1.08 - bridge * 0.55, density: 0.92, warp: 1.15, coreGlow: 1.15 - bridge * 0.5, godRays: 0.08 });
        s.controls.setParticles({ mode: 'accretion', countRatio: 0.78 - bridge * 0.62, spread: 1.0, attractorStrength: s.actLocalNorm * 0.85, swirl: 0.9, speed: 1.25 - bridge * 0.95, opacity: 0.88 - bridge * 0.45 });
        s.controls.setNarrative({ pDoomValue: clamp(0.45 + s.actLocalNorm * 0.54, 0, 0.99), bloomMorph: 0 });
      },
    },
    {
      id: 'act4_supernova',
      name: 'ACT IV · SUPERNOVA',
      startRatio: 0.68,
      endRatio: 0.88,
      paletteId: 'supernova',
      transitionOut: 'luminance_veil',
      transitionDuration: 1.9,
      init() {},
      update(s) {
        const dropBurst = Math.exp(-s.actLocalTime * 1.4);
        s.controls.setCamera({ pos: [Math.sin(s.simTime * 0.35) * 1.4, 0.45, 7.6 - dropBurst * 0.8], target: [0, 0, 0], fov: 56 + dropBurst * 8 });
        s.controls.setHero({
          visible: true,
          scale: 1.24 + dropBurst * 0.25,
          orbital1s: 0.6,
          orbital2p: 0.6,
          orbital3d: 0.8,
          shellFold: 1.0,
          shellOpacity: 0.72,
          fragmentBurst: 0.48 + dropBurst * 0.45,
          refractionStrength: 1.0,
          dispersion: 1.25,
          energy: 1.55 + dropBurst * 0.6,
          ringVisible: 0.85,
          ringSpeed: 0.95,
          rot: [s.simTime * 0.25, s.simTime * 0.48, Math.sin(s.simTime * 0.4) * 0.3],
        });
        s.controls.setNebula({ intensity: 1.25, density: 0.95, warp: 1.0, coreGlow: 1.45, godRays: 1.0, starWarp: 0.55 });
        s.controls.setParticles({ mode: 'supernova', countRatio: 1.0, spread: 1.05, swirl: 1.0, shockwave: Math.sin(Math.min(1, s.actLocalNorm * 3.0) * Math.PI * 0.5), speed: 1.15, opacity: 0.95 });
        s.controls.setNarrative({ pDoomValue: 0, bloomMorph: smoothstep(0.0, 0.08, s.actLocalNorm) });
      },
    },
    {
      id: 'act5_dawn',
      name: 'ACT V · DAWN',
      startRatio: 0.88,
      endRatio: 1.0,
      paletteId: 'dawn',
      init() {},
      update(s) {
        s.controls.setCamera({ pos: [0, 0.15, 6.2 + s.actLocalNorm * 1.4], target: [0, 0, 0], fov: 36 - s.actLocalNorm * 5 });
        s.controls.setHero({
          visible: true,
          scale: 0.95,
          orbital1s: 0.8,
          orbital2p: 0.1,
          orbital3d: 0.0,
          shellFold: 0.0,
          shellOpacity: 0.94,
          dropletMode: 1.0,
          refractionStrength: 0.88,
          dispersion: 1.1,
          energy: 0.45,
          ringVisible: 0.42,
          ringSpeed: 0.16,
          rot: [0.08, s.simTime * 0.18, 0],
        });
        s.controls.setNebula({ intensity: 0.3, dawnFactor: 1.0, horizonY: 0.42, starIntensity: 0.08, dustAmount: 0.1 });
        s.controls.setParticles({ mode: 'dawn', countRatio: 0.14, spread: 0.9, swirl: 0.2, speed: 0.35, opacity: 0.42, dawnLift: 1.0 });
        s.controls.setNarrative({ pDoomValue: 0, bloomMorph: 1.0 });
      },
    },
  ];
}

function createFallbackLyricLayer() {
  return {
    drawPlaneB(ctx, state) {
      ctx.scale(state.scale, state.scale);
      const word = state.actIndex === 0 ? 'HYDROGEN' : state.actIndex === 1 ? 'XHIGH' : state.actIndex === 2 ? 'P(doom)' : state.actIndex === 3 ? 'P(bloom)' : 'GEMINI 4';
      ctx.font = `700 420px "Clash Display", "Space Grotesk", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = state.palette.isLight ? 'rgba(17,21,30,0.08)' : 'rgba(220,235,255,0.22)';
      ctx.lineWidth = 3;
      ctx.strokeText(word, 1920, 1080);
      ctx.fillStyle = state.palette.isLight ? 'rgba(17,21,30,0.04)' : 'rgba(200,225,255,0.08)';
      ctx.fillText(word, 1920, 1080);
    },
    drawPlaneF(ctx, state) {
      ctx.scale(state.scale, state.scale);
      const isLight = state.palette.isLight;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isLight ? '#11151E' : state.palette.text;
      ctx.font = `600 120px "Space Grotesk", "Inter", sans-serif`;
      ctx.fillText(state.actIndex === 4 ? 'GEMINI 4 HYDROGEN' : state.actIndex === 3 ? 'P(bloom)' : 'I am Hydrogen · XHigh', 1920, 1520);
      ctx.fillStyle = isLight ? '#586170' : state.palette.mutedText;
      ctx.font = `400 44px "HarmonyOS Sans SC", "MiSans", sans-serif`;
      ctx.fillText('宇宙一号元素 · 高维晶体推理引擎（占位预检字幕）', 1920, 1630);
    },
  };
}

function createFallbackHudLayer() {
  return {
    draw(ctx, state) {
      ctx.scale(state.scale, state.scale);
      ctx.fillStyle = state.palette.isLight ? 'rgba(17,21,30,0.52)' : 'rgba(200,215,235,0.48)';
      ctx.font = `400 24px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(`${state.actId.toUpperCase()}  ·  T=${state.t.toFixed(2)}s`, 192, Math.max(82, state.letterbox.barHeightRef * 0.52));
      ctx.textAlign = 'right';
      ctx.fillText('Z=1 · 1s¹ · H-α 656.3 / H-β 486.1 / H-γ 434.0 / H-δ 410.2 nm', 3648, Math.max(82, state.letterbox.barHeightRef * 0.52));
    },
  };
}

export class MVEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = 1920;
    this.height = 1080;
    this.fps = 30;
    this.hdrMode = 'sdr';
    this.ready = false;
    this.debugOverlay = false;

    this.shaderErrors = [];
    this.consoleErrors = [];
    this.loadedFonts = [];
    this.lastRenderMs = 0;
    this.lastState = null;
    this.disposables = [];

    this._installErrorHooks();
    this._initRenderer();

    this.paletteManager = new PaletteManager();
    this.audioDriver = new AudioDriver();
    this.letterboxCtrl = new LetterboxController();
    this.cameraRig = new CameraRig(this.camera);
    this.shotDirector = new ShotDirector();
    this.postPipeline = new PostPipeline(this.renderer, this.width, this.height);

    this._initNebula();
    this._initCopyQuad();
    this._initHeroPrism();
    this._initParticles();

    this.acts = [];
    this.actGroups = [];
    this.actBoundaries = [];
    this.lyricLayer = null;
    this.hudLayer = null;

    this._tmpColorA = new THREE.Vector3();
    this._tmpColorB = new THREE.Vector3();
    this._tmpColorC = new THREE.Vector3();
    this._tmpColorD = new THREE.Vector3();
    this._tmpColorE = new THREE.Vector3();
    this._tmpColorF = new THREE.Vector3();
    this._tmpHeroEuler = new THREE.Euler();
    this._tmpHeroQuat = new THREE.Quaternion();
    this._tmpHeroMat4 = new THREE.Matrix4();
    this._tmpHeroRot = new THREE.Matrix3();
    this._tmpHeroInvRot = new THREE.Matrix3();

    this._debugEl = document.getElementById('mv-debug-overlay');
  }

  _installErrorHooks() {
    const origErr = console.error.bind(console);
    console.error = (...args) => {
      const msg = args.map((a) => (typeof a === 'string' ? a : a?.message || String(a))).join(' ');
      if (/shader|webgl|glsl|program|framebuffer/i.test(msg)) {
        this.shaderErrors.push(msg.slice(0, 400));
      } else {
        this.consoleErrors.push(msg.slice(0, 400));
      }
      origErr(...args);
    };
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      depth: true,
      stencil: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = false;
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
      const logV = gl.getShaderInfoLog(vertexShader) || '';
      const logF = gl.getShaderInfoLog(fragmentShader) || '';
      const logP = gl.getProgramInfoLog(program) || '';
      const detail = `SHADER_ERR: ${logP} ${logV} ${logF}`.trim().slice(0, 600);
      this.shaderErrors.push(detail);
      console.error(detail);
    };

    const gl = this.renderer.getContext();
    const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuInfo = dbgInfo
      ? gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);

    this.rootScene = new THREE.Scene();
    // V4：纯代码程序化 HDR PMREM 棚拍反射贴图（冷银天光 + H-β 冰青侧光 + 暖金背光 + 深黑曜石槽）
    this.studioEnv = createProceduralStudioEnv(this.renderer);
    this.envMap = this.studioEnv.envMap;
    this.rootScene.environment = this.envMap;
    this.rootScene.environmentIntensity = 0.92;
    // V3 宏大 3D 奇观世界（戴森海、月球、星系、光纤大峡谷）将 far 扩至 480 防远平面裁切！
    this.camera = new THREE.PerspectiveCamera(40, this.width / this.height, 0.1, 480);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  _initCopyQuad() {
    this.copyMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COPY_FRAG,
      uniforms: { uTex: { value: null } },
      depthTest: false,
      depthWrite: false,
    });
    this.copyScene = new THREE.Scene();
    this.copyScene.add(new THREE.Mesh(this.quadGeo, this.copyMat));
  }

  _initNebula() {
    this.nebulaMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: NEBULA_VERT,
      fragmentShader: NEBULA_FRAG,
      uniforms: {
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uTime: { value: 0 },
        uSimTime: { value: 0 },
        uBgColor: { value: new THREE.Vector3(0.01, 0.012, 0.02) },
        uShadowColor: { value: new THREE.Vector3(0.02, 0.03, 0.05) },
        uPrimaryColor: { value: new THREE.Vector3(0.4, 0.5, 0.7) },
        uSecondaryColor: { value: new THREE.Vector3(0.1, 0.2, 0.8) },
        uAccentColor: { value: new THREE.Vector3(0.05, 0.7, 0.85) },
        uIntensity: { value: 0.8 },
        uDensity: { value: 0.72 },
        uWarp: { value: 0.55 },
        uCoreGlow: { value: 0.9 },
        uStarIntensity: { value: 1.0 },
        uStarWarp: { value: 0.0 },
        uGodRays: { value: 0.4 },
        uGodRayAngle: { value: 0.62 },
        uDawnFactor: { value: 0.0 },
        uHorizonY: { value: 0.42 },
        uDustAmount: { value: 0.75 },
        uCamRot: { value: new THREE.Matrix3() },
        uCamFov: { value: 40 },
        uAudioEnergy: { value: 0.3 },
        uAudioBass: { value: 0.2 },
        uAudioVocal: { value: 0.3 },
        uAudioCentroid: { value: 0.5 },
        uTunnelAmount: { value: 0.0 },
        uRimBacklight: { value: 0.0 },
        uPlaneBTex: { value: this.postPipeline.planeB.tex },
        uPlaneBOpacity: { value: 1.0 },
        uPlaneBBlur: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.nebulaScene = new THREE.Scene();
    this.nebulaScene.add(new THREE.Mesh(this.quadGeo, this.nebulaMat));
  }

  _initHeroPrism() {
    this.heroMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: HERO_PRISM_VERT,
      fragmentShader: HERO_PRISM_FRAG,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uTime: { value: 0 },
        uSimTime: { value: 0 },
        uCamPos: { value: new THREE.Vector3(0, 0, 7.6) },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamForward: { value: new THREE.Vector3(0, 0, -1) },
        uCamFov: { value: 40 },
        uHeroPos: { value: new THREE.Vector3(0, 0, 0) },
        uHeroRot: { value: new THREE.Matrix3() },
        uHeroInvRot: { value: new THREE.Matrix3() },
        uHeroScale: { value: 1.0 },
        uVisible: { value: 1.0 },
        uOrbital1s: { value: 1.0 },
        uOrbital2p: { value: 0.0 },
        uOrbital3d: { value: 0.0 },
        uShellFold: { value: 0.5 },
        uShellOpacity: { value: 0.72 },
        uRefractionStrength: { value: 0.8 },
        uDispersion: { value: 0.75 },
        uEnergy: { value: 0.85 },
        uCausticsIntensity: { value: 0.8 },
        uAccretionMode: { value: 0.0 },
        uFragmentBurst: { value: 0.0 },
        uDropletMode: { value: 0.0 },
        uDawnFactor: { value: 0.0 },
        uHdrBoost: { value: 0.0 },
        uSilhouetteMode: { value: 0.0 },
        uRingVisible: { value: 0.85 },
        uRingSpeed: { value: 0.45 },
        uRingTilt: { value: 0.25 },
        uRingScale: { value: 1.0 },
        uRingColor: { value: new THREE.Vector3(0.7, 0.8, 0.95) },
        uCoreColor: { value: new THREE.Vector3(0.6, 0.85, 1.0) },
        uPrimaryColor: { value: new THREE.Vector3(0.2, 0.75, 0.9) },
        uSecondaryColor: { value: new THREE.Vector3(0.18, 0.25, 0.92) },
        uAccentColor: { value: new THREE.Vector3(0.9, 0.2, 0.32) },
        uAudioKick: { value: 0 },
        uAudioSnare: { value: 0 },
        uAudioHihat: { value: 0 },
        uAudioVocal: { value: 0 },
        uAudioCentroid: { value: 0.5 },
        uBackTex: { value: this.postPipeline.rtBack.texture },
        uMaskOnly: { value: 0 },
        uRaySteps: { value: 72 },
      },
    });
    this.heroScene = new THREE.Scene();
    this.heroScene.add(new THREE.Mesh(this.quadGeo, this.heroMat));
  }

  _initParticles() {
    const rng = createSeededRandom(20260401);

    // 1. 1,000,000 确定性微尘 / 量子云粒子
    const ptGeo = new THREE.BufferGeometry();
    const posArr = new Float32Array(POINT_COUNT * 3);
    const seedArr = new Float32Array(POINT_COUNT * 4);
    for (let i = 0; i < POINT_COUNT; i++) {
      const s1 = rng();
      const s2 = rng();
      const s3 = rng();
      const w = i / POINT_COUNT; // 有序层级权重 -> uCountRatio 可平滑缩放粒子数
      seedArr[i * 4] = s1;
      seedArr[i * 4 + 1] = s2;
      seedArr[i * 4 + 2] = s3;
      seedArr[i * 4 + 3] = w;
      posArr[i * 3] = (s1 - 0.5) * 4;
      posArr[i * 3 + 1] = (s2 - 0.5) * 4;
      posArr[i * 3 + 2] = (s3 - 0.5) * 4;
    }
    ptGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    ptGeo.setAttribute('aSeed', new THREE.BufferAttribute(seedArr, 4));
    ptGeo.frustumCulled = false;

    this.pointsMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: PARTICLE_POINTS_VERT,
      fragmentShader: PARTICLE_POINTS_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSimTime: { value: 0 },
        uMode: { value: 0 },
        uSpread: { value: 1.0 },
        uSwirl: { value: 0.4 },
        uAttractor: { value: 0.0 },
        uShockwave: { value: 0.0 },
        uSpeed: { value: 0.8 },
        uSize: { value: 1.2 },
        uOpacity: { value: 0.72 },
        uCountRatio: { value: 0.45 },
        uDawnLift: { value: 0.0 },
        uBurstOrigin: { value: new THREE.Vector3(0, 0, 0) },
        uPrimaryColor: { value: new THREE.Vector3(0.2, 0.75, 0.9) },
        uSecondaryColor: { value: new THREE.Vector3(0.18, 0.25, 0.92) },
        uAccentColor: { value: new THREE.Vector3(0.9, 0.2, 0.32) },
        uAudioKick: { value: 0 },
        uAudioSnare: { value: 0 },
        uAudioHihat: { value: 0 },
        uAudioVocal: { value: 0 },
        uAudioCentroid: { value: 0.5 },
        uFocusDist: { value: 7.4 },
        uPixelRatio: { value: 1.0 },
      },
    });
    this.pointsMesh = new THREE.Points(ptGeo, this.pointsMat);
    this.pointsMesh.frustumCulled = false;

    // 2. 48,000 速度矢量对齐拖尾光丝
    const baseQuad = new THREE.PlaneGeometry(1, 1);
    const stGeo = new THREE.InstancedBufferGeometry();
    stGeo.index = baseQuad.index;
    stGeo.attributes.position = baseQuad.attributes.position;
    stGeo.attributes.uv = baseQuad.attributes.uv;
    stGeo.instanceCount = STREAK_COUNT;
    const stSeed = new Float32Array(STREAK_COUNT * 4);
    for (let i = 0; i < STREAK_COUNT; i++) {
      stSeed[i * 4] = rng();
      stSeed[i * 4 + 1] = rng();
      stSeed[i * 4 + 2] = rng();
      stSeed[i * 4 + 3] = i / STREAK_COUNT;
    }
    stGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(stSeed, 4));
    stGeo.frustumCulled = false;

    this.streaksMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: PARTICLE_STREAKS_VERT,
      fragmentShader: PARTICLE_STREAKS_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSimTime: { value: 0 },
        uMode: { value: 0 },
        uSpread: { value: 1.0 },
        uSpeed: { value: 0.8 },
        uOpacity: { value: 0.55 },
        uCountRatio: { value: 0.5 },
        uShockwave: { value: 0.0 },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uPrimaryColor: { value: new THREE.Vector3(0.2, 0.75, 0.9) },
        uSecondaryColor: { value: new THREE.Vector3(0.18, 0.25, 0.92) },
        uAccentColor: { value: new THREE.Vector3(0.9, 0.2, 0.32) },
        uAudioKick: { value: 0 },
        uWarpStreak: { value: 0 },
      },
    });
    this.streaksMesh = new THREE.Mesh(stGeo, this.streaksMat);
    this.streaksMesh.frustumCulled = false;

    this.particleScene = new THREE.Scene();
    this.particleScene.add(this.pointsMesh);
    this.particleScene.add(this.streaksMesh);
    baseQuad.dispose();
  }

  async loadModules() {
    let timeline = null;
    try {
      const m = await import('../data/mock_timeline.js');
      if (typeof m.getMockData === 'function') timeline = m.getMockData();
    } catch (err) {
      console.warn('[mv-engine] 未找到 mock_timeline.js，使用内置 186s 兜底时间轴', err?.message || err);
    }
    if (!timeline) {
      timeline = {
        duration: 186.0,
        bpm: 128,
        beats: [],
        sections: [],
        lyrics: [],
      };
    }
    this.audioDriver.setDataSource(timeline);

    let acts = null;
    try {
      const m = await import('../scenes/registry.js');
      if (typeof m.createActs === 'function') acts = m.createActs();
    } catch (err) {
      console.warn('[mv-engine] 未找到 scenes/registry.js，使用内置预检五幕场景', err?.message || err);
    }
    this.acts = Array.isArray(acts) && acts.length > 0 ? acts : createFallbackActs();

    try {
      const m = await import('../typography/lyric_layer.js');
      if (typeof m.createLyricLayer === 'function') this.lyricLayer = m.createLyricLayer();
    } catch (err) {
      console.warn('[mv-engine] 未找到 typography/lyric_layer.js，使用内置预检排版层', err?.message || err);
    }
    if (!this.lyricLayer) this.lyricLayer = createFallbackLyricLayer();

    try {
      const m = await import('../typography/hud_telemetry.js');
      if (typeof m.createHudLayer === 'function') this.hudLayer = m.createHudLayer();
    } catch (err) {
      console.warn('[mv-engine] 未找到 typography/hud_telemetry.js，使用内置预检 HUD 层', err?.message || err);
    }
    if (!this.hudLayer) this.hudLayer = createFallbackHudLayer();

    // 自动探测 V2 燃系分镜表（存在则无缝加载并同步重校版 actBoundaries + lyrics！）
    try {
      const resp = await fetch('/__data__/shot_list_v2.json', { cache: 'no-cache' });
      if (resp.ok) {
        const shotJson = await resp.json();
        this.shotDirector.setShotList(shotJson);
        if (Array.isArray(shotJson.lyrics) && shotJson.lyrics.length > 0) {
          this.setDataSource({
            duration: shotJson.metadata?.durationSec || this.audioDriver.duration,
            bpm: shotJson.metadata?.bpm || this.audioDriver.bpm,
            lyrics: shotJson.lyrics,
            actBoundaries: shotJson.actBoundaries,
          });
        }
      }
    } catch {
      // 忽略网络/404，保留 built-in V2 58 镜回退表
    }

    // 构建五幕边界与转场表（支持由真实 actBoundaries 动态覆写）
    this._rebuildActBoundaries();

    // 初始化所有幕 3D 分组
    const ctx = this._buildSceneContext();
    this.actGroups = this.acts.map((act) => {
      const g = new THREE.Group();
      g.name = act.id;
      g.visible = false;
      this.rootScene.add(g);
      try {
        act.init?.(g, ctx);
      } catch (err) {
        console.error(`[mv-engine] act.init 失败 (${act.id}):`, err);
      }
      return g;
    });
  }

  _buildSceneContext() {
    return {
      THREE,
      renderer: this.renderer,
      rootScene: this.rootScene,
      camera: this.camera,
      width: this.width,
      height: this.height,
      envMap: this.envMap,
      balmer: BALMER_CONSTANTS,
      palettes: PALETTES,
      createSeededRandom,
      hash11,
      hash21,
      easing,
      registerDisposable: (res) => this.disposables.push(res),
      getBackTexture: () => this.postPipeline.rtBack.texture,
      heroShaderChunks: {
        commonNoise: COMMON_NOISE_GLSL,
        balmerSpectrum: BALMER_SPECTRUM_GLSL,
      },
      paletteManager: this.paletteManager,
      cameraRig: this.cameraRig,
    };
  }

  async waitForFonts() {
    if (!document.fonts) return;
    const families = [
      'Clash Display',
      'Space Grotesk',
      'Inter',
      'Cormorant Garamond',
      'JetBrains Mono',
      'HarmonyOS Sans SC',
      'MiSans',
      'Noto Sans SC',
      'Noto Serif SC',
    ];
    try {
      await Promise.allSettled(
        families.flatMap((fam) => [
          document.fonts.load(`400 32px "${fam}"`),
          document.fonts.load(`700 48px "${fam}"`),
        ])
      );
      await document.fonts.ready;
    } catch {
      // 忽略个别字体 load warning，下方统计实际状态
    }
    const set = new Set();
    for (const f of document.fonts) {
      if (f.status === 'loaded') set.add(f.family.replace(/["']/g, ''));
    }
    this.loadedFonts = Array.from(set).sort();
  }

  async init() {
    await this.loadModules();
    await this.waitForFonts();
    // 预编译并 warm-up 一帧确保首次 renderFrame 无卡顿、Shader 错误立现
    this.renderFrame(0.0, 0);
    this.ready = true;
  }

  setSize(w, h) {
    const rw = Math.max(320, Math.floor(w));
    const rh = Math.max(180, Math.floor(h));
    if (rw === this.width && rh === this.height) return;
    this.width = rw;
    this.height = rh;
    this.renderer.setSize(rw, rh, false);
    this.camera.aspect = rw / rh;
    this.camera.updateProjectionMatrix();
    this.postPipeline.resize(rw, rh);
    this.nebulaMat.uniforms.uResolution.value.set(rw, rh);
    this.heroMat.uniforms.uResolution.value.set(rw, rh);
    this.streaksMat.uniforms.uResolution.value.set(rw, rh);
  }

  _rebuildActBoundaries() {
    const dur = Math.max(this.audioDriver.duration || 186, 1);
    const ext = this.audioDriver.actBoundaries;
    if (Array.isArray(ext) && ext.length > 0 && Array.isArray(this.acts)) {
      for (let i = 0; i < this.acts.length; i++) {
        const act = this.acts[i];
        const match = ext.find((b) => b.id === act.id || b.act === i + 1);
        if (match) {
          act.startRatio = match.startRatio ?? (match.start !== undefined ? match.start / dur : act.startRatio);
          act.endRatio = match.endRatio ?? (match.end !== undefined ? match.end / dur : act.endRatio);
        }
      }
    }
    this.actBoundaries = [];
    for (let i = 0; i < this.acts.length - 1; i++) {
      const a = this.acts[i];
      const b = this.acts[i + 1];
      this.actBoundaries.push({
        time: (a.endRatio ?? (i + 1) / this.acts.length) * dur,
        type: a.transitionOut || (i === 0 ? 'aperture_ring' : i === 1 ? 'prism_dive' : i === 2 ? 'fusion_pinch' : 'luminance_veil'),
        duration: a.transitionDuration || (i === 3 ? 1.85 : i === 2 ? 0.78 : 0.62),
        fromActId: a.id,
        toActId: b.id,
      });
    }
  }

  setDataSource(json) {
    if (!json) return;
    const current = this.audioDriver.data || {};
    let merged = { ...current, ...json };
    // 若仅注入音频特征 JSON，保留已有 lyrics / actBoundaries
    if (Array.isArray(json.kick) && current.lyrics && !json.lyrics) {
      merged.lyrics = current.lyrics;
      if (!json.actBoundaries && current.actBoundaries) merged.actBoundaries = current.actBoundaries;
    }
    // 若仅注入歌词时间轴 JSON，保留已有音频特征数组
    if (Array.isArray(json.lyrics) && !Array.isArray(json.kick) && Array.isArray(current.kick)) {
      merged = {
        ...current,
        ...json,
        kick: current.kick,
        snare: current.snare,
        hihat: current.hihat,
        vocalRms: current.vocalRms,
        rms: current.rms,
        energy: current.energy,
        bass: current.bass,
        mid: current.mid,
        high: current.high,
        spectralCentroid: current.spectralCentroid,
        tension: current.tension,
        sampleRateHz: current.sampleRateHz,
        featureRateHz: current.featureRateHz,
        beats: current.beats?.length ? current.beats : json.beats,
      };
    }
    this.audioDriver.setDataSource(merged);
    if (Array.isArray(json.shots) || Array.isArray(json.phaseCurve)) {
      this.shotDirector.setShotList(json);
    }
    if (Array.isArray(this.acts) && this.acts.length > 0) {
      this._rebuildActBoundaries();
    }
  }

  setShotList(json) {
    if (!json) return;
    this.shotDirector.setShotList(json);
    // 若 shot_list_v2.json 同时附带校准版 lyrics / actBoundaries，自动同步
    if (Array.isArray(json.lyrics) && json.lyrics.length > 0) {
      this.setDataSource({ lyrics: json.lyrics, actBoundaries: json.actBoundaries });
    }
  }

  setDebugOverlay(bool) {
    this.debugOverlay = Boolean(bool);
    if (this._debugEl) {
      this._debugEl.style.display = this.debugOverlay ? 'block' : 'none';
    }
  }

  setHdrMode(mode) {
    this.hdrMode = mode === 'hdr10' ? 'hdr10' : 'sdr';
    return this.hdrMode;
  }

  readHdr10PackedInto(outUint8) {
    return this.postPipeline.readHdr10PackedInto(outUint8);
  }

  setFastPackMode(mode) {
    return this.postPipeline.setFastPackMode(mode);
  }

  readHdr10P010Into(outUint8) {
    return this.postPipeline.readHdr10P010Into(outUint8);
  }

  readSdrNv12Into(outUint8) {
    return this.postPipeline.readSdrNv12Into(outUint8);
  }

  _resolveActIndex(tNorm) {
    for (let i = 0; i < this.acts.length; i++) {
      const a = this.acts[i];
      const s = a.startRatio ?? i / this.acts.length;
      const e = a.endRatio ?? (i + 1) / this.acts.length;
      if (tNorm >= s && (tNorm < e || i === this.acts.length - 1)) return i;
    }
    return 0;
  }

  _resolveLyrics(t, tNorm) {
    const list = this.audioDriver.data?.lyrics || [];
    const duration = this.audioDriver.duration || 186;
    let current = null;
    let prev = null;
    let next = null;
    const active = [];

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const start = item.start ?? item.startSec ?? (i / Math.max(list.length, 1)) * duration;
      const end = item.end ?? item.endSec ?? start + 3.8;
      if (t >= start - 0.35 && t <= end + 0.55) {
        active.push({ ...item, start, end });
      }
      if (t >= start && t <= end) {
        current = { ...item, start, end };
        prev = i > 0 ? { ...list[i - 1] } : null;
        next = i < list.length - 1 ? { ...list[i + 1] } : null;
      } else if (!current && start > t && !next) {
        next = { ...item, start, end };
        prev = i > 0 ? { ...list[i - 1] } : null;
      }
    }

    const lineTime = current ? t - current.start : 0;
    const lineProgress = current ? clamp(lineTime / Math.max(current.end - current.start, 0.01), 0, 1) : 0;
    // 动态读取真实 act4 Drop 比例（未传入时回退 0.68）
    const act4 = this.acts?.[3];
    const dropR = act4?.startRatio ?? 0.68;
    const pDoomDefault = tNorm < dropR ? clamp(0.18 + smoothstep(0.05, Math.max(dropR - 0.03, 0.1), tNorm) * 0.81, 0, 0.99) : 0;
    const bloomMorphDefault = smoothstep(Math.max(dropR - 0.005, 0), Math.min(dropR + 0.025, 1), tNorm);

    return {
      current,
      prev,
      next,
      active,
      lineProgress,
      lineTime,
      pDoomValue: pDoomDefault,
      bloomMorph: bloomMorphDefault,
    };
  }

  renderFrame(tSec, frameIndex = 0) {
    const t0 = performance.now();
    const duration = Math.max(this.audioDriver.duration, 1);
    const t = clamp(Number(tSec) || 0, 0, duration);
    const tNorm = clamp(t / duration, 0, 1);

    const actIndex = this._resolveActIndex(tNorm);
    const act = this.acts[actIndex];
    const startR = act.startRatio ?? actIndex / this.acts.length;
    const endR = act.endRatio ?? (actIndex + 1) / this.acts.length;
    const actStartSec = startR * duration;
    const actEndSec = endR * duration;
    const actLocalTime = Math.max(0, t - actStartSec);
    const actLocalNorm = clamp((tNorm - startR) / Math.max(endR - startR, 1e-4), 0, 1);

    const beatAudio = this.audioDriver.sample(t);
    const shot = this.shotDirector.evaluate(t, frameIndex, beatAudio.audio);
    // V2 核心铁律：所有连续流动/旋翼/隧道深度统一由单调预积分 phaseCurve 驱动，0.12×~6.5× 零瞬移撕裂！
    const simTime = shot.energyPhase;
    const transition = evaluateTransition(t, this.actBoundaries);

    // 幕间色板切换（Act V 中非 GALLERY_FINALE 段落如 show-oh-oh 切片保持深空巴耳末四色激光，直到 GALLERY_FINALE 才切入钛白洁净室！）
    const isAct5LaserPhase = shot.act === 5 && shot.archetype !== 'GALLERY_FINALE';
    let palette = this.paletteManager.get(act.paletteId || 'abyssal');
    if (isAct5LaserPhase && (shot.archetype === 'STUTTER_STROBE' || shot.id === 'S54')) {
      const cycle = ['#FF0838', '#00F6FF', '#4B63F0', '#FFC400'];
      const sliceIdx = shot.chopIndex >= 0
        ? shot.chopIndex
        : Math.floor(shot.localTime / (60 / Math.max(this.audioDriver.bpm, 100)));
      palette = this.paletteManager.blend('supernova', 'supernova', 0, {
        dawnFactor: 0.0,
        isLight: false,
        primary: cycle[sliceIdx % 4],
        accent: cycle[(sliceIdx + 1) % 4],
      });
    } else if (isAct5LaserPhase) {
      const k = smoothstep(0.68, 1.0, shot.localNorm);
      palette = this.paletteManager.blend('supernova', 'dawn', k);
    } else if (actIndex < this.acts.length - 1) {
      const nextAct = this.acts[actIndex + 1];
      // Act IV -> V 保留暗底，交由 S55 尾段切白洁净室
      if (actIndex === 3 && (shot.id === 'S53' || shot.archetype !== 'GALLERY_FINALE')) {
        palette = this.paletteManager.get('supernova');
      } else {
        const remSec = actEndSec - t;
        const blendSpan = act.transitionOut === 'luminance_veil' ? 1.8 : 0.42;
        if (remSec < blendSpan) {
          const k = smoothstep(blendSpan, 0, remSec) * 0.5;
          palette = this.paletteManager.blend(act.paletteId, nextAct.paletteId, k);
        }
      }
    }
    if (actIndex > 0 && actIndex < 4) {
      const prevAct = this.acts[actIndex - 1];
      const blendSpan = prevAct.transitionOut === 'luminance_veil' ? 1.8 : 0.35;
      if (actLocalTime < blendSpan) {
        const k = 0.5 + smoothstep(0, blendSpan, actLocalTime) * 0.5;
        palette = this.paletteManager.blend(prevAct.paletteId, act.paletteId, k);
      }
    }

    const lyrics = this._resolveLyrics(t, tNorm);

    // 默认控制指令桶（每帧重置，保证绝对确定性！）
    const camCfg = { pos: [0, 0, 7.6], target: [0, 0, 0], fov: 40, roll: 0, dutchAngle: 0, shake: 0, beatPunch: 0.14 };
    const heroCfg = {
      visible: true,
      pos: [0, 0, 0],
      rot: [0.1, simTime * 0.25, 0],
      scale: 1.0,
      orbital1s: 1.0,
      orbital2p: 0.0,
      orbital3d: 0.0,
      shellFold: 0.5,
      shellOpacity: 0.72,
      refractionStrength: 0.75,
      dispersion: 0.72,
      energy: 0.85,
      causticsIntensity: 0.75,
      accretionMode: 0.0,
      fragmentBurst: 0.0,
      dropletMode: 0.0,
      ringVisible: 0.8,
      ringSpeed: 0.45,
      ringTilt: 0.25,
      ringScale: 1.0,
      coreColor: null,
      ringColor: null,
      raymarchSteps: this.width >= 3000 ? 84 : 56,
    };
    const partCfg = {
      visible: true,
      mode: 'singularity',
      countRatio: 0.48,
      spread: 1.0,
      swirl: 0.45,
      attractorStrength: 0.0,
      shockwave: 0.0,
      speed: 0.8,
      size: 1.15,
      opacity: 0.72,
      burstOrigin: [0, 0, 0],
      dawnLift: 0.0,
    };
    const nebCfg = {
      intensity: 0.82,
      density: 0.72,
      warp: 0.58,
      coreGlow: 0.9,
      starIntensity: 1.0,
      starWarp: 0.0,
      godRays: 0.25,
      godRayAngle: 0.62,
      dawnFactor: palette.dawnFactor,
      horizonY: 0.42,
      dustAmount: 0.8,
      planeBOpacity: 1.0,
      planeBBlur: 0.0,
    };
    const postCfg = {
      exposure: palette.exposure,
      bloomStrength: palette.bloomStrength,
      bloomThreshold: palette.bloomThreshold,
      anamorphicStrength: palette.anamorphicStrength,
      anamorphicColor: palette.anamorphicColor,
      chromaticAberration: 0.0008 + beatAudio.audio.snare * 0.0005,
      radialBlur: 0.0,
      vignette: 0.30,
      grainStrength: 0.0,
      whiteFlash: 0.0,
      vacuumDim: 0.0,
      planeFBlend: 0.075,
      depthMaskOpacity: 0.92,
    };
    let letterboxAspect = this.letterboxCtrl.computeDefaultAspect(actIndex, actLocalNorm, actLocalTime, beatAudio.audio.tension);
    let letterboxStroke = null;
    let paletteOverride = null;
    let worldMeta = { worldId: '', hideDefaultPrism: false, showPlaneB: false };
    let postSpeedLinesSet = false;

    const controls = {
      setCamera: (o) => Object.assign(camCfg, o),
      setHero: (o) => {
        Object.assign(heroCfg, o);
        if (o && o.visible === false) worldMeta.hideDefaultPrism = true;
      },
      setParticles: (o) => Object.assign(partCfg, o),
      setNebula: (o) => Object.assign(nebCfg, o),
      setPost: (o) => {
        if (!o) return;
        Object.assign(postCfg, o);
        if (o.speedLines !== undefined) postSpeedLinesSet = true;
      },
      setWorld: (o) => {
        if (!o) return;
        if (o.worldId !== undefined) worldMeta.worldId = String(o.worldId);
        if (o.showPlaneB !== undefined) worldMeta.showPlaneB = Boolean(o.showPlaneB);
        if (o.hideDefaultPrism !== undefined) {
          worldMeta.hideDefaultPrism = Boolean(o.hideDefaultPrism);
          if (worldMeta.hideDefaultPrism) heroCfg.visible = false;
        }
        if (typeof o.defaultPrismScale === 'number') {
          heroCfg.scale = o.defaultPrismScale;
        }
      },
      setLetterbox: (aspect, opts) => {
        if (typeof aspect === 'number') letterboxAspect = aspect;
        if (opts && opts.frameStrokeAlpha !== undefined) letterboxStroke = opts.frameStrokeAlpha;
      },
      setPaletteOverride: (o) => {
        paletteOverride = Object.assign(paletteOverride || {}, o);
      },
      setNarrative: (o) => {
        if (o.pDoomValue !== undefined) lyrics.pDoomValue = o.pDoomValue;
        if (o.bloomMorph !== undefined) lyrics.bloomMorph = o.bloomMorph;
      },
    };

    const letterboxPre = this.letterboxCtrl.computeState(letterboxAspect, this.width, this.height, letterboxStroke, actIndex);

    const state = {
      t,
      frameIndex,
      fps: this.fps,
      duration,
      tNorm,
      simTime,
      actId: act.id,
      actIndex,
      actLocalTime,
      actLocalNorm,
      actProgress: actLocalNorm,
      actStartSec,
      actEndSec,
      bpm: this.audioDriver.bpm,
      beatDuration: beatAudio.beatDuration,
      beatIndex: beatAudio.beatIndex,
      beatPhase: beatAudio.beatPhase,
      barIndex: beatAudio.barIndex,
      barPhase: beatAudio.barPhase,
      isDownbeat: beatAudio.isDownbeat,
      beatPulse: beatAudio.beatPulse,
      audio: beatAudio.audio,
      paletteId: palette.id,
      palette,
      width: this.width,
      height: this.height,
      refWidth: 3840,
      refHeight: 2160,
      scale: this.height / 2160,
      hdrMode: this.hdrMode,
      letterbox: letterboxPre,
      lyrics,
      transition,
      shot,
      archetype: shot.archetype,
      typoMode: shot.typoMode,
      energyPhase: shot.energyPhase,
      energySpeed: shot.speedMult,
      speedMult: shot.speedMult,
      impactMode: shot.impactMode,
      impactAmt: shot.impactAmt,
      impact: shot.impact,
      kickStrike: shot.kickStrike,
      kickPulse: shot.kickStrike,
      snareStrike: shot.snareStrike,
      snarePulse: shot.snareStrike,
      keywordStrike: shot.keywordStrike,
      keywordHits: this.shotDirector.keywordHits,
      outroVocalChops: {
        main: this.shotDirector.outroChopsMain || [],
        sub: this.shotDirector.outroChopsSub || [],
      },
      worldId: '',
      data: this.audioDriver.data,
      controls,
    };

    // 显隐各幕 3D 组并执行活跃幕 update
    for (let i = 0; i < this.actGroups.length; i++) {
      this.actGroups[i].visible = i === actIndex;
    }
    try {
      act.update?.(state);
    } catch (err) {
      console.error(`[mv-engine] act.update 异常 (${act.id}):`, err);
    }

    // 应用 act 可能覆写的 palette（但保护 Act V show-oh-oh 激光切片不被 act5 提前染白！）与 V2 遮幅
    if (paletteOverride && !isAct5LaserPhase) {
      palette = this.paletteManager.blend(palette.id, palette.id, 0, paletteOverride);
      state.palette = palette;
      state.paletteId = palette.id;
      if (paletteOverride.dawnFactor !== undefined && nebCfg.dawnFactor === 0) {
        nebCfg.dawnFactor = paletteOverride.dawnFactor;
      }
    }
    if (isAct5LaserPhase) {
      nebCfg.dawnFactor = palette.dawnFactor;
    }
    if (shot.targetAspect !== null && shot.targetAspect !== undefined) {
      letterboxAspect = shot.targetAspect;
    }
    const letterbox = this.letterboxCtrl.computeState(letterboxAspect, this.width, this.height, letterboxStroke, actIndex);
    state.letterbox = letterbox;

    // 1. 更新 V2 摄像机姿态（12 Archetype + 临界阻尼鼓点冲击弹簧）
    this.cameraRig.apply(camCfg, t, beatAudio.audio, shot);

    // 2. 绘制 4K 离屏排版 Canvas2D（Plane B / Plane F Behind / Plane F / HUD）
    const pp = this.postPipeline;
    pp.clearLayer(pp.planeB);
    try {
      this.lyricLayer.drawPlaneB?.(pp.planeB.ctx, state);
    } catch (err) {
      console.error('[mv-engine] drawPlaneB 异常:', err);
    }
    pp.flushLayer(pp.planeB);

    pp.clearLayer(pp.planeFBehind);
    if (typeof this.lyricLayer.drawPlaneFBehind === 'function') {
      try {
        this.lyricLayer.drawPlaneFBehind(pp.planeFBehind.ctx, state);
      } catch (err) {
        console.error('[mv-engine] drawPlaneFBehind 异常:', err);
      }
    }
    pp.flushLayer(pp.planeFBehind);

    pp.clearLayer(pp.planeF);
    try {
      this.lyricLayer.drawPlaneF?.(pp.planeF.ctx, state);
    } catch (err) {
      console.error('[mv-engine] drawPlaneF 异常:', err);
    }
    pp.flushLayer(pp.planeF);

    pp.clearLayer(pp.hud);
    try {
      this.hudLayer.draw?.(pp.hud.ctx, state);
    } catch (err) {
      console.error('[mv-engine] hud.draw 异常:', err);
    }
    pp.flushLayer(pp.hud);

    // 线性颜色准备
    const cBg = this.paletteManager.toLinearVec3(palette.bg, this._tmpColorA);
    const cShadow = this.paletteManager.toLinearVec3(palette.shadow, this._tmpColorB);
    const cPrim = this.paletteManager.toLinearVec3(palette.primary, this._tmpColorC);
    const cSec = this.paletteManager.toLinearVec3(palette.secondary, this._tmpColorD);
    const cAcc = this.paletteManager.toLinearVec3(palette.accent, this._tmpColorE);
    const cFlare = this.paletteManager.toLinearVec3(postCfg.anamorphicColor || palette.anamorphicColor, this._tmpColorF);

    // 3. Pass 1: 渲染星云 + 黑体星空 + Plane B 巨构文字 -> RT_Back (RGBA16F)
    const nu = this.nebulaMat.uniforms;
    nu.uTime.value = t;
    nu.uSimTime.value = simTime;
    nu.uBgColor.value.copy(cBg);
    nu.uShadowColor.value.copy(cShadow);
    nu.uPrimaryColor.value.copy(cPrim);
    nu.uSecondaryColor.value.copy(cSec);
    nu.uAccentColor.value.copy(cAcc);
    const useHeroPrism = heroCfg.visible !== false && !worldMeta.hideDefaultPrism;
    const warpSpeedWorlds = new Set(['fiber_canyon', 'tokamak_tunnel', 'fractal_cascade', 'star_turn', 'dawn_brush']);
    const curWId = worldMeta.worldId || state.worldId || '';
    const v3SpeedLines = palette.dawnFactor > 0.5
      ? 0.0
      : postSpeedLinesSet
      ? clamp(Number(postCfg.speedLines) || 0, 0, 1.0)
      : !useHeroPrism
      ? (warpSpeedWorlds.has(curWId) ? shot.speedLines * 0.28 : 0.0)
      : shot.speedLines;

    nu.uIntensity.value = shot.id === 'S47' ? 0.14 : (shot.id === 'S48' || shot.id === 'S49' ? nebCfg.intensity * 0.68 : nebCfg.intensity);
    nu.uDensity.value = nebCfg.density;
    nu.uWarp.value = nebCfg.warp;
    nu.uCoreGlow.value = shot.id === 'S47'
      ? 0.08
      : (shot.id === 'S48' || shot.id === 'S49')
      ? 0.04
      : shot.id === 'S54'
      ? nebCfg.coreGlow * 0.35
      : nebCfg.coreGlow * (0.9 + shot.energy * 0.35);
    nu.uStarIntensity.value = shot.id === 'S47' ? 0.18 : nebCfg.starIntensity;
    // V3 #119：跟随 v3SpeedLines 而非原始 shot.speedLines，彻底消除月球/圆月洞门背后的放射星线！
    nu.uStarWarp.value = Math.max(nebCfg.starWarp ?? 0.0, v3SpeedLines * 0.65);
    nu.uGodRays.value = nebCfg.godRays;
    nu.uGodRayAngle.value = nebCfg.godRayAngle;
    nu.uDawnFactor.value = Math.max(palette.dawnFactor, nebCfg.dawnFactor ?? 0);
    nu.uHorizonY.value = nebCfg.horizonY;
    nu.uDustAmount.value = nebCfg.dustAmount;
    nu.uCamRot.value.copy(this.cameraRig.camRotMat);
    nu.uCamFov.value = this.camera.fov;
    nu.uAudioEnergy.value = beatAudio.audio.energy;
    nu.uAudioBass.value = beatAudio.audio.bass;
    nu.uAudioVocal.value = beatAudio.audio.vocalRms;
    nu.uAudioCentroid.value = beatAudio.audio.spectralCentroid;
    // V3：若专属 3D 奇观世界已接管（hideDefaultPrism），柔退 2D 叠加六边隧道与日冕光圈以免喧宾夺主（允许 nebCfg 显式覆写！）
    const rawTunnel = nebCfg.tunnelAmount !== undefined ? nebCfg.tunnelAmount : (useHeroPrism ? shot.tunnelAmount : shot.tunnelAmount * 0.18);
    const rawRim = nebCfg.rimBacklight !== undefined ? nebCfg.rimBacklight : (useHeroPrism ? shot.rimBacklight : shot.rimBacklight * 0.22);
    nu.uTunnelAmount.value = palette.dawnFactor > 0.5 ? 0.0 : rawTunnel;
    nu.uRimBacklight.value = palette.dawnFactor > 0.5 ? 0.0 : rawRim;
    // V3 #114/#115：3D 奇观世界隐藏默认棱镜时自动关闭 Plane B 幽灵线框字，杜绝瞳孔/月球背后穿帮！
    nu.uPlaneBOpacity.value = (!useHeroPrism && !worldMeta.showPlaneB) ? 0.0 : (nebCfg.planeBOpacity ?? 1.0);
    nu.uPlaneBBlur.value = nebCfg.planeBBlur ?? 0.0;

    this.renderer.setRenderTarget(pp.rtBack);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.nebulaScene, this.orthoCam);

    // 4. Pass 2: 拷贝 RT_Back 到 RT_Scene 基底
    this.renderer.setRenderTarget(pp.rtScene);
    this.renderer.clear(true, true, false);
    this.copyMat.uniforms.uTex.value = pp.rtBack.texture;
    this.renderer.render(this.copyScene, this.orthoCam);

    // 5. 渲染活跃幕 3D 建筑几何（actGroup；V4 按暗/亮幕自适应 PMREM 棚拍环境反射强度）
    this.rootScene.environmentIntensity = palette.dawnFactor > 0.5 ? 0.78 : (shot.id === 'S47' ? 0.18 : 1.05);
    this.renderer.render(this.rootScene, this.camera);

    // 6. 氢星棱镜单体 SDF Raymarching（V3：hideDefaultPrism 时彻底跳过 Pass 6a/6b 释放 RTX 3090 算力给 3D 奇观世界！）
    const hu = this.heroMat.uniforms;
    if (!useHeroPrism) {
      this.renderer.setRenderTarget(pp.rtHeroMask);
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.clear(true, false, false);
    } else {
    this._tmpHeroEuler.set(heroCfg.rot[0] || 0, heroCfg.rot[1] || 0, heroCfg.rot[2] || 0);
    this._tmpHeroQuat.setFromEuler(this._tmpHeroEuler);
    this._tmpHeroMat4.makeRotationFromQuaternion(this._tmpHeroQuat);
    this._tmpHeroRot.setFromMatrix4(this._tmpHeroMat4);
    this._tmpHeroInvRot.copy(this._tmpHeroRot).transpose();

    hu.uTime.value = t;
    hu.uSimTime.value = simTime;
    hu.uCamPos.value.copy(this.camera.position);
    hu.uCamRight.value.copy(this.cameraRig.camRight);
    hu.uCamUp.value.copy(this.cameraRig.camUp);
    hu.uCamForward.value.copy(this.cameraRig.camForward);
    hu.uCamFov.value = this.camera.fov;
    hu.uHeroPos.value.set(heroCfg.pos[0] || 0, heroCfg.pos[1] || 0, heroCfg.pos[2] || 0);
    hu.uHeroRot.value.copy(this._tmpHeroRot);
    hu.uHeroInvRot.value.copy(this._tmpHeroInvRot);
    hu.uHeroScale.value = (heroCfg.scale ?? 1.0) * (shot.cameraPreset?.heroScale ?? 1.0);
    hu.uVisible.value = heroCfg.visible ? 1.0 : 0.0;
    hu.uOrbital1s.value = heroCfg.orbital1s ?? 1.0;
    hu.uOrbital2p.value = heroCfg.orbital2p ?? 0.0;
    hu.uOrbital3d.value = heroCfg.orbital3d ?? 0.0;
    const isDropPoster = shot.id === 'S48' || shot.id === 'S49';
    hu.uShellFold.value = heroCfg.shellFold ?? 0.5;
    hu.uShellOpacity.value = isDropPoster ? 0.0 : (heroCfg.shellOpacity ?? 0.72);
    hu.uRefractionStrength.value = isDropPoster ? 0.0 : (heroCfg.refractionStrength ?? 0.75);
    hu.uDispersion.value = (heroCfg.dispersion ?? 0.72) * (1.0 + shot.kickDecay * 0.28);
    // S48–S49 完全掏空中央雾球留给 0.04 nits 黑曜虚空与外圈三色炸裂环；S54 压柔粉白芯保住深曜切面反差！
    hu.uEnergy.value = shot.id === 'S47'
      ? lerp(0.55, 0.14, shot.localNorm)
      : isDropPoster
      ? 0.0
      : shot.id === 'S54'
      ? Math.min((heroCfg.energy ?? 0.75) * 0.42, 0.48)
      : (heroCfg.energy ?? 0.85) * (0.9 + shot.energy * 0.45 + shot.kickDecay * 0.35);
    hu.uCausticsIntensity.value = isDropPoster ? 0.12 : (heroCfg.causticsIntensity ?? 0.75);
    hu.uAccretionMode.value = shot.act === 3 && shot.id !== 'S47' ? Math.max(heroCfg.accretionMode ?? 0.0, 0.65) : (heroCfg.accretionMode ?? 0.0);
    hu.uFragmentBurst.value = isDropPoster ? Math.max(heroCfg.fragmentBurst ?? 0.0, 0.92) : (heroCfg.fragmentBurst ?? 0.0);
    hu.uDropletMode.value = isAct5LaserPhase ? 0.0 : (heroCfg.dropletMode ?? 0.0);
    hu.uDawnFactor.value = palette.dawnFactor;
    hu.uHdrBoost.value = this.hdrMode === 'hdr10' ? 1.0 : 0.0;
    hu.uSilhouetteMode.value = palette.dawnFactor > 0.5 ? 0.0 : (shot.archetype === 'SILHOUETTE_RIM' ? 0.90 : 0.0);
    hu.uRingVisible.value = heroCfg.ringVisible ?? 0.8;
    // V2：uSimTime 已为单调预积分 phaseCurve，故此处使用恒定基系数，0.12×~6.5× 自由暴冲且绝无瞬移！
    hu.uRingSpeed.value = 0.72 * (shot.cameraPreset?.ringBoost ?? 1.0);
    hu.uRingTilt.value = heroCfg.ringTilt ?? 0.25;
    hu.uRingScale.value = heroCfg.ringScale ?? 1.0;

    if (heroCfg.coreColor) {
      this.paletteManager.toLinearVec3(heroCfg.coreColor, hu.uCoreColor.value);
    } else {
      hu.uCoreColor.value.copy(cPrim).lerp(new THREE.Vector3(1, 0.96, 0.9), 0.52);
    }
    if (heroCfg.ringColor) {
      this.paletteManager.toLinearVec3(heroCfg.ringColor, hu.uRingColor.value);
    } else {
      hu.uRingColor.value.copy(cPrim).lerp(new THREE.Vector3(0.86, 0.91, 0.98), 0.55);
    }
    hu.uPrimaryColor.value.copy(cPrim);
    hu.uSecondaryColor.value.copy(cSec);
    hu.uAccentColor.value.copy(cAcc);
    hu.uAudioKick.value = beatAudio.audio.kick;
    hu.uAudioSnare.value = beatAudio.audio.snare;
    hu.uAudioHihat.value = beatAudio.audio.hihat;
    hu.uAudioVocal.value = beatAudio.audio.vocalRms;
    hu.uAudioCentroid.value = beatAudio.audio.spectralCentroid;
    hu.uRaySteps.value = heroCfg.raymarchSteps ?? (this.width >= 3000 ? 84 : 56);

    // 6a. RT_HeroMask 输出（供 Plane F Behind 穿插遮挡）
    hu.uMaskOnly.value = 1;
    this.renderer.setRenderTarget(pp.rtHeroMask);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.heroScene, this.orthoCam);

    // 6b. 完整 HDR 氢星棱镜渲染到 RT_Scene
    hu.uMaskOnly.value = 0;
    this.renderer.setRenderTarget(pp.rtScene);
    this.renderer.render(this.heroScene, this.orthoCam);
    }

    // 7. 百万级 Curl-Noise 粒子与速度拖尾光丝叠加到 RT_Scene
    if (partCfg.visible !== false) {
      const modeVal = palette.dawnFactor < 0.25 && shot.act === 5 ? 3 : (PARTICLE_MODE_MAP[partCfg.mode] ?? 0);
      const pu = this.pointsMat.uniforms;
      pu.uTime.value = t;
      pu.uSimTime.value = simTime;
      pu.uMode.value = modeVal;
      pu.uSpread.value = partCfg.spread ?? 1.0;
      pu.uSwirl.value = partCfg.swirl ?? 0.45;
      pu.uAttractor.value = partCfg.attractorStrength ?? 0.0;
      pu.uShockwave.value = Math.min((partCfg.shockwave ?? 0.0) + shot.kickDecay * 0.22, 0.55);
      // V2：uSimTime 已为单调预积分 phaseCurve，粒子流速与鼓点 0.12×~6.5× 完美同步且零瞬移！
      pu.uSpeed.value = 0.85;
      pu.uSize.value = partCfg.size ?? 1.15;
      pu.uOpacity.value = shot.id === 'S47' ? 0.14 : (partCfg.opacity ?? 0.72) * (0.85 + shot.energy * 0.28);
      pu.uCountRatio.value = shot.id === 'S47' ? 0.16 : clamp(Math.max(partCfg.countRatio ?? 0.45, shot.energy * 0.72), 0, 1);
      pu.uDawnLift.value = palette.dawnFactor;
      const bo = partCfg.burstOrigin || [0, 0, 0];
      pu.uBurstOrigin.value.set(bo[0], bo[1], bo[2]);
      pu.uPrimaryColor.value.copy(cPrim);
      pu.uSecondaryColor.value.copy(cSec);
      pu.uAccentColor.value.copy(cAcc);
      pu.uAudioKick.value = clamp(Math.max(beatAudio.audio.kick, shot.kickDecay), 0, 1.2);
      pu.uAudioSnare.value = beatAudio.audio.snare;
      pu.uAudioHihat.value = beatAudio.audio.hihat;
      pu.uAudioVocal.value = beatAudio.audio.vocalRms;
      pu.uAudioCentroid.value = beatAudio.audio.spectralCentroid;
      pu.uFocusDist.value = this.camera.position.length();
      pu.uPixelRatio.value = this.height / 1080;

      const su = this.streaksMat.uniforms;
      su.uSimTime.value = simTime;
      su.uMode.value = modeVal;
      su.uSpread.value = partCfg.spread ?? 1.0;
      su.uSpeed.value = 0.95;
      su.uOpacity.value = shot.id === 'S47' ? 0.0 : (partCfg.opacity ?? 0.72) * (0.72 + v3SpeedLines * 0.45);
      su.uCountRatio.value = clamp(Math.max(partCfg.countRatio ?? 0.45, v3SpeedLines * 0.85), 0, 1);
      su.uShockwave.value = Math.min((partCfg.shockwave ?? 0.0) + shot.kickDecay * 0.25, 0.55);
      su.uPrimaryColor.value.copy(cPrim);
      su.uSecondaryColor.value.copy(cSec);
      su.uAccentColor.value.copy(cAcc);
      su.uAudioKick.value = clamp(Math.max(beatAudio.audio.kick, shot.kickDecay), 0, 1.2);
      su.uWarpStreak.value = (palette.dawnFactor > 0.5 || (!useHeroPrism && !warpSpeedWorlds.has(curWId)))
        ? 0.0
        : (shot.archetype === 'PRISM_FLYTHROUGH' ? 1.0 : v3SpeedLines * 0.65);

      this.renderer.render(this.particleScene, this.camera);
    }

    // 8. 10 阶 HDR 后处理与 V2 燃系动态打击（Whip Pan / Zoom Punch / Speed Lines / Impact Frame / HDR10 1180 nits！）
    postCfg.whipBlur = shot.whipBlur;
    postCfg.whipDir = shot.whipDir;
    postCfg.zoomPunch = shot.zoomPunch;
    postCfg.speedLines = v3SpeedLines;
    postCfg.speedLineColor = [
      Math.min(cPrim.x * 1.35 + 0.12, 1.8),
      Math.min(cPrim.y * 1.35 + 0.12, 1.8),
      Math.min(cPrim.z * 1.35 + 0.12, 1.8),
    ];
    postCfg.impactMode = shot.impactMode;
    postCfg.impactAmt = shot.impactAmt;
    postCfg.takeoverText = shot.typoMode === 'full_takeover' ? 1.0 : 0.0;
    postCfg.whiteFlash = Math.max(postCfg.whiteFlash ?? 0.0, shot.flashCut * 0.48);
    postCfg.vacuumDim = Math.max(
      postCfg.vacuumDim ?? 0.0,
      shot.dropVacuum,
      shot.id === 'S47' ? smoothstep(0.15, 0.96, shot.localNorm) * 0.72 : 0.0
    );
    postCfg.chromaticAberration = Math.max(postCfg.chromaticAberration ?? 0.001, 0.0009 + shot.kickDecay * 0.0014 + shot.zoomPunch * 0.0012);
    postCfg.hdrPeakGain = palette.dawnFactor > 0.5 ? 0.98 : lerp(1.22, 2.35, shot.hdrPeakNorm);
    pp.runPostAndComposite(postCfg, transition, letterbox, palette, t, frameIndex, cFlare, this.hdrMode);

    this.lastRenderMs = performance.now() - t0;
    const resolvedWorldId = worldMeta.worldId || state.worldId || '';
    state.worldId = resolvedWorldId;
    this.lastState = state;
    this.lastMeta = {
      width: this.width,
      height: this.height,
      t,
      frameIndex,
      actId: state.actId,
      actName: act.name,
      shotId: shot.id,
      worldId: resolvedWorldId,
      hideDefaultPrism: !useHeroPrism,
      archetype: shot.archetype,
      typoMode: shot.typoMode,
      energyPhase: Number(shot.energyPhase.toFixed(3)),
      speedMult: Number(shot.speedMult.toFixed(3)),
      impactMode: shot.impactMode,
      paletteId: state.paletteId,
      letterboxAspect: letterbox.aspect,
      exposure: postCfg.exposure ?? palette.exposure,
      bloomStrength: postCfg.bloomStrength ?? palette.bloomStrength,
      transitionType: shot.transition,
      dawnFactor: palette.dawnFactor,
      lyricEn: lyrics.current?.en || '',
      renderMs: Number(this.lastRenderMs.toFixed(2)),
    };

    if (this.debugOverlay && this._debugEl) {
      this._debugEl.textContent = `${this.width}x${this.height} | ${state.actId} | ${shot.id}${resolvedWorldId ? '/' + resolvedWorldId : ''} | t=${t.toFixed(2)}s f=${frameIndex} | matte=${letterbox.aspect.toFixed(2)}:1 | ${this.lastRenderMs.toFixed(1)}ms | err=${this.shaderErrors.length}`;
    }
  }

  getStats() {
    const info = this.renderer.info;
    return {
      width: this.width,
      height: this.height,
      frameIndex: this.lastState?.frameIndex ?? 0,
      t: this.lastState?.t ?? 0,
      actId: this.lastState?.actId ?? '',
      actName: this.lastMeta?.actName ?? '',
      shotId: this.lastMeta?.shotId ?? '',
      worldId: this.lastMeta?.worldId ?? '',
      hideDefaultPrism: this.lastMeta?.hideDefaultPrism ?? false,
      archetype: this.lastMeta?.archetype ?? '',
      typoMode: this.lastMeta?.typoMode ?? '',
      shotCount: this.shotDirector?.shots?.length ?? 0,
      shotSource: this.shotDirector?.hasExternalData ? 'shot_list_v2.json' : 'fallback_v2',
      paletteId: this.lastState?.paletteId ?? '',
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      particles: Math.round(POINT_COUNT * (this.pointsMat?.uniforms.uCountRatio.value ?? 0)) + Math.round(STREAK_COUNT * (this.streaksMat?.uniforms.uCountRatio.value ?? 0)),
      maxParticles: POINT_COUNT + STREAK_COUNT,
      shaderErrors: this.shaderErrors.slice(),
      consoleErrors: this.consoleErrors.slice(),
      loadedFonts: this.loadedFonts.slice(),
      renderMs: Number(this.lastRenderMs.toFixed(2)),
      gpuInfo: this.gpuInfo,
    };
  }

  captureMeta() {
    return this.lastMeta || {};
  }

  getFramePNGDataUrl() {
    this.renderer.getContext().finish();
    return this.canvas.toDataURL('image/png');
  }

  /**
   * 纯数学无头导出全片 4,701 帧 3D 核心主体摄像机局部空间声源追踪（ZERO GPU/Canvas2D 开销）
   * 坐标系约定与 MIT KEMAR HRIR 统一：正前 0°，右侧 +az，左侧 -az，上方 +el，下方 -el。
   */
  exportAudioTracking(totalFrames = 4701, fps = 30) {
    const duration = Math.max(this.audioDriver.duration || 156.68, 1);
    const cam = this.camera;
    const prevAspect = cam.aspect;
    cam.aspect = 16 / 9;
    cam.updateProjectionMatrix();

    const tmpWorld = new THREE.Vector3();
    const tmpCam = new THREE.Vector3();
    const tmpNdc = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpFwd = new THREE.Vector3();

    const projectPoint = (label, v3) => {
      tmpWorld.copy(v3);
      tmpCam.copy(tmpWorld).applyMatrix4(cam.matrixWorldInverse);
      const fwd = -tmpCam.z;
      const horiz = Math.hypot(tmpCam.x, fwd);
      const azDeg = Math.atan2(tmpCam.x, fwd) * (180 / Math.PI);
      const elDeg = Math.atan2(tmpCam.y, Math.max(horiz, 1e-4)) * (180 / Math.PI);
      const dist = Math.max(0.1, tmpCam.length());
      tmpNdc.copy(tmpWorld).project(cam);
      const r2 = (n) => (Number.isFinite(n) ? Number(n.toFixed(2)) : 0);
      const r3 = (n) => (Number.isFinite(n) ? Number(n.toFixed(3)) : 0);
      return {
        label,
        azDeg: r2(azDeg),
        elDeg: r2(elDeg),
        dist: r2(dist),
        screenX: r3(clamp(tmpNdc.x, -4, 4)),
        screenY: r3(clamp(tmpNdc.y, -4, 4)),
        worldPos: [r2(tmpWorld.x), r2(tmpWorld.y), r2(tmpWorld.z)],
      };
    };

    const findWorldGroup = (actGroup, worldId) => {
      if (!actGroup) return null;
      if (worldId) {
        const byName = actGroup.getObjectByName(`world_${worldId}`) || actGroup.getObjectByName(worldId);
        if (byName) return byName;
      }
      for (const ch of actGroup.children || []) {
        if (ch.visible && ch.isGroup && ch.userData?.audioTrackPoints) return ch;
      }
      for (const ch of actGroup.children || []) {
        if (ch.visible && ch.isGroup && ch.children.length > 0) return ch;
      }
      return actGroup;
    };

    const toWorldPos = (obj, out) => {
      if (!obj) return null;
      obj.getWorldPosition(out);
      return out;
    };

    const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
    const sstep = (e0, e1, x) => {
      const k = clamp01((x - e0) / Math.max(e1 - e0, 1e-5));
      return k * k * (3 - 2 * k);
    };
    const eio3 = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    const eoutExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));

    const frames = new Array(totalFrames);
    const worldSourceMode = {};
    const zero = new THREE.Vector3(0, 0, 0);

    for (let f = 0; f < totalFrames; f++) {
      const t = clamp(f / fps, 0, duration);
      const tNorm = clamp(t / duration, 0, 1);
      const actIndex = this._resolveActIndex(tNorm);
      const act = this.acts[actIndex];
      const startR = act.startRatio ?? actIndex / this.acts.length;
      const endR = act.endRatio ?? (actIndex + 1) / this.acts.length;
      const actStartSec = startR * duration;
      const actEndSec = endR * duration;
      const actLocalTime = Math.max(0, t - actStartSec);
      const actLocalNorm = clamp((tNorm - startR) / Math.max(endR - startR, 1e-4), 0, 1);

      const beatAudio = this.audioDriver.sample(t);
      const shot = this.shotDirector.evaluate(t, f, beatAudio.audio);
      const simTime = shot.energyPhase;
      const camCfg = { pos: [0, 0, 7.6], target: [0, 0, 0], fov: 46, roll: 0, useActCamera: false };
      const worldMeta = { worldId: '', hideDefaultPrism: false, showPlaneB: false };
      const lyrics = this._resolveLyrics(t, tNorm);

      const noop = () => {};
      const controls = {
        setCamera: (o) => Object.assign(camCfg, o),
        setHero: noop,
        setParticles: noop,
        setNebula: noop,
        setPost: noop,
        setWorld: (o) => {
          if (o?.worldId !== undefined) worldMeta.worldId = String(o.worldId);
        },
        setLetterbox: noop,
        setPaletteOverride: noop,
        setNarrative: noop,
      };

      const state = {
        t,
        frameIndex: f,
        fps,
        duration,
        tNorm,
        simTime,
        actId: act.id,
        actIndex,
        actLocalTime,
        actLocalNorm,
        actProgress: actLocalNorm,
        actStartSec,
        actEndSec,
        bpm: this.audioDriver.bpm,
        beatDuration: beatAudio.beatDuration,
        beatIndex: beatAudio.beatIndex,
        beatPhase: beatAudio.beatPhase,
        barIndex: beatAudio.barIndex,
        barPhase: beatAudio.barPhase,
        isDownbeat: beatAudio.isDownbeat,
        beatPulse: beatAudio.beatPulse,
        audio: beatAudio.audio,
        paletteId: act.paletteId || 'abyssal',
        palette: this.paletteManager.get(act.paletteId || 'abyssal'),
        width: 3840,
        height: 2160,
        refWidth: 3840,
        refHeight: 2160,
        scale: 1,
        hdrMode: 'sdr',
        letterbox: { aspect: 2.39, barRatio: 0.12 },
        lyrics,
        transition: { active: false, progress: 0 },
        shot,
        archetype: shot.archetype,
        typoMode: shot.typoMode,
        energyPhase: shot.energyPhase,
        energySpeed: shot.speedMult,
        speedMult: shot.speedMult,
        impactMode: shot.impactMode,
        impactAmt: shot.impactAmt,
        impact: shot.impact,
        kickStrike: shot.kickStrike,
        kickPulse: shot.kickStrike,
        snareStrike: shot.snareStrike,
        snarePulse: shot.snareStrike,
        keywordStrike: shot.keywordStrike,
        keywordHits: this.shotDirector.keywordHits,
        outroVocalChops: {
          main: this.shotDirector.outroChopsMain || [],
          sub: this.shotDirector.outroChopsSub || [],
        },
        worldId: '',
        data: this.audioDriver.data,
        controls,
      };

      for (let i = 0; i < this.actGroups.length; i++) {
        this.actGroups[i].visible = i === actIndex;
      }
      act.update?.(state);
      this.cameraRig.apply(camCfg, t, beatAudio.audio, shot);
      cam.aspect = 16 / 9;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      const actGroup = this.actGroups[actIndex];
      actGroup.updateMatrixWorld(true);

      const wid = worldMeta.worldId || '';
      const wg = findWorldGroup(actGroup, wid);
      let primary = null;
      let secondary = null;
      let spreadDeg = 32;
      let roomSize = 0.7;
      let srcMode = 'origin_fallback';

      const tp = wg?.userData?.audioTrackPoints;
      if (tp && tp.primary) {
        const pArr = tp.primary.pos || tp.primary.position || [0, 0, 0];
        primary = projectPoint(tp.primary.label || 'primary', tmpPos.set(pArr[0], pArr[1], pArr[2]));
        if (tp.secondary) {
          const sArr = tp.secondary.pos || tp.secondary.position || [0, 0, 0];
          secondary = projectPoint(tp.secondary.label || 'secondary', tmpPos.set(sArr[0], sArr[1], sArr[2]));
        }
        spreadDeg = Number(tp.spreadDeg ?? 42);
        roomSize = Number(tp.roomSize ?? 0.45);
        srcMode = 'userData';
      } else if (wid === 'loss_canyon' && wg) {
        let ballObj = null;
        wg.traverse((ch) => {
          if (!ballObj && ch.isMesh && ch.geometry?.type === 'SphereGeometry') {
            const rad = ch.geometry.parameters?.radius ?? 0;
            if (rad > 0.25 && rad < 0.85) ballObj = ch;
          }
        });
        if (ballObj) {
          primary = projectPoint('loss_ball', toWorldPos(ballObj, tmpPos));
          srcMode = 'live_mesh';
        } else {
          primary = projectPoint('loss_canyon_center', zero);
        }
        spreadDeg = 38;
        roomSize = 0.82;
      } else if (wid === 'chinese_room') {
        const u = clamp01(shot.localNorm ?? 0);
        const camZ = 16.8 + (-22.5 - 16.8) * eio3(u);
        // 寻找距镜头前方最近的一道月门滑动双门
        let gateZ = 6.0;
        const gateZs = [10.0, 2.0, -6.0, -14.0];
        for (const gz of gateZs) {
          if (gz < camZ - 0.5) { gateZ = gz; break; }
        }
        const open = clamp01(1.0 - sstep(0.6, 10.6, camZ - gateZ));
        const slide = 0.24 + eoutExpo(open) * 4.55;
        primary = projectPoint('left_door', tmpPos.set(-2.12 - slide, 0, gateZ + 0.25));
        secondary = projectPoint('right_door', tmpPos.set(2.12 + slide, 0, gateZ + 0.25));
        spreadDeg = 28 + open * 44;
        roomSize = 0.78;
        srcMode = 'exact_formula';
      } else if (wid === 'shoggoth_mask') {
        const splitP = clamp01((t - 30.60) / 1.65);
        const split = eio3(splitP);
        primary = projectPoint('mask_left', tmpPos.set(-split * 3.85, -split * 1.15, split * 1.25));
        secondary = projectPoint('mask_right', tmpPos.set(split * 3.85, -split * 0.85, split * 1.4));
        spreadDeg = 22 + split * 48;
        roomSize = 0.76;
        srcMode = 'exact_formula';
      } else if (wid === 'periodic_monolith' && wg) {
        let hPos = null;
        wg.traverse((ch) => {
          if (!hPos && ch.isMesh && ch.geometry?.type === 'BoxGeometry') {
            const prm = ch.geometry.parameters || {};
            if (Math.abs((prm.height ?? 0) - 12.6) < 0.5) {
              ch.getWorldPosition(tmpPos);
              tmpPos.y += 5.0 * (ch.parent?.scale?.y ?? 1);
              hPos = tmpPos.clone();
            }
          }
        });
        primary = projectPoint('h_monolith', hPos || tmpPos.set(-6.0, 5.0, -3.5));
        spreadDeg = 34;
        roomSize = 0.85;
        srcMode = hPos ? 'live_mesh' : 'fallback_pos';
      } else if (wid === 'tokamak_tunnel') {
        const MAJOR_R = 24.0;
        const camAngle = Math.atan2(cam.position.z, cam.position.x);
        cam.getWorldDirection(tmpFwd);
        const tx = -Math.sin(camAngle);
        const tz = Math.cos(camAngle);
        const dirSign = tx * tmpFwd.x + tz * tmpFwd.z >= 0 ? 1 : -1;
        const lookAng = camAngle + dirSign * 0.42;
        primary = projectPoint('plasma_stream', tmpPos.set(Math.cos(lookAng) * (MAJOR_R - 0.15), 0, Math.sin(lookAng) * (MAJOR_R - 0.15)));
        spreadDeg = 56;
        roomSize = 0.92;
        srcMode = 'exact_formula';
      } else if (wid === 'tpu_moon_launch' && wg) {
        primary = projectPoint('moon', tmpPos.set(17.5, 19.5, -80.0));
        let podMesh = null;
        wg.traverse((ch) => {
          if (!podMesh && ch.isInstancedMesh && ch.count === 48 && ch.geometry?.type === 'BoxGeometry') {
            podMesh = ch;
          }
        });
        if (!podMesh) {
          wg.traverse((ch) => {
            if (!podMesh && ch.isInstancedMesh && ch.count >= 40 && ch.count <= 64) podMesh = ch;
          });
        }
        if (podMesh) {
          let sx = 0, sy = 0, sz = 0, cnt = 0;
          for (let i = 0; i < podMesh.count; i++) {
            podMesh.getMatrixAt(i, tmpMat);
            const e = tmpMat.elements;
            const sc = Math.hypot(e[0], e[1], e[2]);
            if (sc > 0.01) {
              sx += e[12]; sy += e[13]; sz += e[14]; cnt++;
            }
          }
          if (cnt > 0) {
            tmpPos.set(sx / cnt, sy / cnt, sz / cnt).applyMatrix4(podMesh.matrixWorld);
            secondary = projectPoint('tpu_fleet_centroid', tmpPos);
            srcMode = 'live_instanced';
          }
        }
        if (!secondary) {
          secondary = projectPoint('tpu_fleet_centroid', tmpPos.set(0, 6.0, -30.0));
          srcMode = 'fallback_pos';
        }
        spreadDeg = 46;
        roomSize = 0.95;
      } else if (wid === 'paperclip_mountain' && wg) {
        primary = projectPoint('paperclip_mountain', tmpPos.set(0, 1.2, 0));
        let blade = null;
        wg.traverse((ch) => {
          if (!blade && ch.isGroup && Math.abs(ch.rotation.z - Math.PI * 0.5) < 0.02 && Math.abs(ch.position.z - 0.65) < 0.05) {
            blade = ch;
          }
        });
        if (blade) {
          secondary = projectPoint('cyan_laser_blade', toWorldPos(blade, tmpPos));
          srcMode = 'live_mesh';
        } else {
          const isClearing = shot.id === 'S36' || t >= 97.32;
          const sweepP = isClearing ? clamp01(shot.localNorm ?? 0) : 0.08 * clamp01(shot.localNorm ?? 0);
          const sweepY = 8.8 + (-2.75 - 8.8) * sweepP;
          secondary = projectPoint('cyan_laser_blade', tmpPos.set(0, sweepY, 0.65));
          srcMode = 'exact_formula';
        }
        spreadDeg = 60;
        roomSize = 0.80;
      } else if (wid === 'spiral_fuse' && wg) {
        let sparkObj = null;
        wg.traverse((ch) => {
          if (!sparkObj && ch.isMesh && ch.geometry?.type === 'SphereGeometry' && ch.material?.isMeshBasicMaterial) {
            const rad = ch.geometry.parameters?.radius ?? 0;
            if (rad > 0.2 && rad < 0.5) sparkObj = ch;
          }
        });
        if (sparkObj) {
          primary = projectPoint('fuse_spark_head', toWorldPos(sparkObj, tmpPos));
          srcMode = 'live_mesh';
        } else {
          primary = projectPoint('fuse_spark_head', zero);
        }
        spreadDeg = 34;
        roomSize = 0.72;
      } else if (wid === 'nucleosynthesis') {
        const u = clamp01(shot.localNorm ?? 0);
        primary = projectPoint('he4_fusion_core', zero);
        spreadDeg = 54 + (14 - 54) * eio3(u);
        roomSize = 0.88 - u * 0.25;
        srcMode = 'exact_formula';
      } else if (wid === 'proton_gate_x4') {
        primary = projectPoint('proton_gate_center', zero);
        spreadDeg = shot.id === 'S47' ? 18 : 48;
        roomSize = shot.id === 'S47' ? 0.25 : 0.86;
        srcMode = 'camera_tracked';
      } else if (wid === 'bloom_flower') {
        const isBloom = shot.id === 'S49' || t >= 126.48;
        const u = clamp01(shot.localNorm ?? 0);
        const rawBloom = isBloom ? clamp01(t >= 126.48 ? (t - 126.48) / 1.15 : u) : 0.22 * u;
        primary = projectPoint('lotus_core', zero);
        spreadDeg = 18 + (68 - 18) * rawBloom;
        roomSize = 0.65 + rawBloom * 0.35;
        srcMode = 'exact_formula';
      } else if (wid === 'gemini_crown') {
        const id = shot.id || (t < 137.51 ? 'S52' : t < 140.29 ? 'S53' : t < 145.60 ? 'S54' : 'S55');
        const isChop = id === 'S54';
        const isHandoff = id === 'S55';
        const u = clamp01(shot.localNorm ?? 0);
        const orbSep = isHandoff ? 2.15 * (1 - sstep(0.35, 0.95, u)) : 2.15;
        const orbAng = state.energyPhase * (isChop ? 1.05 : 0.45);
        primary = projectPoint('star_cyan', tmpPos.set(Math.cos(orbAng) * orbSep, Math.sin(orbAng) * orbSep * 0.35, 0));
        secondary = projectPoint('star_gold', tmpPos.set(-Math.cos(orbAng) * orbSep, -Math.sin(orbAng) * orbSep * 0.35, 0));
        spreadDeg = isChop ? 64 : 46;
        roomSize = 0.90;
        srcMode = 'exact_formula';
      } else {
        primary = projectPoint(wid || act.id, zero);
        spreadDeg = 32;
        roomSize = 0.72;
        srcMode = 'camera_tracked';
      }

      if (wid && !worldSourceMode[wid]) worldSourceMode[wid] = srcMode;
      frames[f] = {
        frame: f,
        t: Number(t.toFixed(4)),
        shotId: shot.id || '',
        worldId: wid || act.id,
        primary,
        ...(secondary ? { secondary } : {}),
        spreadDeg: Number(spreadDeg.toFixed(1)),
        roomSize: Number(roomSize.toFixed(2)),
      };
    }

    cam.aspect = prevAspect;
    cam.updateProjectionMatrix();
    return {
      metadata: {
        totalFrames,
        fps,
        durationSec: Number((totalFrames / fps).toFixed(3)),
        convention: 'MIT KEMAR camera-space: front=0deg, right=+azDeg, left=-azDeg, up=+elDeg, down=-elDeg, NDC screenX/Y in [-1..1]',
        worldSourceMode,
      },
      frames,
    };
  }
}
