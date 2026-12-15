/**
 * 10 阶 HDR RGBA16F WebGL2 后处理管线
 * 含：RT_Back -> RT_Scene -> RT_HeroMask -> Anamorphic 拉丝眩光 -> 5 级 Dual-Kawase Bloom
 *     -> 4K 离屏 Plane B / Plane F Behind / Plane F / HUD Canvas2D 纹理 -> ACES 最终合成
 */

import * as THREE from 'three';
import {
  FULLSCREEN_VERT,
  BRIGHT_EXTRACT_FRAG,
  KAWASE_DOWN_FRAG,
  KAWASE_UP_FRAG,
  ANAMORPHIC_FRAG,
  FINAL_COMPOSITE_FRAG,
  FINAL_HDR10_FRAG,
  PACK_16BIT_FRAG,
  PACK_P010_FRAG,
  PACK_NV12_FRAG,
  HDR_STATS_STAGE1_FRAG,
  HDR_STATS_STAGE2_FRAG,
  SCRIM_MASK_FRAG,
} from '../shaders/post_shaders.js';

function createHDRTarget(w, h, renderer) {
  const isHalfFloatOK = renderer.capabilities.isWebGL2;
  const type = isHalfFloatOK ? THREE.HalfFloatType : THREE.UnsignedByteType;
  return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    type,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: true,
    stencilBuffer: false,
  });
}

function createCanvasLayer(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: true });
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.premultiplyAlpha = true;
  tex.colorSpace = THREE.NoColorSpace; // 保留原生 sRGB 数值供着色器精确解码
  return { canvas, ctx, tex };
}

