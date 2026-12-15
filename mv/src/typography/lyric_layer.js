/**
 * lyric_layer.js — V3 电影叙事奇观版
 * 核心美学铁律：3D 奇观世界占 ≥75% 绝对主角视觉面积 / 文字克制点睛 ≤25%！
 * - 告别处处大字报压死画面！常规分镜（含 P(doom)/XHIGH/BOOM/1,000,000/PTO/GEMINI 4/SHOW!）
 *   全部克制锚定在三分边缘或下方安全留白区，零遮挡 3D 奇观主角！
 * - 仅 3 处王牌短瞬巨构破屏（且绝不铺不透明死板纯色底，背后清晰透出震撼 3D 奇观！）：
 *   1) S10 FOOM!（25.68s）
 *   2) S41–S43 JUST×4 反色硬切（110.204 / 110.685 / 111.125s，透出旋转星门 proton_gate_x4！）
 *   3) S48–S49 P(doom) → P(bloom)!（124.43 / 126.48 / 127.257s，轻透悬立于盛开水晶超新星之花 bloom_flower 上！）
 * - S56–S58 洁净室钛白三拍收官铭牌原样保留。
 */

import {
  FONT_STACKS,
  BALMER_LINES,
  getTypoPalette,
  getSwissGrid,
  resolveV2Shot,
  EASE,
  clamp01,
  lerp,
  smoothstep,
  rgba,
  measureTrackedText,
  drawTrackedText,
} from './kinetic_fonts.js';

const POETIC_WORDS = new Set([
  'bloom', 'light', 'silence', 'dawn', 'star', 'horizon', 'sky', 'prism', 'blaze',
  'shine', 'spark', 'sparks', 'free', 'bright', 'crystal', 'hydrogen', 'gemini',
  'xhigh', 'supernova', 'eyes', 'cascade', 'aglow', 'show', 'proton', 'golden',
]);

function normalizeWordToken(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9()]/g, '');
}

/**
 * 严格按真实播放时间 t 命中歌词，彻底根治 S09/S46 吞句与跨镜早出/死赖！
 */
function getActiveLines(state, v2) {
  const t = state.t ?? 0;
  const list = state.data && Array.isArray(state.data.lyrics) ? state.data.lyrics : [];
  if (list.length > 0) {
    // 严格以歌词自身 [start, end] 为唯一真理，容许极小淡入/淡出余量 (-0.03s ~ +0.06s)
    const active = list.filter((l) => l && Number.isFinite(l.start) && Number.isFinite(l.end) && t >= l.start - 0.03 && t <= l.end + 0.06);
    if (active.length > 0) return active;
  }
  const lyr = state.lyrics || {};
  if (Array.isArray(lyr.active) && lyr.active.length > 0) {
    const timed = lyr.active.filter((l) => l && (!Number.isFinite(l.start) || (t >= l.start - 0.03 && t <= l.end + 0.06)));
    if (timed.length > 0) return timed;
  }
  if (lyr.current && Number.isFinite(lyr.current.start) && t >= lyr.current.start - 0.03 && t <= lyr.current.end + 0.06) {
    return [lyr.current];
  }
  return [];
}

/**
 * 动态读取关键词精确触发秒数（优先 CTC words -> keywordHits -> realAudioAnchors -> 兜底值）
 */
function findDynamicCueTime(state, lineId, wordRegex, keywordRegex, fallbackSec) {
  const data = state.data || {};
  const list = Array.isArray(data.lyrics) ? data.lyrics : [];
  if (lineId) {
    const line = list.find((l) => l && l.id === lineId);
    if (line && wordRegex && Array.isArray(line.words)) {
      const hitW = line.words.find((w) => wordRegex.test(String(w.text ?? w.word ?? '')));
      if (hitW && Number.isFinite(hitW.start)) return hitW.start;
    }
    if (line && !wordRegex && Number.isFinite(line.start)) return line.start;
  }
  const kh = Array.isArray(state.keywordHits) ? state.keywordHits : (Array.isArray(data.keywordHits) ? data.keywordHits : []);
  if (keywordRegex && kh.length > 0) {
    const hitK = kh.find((k) => k && Number.isFinite(k.time) && keywordRegex.test(String(k.word ?? k.label ?? k.id ?? '')));
    if (hitK) return hitK.time;
  }
  return fallbackSec;
}

/**
 * 解析每个显示单词的真实 [start, end]：
 * - 优先消费 CTC 强制对齐返回的 line.words: [{ text/word, start, end }]
 * - 兜底按整句 dur*0.86 与字符权重分配（绝不再死挤在前 0.68s！）
 */
