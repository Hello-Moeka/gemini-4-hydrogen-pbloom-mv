/**
 * Gemini 4 Hydrogen (XHigh) 4K MV 主入口
 * 挂载确定性控制 API window.__MV__
 */

import { MVEngine } from './engine/renderer.js';

const canvas = document.getElementById('mv-canvas');
const params = new URLSearchParams(window.location.search);
const initW = Number(params.get('w')) || 1920;
const initH = Number(params.get('h')) || 1080;
const previewLoop = params.get('loop') === '1';

const engine = new MVEngine(canvas);
engine.setSize(initW, initH);

const api = {
  ready: false,
  setSize(w, h) {
    engine.setSize(w, h);
    return { width: engine.width, height: engine.height };
  },
  renderFrame(t, frameIndex = 0) {
    engine.renderFrame(t, frameIndex);
    return engine.captureMeta();
  },
  getStats() {
    return engine.getStats();
  },
  setDataSource(json) {
    engine.setDataSource(json);
    return { duration: engine.audioDriver.duration, bpm: engine.audioDriver.bpm };
  },
  setShotList(json) {
    engine.setShotList(json);
    return {
      shots: engine.shotDirector.shots.length,
      kicks: engine.shotDirector.kicks.length,
      snares: engine.shotDirector.snares.length,
      impactFrames: engine.shotDirector.impactFrames.length,
      hasPhaseCurve: Boolean(engine.shotDirector.phaseCurve),
    };
  },
  setDebugOverlay(bool) {
    engine.setDebugOverlay(bool);
    return engine.debugOverlay;
  },
  setHdrMode(mode) {
    return engine.setHdrMode(mode);
  },
  readHdr10Packed(buf) {
    return engine.readHdr10PackedInto(buf);
  },
  setFastPackMode(mode) {
    return engine.setFastPackMode(mode);
  },
  readHdr10P010(buf) {
    return engine.readHdr10P010Into(buf);
  },
  readSdrNv12(buf) {
    return engine.readSdrNv12Into(buf);
  },
  exportAudioTracking(totalFrames = 4701, fps = 30) {
    return engine.exportAudioTracking(totalFrames, fps);
  },
  getFramePNGDataUrl() {
    return engine.getFramePNGDataUrl();
  },
  captureMeta() {
    return engine.captureMeta();
  },
};

window.__MV__ = api;

// 严格按序初始化（字体 + 模块 + Shader 预编译 + 首帧 Warm-up）
(async () => {
  try {
    await engine.init();
    api.ready = true;
    window.dispatchEvent(new CustomEvent('mv:ready', { detail: api.getStats() }));

    // 仅当显式传 ?loop=1 时用于人工实时预览，离线逐帧捕获绝不使用 rAF
    if (previewLoop) {
      let f = 0;
      const startPerf = performance.now();
      const tick = () => {
        const t = ((performance.now() - startPerf) / 1000) % engine.audioDriver.duration;
        engine.renderFrame(t, f++);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  } catch (err) {
    console.error('[mv-main] 初始化失败:', err);
    api.initError = String(err?.stack || err);
  }
})();
