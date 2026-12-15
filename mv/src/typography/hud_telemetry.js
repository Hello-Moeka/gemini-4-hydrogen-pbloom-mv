/**
 * hud_telemetry.js — V2 燃系导演剪辑版
 * - 在 STUTTER_STROBE / TYPO_TAKEOVER / S56 / S57 期间自动退隐，100% 舞台让给整屏海报核爆！
 * - 常规镜头保留极净科研准星、精确 129.2 BPM、02:36.68 时间码、NIST 410.2/434.0/486.1/656.3 nm 标尺与实时 PDF 曲线
 */

import {
  FONT_STACKS,
  BALMER_LINES,
  getTypoPalette,
  getSwissGrid,
  resolveV2Shot,
  clamp01,
  lerp,
  rgba,
  drawTrackedText,
  formatTimecode,
} from './kinetic_fonts.js';

const ACT_CODES = {
  act1_singularity: 'ACT I · SINGULARITY',
  act2_lattice: 'ACT II · LATTICE',
  act3_collapse: 'ACT III · COLLAPSE',
  act4_supernova: 'ACT IV · AWAKENING',
  act5_dawn: 'ACT V · DAWN',
};

function getFormula(state) {
  const actId = String(state.actId || 'act1_singularity');
  if (actId.startsWith('act1')) return (state.actLocalNorm ?? 0) < 0.55 ? 'Z = 1  ·  1s¹  ·  1.00784 u' : 'ψ₁ₛ(r) = (πa₀³)⁻¹/² · e^(−r/a₀)';
  if (actId.startsWith('act2')) return '1/λ = R_H (1/4 − 1/n²)  ·  n = 3,4,5,6';
  if (actId.startsWith('act3')) return (state.actLocalNorm ?? 0) < 0.86 ? 'T_c ≈ 1.57 × 10⁷ K  |  reason.depth: xHigh' : '4 ¹H ⟶ ⁴He + 2e⁺ + 2νₑ + 26.73 MeV';
  if (actId.startsWith('act4')) return 'P(doom) ──▶ P(bloom)  ·  1s¹ → blaze';
  return 'H-δ 410.2  ·  H-γ 434.0  ·  H-β 486.1  ·  H-α 656.3 nm';
}