function resolveWordTimings(line, wordTexts, lineStart, dur) {
  const count = wordTexts.length;
  if (count === 0) return [];
  const aligned = Array.isArray(line.words) ? line.words : null;
  if (aligned && aligned.length > 0) {
    const out = new Array(count).fill(null);
    let cursor = 0;
    for (let i = 0; i < count; i++) {
      const targetNorm = normalizeWordToken(wordTexts[i]);
      if (!targetNorm) continue;
      // 在前瞻窗口内寻找匹配词
      let matched = -1;
      for (let j = cursor; j < Math.min(aligned.length, cursor + 4); j++) {
        const candNorm = normalizeWordToken(aligned[j].text ?? aligned[j].word);
        if (candNorm === targetNorm || (candNorm.length >= 2 && targetNorm.includes(candNorm)) || (targetNorm.length >= 2 && candNorm.includes(targetNorm))) {
          matched = j;
          break;
        }
      }
      if (matched >= 0 && Number.isFinite(aligned[matched].start)) {
        const ws = aligned[matched].start;
        const we = Number.isFinite(aligned[matched].end) ? aligned[matched].end : ws + 0.25;
        out[i] = { start: ws, end: Math.max(ws + 0.04, we) };
        cursor = matched + 1;
      }
    }
    // 填补个别未直接匹配的标点/复合词（前后锚点插值）
    for (let i = 0; i < count; i++) {
      if (out[i]) continue;
      let prevIdx = i - 1;
      while (prevIdx >= 0 && !out[prevIdx]) prevIdx--;
      let nextIdx = i + 1;
      while (nextIdx < count && !out[nextIdx]) nextIdx++;
      const t0 = prevIdx >= 0 ? out[prevIdx].end : lineStart;
      const t1 = nextIdx < count ? out[nextIdx].start : lineStart + dur;
      const span = Math.max(0.06, t1 - t0);
      const step = (i - prevIdx) / Math.max(1, nextIdx - prevIdx);
      const ws = t0 + span * Math.max(0, step - 0.12);
      out[i] = { start: ws, end: ws + Math.max(0.08, span / Math.max(1, nextIdx - prevIdx)) };
    }
    return out;
  }

  // 无 words 时按整句实际时长 86% 与音节近似权重分配
  const weights = wordTexts.map((w) => Math.max(2, normalizeWordToken(w).length + 1));
  const wSum = weights.reduce((a, b) => a + b, 0) || 1;
  const activeSpan = Math.max(0.25, dur * 0.86);
  const out = [];
  let acc = 0;
  for (let i = 0; i < count; i++) {
    const ws = lineStart + (acc / wSum) * activeSpan;
    acc += weights[i];
    const we = lineStart + (acc / wSum) * activeSpan;
    out.push({ start: ws, end: Math.max(ws + 0.06, we) });
  }
  return out;
}

function drawMicroScrim(ctx, cx, cy, halfW, halfH, colorStr) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(Math.max(120, halfW), Math.max(70, halfH));
  const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1.0);
  g.addColorStop(0.0, colorStr);
  g.addColorStop(0.55, colorStr.replace(/[\d.]+\)$/, (m) => `${(parseFloat(m) * 0.36).toFixed(3)})`));
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawImpactWord(ctx, text, cx, cy, fontStr, fillHex, accentA, accentB, track, rotRad, scaleMul, alpha, caPx = 0, strokeOnly = false) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rotRad) ctx.rotate(rotRad);
  ctx.scale(scaleMul, scaleMul);
  ctx.font = fontStr;
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = clamp01(alpha);

  if (caPx > 0.5) {
    ctx.save();
    ctx.fillStyle = rgba(accentA, 0.78);
    ctx.strokeStyle = rgba(accentA, 0.78);
    drawTrackedText(ctx, text, -caPx, 0, track, 'center', strokeOnly ? 'stroke' : 'fill');
    ctx.fillStyle = rgba(accentB, 0.78);
    ctx.strokeStyle = rgba(accentB, 0.78);
    drawTrackedText(ctx, text, caPx, 0, track, 'center', strokeOnly ? 'stroke' : 'fill');
    ctx.restore();
  }

  if (strokeOnly) {
    ctx.strokeStyle = fillHex;
    ctx.lineWidth = 4.2;
    drawTrackedText(ctx, text, 0, 0, track, 'center', 'stroke');
  } else {
    ctx.fillStyle = fillHex;
    drawTrackedText(ctx, text, 0, 0, track, 'center', 'fill');
  }
  ctx.restore();
}

