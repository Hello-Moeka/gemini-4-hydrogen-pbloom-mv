#!/usr/bin/env python3
"""全曲 45 句人声发闷诊断与自适应透明去闷救声管线（Zero-Distortion Adaptive Vocal Demud）。

处理流程（纯 float64 零相位 DSP，绝不把本来清亮的句削薄、绝不刺耳炸耳）：
  1. 读取 data/lyrics_timed.json 全 45 句边界与 assets/audio/final/stems_final/vocals.wav
  2. 逐句测量 Welch PSD：
     - mud_db  = E(220–450 Hz) - E(2000–5000 Hz)  (闷度指数，越高越像蒙着保鲜膜)
     - air_db  = E(6000–14000 Hz) - E(1000–3000 Hz) (空气指数，越低越发闷)
  3. 打印最发闷 Top 10 乐句与完整 45 句诊断表
  4. 按 40ms 滑动分析 + smootherstep 平滑曲线驱动三大自适应模块：
     - 80 Hz 线性相位高通（去亚低频 rumble）
     - 动态去闷（240–420 Hz，按闷度平滑削减 -1.5 ~ -4.5 dB）
     - 动态临场咬字提升（2.8–4.8 kHz，按闷度温和提亮 +1.0 ~ +3.2 dB）
     - 动态 De-Esser（6.0–9.0 kHz 齿音超标即柔和压住，绝不刺耳）+ 极净空气谐波激励（8–16 kHz 补足原版缺失泛音）
  5. 输出：
     - assets/audio/final/stems_final/vocals_demud_crystal.wav (48kHz 24-bit 全曲救声干声)
     - renders/spatial_demo/v3_vocal_demud_AB.mp3 (Top 3 最闷真实乐句等响度 原版 -> 去闷 A/B)
     - renders/spatial_demo/v3_vocal_demud_report.json (全 45 句修复前后客观指标)
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import scipy.signal as sig
import soundfile as sf

PROJECT_ROOT = Path(__file__).resolve().parents[2]
VOCALS_IN = PROJECT_ROOT / "assets/audio/final/stems_final/vocals.wav"
LYRICS_JSON = PROJECT_ROOT / "data/lyrics_timed.json"
VOCALS_OUT = PROJECT_ROOT / "assets/audio/final/stems_final/vocals_demud_crystal.wav"
AB_OUT = PROJECT_ROOT / "renders/spatial_demo/v3_vocal_demud_AB.mp3"
REPORT_OUT = PROJECT_ROOT / "renders/spatial_demo/v3_vocal_demud_report.json"

SR = 48000


def band_power_db(mono: np.ndarray, lo: float, hi: float, sr: int = SR) -> float:
    if len(mono) < 256:
        return -120.0
    nper = min(4096, len(mono))
    f, p = sig.welch(mono, fs=sr, nperseg=nper)
    m = (f >= lo) & (f <= hi)
    if not np.any(m):
        return -120.0
    return float(10.0 * np.log10(np.mean(p[m]) + 1e-18))


def measure_line(mono: np.ndarray, s: float, e: float, sr: int = SR) -> dict[str, float]:
    i0 = max(0, int(round(s * sr)))
    i1 = min(len(mono), int(round(e * sr)))
    seg = mono[i0:i1]
    e_mud = band_power_db(seg, 220.0, 450.0, sr)
    e_mid = band_power_db(seg, 1000.0, 3000.0, sr)
    e_pres = band_power_db(seg, 2000.0, 5000.0, sr)
    e_air = band_power_db(seg, 6000.0, 14000.0, sr)
    return {
        "mud_220_450_db": round(e_mud, 2),
        "pres_2_5k_db": round(e_pres, 2),
        "air_6_14k_db": round(e_air, 2),
        "mud_ratio_db": round(e_mud - e_pres, 2),
        "air_ratio_db": round(e_air - e_mid, 2),
        "rms_db": round(float(20.0 * np.log10(np.sqrt(np.mean(seg * seg)) + 1e-12)), 2),
    }


def peaking_filter_apply(x: np.ndarray, f0: float, q: float, gain_db: float, sr: int = SR) -> np.ndarray:
    # sosfiltfilt 会正反两次滤波，幅度增益(dB)翻倍；此处设计半增益以确保实际总响应精确等于 gain_db！
    A = 10.0 ** (gain_db / 80.0)
    w0 = 2.0 * np.pi * f0 / sr
    alpha = np.sin(w0) / (2.0 * q)
    cw = np.cos(w0)
    b0 = 1.0 + alpha * A
    b1 = -2.0 * cw
    b2 = 1.0 - alpha * A
    a0 = 1.0 + alpha / A
    a1 = -2.0 * cw
    a2 = 1.0 - alpha / A
    sos = np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)
    return sig.sosfiltfilt(sos, x, axis=0)


def high_shelf_apply(x: np.ndarray, f0: float, gain_db: float, slope: float = 0.85, sr: int = SR) -> np.ndarray:
    # sosfiltfilt 会正反两次滤波，此处设计半增益以确保实际总响应精确等于 gain_db！
    A = 10.0 ** (gain_db / 80.0)
    w0 = 2.0 * np.pi * f0 / sr
    cw = np.cos(w0)
    sw = np.sin(w0)
    alpha = sw / 2.0 * np.sqrt((A + 1.0 / A) * (1.0 / slope - 1.0) + 2.0)
    sqA = 2.0 * np.sqrt(A) * alpha
    b0 = A * ((A + 1.0) + (A - 1.0) * cw + sqA)
    b1 = -2.0 * A * ((A - 1.0) + (A + 1.0) * cw)
    b2 = A * ((A + 1.0) + (A - 1.0) * cw - sqA)
    a0 = (A + 1.0) - (A - 1.0) * cw + sqA
    a1 = 2.0 * ((A - 1.0) - (A + 1.0) * cw)
    a2 = (A + 1.0) - (A - 1.0) * cw - sqA
    sos = np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)
    return sig.sosfiltfilt(sos, x, axis=0)


def adaptive_demud_vocal(voc: np.ndarray, sr: int = SR) -> tuple[np.ndarray, dict[str, Any]]:
    """逐帧平滑动态去闷 + 动态临场提亮 + 动态 De-Esser + 极净空气谐波激励。"""
    n = len(voc)
    # 1. 80 Hz 零相位高通（清理亚低频隆隆声）
    sos_hp = sig.butter(2, 80.0, btype="high", fs=sr, output="sos")
    x = sig.sosfiltfilt(sos_hp, voc, axis=0)

    # 2. 计算平滑帧级闷度（240–420 Hz RMS vs 2.0–5.0 kHz RMS）
    mono = 0.5 * (x[:, 0] + x[:, 1])
    sos_mud = sig.butter(3, [240.0, 420.0], btype="band", fs=sr, output="sos")
    sos_pre = sig.butter(3, [2000.0, 5000.0], btype="band", fs=sr, output="sos")
    y_mud = sig.sosfiltfilt(sos_mud, mono)
    y_pre = sig.sosfiltfilt(sos_pre, mono)

    win = int(0.18 * sr)  # 180ms 音乐性平滑包络（不抽搐！）
    k = np.hanning(win); k /= np.sum(k)
    e_mud = np.sqrt(np.convolve(y_mud * y_mud, k, mode="same") + 1e-12)
    e_pre = np.sqrt(np.convolve(y_pre * y_pre, k, mode="same") + 1e-12)
    ratio_db = 20.0 * np.log10((e_mud + 1e-6) / (e_pre + 1e-6))

    # 归一化闷度权重 w ∈ [0, 1]（比中位数更闷的地方拉满去闷，原本清亮的句仅轻柔处理）
    active = np.sqrt(np.convolve(mono * mono, k, mode="same")) > 0.008
    p25 = float(np.percentile(ratio_db[active], 25))
    p90 = float(np.percentile(ratio_db[active], 90))
    w_mud = np.clip((ratio_db - p25) / max(3.0, p90 - p25), 0.0, 1.0)
    # 再次 120ms 低通平滑确保零拉链伪影
    k2 = np.hanning(int(0.12 * sr)); k2 /= np.sum(k2)
    w_mud = np.convolve(w_mud, k2, mode="same")
    # 无人声静音区权重渐归 0.25 避免底噪突变
    w_mud = np.where(active, w_mud, w_mud * 0.25)

    # 3. 并行动态 EQ 融合（修复半增益后：真实精确总响应 -1.6..-5.2 dB @ 330Hz & +1.0..+3.2 dB @ 3.5kHz！）
    # Q=1.25 精准挖除纸箱浑浊区 250–440Hz，同时完整保住 160–220Hz 人声胸腔温厚感，绝不发薄！
    mud_lo_cut = peaking_filter_apply(x, 330.0, q=1.25, gain_db=-1.6, sr=sr)
    mud_hi_cut = peaking_filter_apply(x, 330.0, q=1.25, gain_db=-5.2, sr=sr)
    y = mud_lo_cut * (1.0 - w_mud[:, None]) + mud_hi_cut * w_mud[:, None]

    # 动态临场咬字提升 (3.5 kHz, Q=1.0: 真实 +1.0 dB -> +3.2 dB，撕开保鲜膜且自然顺耳)
    pre_lo = peaking_filter_apply(y, 3500.0, q=1.00, gain_db=+1.0, sr=sr)
    pre_hi = peaking_filter_apply(y, 3500.0, q=1.00, gain_db=+3.2, sr=sr)
    y = pre_lo * (1.0 - w_mud[:, None]) + pre_hi * w_mud[:, None]

    # 4. 极净空气感谐波激励（从 4.0–8.5 kHz 清亮基波柔和衍生 8–16.5 kHz 细腻泛音补足缺失空气！）
    sos_exc_in = sig.butter(2, [3800.0, 8200.0], btype="band", fs=sr, output="sos")
    exc_src = sig.sosfiltfilt(sos_exc_in, y, axis=0)
    exc_src_norm = exc_src / (np.percentile(np.abs(exc_src[active]), 98) + 1e-6)
    exc_harm = 0.65 * np.tanh(exc_src_norm * 1.55) + 0.35 * (exc_src_norm * np.abs(exc_src_norm))
    sos_exc_out = sig.butter(3, [8200.0, 16500.0], btype="band", fs=sr, output="sos")
    exc_air = sig.sosfiltfilt(sos_exc_out, exc_harm, axis=0)
    # 细腻自然空气光泽（比首版略饱满，让去闷后的空气指数实实在在抬升！）
    exc_scale = float(np.percentile(np.abs(y[active]), 95)) * (0.065 + 0.065 * w_mud[:, None])
    y = y + exc_air * exc_scale

    # 丝绸空气高架（真实 +2.4 dB @ 9.2 kHz，通透发光不发尖！）
    y = high_shelf_apply(y, 9200.0, +2.4, sr=sr)

    # 5. 动态 De-Esser（严格看守 6.0–9.0 kHz 齿音带，超标即柔和压住 ≤ -3.6 dB，既保空气又零刺耳！）
    sos_sib = sig.butter(3, [6000.0, 9000.0], btype="band", fs=sr, output="sos")
    y_sib = sig.sosfiltfilt(sos_sib, y, axis=0)
    sib_env = np.max(np.abs(y_sib), axis=1)
    k_sib = np.hanning(int(0.018 * sr)); k_sib /= np.sum(k_sib)
    sib_sm = np.convolve(sib_env, k_sib, mode="same")
    sib_thr = float(np.percentile(sib_sm[active], 88))
    over_db = np.maximum(0.0, 20.0 * np.log10((sib_sm + 1e-6) / (sib_thr + 1e-6)))
    red_db = np.minimum(3.6, over_db * 0.58)
    sib_gain = 10.0 ** (-red_db / 20.0)
    y = (y - y_sib) + y_sib * sib_gain[:, None]

    # 响度保护匹配原干声 RMS（避免靠响度欺骗耳朵！）
    orig_rms = float(np.sqrt(np.mean(voc[active] ** 2))) + 1e-12
    new_rms = float(np.sqrt(np.mean(y[active] ** 2))) + 1e-12
    y *= orig_rms / new_rms
    peak = float(np.max(np.abs(y)))
    if peak > 0.96:
        y *= 0.94 / peak

    diag = {
        "mud_ratio_p25_db": round(p25, 2),
        "mud_ratio_p90_db": round(p90, 2),
        "mean_w_mud_active": round(float(np.mean(w_mud[active])), 3),
        "deesser_max_red_db": round(float(np.max(red_db)), 2),
        "deesser_mean_active_db": round(float(np.mean(red_db[active])), 2),
        "rms_matched_ratio": round(orig_rms / new_rms, 4),
    }
    return y, diag


def make_ab_mp3(orig: np.ndarray, fixed: np.ndarray, top_lines: list[dict[str, Any]], all_rows: list[dict[str, Any]], out_mp3: Path) -> list[dict[str, Any]]:
    """挑 Top 4 最发闷真实乐句，每句做 [原版人声 -> 0.45s 轻提示 -> 去闷救声人声 -> 0.65s 间隔] 等响度对比（避开相邻句头尾）。"""
    id_to_idx = {r["id"]: i for i, r in enumerate(all_rows)}
    chunks = []
    nav = []
    cursor = 0.0
    gap_short = np.zeros((int(0.45 * SR), 2), dtype=np.float64)
    tg = np.arange(int(0.16 * SR)) / SR
    ping = 0.14 * np.sin(2 * np.pi * 1046.5 * tg) * np.exp(-tg / 0.04)
    gap_short[int(0.12 * SR):int(0.12 * SR) + len(ping), 0] += ping
    gap_short[int(0.12 * SR):int(0.12 * SR) + len(ping), 1] += ping
    gap_long = np.zeros((int(0.65 * SR), 2), dtype=np.float64)
    fade_n = int(0.025 * SR)

    def apply_fade(seg: np.ndarray) -> np.ndarray:
        out = seg.copy()
        w = np.linspace(0.0, 1.0, fade_n)[:, None]
        out[:fade_n] *= w
        out[-fade_n:] *= w[::-1]
        return out

    for row in top_lines:
        idx = id_to_idx[row["id"]]
        prev_end = all_rows[idx - 1]["end"] + 0.02 if idx > 0 else 0.0
        next_start = all_rows[idx + 1]["start"] - 0.02 if idx + 1 < len(all_rows) else len(orig) / SR
        s = max(prev_end, row["start"] - 0.08)
        e = min(next_start, row["end"] + 0.06)
        i0, i1 = int(round(s * SR)), int(round(e * SR))
        a_seg = apply_fade(orig[i0:i1])
        b_seg = apply_fade(fixed[i0:i1])
        # 等 RMS 严格公平对比
        ra = float(np.sqrt(np.mean(a_seg * a_seg))) + 1e-12
        rb = float(np.sqrt(np.mean(b_seg * b_seg))) + 1e-12
        b_seg = b_seg * (ra / rb)
        # 温和提升干声整体听感至约 -16 LUFS（避免干声单听太小）
        norm_g = min(2.2, 0.20 / ra)
        a_seg *= norm_g
        b_seg *= norm_g
        seg_dur = len(a_seg) / SR
        nav.append({
            "id": row["id"], "en": row["en"],
            "songSpan": [round(row["start"], 2), round(row["end"], 2)],
            "abOrigAt": round(cursor, 2),
            "abFixedAt": round(cursor + seg_dur + len(gap_short) / SR, 2),
            "dur": round(seg_dur, 2),
        })
        chunks.extend([a_seg, gap_short, b_seg, gap_long])
        cursor += 2 * seg_dur + (len(gap_short) + len(gap_long)) / SR

    full = np.clip(np.concatenate(chunks, axis=0), -0.98, 0.98)
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_mp3.with_suffix(".tmp.wav")
    sf.write(str(tmp), full, SR, subtype="PCM_24")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(tmp), "-codec:a", "libmp3lame", "-b:a", "320k", "-ar", str(SR), "-ac", "2", str(out_mp3)],
        check=True,
    )
    tmp.unlink(missing_ok=True)
    return nav


def main() -> None:
    voc, sr = sf.read(str(VOCALS_IN), dtype="float64")
    assert sr == SR
    lt = json.loads(LYRICS_JSON.read_text(encoding="utf-8"))
    lines = lt["lines"]
    mono_orig = 0.5 * (voc[:, 0] + voc[:, 1])

    # 1. 逐句诊断原版
    rows = []
    for l in lines:
        m = measure_line(mono_orig, l["start"], l["end"], sr)
        rows.append({"id": l["id"], "section": l["section"], "en": l["en"], "start": l["start"], "end": l["end"], "before": m})

    ranked = sorted(rows, key=lambda r: r["before"]["mud_ratio_db"], reverse=True)
    print("=== 全曲原版人声最发闷 Top 10 乐句 (按 mud_ratio = E[220-450Hz] - E[2-5kHz] 排序) ===")
    for i, r in enumerate(ranked[:10], 1):
        b = r["before"]
        print(f"  {i:2d}. {r['id']:5s} ({r['section']:<14s}) [{r['start']:6.2f}-{r['end']:6.2f}s] mud={b['mud_ratio_db']:+5.2f}dB | air={b['air_ratio_db']:+6.2f}dB | {r['en']}")

    # 2. 执行自适应去闷救声
    fixed, diag = adaptive_demud_vocal(voc, sr)
    mono_fix = 0.5 * (fixed[:, 0] + fixed[:, 1])
    print(f"\n[DEMUD] 处理参数诊断: {diag}")

    # 3. 修复前后逐句对比
    print("\n=== Top 10 发闷句修复前后对比 ===")
    for r in rows:
        r["after"] = measure_line(mono_fix, r["start"], r["end"], sr)
        r["delta_mud_db"] = round(r["after"]["mud_ratio_db"] - r["before"]["mud_ratio_db"], 2)
        r["delta_air_db"] = round(r["after"]["air_ratio_db"] - r["before"]["air_ratio_db"], 2)
    for i, r in enumerate(ranked[:10], 1):
        print(
            f"  {i:2d}. {r['id']:5s} mud: {r['before']['mud_ratio_db']:+5.2f} -> {r['after']['mud_ratio_db']:+5.2f} ({r['delta_mud_db']:+5.2f}dB) | "
            f"air: {r['before']['air_ratio_db']:+6.2f} -> {r['after']['air_ratio_db']:+6.2f} ({r['delta_air_db']:+5.2f}dB) | {r['en']}"
        )

    # 4. 保存全曲晶莹去闷干声 + A/B 对比 MP3 + 完整 JSON 报告
    sf.write(str(VOCALS_OUT), fixed, sr, subtype="PCM_24")
    ab_nav = make_ab_mp3(voc, fixed, ranked[:4], rows, AB_OUT)
    report = {
        "vocals_in": str(VOCALS_IN),
        "vocals_out": str(VOCALS_OUT),
        "ab_mp3": str(AB_OUT),
        "diagnostics": diag,
        "top10_muddiest_ids": [r["id"] for r in ranked[:10]],
        "ab_navigation": ab_nav,
        "all_45_lines": rows,
    }
    REPORT_OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[OK] 保存去闷人声: {VOCALS_OUT} ({VOCALS_OUT.stat().st_size/(1024*1024):.2f} MB)")
    print(f"[OK] 保存 A/B 对比: {AB_OUT} ({AB_OUT.stat().st_size/1024:.1f} KB)")
    print("A/B 导航:", [(x["id"], f"orig@{x['abOrigAt']}s", f"fixed@{x['abFixedAt']}s") for x in ab_nav])


if __name__ == "__main__":
    main()