export class PostPipeline {
  constructor(renderer, width, height) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this._initTargets(width, height);
    this._initCanvases(width, height);
    this._initMaterials();

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.finalMat);
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quadMesh);
  }

  _initTargets(w, h) {
    const r = this.renderer;
    this.rtBack = createHDRTarget(w, h, r);
    this.rtScene = createHDRTarget(w, h, r);
    this.rtHeroMask = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)), {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    // Dual-Kawase 5 级 HDR Bloom 金字塔（1/2, 1/4, 1/8, 1/16, 1/32）
    this.bloomDown = [];
    this.bloomUp = [];
    let bw = Math.max(2, Math.floor(w * 0.5));
    let bh = Math.max(2, Math.floor(h * 0.5));
    for (let i = 0; i < 5; i++) {
      const rt = createHDRTarget(bw, bh, r);
      rt.depthBuffer = false;
      this.bloomDown.push(rt);
      if (i < 4) {
        const up = createHDRTarget(bw, bh, r);
        up.depthBuffer = false;
        this.bloomUp.push(up);
      }
      bw = Math.max(2, Math.floor(bw * 0.5));
      bh = Math.max(2, Math.floor(bh * 0.5));
    }

    // 1/4 分辨率 Anamorphic 拉丝光学眩光缓冲
    this.rtAnamorphic = createHDRTarget(Math.max(2, Math.floor(w * 0.25)), Math.max(2, Math.floor(h * 0.25)), r);
    this.rtAnamorphic.depthBuffer = false;

    // HDR10 字幕暗垫超宽无痕高斯金字塔（1/4 -> 1/8 -> 1/16 -> 1/32 -> 1/64 -> 1/16，彻底消除贴字黑描边！）
    this.rtScrimA = createHDRTarget(Math.max(2, Math.floor(w * 0.25)), Math.max(2, Math.floor(h * 0.25)), r);
    this.rtScrimA.depthBuffer = false;
    this.rtScrimB = createHDRTarget(Math.max(2, Math.floor(w * 0.125)), Math.max(2, Math.floor(h * 0.125)), r);
    this.rtScrimB.depthBuffer = false;
    this.rtScrimC = createHDRTarget(Math.max(2, Math.floor(w * 0.0625)), Math.max(2, Math.floor(h * 0.0625)), r);
    this.rtScrimC.depthBuffer = false;
    this.rtScrimD = createHDRTarget(Math.max(2, Math.floor(w * 0.03125)), Math.max(2, Math.floor(h * 0.03125)), r);
    this.rtScrimD.depthBuffer = false;
    this.rtScrimOut = createHDRTarget(Math.max(2, Math.floor(w * 0.0625)), Math.max(2, Math.floor(h * 0.0625)), r);
    this.rtScrimOut.depthBuffer = false;

    // HDR10 16-bit 浮点 PQ 目标 + 16-bit MSB/LSB 无损回读打包目标
    this.rtHdr10 = createHDRTarget(w, h, r);
    this.rtHdr10.depthBuffer = false;
    this.rtPack16 = new THREE.WebGLRenderTarget(w, h * 2, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  _initCanvases(w, h) {
    this.planeB = createCanvasLayer(w, h);
    this.planeFBehind = createCanvasLayer(w, h);
    this.planeF = createCanvasLayer(w, h);
    this.hud = createCanvasLayer(w, h);
  }

  _initMaterials() {
    this.brightMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_EXTRACT_FRAG,
      uniforms: {
        uTex: { value: null },
        uThreshold: { value: 1.18 },
        uSoftKnee: { value: 0.45 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.kawaseDownMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_DOWN_FRAG,
      uniforms: {
        uTex: { value: null },
        uHalfPixel: { value: new THREE.Vector2(0.001, 0.001) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.kawaseUpMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: KAWASE_UP_FRAG,
      uniforms: {
        uTex: { value: null },
        uHalfPixel: { value: new THREE.Vector2(0.001, 0.001) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.anamorphicMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: ANAMORPHIC_FRAG,
      uniforms: {
        uTex: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 960, 1 / 540) },
        uThreshold: { value: 2.85 },
        uFlareTint: { value: new THREE.Vector3(0.7, 0.9, 1.0) },
        uStepScale: { value: 3.6 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.finalMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FINAL_COMPOSITE_FRAG,
      uniforms: {
        uSceneTex: { value: this.rtScene.texture },
        uBloomTex: { value: this.bloomUp[0].texture },
        uAnamorphicTex: { value: this.rtAnamorphic.texture },
        uMaskTex: { value: this.rtHeroMask.texture },
        uPlaneFTex: { value: this.planeF.tex },
        uPlaneFScrimTex: { value: this.rtScrimOut.texture },
        uPlaneFBehindTex: { value: this.planeFBehind.tex },
        uHudTex: { value: this.hud.tex },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uTime: { value: 0 },
        uFrameIndex: { value: 0 },
        uExposure: { value: 1.0 },
        uBloomStrength: { value: 0.34 },
        uAnamorphicStrength: { value: 0.32 },
        uChromaticAberration: { value: 0.0012 },
        uRadialBlur: { value: 0.0 },
        uVignette: { value: 0.32 },
        uGrainStrength: { value: 0.020 },
        uWhiteFlash: { value: 0.0 },
        uVacuumDim: { value: 0.0 },
        uDawnFactor: { value: 0.0 },
        uPlaneFBlend: { value: 0.075 },
        uDepthMaskOpacity: { value: 0.95 },
        uLift: { value: new THREE.Vector3(0, 0, 0) },
        uGamma: { value: new THREE.Vector3(0, 0, 0) },
        uGain: { value: new THREE.Vector3(0, 0, 0) },
        uLetterboxRatio: { value: 0.128 },
        uFrameStrokeAlpha: { value: 0.0 },
        uTransitionType: { value: 0 },
        uTransitionProgress: { value: 0.0 },
        // V2 燃系动态打击与冲击帧
        uWhipBlur: { value: 0.0 },
        uWhipDir: { value: new THREE.Vector2(1, 0) },
        uZoomPunch: { value: 0.0 },
        uSpeedLines: { value: 0.0 },
        uSpeedLineColor: { value: new THREE.Vector3(0.45, 0.92, 1.0) },
        uImpactMode: { value: 0 },
        uImpactAmt: { value: 0.0 },
        uTakeoverText: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.hdr10Mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FINAL_HDR10_FRAG,
      uniforms: {
        uSceneTex: { value: this.rtScene.texture },
        uBloomTex: { value: this.bloomUp[0].texture },
        uAnamorphicTex: { value: this.rtAnamorphic.texture },
        uMaskTex: { value: this.rtHeroMask.texture },
        uPlaneFTex: { value: this.planeF.tex },
        uPlaneFScrimTex: { value: this.rtScrimOut.texture },
        uPlaneFBehindTex: { value: this.planeFBehind.tex },
        uHudTex: { value: this.hud.tex },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uTime: { value: 0 },
        uFrameIndex: { value: 0 },
        uExposure: { value: 1.0 },
        uBloomStrength: { value: 0.24 },
        uAnamorphicStrength: { value: 0.34 },
        uChromaticAberration: { value: 0.0012 },
        uRadialBlur: { value: 0.0 },
        uVignette: { value: 0.26 },
        uGrainStrength: { value: 0.018 },
        uWhiteFlash: { value: 0.0 },
        uVacuumDim: { value: 0.0 },
        uDawnFactor: { value: 0.0 },
        uDepthMaskOpacity: { value: 0.92 },
        uPeakGain: { value: 1.25 },
        uLift: { value: new THREE.Vector3(0, 0, 0) },
        uGamma: { value: new THREE.Vector3(0, 0, 0) },
        uGain: { value: new THREE.Vector3(0, 0, 0) },
        uLetterboxRatio: { value: 0.128 },
        uFrameStrokeAlpha: { value: 0.0 },
        uTransitionType: { value: 0 },
        uTransitionProgress: { value: 0.0 },
        // V2 燃系动态打击与冲击帧
        uWhipBlur: { value: 0.0 },
        uWhipDir: { value: new THREE.Vector2(1, 0) },
        uZoomPunch: { value: 0.0 },
        uSpeedLines: { value: 0.0 },
        uSpeedLineColor: { value: new THREE.Vector3(0.45, 0.92, 1.0) },
        uImpactMode: { value: 0 },
        uImpactAmt: { value: 0.0 },
        uTakeoverText: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.pack16Mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PACK_16BIT_FRAG,
      uniforms: {
        uHdrTex: { value: this.rtHdr10.texture },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.scrimMaskMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: SCRIM_MASK_FRAG,
      uniforms: {
        uTex: { value: this.planeF.tex },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.fastPackMode = 'off'; // 'off' | 'p010' | 'nv12'
    this.rtPackP010 = null;
    this.rtPackNv12 = null;
    this.rtSdrCapture = null;
    this.rtStats1 = null;
    this.rtStats2 = null;
    this._statsBuf = null;

    this.packP010Mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PACK_P010_FRAG,
      uniforms: {
        uHdrTex: { value: this.rtHdr10.texture },
        uSize: { value: new THREE.Vector2(this.width, this.height) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.packNv12Mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PACK_NV12_FRAG,
      uniforms: {
        uSdrTex: { value: null },
        uSize: { value: new THREE.Vector2(this.width, this.height) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.statsStage1Mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: HDR_STATS_STAGE1_FRAG,
      uniforms: {
        uHdrTex: { value: this.rtHdr10.texture },
        uSrcSize: { value: new THREE.Vector2(this.width, this.height) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.statsStage2Mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: HDR_STATS_STAGE2_FRAG,
      uniforms: {
        uStatsTex: { value: null },
        uSrcSize: { value: new THREE.Vector2(Math.ceil(this.width / 8), Math.ceil(this.height / 8)) },
      },
      depthTest: false,
      depthWrite: false,
    });
  }

  setFastPackMode(mode) {
    this.fastPackMode = mode === 'p010' || mode === 'nv12' ? mode : 'off';
    if (this.fastPackMode !== 'off') this._ensureFastPackTargets();
    return this.fastPackMode;
  }

  _ensureFastPackTargets() {
    const w = this.width;
    const h = this.height;
    const byteOpts = {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    };
    if (this.fastPackMode === 'p010') {
      const pw = Math.floor(w / 2);
      const ph = h + Math.floor(h / 2);
      if (!this.rtPackP010 || this.rtPackP010.width !== pw || this.rtPackP010.height !== ph) {
        this.rtPackP010?.dispose();
        this.rtPackP010 = new THREE.WebGLRenderTarget(pw, ph, byteOpts);
      }
      const s1w = Math.ceil(w / 8);
      const s1h = Math.ceil(h / 8);
      if (!this.rtStats1 || this.rtStats1.width !== s1w || this.rtStats1.height !== s1h) {
        this.rtStats1?.dispose();
        this.rtStats1 = new THREE.WebGLRenderTarget(s1w, s1h, byteOpts);
      }
      const s2w = Math.ceil(s1w / 6);
      const s2h = Math.ceil(s1h / 6);
      if (!this.rtStats2 || this.rtStats2.width !== s2w || this.rtStats2.height !== s2h) {
        this.rtStats2?.dispose();
        this.rtStats2 = new THREE.WebGLRenderTarget(s2w, s2h, byteOpts);
        this._statsBuf = new Uint8Array(s2w * s2h * 4);
      }
    } else if (this.fastPackMode === 'nv12') {
      if (!this.rtSdrCapture || this.rtSdrCapture.width !== w || this.rtSdrCapture.height !== h) {
        this.rtSdrCapture?.dispose();
        this.rtSdrCapture = new THREE.WebGLRenderTarget(w, h, byteOpts);
      }
      const nw = Math.floor(w / 4);
      const nh = h + Math.floor(h / 2);
      if (!this.rtPackNv12 || this.rtPackNv12.width !== nw || this.rtPackNv12.height !== nh) {
        this.rtPackNv12?.dispose();
        this.rtPackNv12 = new THREE.WebGLRenderTarget(nw, nh, byteOpts);
      }
    }
  }

  resize(w, h) {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this._disposeTargets();
    this._initTargets(w, h);
    for (const layer of [this.planeB, this.planeFBehind, this.planeF, this.hud]) {
      layer.canvas.width = w;
      layer.canvas.height = h;
      layer.tex.needsUpdate = true;
    }
    this.finalMat.uniforms.uResolution.value.set(w, h);
    this.finalMat.uniforms.uSceneTex.value = this.rtScene.texture;
    this.finalMat.uniforms.uBloomTex.value = this.bloomUp[0].texture;
    this.finalMat.uniforms.uAnamorphicTex.value = this.rtAnamorphic.texture;
    this.finalMat.uniforms.uMaskTex.value = this.rtHeroMask.texture;

    this.hdr10Mat.uniforms.uResolution.value.set(w, h);
    this.hdr10Mat.uniforms.uSceneTex.value = this.rtScene.texture;
    this.hdr10Mat.uniforms.uBloomTex.value = this.bloomUp[0].texture;
    this.hdr10Mat.uniforms.uAnamorphicTex.value = this.rtAnamorphic.texture;
    this.hdr10Mat.uniforms.uMaskTex.value = this.rtHeroMask.texture;
    this.hdr10Mat.uniforms.uPlaneFScrimTex.value = this.rtScrimOut.texture;
    this.pack16Mat.uniforms.uHdrTex.value = this.rtHdr10.texture;
    this.packP010Mat.uniforms.uHdrTex.value = this.rtHdr10.texture;
    this.packP010Mat.uniforms.uSize.value.set(w, h);
    this.packNv12Mat.uniforms.uSize.value.set(w, h);
    this.statsStage1Mat.uniforms.uHdrTex.value = this.rtHdr10.texture;
    this.statsStage1Mat.uniforms.uSrcSize.value.set(w, h);
    if (this.fastPackMode !== 'off') this._ensureFastPackTargets();
  }

  clearLayer(layer) {
    layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
    layer.ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
    layer.ctx.save();
  }

  flushLayer(layer) {
    layer.ctx.restore();
    layer.tex.needsUpdate = true;
  }

  runPostAndComposite(postParams, transition, letterbox, palette, t, frameIndex, flareColorVec3, hdrMode = 'sdr') {
    const r = this.renderer;
    r.setRenderTarget(this.bloomDown[0]);

    // 1. Bright Extract -> bloomDown[0]（宽软膝 0.85，杜绝阈值边缘逐帧闪烁）
    this.brightMat.uniforms.uTex.value = this.rtScene.texture;
    this.brightMat.uniforms.uThreshold.value = postParams.bloomThreshold ?? palette.bloomThreshold ?? 1.28;
    this.brightMat.uniforms.uSoftKnee.value = 0.85;
    this.quadMesh.material = this.brightMat;
    r.render(this.quadScene, this.orthoCam);

    // 2. Dual-Kawase Downsample (level 1..4)
    this.quadMesh.material = this.kawaseDownMat;
    for (let i = 1; i < this.bloomDown.length; i++) {
      const prev = this.bloomDown[i - 1];
      const curr = this.bloomDown[i];
      this.kawaseDownMat.uniforms.uTex.value = prev.texture;
      this.kawaseDownMat.uniforms.uHalfPixel.value.set(0.5 / prev.width, 0.5 / prev.height);
      r.setRenderTarget(curr);
      r.render(this.quadScene, this.orthoCam);
    }

    // 3. Dual-Kawase Upsample (level 4 -> 3 -> 2 -> 1 -> 0)
    this.quadMesh.material = this.kawaseUpMat;
    let upSrc = this.bloomDown[this.bloomDown.length - 1];
    for (let i = this.bloomUp.length - 1; i >= 0; i--) {
      const dst = this.bloomUp[i];
      this.kawaseUpMat.uniforms.uTex.value = upSrc.texture;
      this.kawaseUpMat.uniforms.uHalfPixel.value.set(0.5 / upSrc.width, 0.5 / upSrc.height);
      r.setRenderTarget(dst);
      r.render(this.quadScene, this.orthoCam);
      upSrc = dst;
    }

    // 4. Anamorphic 水平拉丝光学眩光（改为采样预滤波 bloomDown[1] + 25-tap 连续步长，彻底消除等距鬼影！）
    const anamSrc = this.bloomDown[1] || this.bloomDown[0] || this.rtScene;
    this.anamorphicMat.uniforms.uTex.value = anamSrc.texture;
    this.anamorphicMat.uniforms.uTexelSize.value.set(1 / anamSrc.width, 1 / anamSrc.height);
    this.anamorphicMat.uniforms.uThreshold.value = hdrMode === 'hdr10' ? 0.55 : 0.72;
    this.anamorphicMat.uniforms.uFlareTint.value.copy(flareColorVec3);
    this.anamorphicMat.uniforms.uStepScale.value = 1.15;
    this.quadMesh.material = this.anamorphicMat;
    r.setRenderTarget(this.rtAnamorphic);
    r.render(this.quadScene, this.orthoCam);

    const lift = palette.lift || [0, 0, 0];
    const gamma = palette.gamma || [0, 0, 0];
    const gain = palette.gain || [0, 0, 0];

    const safeCA = Math.min(postParams.chromaticAberration ?? 0.0011, 0.0036);
    const whipDir = postParams.whipDir || [1, 0];
    const speedLineCol = postParams.speedLineColor || [0.42, 0.92, 1.0];
    // 5a. 真 HDR10 支路（Linear 203 nits -> BT.2020 -> ST 2084 PQ -> 16-bit 无损打包）
    if (hdrMode === 'hdr10') {
      // 1) 提取等权亮字掩码（细英/中文与大字同等权重）
      this.quadMesh.material = this.scrimMaskMat;
      this.scrimMaskMat.uniforms.uTex.value = this.planeF.tex;
      r.setRenderTarget(this.rtScrimA);
      r.render(this.quadScene, this.orthoCam);

      // 2) 超宽 4 级 Dual-Kawase 柔晕扩散（1/4 -> 1/8 -> 1/16 -> 1/32 -> 1/16，完全无痕融合进深空！）
      this.quadMesh.material = this.kawaseDownMat;
      this.kawaseDownMat.uniforms.uTex.value = this.rtScrimA.texture;
      this.kawaseDownMat.uniforms.uHalfPixel.value.set(1.2 / this.rtScrimA.width, 1.2 / this.rtScrimA.height);
      r.setRenderTarget(this.rtScrimB);
      r.render(this.quadScene, this.orthoCam);

      this.kawaseDownMat.uniforms.uTex.value = this.rtScrimB.texture;
      this.kawaseDownMat.uniforms.uHalfPixel.value.set(1.4 / this.rtScrimB.width, 1.4 / this.rtScrimB.height);
      r.setRenderTarget(this.rtScrimC);
      r.render(this.quadScene, this.orthoCam);

      this.kawaseDownMat.uniforms.uTex.value = this.rtScrimC.texture;
      this.kawaseDownMat.uniforms.uHalfPixel.value.set(1.6 / this.rtScrimC.width, 1.6 / this.rtScrimC.height);
      r.setRenderTarget(this.rtScrimD);
      r.render(this.quadScene, this.orthoCam);

      this.quadMesh.material = this.kawaseUpMat;
      this.kawaseUpMat.uniforms.uTex.value = this.rtScrimD.texture;
      this.kawaseUpMat.uniforms.uHalfPixel.value.set(1.9 / this.rtScrimD.width, 1.9 / this.rtScrimD.height);
      r.setRenderTarget(this.rtScrimOut);
      r.render(this.quadScene, this.orthoCam);

      const hu = this.hdr10Mat.uniforms;
      hu.uTime.value = t;
      hu.uFrameIndex.value = frameIndex;
      hu.uExposure.value = postParams.exposure ?? palette.exposure ?? 1.0;
      hu.uBloomStrength.value = postParams.bloomStrength ?? palette.bloomStrength ?? 0.24;
      hu.uAnamorphicStrength.value = postParams.anamorphicStrength ?? palette.anamorphicStrength ?? 0.34;
      hu.uChromaticAberration.value = safeCA;
      hu.uRadialBlur.value = postParams.radialBlur ?? 0.0;
      hu.uVignette.value = postParams.vignette ?? 0.26;
      hu.uGrainStrength.value = postParams.grainStrength ?? 0.018;
      hu.uWhiteFlash.value = Math.max(postParams.whiteFlash ?? 0.0, transition.whiteFlash || 0.0);
      hu.uVacuumDim.value = Math.max(postParams.vacuumDim ?? 0.0, transition.vacuumDim || 0.0);
      hu.uDawnFactor.value = palette.dawnFactor ?? 0.0;
      hu.uDepthMaskOpacity.value = postParams.depthMaskOpacity ?? 0.92;
      // Act IV / 强打击高潮放宽物理峰值增益，让 Rec.2020 巴耳末激光真实冲击 950–1180 nits！
      hu.uPeakGain.value = postParams.hdrPeakGain ?? 1.65;
      hu.uLift.value.set(lift[0], lift[1], lift[2]);
      hu.uGamma.value.set(gamma[0], gamma[1], gamma[2]);
      hu.uGain.value.set(gain[0], gain[1], gain[2]);
      hu.uLetterboxRatio.value = letterbox.barRatio;
      hu.uFrameStrokeAlpha.value = letterbox.frameStrokeAlpha;
      hu.uTransitionType.value = transition.enumId || 0;
      hu.uTransitionProgress.value = transition.progress || 0;
      hu.uWhipBlur.value = postParams.whipBlur ?? 0.0;
      hu.uWhipDir.value.set(whipDir[0], whipDir[1]);
      hu.uZoomPunch.value = postParams.zoomPunch ?? 0.0;
      hu.uSpeedLines.value = postParams.speedLines ?? 0.0;
      hu.uSpeedLineColor.value.set(speedLineCol[0], speedLineCol[1], speedLineCol[2]);
      hu.uImpactMode.value = postParams.impactMode ?? 0;
      hu.uImpactAmt.value = postParams.impactAmt ?? 0.0;
      hu.uTakeoverText.value = postParams.takeoverText ?? 0.0;

      // 渲染未量化浮点 PQ -> rtHdr10
      this.quadMesh.material = this.hdr10Mat;
      r.setRenderTarget(this.rtHdr10);
      r.render(this.quadScene, this.orthoCam);

      if (this.fastPackMode === 'p010') {
        this._ensureFastPackTargets();
        this.packP010Mat.uniforms.uHdrTex.value = this.rtHdr10.texture;
        this.packP010Mat.uniforms.uSize.value.set(this.width, this.height);
        this.quadMesh.material = this.packP010Mat;
        r.setRenderTarget(this.rtPackP010);
        r.render(this.quadScene, this.orthoCam);

        this.statsStage1Mat.uniforms.uHdrTex.value = this.rtHdr10.texture;
        this.statsStage1Mat.uniforms.uSrcSize.value.set(this.width, this.height);
        this.quadMesh.material = this.statsStage1Mat;
        r.setRenderTarget(this.rtStats1);
        r.render(this.quadScene, this.orthoCam);

        this.statsStage2Mat.uniforms.uStatsTex.value = this.rtStats1.texture;
        this.statsStage2Mat.uniforms.uSrcSize.value.set(this.rtStats1.width, this.rtStats1.height);
        this.quadMesh.material = this.statsStage2Mat;
        r.setRenderTarget(this.rtStats2);
        r.render(this.quadScene, this.orthoCam);
        return;
      }

      // 16-bit 无损 MSB/LSB 打包 -> rtPack16（供 readPixels(UNSIGNED_BYTE) 零损耗直传）
      this.pack16Mat.uniforms.uHdrTex.value = this.rtHdr10.texture;
      this.quadMesh.material = this.pack16Mat;
      r.setRenderTarget(this.rtPack16);
      r.render(this.quadScene, this.orthoCam);

      // 同时往主画布绘制一份 PQ 预览方便截图检查（仅预览）
      this.quadMesh.material = this.hdr10Mat;
      r.setRenderTarget(null);
      r.render(this.quadScene, this.orthoCam);
      return;
    }

    // 5b. SDR BT.709 ACES Filmic 支路 -> 主屏幕画布
    const u = this.finalMat.uniforms;
    u.uTime.value = t;
    u.uFrameIndex.value = frameIndex;
    u.uExposure.value = postParams.exposure ?? palette.exposure ?? 1.0;
    u.uBloomStrength.value = postParams.bloomStrength ?? palette.bloomStrength ?? 0.30;
    u.uAnamorphicStrength.value = postParams.anamorphicStrength ?? palette.anamorphicStrength ?? 0.28;
    u.uChromaticAberration.value = safeCA;
    u.uRadialBlur.value = postParams.radialBlur ?? 0.0;
    u.uVignette.value = postParams.vignette ?? 0.30;
    u.uGrainStrength.value = postParams.grainStrength ?? 0.020;
    u.uWhiteFlash.value = Math.max(postParams.whiteFlash ?? 0.0, transition.whiteFlash || 0.0);
    u.uVacuumDim.value = Math.max(postParams.vacuumDim ?? 0.0, transition.vacuumDim || 0.0);
    u.uDawnFactor.value = palette.dawnFactor ?? 0.0;
    u.uPlaneFBlend.value = postParams.planeFBlend ?? 0.075;
    u.uDepthMaskOpacity.value = postParams.depthMaskOpacity ?? 0.95;

    u.uLift.value.set(lift[0], lift[1], lift[2]);
    u.uGamma.value.set(gamma[0], gamma[1], gamma[2]);
    u.uGain.value.set(gain[0], gain[1], gain[2]);

    u.uLetterboxRatio.value = letterbox.barRatio;
    u.uFrameStrokeAlpha.value = letterbox.frameStrokeAlpha;
    u.uTransitionType.value = transition.enumId || 0;
    u.uTransitionProgress.value = transition.progress || 0;
    u.uWhipBlur.value = postParams.whipBlur ?? 0.0;
    u.uWhipDir.value.set(whipDir[0], whipDir[1]);
    u.uZoomPunch.value = postParams.zoomPunch ?? 0.0;
    u.uSpeedLines.value = postParams.speedLines ?? 0.0;
    u.uSpeedLineColor.value.set(speedLineCol[0], speedLineCol[1], speedLineCol[2]);
    u.uImpactMode.value = postParams.impactMode ?? 0;
    u.uImpactAmt.value = postParams.impactAmt ?? 0.0;
    u.uTakeoverText.value = postParams.takeoverText ?? 0.0;

    this.quadMesh.material = this.finalMat;
    if (this.fastPackMode === 'nv12') {
      this._ensureFastPackTargets();
      r.setRenderTarget(this.rtSdrCapture);
      r.render(this.quadScene, this.orthoCam);
      this.packNv12Mat.uniforms.uSdrTex.value = this.rtSdrCapture.texture;
      this.packNv12Mat.uniforms.uSize.value.set(this.width, this.height);
      this.quadMesh.material = this.packNv12Mat;
      r.setRenderTarget(this.rtPackNv12);
      r.render(this.quadScene, this.orthoCam);
      return;
    }
    r.setRenderTarget(null);
    r.render(this.quadScene, this.orthoCam);
  }

  readHdr10PackedInto(outUint8) {
    const r = this.renderer;
    const gl = r.getContext();
    r.setRenderTarget(this.rtPack16);
    gl.finish();
    gl.readPixels(0, 0, this.rtPack16.width, this.rtPack16.height, gl.RGBA, gl.UNSIGNED_BYTE, outUint8);
    r.setRenderTarget(null);
    return { width: this.width, height: this.height, packedHeight: this.rtPack16.height };
  }

  readHdr10P010Into(outUint8) {
    const r = this.renderer;
    const gl = r.getContext();
    r.setRenderTarget(this.rtPackP010);
    gl.readPixels(0, 0, this.rtPackP010.width, this.rtPackP010.height, gl.RGBA, gl.UNSIGNED_BYTE, outUint8);

    r.setRenderTarget(this.rtStats2);
    gl.readPixels(0, 0, this.rtStats2.width, this.rtStats2.height, gl.RGBA, gl.UNSIGNED_BYTE, this._statsBuf);
    r.setRenderTarget(null);

    let frameMaxNits = 0;
    let sumMean = 0;
    const nPx = this.rtStats2.width * this.rtStats2.height;
    const b = this._statsBuf;
    const blockPeaks = new Float32Array(nPx);
    for (let i = 0; i < nPx; i++) {
      const o = i * 4;
      const mx = (((b[o] << 8) | b[o + 1]) / 65535.0) * 2000.0;
      const mn = (((b[o + 2] << 8) | b[o + 3]) / 65535.0) * 2000.0;
      if (mx > frameMaxNits) frameMaxNits = mx;
      sumMean += mn;
      blockPeaks[i] = mx;
    }
    blockPeaks.sort();
    const p999Block = blockPeaks[Math.min(nPx - 1, Math.floor(nPx * 0.999))];
    return {
      frameMaxNits,
      frameFallNits: sumMean / Math.max(1, nPx),
      frameP999Nits: p999Block,
    };
  }

  readSdrNv12Into(outUint8) {
    const r = this.renderer;
    const gl = r.getContext();
    r.setRenderTarget(this.rtPackNv12);
    gl.readPixels(0, 0, this.rtPackNv12.width, this.rtPackNv12.height, gl.RGBA, gl.UNSIGNED_BYTE, outUint8);
    r.setRenderTarget(null);
    return { width: this.width, height: this.height };
  }

  _disposeTargets() {
    this.rtBack?.dispose();
    this.rtScene?.dispose();
    this.rtHeroMask?.dispose();
    this.rtAnamorphic?.dispose();
    this.rtScrimA?.dispose();
    this.rtScrimB?.dispose();
    this.rtScrimC?.dispose();
    this.rtScrimD?.dispose();
    this.rtScrimOut?.dispose();
    this.rtHdr10?.dispose();
    this.rtPack16?.dispose();
    this.rtPackP010?.dispose();
    this.rtPackNv12?.dispose();
    this.rtSdrCapture?.dispose();
    this.rtStats1?.dispose();
    this.rtStats2?.dispose();
    this.rtPackP010 = null;
    this.rtPackNv12 = null;
    this.rtSdrCapture = null;
    this.rtStats1 = null;
    this.rtStats2 = null;
    for (const rt of this.bloomDown || []) rt.dispose();
    for (const rt of this.bloomUp || []) rt.dispose();
  }

  dispose() {
    this._disposeTargets();
    for (const layer of [this.planeB, this.planeFBehind, this.planeF, this.hud]) {
      layer.tex.dispose();
    }
    this.quadGeo.dispose();
    this.brightMat.dispose();
    this.kawaseDownMat.dispose();
    this.kawaseUpMat.dispose();
    this.anamorphicMat.dispose();
    this.finalMat.dispose();
    this.hdr10Mat.dispose();
    this.pack16Mat.dispose();
    this.packP010Mat.dispose();
    this.packNv12Mat.dispose();
    this.statsStage1Mat.dispose();
    this.statsStage2Mat.dispose();
    this.scrimMaskMat.dispose();
  }
}