export function createHudLayer() {
  return {
    draw(ctx, state) {
      const v2 = resolveV2Shot(state);
      // V3：仅 3 处王牌破屏（S10/S41-43/S48-49）与微距/侧面实验台（S56-57）隐藏 HUD，其余奇观镜保留精密极客标尺！
      if (['S10', 'S41', 'S42', 'S43', 'S48', 'S49', 'S56', 'S57'].includes(v2.id)) {
        return;
      }

      const scale = state.scale || (state.height / 2160);
      const t = state.t ?? 0;
      const fps = state.fps || 30;
      const actId = String(state.actId || 'act1_singularity');
      const isGallery = v2.archetype === 'GALLERY_FINALE';
      const pal = getTypoPalette(isGallery ? 'dawn' : state.paletteId, actId, isGallery ? 1 : (state.palette?.dawnFactor ?? 0));
      const lb = state.letterbox || {};
      const barH = typeof lb.barHeightRef === 'number'
        ? lb.barHeightRef
        : (v2.aspect ? Math.max(0, (2160 - 3840 / v2.aspect) * 0.5) : 0);
      const grid = getSwissGrid(3840, 2160, 0);
      const audio = state.audio || {};
      const centroid = audio.spectralCentroid ?? 0.5;
      const pDoom = state.lyrics ? (state.lyrics.pDoomValue ?? 0.2) : 0.2;
      const bloomMorph = state.lyrics ? (state.lyrics.bloomMorph ?? 0) : 0;
      const isBloom = bloomMorph > 0.5 || actId.startsWith('act4') || isGallery;

      ctx.save();
      ctx.scale(scale, scale);
      ctx.textBaseline = 'middle';

      const baseOpacity = isGallery ? 0.80 : 0.56;
      const inkMain = rgba(pal.secondary, baseOpacity);
      const inkMute = rgba(pal.muted, isGallery ? 0.78 : baseOpacity * 0.9);
      const inkLine = isGallery ? rgba('#11151E', 0.22) : rgba(pal.secondary, 0.22);

      if (isGallery) {
        ctx.strokeStyle = rgba('#11151E', 0.20);
        ctx.lineWidth = 1.6;
        ctx.strokeRect(118, 92, 3604, 1976);
      }

      const topY = barH >= 110 ? barH * 0.5 : 84;
      const botY = barH >= 110 ? 2160 - barH * 0.5 : 2160 - 84;
      const leftX = grid.actionX;
      const rightX = 3840 - grid.actionX;

      // 左上角：巴耳末四色竖签 + 章节 + 分镜 ID（极大强化极客精密导演感！）
      for (let i = 0; i < BALMER_LINES.length; i++) {
        ctx.fillStyle = rgba(BALMER_LINES[i].hex, 0.86);
        ctx.fillRect(leftX + i * 7, topY - 12, 3, 24);
      }
      ctx.font = `500 22px ${FONT_STACKS.mono}`;
      ctx.fillStyle = inkMain;
      drawTrackedText(ctx, `${ACT_CODES[actId] || 'ACT I'}   ·   H  Z=1  1s¹`, leftX + 44, topY, 4.0, 'left', 'fill');

      // 右上唯一真实物理公式
      ctx.font = `400 22px ${FONT_STACKS.mono}`;
      ctx.fillStyle = inkMute;
      drawTrackedText(ctx, getFormula(state), rightX, topY, 2.8, 'right', 'fill');

      if (barH >= 90) {
        ctx.strokeStyle = inkLine;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(leftX, barH - 2); ctx.lineTo(rightX, barH - 2);
        ctx.moveTo(leftX, 2160 - barH + 2); ctx.lineTo(rightX, 2160 - barH + 2);
        ctx.stroke();
      }

      // 左下：时间码 + 精确 129.2 BPM + 微光学示波细纹
      const bpmRaw = Number(state.bpm || 129.2);
      const bpmStr = Number.isInteger(bpmRaw) ? String(bpmRaw) : bpmRaw.toFixed(1);
      ctx.font = `500 22px ${FONT_STACKS.mono}`;
      ctx.fillStyle = inkMain;
      drawTrackedText(ctx, `${formatTimecode(t, fps)}   /   ${bpmStr} BPM`, leftX, botY, 3.6, 'left', 'fill');

      const oscX = leftX + 392;
      const oscW = 122;
      const oscAmp = (audio.vocalRms ?? 0.2) * 8.0 + v2.kickPulse * 6.0 + 1.2;
      ctx.strokeStyle = rgba(isBloom ? (isGallery ? '#0090A8' : '#FFC400') : pal.accent, baseOpacity * 0.85);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 28; i++) {
        const u = i / 28;
        const win = Math.sin(u * Math.PI);
        const yOff = Math.sin(u * 14.0 - t * 4.8) * Math.cos(u * 6.0 + t * 2.1) * oscAmp * win;
        if (i === 0) ctx.moveTo(oscX + u * oscW, botY + yOff);
        else ctx.lineTo(oscX + u * oscW, botY + yOff);
      }
      ctx.stroke();

      // 底部中央：NIST 精密巴耳末波长刻度尺（410.2 / 434.0 / 486.1 / 656.3 nm）
      const rulerW = 860;
      const rulerX = 1920 - rulerW * 0.5;
      ctx.strokeStyle = inkLine;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(rulerX, botY); ctx.lineTo(rulerX + rulerW, botY); ctx.stroke();
      const mapNm = (nm) => rulerX + ((nm - 390) / (680 - 390)) * rulerW;
      ctx.font = `400 18px ${FONT_STACKS.mono}`;
      for (const bl of BALMER_LINES) {
        const bx = mapNm(bl.nm);
        ctx.strokeStyle = rgba(bl.hex, 0.82); ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.moveTo(bx, botY - 12); ctx.lineTo(bx, botY + 12); ctx.stroke();
        ctx.fillStyle = rgba(pal.muted, isGallery ? 0.74 : 0.48);
        drawTrackedText(ctx, bl.nm.toFixed(1), bx, botY + 26, 1.2, 'center', 'fill');
      }
      const px = lerp(rulerX + 20, rulerX + rulerW - 20, clamp01(centroid));
      ctx.fillStyle = rgba(isBloom ? (isGallery ? '#0090A8' : '#FFC400') : pal.accent, 0.88);
      ctx.beginPath(); ctx.moveTo(px, botY - 18); ctx.lineTo(px - 5, botY - 26); ctx.lineTo(px + 5, botY - 26); ctx.closePath(); ctx.fill();

      // 右下：动态 P(doom) / P(bloom) + PDF 迷你曲线
      const probLabel = isBloom ? 'P(bloom)' : 'P(doom)';
      const probVal = isBloom ? clamp01(Math.max(bloomMorph, 1 - pDoom)) : clamp01(pDoom);
      const probColor = isBloom ? (isGallery ? '#0090A8' : '#FFC400') : (probVal > 0.7 ? '#FF0838' : pal.secondary);
      ctx.font = `500 22px ${FONT_STACKS.mono}`;
      ctx.fillStyle = rgba(probColor, baseOpacity + 0.16);
      drawTrackedText(ctx, `${probLabel}  ${(probVal * 100).toFixed(1).padStart(5, ' ')}%`, rightX, botY, 3.0, 'right', 'fill');

      const gaugeW = 152, gx = rightX - gaugeW;
      ctx.fillStyle = inkLine; ctx.fillRect(gx, botY + 22, gaugeW, 1.5);
      ctx.fillStyle = rgba(probColor, 0.85); ctx.fillRect(gx, botY + 22, gaugeW * probVal, 2.0);

      if (isGallery) {
        ctx.font = `500 19px ${FONT_STACKS.mono}`;
        ctx.fillStyle = rgba('#3A4352', 0.68);
        drawTrackedText(ctx, 'OPTICAL BENCH · CLEANROOM TITANIUM', 1920, 128, 8, 'center', 'fill');
      }

      ctx.restore();
    },

    dispose() {},
  };
}