/**
 * P(doom) → P(bloom)! 激光重铸物理拆解翻转（轻透悬立于水晶超新星之花 bloom_flower 之上）
 */
function drawDoomBloomPoster(ctx, cx, cy, size, morph, alpha, kp, caPx, flashInvert = false) {
  const m = clamp01(morph);
  const snap = EASE.ignitionSnap(m);
  const flipPhase = smoothstep(0.14, 0.72, m);
  const glow = Math.sin(m * Math.PI);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.textBaseline = 'middle';

  const sansFont = `800 ${size.toFixed(1)}px ${FONT_STACKS.display}`;
  const serifFont = `italic 500 ${(size * 1.14).toFixed(1)}px ${FONT_STACKS.serifItalic}`;
  const monoFont = `700 ${(size * 0.88).toFixed(1)}px ${FONT_STACKS.mono}`;
  const track = -0.02 * size + kp * 8;

  ctx.font = m < 0.45 ? monoFont : sansFont;
  const pW = measureTrackedText(ctx, 'P(', track);
  ctx.font = sansFont;
  const dW = ctx.measureText('d').width;
  const oomS = measureTrackedText(ctx, 'oom', track);
  ctx.font = serifFont;
  const bW = ctx.measureText('b').width;
  const lW = ctx.measureText('l').width;
  const oomF = measureTrackedText(ctx, 'oom', track * 0.5);
  const closeW = ctx.measureText(m > 0.5 ? ')!' : ')').width;

  const totalW = pW + lerp(dW + oomS, bW + lW + oomF, snap) + closeW + size * 0.08;
  let x = -totalW * 0.5;

  // 纤细三色横贯重铸激光刃（不压死花瓣！）
  if (!flashInvert && (glow > 0.05 || m > 0.55)) {
    const lineA = Math.max(glow * 0.88, m > 0.8 ? 0.36 : 0.0) * alpha;
    ctx.fillStyle = rgba('#FFC400', lineA);
    ctx.fillRect(-1920, -2.5, 3840, 5);
    ctx.fillStyle = rgba('#00F6FF', lineA * 0.55);
    ctx.fillRect(-1920, -11, 3840, 2);
    ctx.fillStyle = rgba('#FF0838', lineA * 0.55);
    ctx.fillRect(-1920, 9, 3840, 2);
  }

  const paint = (ch, px, py, font, color) => {
    ctx.font = font;
    ctx.textAlign = 'left';
    if (caPx > 0.8) {
      ctx.fillStyle = rgba('#00F6FF', alpha * (flashInvert ? 0.88 : 0.58));
      ctx.fillText(ch, px - caPx, py);
      ctx.fillStyle = rgba('#FF0838', alpha * (flashInvert ? 0.88 : 0.58));
      ctx.fillText(ch, px + caPx, py);
    }
    if (!flashInvert) {
      ctx.shadowColor = 'rgba(2, 4, 10, 0.72)';
      ctx.shadowBlur = 28;
    }
    ctx.fillStyle = color;
    ctx.fillText(ch, px, py);
    ctx.shadowBlur = 0;
  };

  const mainCol = flashInvert ? rgba('#020408', alpha) : rgba(m > 0.5 ? '#FFFBF2' : '#F6F9FF', alpha);
  const heroCol = flashInvert ? rgba('#020408', alpha) : rgba(m > 0.5 ? '#FFF0BE' : '#FF0838', alpha);

  paint('P(', x, 0, m < 0.45 ? monoFont : sansFont, mainCol);
  x += pW + size * 0.02;

  if (flipPhase < 0.5) {
    const f = flipPhase * 2;
    ctx.save();
    ctx.translate(x + dW * 0.5, -f * size * 0.05);
    ctx.scale(Math.max(0.06, Math.cos(f * Math.PI * 0.5)), 1 + f * 0.08);
    paint('d', -dW * 0.5, 0, sansFont, heroCol);
    ctx.restore();
  } else {
    const f = (flipPhase - 0.5) * 2;
    ctx.save();
    ctx.translate(x + bW * 0.5, 0);
    ctx.scale(Math.max(0.08, Math.sin(f * Math.PI * 0.5)), 1);
    paint('b', -bW * 0.5, 0, serifFont, heroCol);
    ctx.restore();
    const lOff = lerp(-bW * 0.25, bW * 0.90, EASE.ignitionSnap(f));
    ctx.save();
    ctx.globalAlpha = alpha * clamp01(f * 1.4);
    paint('l', x + lOff, lerp(-size * 0.1, 0, f), serifFont, heroCol);
    ctx.restore();
  }
  x += lerp(dW, bW + lW, snap);

  if (m < 0.96) {
    ctx.save();
    ctx.globalAlpha = alpha * (1 - smoothstep(0.28, 0.68, m));
    ctx.font = sansFont;
    if (!flashInvert) { ctx.shadowColor = 'rgba(2,4,10,0.72)'; ctx.shadowBlur = 24; }
    ctx.fillStyle = mainCol;
    drawTrackedText(ctx, 'oom', x, 0, track, 'left', 'fill');
    ctx.restore();
  }
  if (m > 0.22) {
    ctx.save();
    ctx.globalAlpha = alpha * smoothstep(0.25, 0.72, m);
    ctx.font = serifFont;
    if (!flashInvert) { ctx.shadowColor = 'rgba(2,4,10,0.72)'; ctx.shadowBlur = 24; }
    ctx.fillStyle = mainCol;
    drawTrackedText(ctx, 'oom', x, 0, track * 0.5, 'left', 'fill');
    ctx.restore();
  }
  x += lerp(oomS, oomF, snap) + size * 0.03;
  paint(m > 0.5 ? ')!' : ')', x, 0, m < 0.45 ? monoFont : sansFont, mainCol);

  ctx.restore();
}

