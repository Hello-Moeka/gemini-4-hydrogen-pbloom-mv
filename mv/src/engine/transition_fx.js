/**
 * 五幕转场调度器：映射语义化转场名到后处理着色器 Enum 与包络
 */

import { clamp, smoothstep } from './math_easing.js';

export const TRANSITION_ENUM = {
  none: 0,
  aperture_ring: 1,
  prism_dive: 2,
  balmer_slit: 3,
  fusion_pinch: 4,
  luminance_veil: 5,
};

export function evaluateTransition(t, actBoundaries) {
  for (const b of actBoundaries) {
    const dur = b.duration || 0.65;
    const half = dur * 0.5;
    const start = b.time - half;
    const end = b.time + half;
    if (t >= start && t <= end) {
      const progress = clamp((t - start) / dur, 0, 1);
      const type = b.type || 'aperture_ring';
      return {
        active: true,
        type,
        enumId: TRANSITION_ENUM[type] || 0,
        progress,
        bell: Math.sin(progress * Math.PI),
        fromActId: b.fromActId,
        toActId: b.toActId,
        // Fusion Pinch 的极短 1 帧真空暗场 + 2 帧受控炽白闪光（严格遵循安全红线 ≤ 2 帧！）
        vacuumDim: type === 'fusion_pinch' && progress > 0.45 && progress < 0.50 ? 0.94 : 0.0,
        whiteFlash:
          type === 'fusion_pinch' && progress >= 0.50 && progress <= 0.57
            ? Math.sin(smoothstep(0.50, 0.525, progress) * (1 - smoothstep(0.525, 0.57, progress)) * Math.PI * 0.5)
            : 0.0,
      };
    }
  }
  return {
    active: false,
    type: 'none',
    enumId: 0,
    progress: 0,
    bell: 0,
    fromActId: null,
    toActId: null,
    vacuumDim: 0,
    whiteFlash: 0,
  };
}
