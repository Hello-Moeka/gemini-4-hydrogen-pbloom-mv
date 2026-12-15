/**
 * 动态宽银幕电影遮幅控制器
 * 规格：Act I/III 2.39:1（Bridge 压迫收紧 2.55:1），Act II 2.10:1，Act IV Drop 弹性弹开 16:9 满屏，Act V 画廊细框线
 */

import { clamp, lerp, elasticOpen, smoothstep } from './math_easing.js';

const ASPECT_16_9 = 16 / 9;
const REF_W = 3840;
const REF_H = 2160;

export class LetterboxController {
  constructor() {
    this.frameStrokeAlpha = 0;
  }

  // V2 燃系画幅节奏：Act I 2.39:1 → Act II 2.10:1 → Act III 2.39:1 (PC3 2.55:1, O-6 极限压至 2.76:1!)
  // → Act IV Drop 第一帧暴力弹性弹开至 16:9 满画幅 3840×2160 → Act V 洁净室画廊框线
  computeDefaultAspect(actIndex, actLocalNorm, actLocalTime, tension = 0) {
    if (actIndex === 0) {
      return 2.39;
    }
    if (actIndex === 1) {
      return lerp(2.39, 2.10, smoothstep(0.0, 0.08, actLocalNorm));
    }
    if (actIndex === 2) {
      const base = lerp(2.10, 2.39, smoothstep(0.0, 0.06, actLocalNorm));
      const pc3Squeeze = smoothstep(0.28, 0.36, actLocalNorm) * (1 - smoothstep(0.42, 0.48, actLocalNorm));
      const o6Squeeze = smoothstep(0.90, 0.96, actLocalNorm);
      const mid = lerp(base, 2.55, Math.max(pc3Squeeze, tension * 0.25 * pc3Squeeze));
      return lerp(mid, 2.76, o6Squeeze);
    }
    if (actIndex === 3) {
      // Act IV Drop 第一帧起，从 2.76:1 暴力弹性弹开至 16:9 满画幅！
      const k = elasticOpen(actLocalTime / 0.42, 0.56, 12.8);
      return lerp(2.76, ASPECT_16_9, clamp(k, 0, 1.04));
    }
    return ASPECT_16_9;
  }

  computeState(aspect, width, height, overrideStrokeAlpha = null, actIndex = 0) {
    const safeAspect = clamp(aspect, ASPECT_16_9, 2.82);
    // 可视区高度（相对 16:9 画布）
    const visHRef = Math.min(REF_H, REF_W / safeAspect);
    const barHeightRef = Math.max(0, (REF_H - visHRef) * 0.5);
    const barRatio = barHeightRef / REF_H; // 0 .. 0.151
    const barHeightPx = barRatio * height;
    const openAmount = clamp(1 - (safeAspect - ASPECT_16_9) / (2.39 - ASPECT_16_9), 0, 1);

    const strokeAlpha = overrideStrokeAlpha !== null ? overrideStrokeAlpha : actIndex === 4 ? 0.32 : 0.0;

    return {
      aspect: safeAspect,
      barRatio,
      barHeightRef,
      barHeightPx,
      openAmount,
      frameStrokeAlpha: strokeAlpha,
      visibleTop: barHeightRef,
      visibleBottom: REF_H - barHeightRef,
      actionSafe: { left: 192, right: 3648, top: 108, bottom: 2052 },
      titleSafe: { left: 307, right: 3533, top: 173, bottom: 1987 },
    };
  }
}