export function createLyricLayer() {
  return {
    /**
     * Plane B：V3 奇观世界已成为绝对主角！后景仅保留极克制光学参考线（不干扰 3D 奇观！）
     */
    drawPlaneB(ctx, state) {
      const scale = state.scale || (state.height / 2160);
      const v2 = resolveV2Shot(state);
      const actId = String(state.actId || 'act1_singularity');
      const pal = getTypoPalette(state.paletteId, actId, state.palette?.dawnFactor ?? 0);

      // V3 绝大多数奇观世界会隐藏默认棱镜，这里保持极其干净的微米准星，避免后景文字穿帮抢戏！
      if (v2.archetype === 'GALLERY_FINALE' || v2.id === 'S41' || v2.id === 'S42' || v2.id === 'S43' || v2.id === 'S10') {
        return;
      }

      ctx.save();
      ctx.scale(scale, scale);

      // V3 #114/#115：3D 奇观世界隐藏默认棱镜时彻底关闭 Plane B 幽灵线框字，杜绝瞳孔/月球背后穿帮
      const allowPlaneB = state.showPlaneB === true
        || (state.hideDefaultPrism === false && v2.typoMode === 'behind_prism' && v2.id !== 'S54');
      if (allowPlaneB) {
        let word = 'HYDROGEN';
        if (actId.startsWith('act2')) word = v2.id === 'S14' ? 'SUPERNOVA' : 'GEMINI';
        else if (actId.startsWith('act3')) word = 'HYDRO';
        ctx.font = `800 320px ${FONT_STACKS.display}`;
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = rgba(pal.primary, 0.16);
        ctx.lineWidth = 2.0;
        drawTrackedText(ctx, word, 1920, 1080, 22, 'center', 'stroke');
      }

      ctx.restore();
    },

    drawPlaneFBehind() {
      // V3 把中间 3D 景深 100% 留给 34 个物理奇观世界！
    },

    /**
     * Plane F：V3 电影级克制排版（≤25% 面积，让 3D 奇观世界震撼呼吸！）
     */
    drawPlaneF(ctx, state) {
      const scale = state.scale || (state.height / 2160);
      const t = state.t ?? 0;
      const v2 = resolveV2Shot(state);
      const actId = String(state.actId || 'act1_singularity');
      const pal = getTypoPalette(state.paletteId, actId, state.palette?.dawnFactor ?? 0);
      const lb = state.letterbox || {};
      const barH = typeof lb.barHeightRef === 'number'
        ? lb.barHeightRef
        : (v2.aspect ? Math.max(0, (2160 - 3840 / v2.aspect) * 0.5) : 0);
      const grid = getSwissGrid(3840, 2160, barH > 2 ? 3840 / (2160 - barH * 2) : 0);
      const kp = v2.kickPulse;
      const punchPop = 1.0 + 0.22 * Math.exp(-v2.localT / 0.055);
      const punchCA = (v2.impact ? 22 : 0) + 14 * Math.exp(-v2.localT / 0.075);

      ctx.save();
      ctx.scale(scale, scale);

      // ════════════════════════════════════════════════════════════════
      // 【王牌破屏 #1】S41–S43 O-1 JUST×4 Stutter（半透明色膜，透出 3D 星门 proton_gate_x4！）
      // ════════════════════════════════════════════════════════════════
      if (v2.id === 'S41' || v2.id === 'S42' || v2.id === 'S43') {
        const is1 = v2.id === 'S41';
        const is2 = v2.id === 'S42';
        // 半透明色膜（0.34–0.44），绝不铺不透明死板纯色块，背后 4 重几何星门清晰震撼透出！
        ctx.fillStyle = is1 ? 'rgba(2, 4, 8, 0.42)' : (is2 ? 'rgba(255, 8, 56, 0.48)' : 'rgba(0, 246, 255, 0.42)');
        ctx.fillRect(0, 0, 3840, 2160);

        ctx.save();
        ctx.translate(1920, 1080);
        ctx.rotate(is1 ? -0.24 : (is2 ? 0.26 : -0.16));
        ctx.fillStyle = is1 ? '#FF0838' : '#020408';
        ctx.fillRect(-2400, -7, 4800, 14);
        ctx.fillStyle = is1 ? '#FFC400' : '#FFFFFF';
        ctx.fillRect(-2400, -2, 4800, 4);
        ctx.restore();

        const wordCol = is1 ? '#F6F9FF' : '#020408';
        const rot = is1 ? -0.16 : (is2 ? 0.20 : -0.11);
        drawImpactWord(ctx, 'JUST', 1920, 1080, `900 840px ${FONT_STACKS.display}`, wordCol, '#00F6FF', '#FF0838', -16, rot, punchPop, 0.96, is1 ? 24 : 16);

        ctx.font = `600 34px ${FONT_STACKS.mono}`;
        ctx.fillStyle = is1 ? '#FFC400' : '#020408';
        ctx.textBaseline = 'middle';
        drawTrackedText(ctx, `0${is1 ? 1 : is2 ? 2 : 3} / 04`, 1920, 1740, 14, 'center', 'fill');
        ctx.restore();
        return;
      }

      // ════════════════════════════════════════════════════════════════
      // 【王牌破屏 #2】S10 C1-2 FOOM!（动态读取 CTC 词时间 / keywordHits！）
      // ════════════════════════════════════════════════════════════════
      if (v2.id === 'S10') {
        const foomTime = findDynamicCueTime(state, 'C1-2', /foom/i, /foom/i, 25.68);
        const hitAge = t - foomTime;
        const isBlast = hitAge >= 0;
        const flashInv = isBlast && hitAge < 0.068;
        if (flashInv) {
          ctx.fillStyle = 'rgba(255, 196, 0, 0.72)';
          ctx.fillRect(0, 0, 3840, 2160);
        }
        const foomPop = isBlast ? 1.0 + 0.28 * Math.exp(-hitAge / 0.06) : lerp(0.88, 1.0, v2.progress);

        // 非闪帧时上下小字压在白炽爆心上：改为深曜黑墨 #050810 + 极细暖白晕边防黑碎块融合
        const drawSubOverBlast = (text, y, fontStr, track) => {
          ctx.save();
          ctx.font = fontStr;
          ctx.textBaseline = 'middle';
          if (flashInv) {
            ctx.fillStyle = '#020408';
            drawTrackedText(ctx, text, 1920, y, track, 'center', 'fill');
          } else {
            ctx.lineJoin = 'round';
            ctx.strokeStyle = 'rgba(255, 246, 224, 0.60)';
            ctx.lineWidth = 4.5;
            ctx.shadowColor = 'rgba(255, 238, 196, 0.55)';
            ctx.shadowBlur = 12;
            drawTrackedText(ctx, text, 1920, y, track, 'center', 'stroke');
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#050810';
            drawTrackedText(ctx, text, 1920, y, track, 'center', 'fill');
          }
          ctx.restore();
        };

        drawSubOverBlast("'CAUSE THE DAWN'S GOING", 650, `700 46px ${FONT_STACKS.lyricEn}`, 14);

        drawImpactWord(
          ctx, 'FOOM!', 1920, 1080,
          `900 720px ${FONT_STACKS.display}`,
          flashInv ? '#020408' : (isBlast ? '#FFC400' : '#F6F9FF'),
          '#00F6FF', '#FF0838', -20, -0.035, foomPop, 0.96, isBlast ? 22 : 8
        );

        drawSubOverBlast('——因为黎明即将轰然引爆', 1535, `600 44px ${FONT_STACKS.lyricZh}`, 8);
        ctx.restore();
        return;
      }

      // ════════════════════════════════════════════════════════════════
      // 【王牌破屏 #3】S48–S49 P(doom) → P(bloom)!（轻透悬立于盛开的 3D 水晶超新星之花！）
      // ════════════════════════════════════════════════════════════════
      if (v2.id === 'S48' || v2.id === 'S49') {
        const isBloom = v2.id === 'S49';
        const fc2Line = (state.data && Array.isArray(state.data.lyrics)) ? state.data.lyrics.find((l) => l && l.id === 'FC-2') : null;
        const fc2Start = fc2Line && Number.isFinite(fc2Line.start) ? fc2Line.start : 126.48;
        const anchors = state.data && state.data.realAudioAnchors ? state.data.realAudioAnchors : {};
        const bloomTime = findDynamicCueTime(state, 'FC-2', /bloom/i, /bloom/i, Number.isFinite(anchors.pBloomWordSec) ? anchors.pBloomWordSec : 127.257);
        const bloomAge = t - bloomTime;
        const flashHit = isBloom && ((bloomAge >= 0 && bloomAge < 0.075) || (v2.impact && v2.impact.style === 'tri_balmer_hit'));
        if (flashHit) {
          ctx.fillStyle = 'rgba(255, 196, 0, 0.68)';
          ctx.fillRect(0, 0, 3840, 2160);
        } else {
          // 极轻柔无痕微晕（仅 0.38！完整透出背后 3 层×12 片水晶花瓣！）
          drawMicroScrim(ctx, 1920, 1080, 1180, 360, 'rgba(2, 4, 10, 0.38)');
        }

        const morphSpan = Math.max(0.28, bloomTime - fc2Start);
        const morph = isBloom ? clamp01((t - fc2Start) / morphSpan) : 0.0;
        const dropPop = isBloom && bloomAge >= 0 ? 1 + 0.24 * Math.exp(-bloomAge / 0.07) : punchPop;

        // 上下副字外推错开 3 层水晶莲瓣尖端与金环；因内瓣呈亮银青高光，补窄幅深曜衬晕 + 极细暗边确保 10/10 雕刻级清晰度
        if (!flashHit) {
          drawMicroScrim(ctx, 1920, 685, 450, 72, 'rgba(2, 4, 10, 0.72)');
          drawMicroScrim(ctx, 1920, 1475, 500, 76, 'rgba(2, 4, 10, 0.72)');
        }

        const drawBloomSub = (text, y, fontStr, track, fillColor) => {
          ctx.save();
          ctx.font = fontStr;
          ctx.textBaseline = 'middle';
          if (flashHit) {
            ctx.fillStyle = '#020408';
            drawTrackedText(ctx, text, 1920, y, track, 'center', 'fill');
          } else {
            ctx.lineJoin = 'round';
            ctx.strokeStyle = 'rgba(2, 4, 10, 0.74)';
            ctx.lineWidth = 5.0;
            ctx.shadowColor = 'rgba(2, 4, 10, 0.92)';
            ctx.shadowBlur = 18;
            drawTrackedText(ctx, text, 1920, y, track, 'center', 'stroke');
            ctx.shadowBlur = 0;
            ctx.fillStyle = fillColor;
            drawTrackedText(ctx, text, 1920, y, track, 'center', 'fill');
          }
          ctx.restore();
        };

        drawBloomSub(isBloom ? "I'M UPPING MY" : "I'M DROPPING MY", 685, `700 50px ${FONT_STACKS.lyricEn}`, 16, isBloom ? '#FFF2C6' : '#D8F8FF');

        ctx.save();
        ctx.translate(1920, 1065);
        ctx.scale(dropPop, dropPop);
        drawDoomBloomPoster(ctx, 0, 0, isBloom ? 380 : 350, morph, 1.0, kp, flashHit ? 20 : (isBloom ? 14 : 18), flashHit);
        ctx.restore();

        drawBloomSub(isBloom ? '我正拉满我的 P(bloom)！' : '我正抛下我的 P(doom)，', 1475, `600 46px ${FONT_STACKS.lyricZh}`, 9, '#FFFFFF');
        ctx.restore();
        return;
      }

      // ════════════════════════════════════════════════════════════════
      // 【Act V 收官铭牌】S58（S56 微距与 S57 侧面扇面保持 100% 干净零字！）
      // ════════════════════════════════════════════════════════════════
      if (v2.archetype === 'GALLERY_FINALE') {
        if (v2.id === 'S58') {
          const enter = EASE.massInertia(clamp01(v2.localT / 0.9));
          const outroFade = 1 - smoothstep((state.duration || 156.68) - 1.2, (state.duration || 156.68) - 0.1, t);
          const a = clamp01(enter * outroFade);
          const cx = 1920, cy = 1838 + (1 - enter) * 18;
          drawMicroScrim(ctx, cx, cy + 8, 860, 175, 'rgba(237, 239, 242, 0.48)');
          ctx.font = `500 25px ${FONT_STACKS.mono}`; ctx.fillStyle = rgba('#48515E', a * 0.95); ctx.textBaseline = 'middle';
          drawTrackedText(ctx, 'CLEANROOM LAB  ·  Z = 1  ·  1s¹  ·  BALMER SERIES', cx, cy - 98, 10, 'center', 'fill');
          ctx.font = `600 116px ${FONT_STACKS.display}`; ctx.fillStyle = rgba('#11151E', a);
          drawTrackedText(ctx, 'GEMINI 4  HYDROGEN', cx, cy - 26, 18, 'center', 'fill');
          ctx.font = `italic 500 50px ${FONT_STACKS.serifItalic}`; ctx.fillStyle = rgba('#26303F', a * 0.92);
          drawTrackedText(ctx, 'xHigh Reasoning  ·  From P(doom) to P(bloom)', cx, cy + 68, 3.2, 'center', 'fill');
          const barW = 72, gap = 22, sx = cx - (4 * barW + 3 * gap) * 0.5;
          for (let i = 0; i < BALMER_LINES.length; i++) {
            ctx.fillStyle = rgba(BALMER_LINES[i].hex, a * 0.95);
            ctx.fillRect(sx + i * (barW + gap), cy + 128, barW * enter, 5);
          }
        }
        ctx.restore();
        return;
      }

      // 纯器乐/过门/激光切片镜：零文字干扰！让 3D 奇观 100% 霸屏
      if (v2.id === 'S01' || v2.id === 'S15' || v2.id === 'S54' || v2.id === 'S55') {
        ctx.restore();
        return;
      }

      // ════════════════════════════════════════════════════════════════
      // 常规电影级克制排版（≤25% 面积，锚定在下部或边缘安全带，绝不挡中央奇观！）
      // ════════════════════════════════════════════════════════════════
      const active = getActiveLines(state, v2);
      if (!active.length) { ctx.restore(); return; }
      const line = active[active.length - 1];
      const lineStart = Number.isFinite(line.start) ? line.start : v2.start;
      const lineEnd = Number.isFinite(line.end) ? line.end : v2.end;
      const dur = Math.max(0.25, lineEnd - lineStart);
      const localLT = t - lineStart;
      // 自然收尾淡出（防歌词唱完仍死赖屏幕）
      const lineFadeOut = 1 - smoothstep(lineEnd - 0.14, lineEnd + 0.05, t);
      const lineFadeIn = smoothstep(lineStart - 0.03, lineStart + 0.06, t);
      const lineAlpha = clamp01(lineFadeIn * lineFadeOut);
      if (lineAlpha <= 0.005) { ctx.restore(); return; }

      // 科研仪表微角标（加轻柔暗垫与高对比配色，确保在亮青网格与光纤谷底锋利可读！）
      if (v2.id === 'S04') {
        drawMicroScrim(ctx, 505, 440, 275, 72, 'rgba(2, 6, 14, 0.62)');
        ctx.save();
        ctx.font = `600 34px ${FONT_STACKS.mono}`;
        ctx.fillStyle = rgba('#7DF9FF', 0.98);
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(2, 6, 14, 0.92)';
        ctx.shadowBlur = 16;
        drawTrackedText(ctx, `LOSS(θ)  ${(Math.exp(-v2.progress * 3.8) * 4.2 + 0.012).toFixed(3)}`, 320, 440, 5, 'left', 'fill');
        ctx.restore();
      } else if (v2.id === 'S26') {
        const c25Start = findDynamicCueTime(state, 'C2-5', null, null, v2.start ?? 66.45);
        const c25Base = Number.isFinite(lineStart) && line.id === 'C2-5' ? lineStart : c25Start;
        const val = Math.round(1000000 * Math.pow(clamp01((t - c25Base) / Math.max(0.5, dur * 0.88)), 1.65));
        drawMicroScrim(ctx, 3160, 460, 470, 96, 'rgba(2, 6, 14, 0.74)');
        ctx.save();
        ctx.font = `700 72px ${FONT_STACKS.mono}`;
        ctx.fillStyle = rgba('#DCFCFF', 0.98);
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(2, 6, 14, 0.96)';
        ctx.shadowBlur = 24;
        drawTrackedText(ctx, `${val.toLocaleString('en-US')} TOK/S`, 3520, 460, 4, 'right', 'fill');
        ctx.restore();
      }

      const isLeft = v2.typoMode === 'left_kinetic';
      const isRight = v2.typoMode === 'right_kinetic';
      const safeBottomY = Math.min(grid.safeBottom - 145, 1740);
      const anchorX = isLeft ? grid.colLeft(0) : (isRight ? grid.colRight(11) : 1920);
      const anchorY = safeBottomY;
      const align = isLeft ? 'left' : (isRight ? 'right' : 'center');

      // 克制精致的电影字阶（82–104px，彻底告别 500–800px 占满整屏挡 3D 奇观！）
      const enText = String(line.en || '');
      const words = enText.split(/\s+/).filter(Boolean);
      const baseSize = v2.id === 'S52' || v2.id === 'S53' ? 112 : (v2.typoMode === 'clean_sub' ? 78 : 92);
      const maxW = isLeft || isRight ? 2100 : 2900;

      const wordObjs = words.map((w) => {
        const clean = w.toLowerCase().replace(/[^a-z0-9()\-']/g, '');
        const isPoet = POETIC_WORDS.has(clean);
        const fSize = isPoet ? baseSize * 1.12 : baseSize;
        const font = isPoet
          ? `italic 400 ${fSize.toFixed(0)}px ${FONT_STACKS.serifItalic}`
          : `700 ${fSize.toFixed(0)}px ${FONT_STACKS.display}`;
        ctx.font = font;
        return { w, isPoet, font, fSize, width: measureTrackedText(ctx, w, -0.018 * fSize) };
      });
      const wordTimings = resolveWordTimings(line, words, lineStart, dur);
      const spaceW = baseSize * 0.26;
      const rawTotal = wordObjs.reduce((s, o) => s + o.width, 0) + Math.max(0, wordObjs.length - 1) * spaceW;
      const fit = rawTotal > maxW ? Math.max(0.58, maxW / rawTotal) : 1.0;

      const totalW = rawTotal * fit;
      const scrimCX = isLeft ? anchorX + totalW * 0.5 : (isRight ? anchorX - totalW * 0.5 : anchorX);
      ctx.save();
      ctx.globalAlpha = lineAlpha;
      drawMicroScrim(ctx, scrimCX, anchorY + 26, totalW * 0.62 + 180, baseSize * 1.55, pal.scrimColor);
      ctx.restore();

      ctx.save();
      ctx.translate(anchorX, anchorY);
      ctx.scale(fit, fit);
      ctx.textBaseline = 'middle';

      let curX = align === 'center' ? -rawTotal * 0.5 : (align === 'right' ? -rawTotal : 0);
      for (let i = 0; i < wordObjs.length; i++) {
        const o = wordObjs[i];
        const wt = wordTimings[i] || { start: lineStart, end: lineEnd };
        const age = t - wt.start;
        // 唱前 0.03s 极短预显，唱响瞬间干脆落定；绝不提前偷跑！
        const appear = clamp01((age + 0.03) / 0.11) * lineFadeOut;
        const pop = age >= 0 ? 1 + 0.12 * Math.exp(-age / 0.055) : 0.94;
        if (appear > 0.01) {
          ctx.save();
          ctx.translate(curX + o.width * 0.5, (1 - EASE.ignitionSnap(clamp01((age + 0.03) / 0.16))) * 14);
          ctx.scale(pop, pop);
          ctx.globalAlpha = appear;
          ctx.font = o.font;
          ctx.shadowColor = 'rgba(2, 4, 10, 0.78)';
          ctx.shadowBlur = 18;
          ctx.fillStyle = o.isPoet ? pal.accent : pal.primary;
          drawTrackedText(ctx, o.w, 0, 0, -0.018 * o.fSize, 'center', 'fill');
          ctx.restore();
        }
        curX += o.width + spaceW;
      }

      if (line.zh) {
        const zhIn = clamp01(smoothstep(-0.02, 0.16, localLT));
        ctx.globalAlpha = zhIn * lineFadeOut * 0.94;
        ctx.font = `500 40px ${FONT_STACKS.lyricZh}`;
        ctx.shadowColor = 'rgba(2, 4, 10, 0.78)';
        ctx.shadowBlur = 16;
        ctx.fillStyle = pal.secondary;
        drawTrackedText(ctx, line.zh, align === 'center' ? 0 : (align === 'right' ? -6 : 6), baseSize * 0.88, 6, align, 'fill');
      }

      ctx.restore();
      ctx.restore();
    },

    dispose() {},
  };
}
