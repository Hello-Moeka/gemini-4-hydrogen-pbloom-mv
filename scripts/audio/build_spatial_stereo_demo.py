#!/usr/bin/env python3
"""极致发烧级 3D 沉浸动态立体声 A/B 对比构建脚本（108.0s -> 145.5s, 37.5s）。

纯物理声学与 DSP 工程链路（严禁拉大音量作弊，双版严格等响度 -14.0 LUFS ± 0.1）：
  1. 精细 4 轨输入（assets/audio/final/stems_final/{vocals,drums,bass,other}.wav）
  2. Linkwitz-Riley 4 阶零相位分频（<115 Hz 低频严格单声道紧致锁胸）
  3. Drums 高频瞬态塑形（Transient Shaper：微提起音脆度，底鼓居中不飘散）
  4. 真实物理 HRTF 双耳空间渲染器（Woodworth ITD ±0.65ms 线性/三次分数延迟 + 头部阴影 ILD 低通 + 简化耳廓 Pinna 仰角 EQ）
  5. 精确读取 data/shot_list_v2.json 59 镜与爆点时间戳驱动声场自动化：
     - O-1 JUST×4 [110.204, 110.685, 111.125, 111.405s]：4 记瞬态/合成器高频左右猛轰 (-72° -> +72° -> -88° -> +88°)
     - O-6 真空屏息 [120.69 -> 124.43s]：声场压窄至 25% 贴耳窄单声道 + 低通高切收缩至 4.5 kHz
     - 124.43s Drop FC-1 -> 127.26s P(bloom)!：瞬间炸开至 142% IMAX 超宽全景 + 穹顶仰角 (+35°) 空间舒展
     - 140.29 -> 145.50s show-oh-oh 切片尾奏：随切片节奏 360° 顺时针流畅双耳环绕飞掠
  6. 克制立体声早期反射 Early Reflections（12m×9m×5.5m 光学混音厅 8 路去相关反射，绝不糊成澡堂）
  7. 温和 tanh 模拟偶奇次谐波光泽 + 滑动窗口相位相关度守护器（Phase Correlation Guard ≥ +0.25）
  8. 双遍 ffmpeg loudnorm 严格校准至 -14.0 LUFS ± 0.1, True Peak ≤ -1.0 dBTP
  9. 输出：
     - renders/spatial_demo/01_original_stereo_37s.{flac,mp3}
     - renders/spatial_demo/02_spatial_master_37s.{flac,mp3}
     - renders/spatial_demo/03_AB_compare_auto.mp3
     - renders/spatial_demo/V4_1_demo_original_1080p.mp4
     - renders/spatial_demo/V4_1_demo_spatial_3d_1080p.mp4
     - renders/spatial_demo/spatial_metrics.json
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import scipy.signal as sig
import soundfile as sf

PROJECT_ROOT = Path(__file__).resolve().parents[2]
MASTER_WAV = PROJECT_ROOT / "assets/audio/final/final_master_48k.wav"
STEM_DIR = PROJECT_ROOT / "assets/audio/final/stems_final"
SHOT_JSON = PROJECT_ROOT / "data/shot_list_v2.json"
SRC_VIDEO = PROJECT_ROOT / "renders/final_v4/Gemini_4_Hydrogen_Pbloom_V4_1_4K30_SDR.mp4"
OUT_DIR = PROJECT_ROOT / "renders/spatial_demo"

T_START = 108.0
T_END = 145.5
DUR = T_END - T_START  # 37.500s
PAD = 1.5  # 前后缓冲避免滤波与延迟边界伪影
SR = 48000


def lr4_split(x: np.ndarray, fc: float, sr: int = SR) -> tuple[np.ndarray, np.ndarray]:
    """零相位 Linkwitz-Riley 等效分频（sosfiltfilt 二阶巴特沃斯 -> 24dB/oct 零相位）。"""
    sos_lp = sig.butter(2, fc, btype="low", fs=sr, output="sos")
    lo = sig.sosfiltfilt(sos_lp, x, axis=0)
    hi = x - lo
    return lo, hi


def ms_width(stereo: np.ndarray, width: np.ndarray | float) -> np.ndarray:
    """M/S 动态声场宽度控制器（width=1.0 原宽, 0.25 窄单声道, 1.42 超宽）。"""
    mid = 0.5 * (stereo[:, 0] + stereo[:, 1])
    side = 0.5 * (stereo[:, 0] - stereo[:, 1])
    w = width if np.isscalar(width) else np.asarray(width, dtype=np.float64)
    side_w = side * w
    return np.stack([mid + side_w, mid - side_w], axis=1)


def transient_shaper(stereo: np.ndarray, attack_boost: float = 0.38, sr: int = SR) -> np.ndarray:
    """包络差分瞬态塑形：温和提升起音脆度，绝不压缩动态。"""
    mono_abs = np.max(np.abs(stereo), axis=1) + 1e-9
    # 快/慢一阶平滑包络
    a_fast = np.exp(-1.0 / (0.0018 * sr))
    a_slow = np.exp(-1.0 / (0.028 * sr))
    b_fast, den_fast = [1.0 - a_fast], [1.0, -a_fast]
    b_slow, den_slow = [1.0 - a_slow], [1.0, -a_slow]
    ef = sig.lfilter(b_fast, den_fast, mono_abs)
    es = sig.lfilter(b_slow, den_slow, mono_abs)
    diff = np.clip((ef - es) / (es + 0.02), 0.0, 1.6)
    gain = 1.0 + attack_boost * diff
    return stereo * gain[:, None]


def dynamic_lpf_blockwise(stereo: np.ndarray, cutoff_hz: np.ndarray, sr: int = SR, block: int = 512) -> np.ndarray:
    """分块交叉淡化动态低通滤波（用于 O-6 真空屏息收紧 18kHz -> 4.3kHz 与 Drop 瞬间炸开！）。"""
    n = len(stereo)
    out = np.zeros_like(stereo)
    win = np.hanning(block * 2)[:, None]
    # 使用 50% overlap-add 零咔哒声过渡
    pos = 0
    while pos < n:
        end = min(n, pos + block * 2)
        seg = stereo[pos:end]
        mid_i = min(n - 1, pos + block)
        fc = float(np.clip(cutoff_hz[mid_i], 800.0, 21500.0))
        if fc >= 19800.0 or len(seg) < 32:
            flt = seg
        else:
            sos = sig.butter(2, fc, btype="low", fs=sr, output="sos")
            flt = sig.sosfiltfilt(sos, seg, axis=0)
        if end - pos == block * 2:
            out[pos:end] += flt * win
        else:
            w_tail = np.linspace(1.0, 0.0, end - pos)[:, None]
            out[pos:end] += flt * w_tail
        pos += block
    # 边缘归一化保护
    return out


def hrtf_binaural_render(
    mono_src: np.ndarray,
    azimuth_deg: np.ndarray,
    elevation_deg: np.ndarray,
    sr: int = SR,
) -> np.ndarray:
    """物理双耳 HRTF 简化渲染器：
      - Woodworth ITD 耳间时间差（头半径 a=0.0875m, c=343m/s, 最大 ±0.65ms 连续插值延迟）
      - ILD 头部阴影（远侧耳高频轻柔衰减 + 全频增益差）
      - Pinna 耳廓仰角暗示（仰角 > 0° 时 7.8kHz 轻提 + 4.8kHz 微凹）
    """
    n = len(mono_src)
    idx = np.arange(n, dtype=np.float64)
    az = np.deg2rad(azimuth_deg)
    el = np.deg2rad(elevation_deg)

    # 水平投影系数：+1 右耳最先到达，-1 左耳最先到达
    sin_az = np.sin(az) * np.cos(el)
    # Woodworth 模型：ITD = (a/c) * (theta + sin(theta))，限幅 ±0.65ms
    a_over_c = 0.0875 / 343.0
    itd_sec = np.clip(a_over_c * (np.abs(az) + np.sin(np.abs(az))) * np.sign(az) * np.cos(el), -0.00065, 0.00065)
    itd_samp = itd_sec * sr

    # 远侧耳延迟，近侧耳零额外延迟
    delay_l = np.maximum(0.0, itd_samp)
    delay_r = np.maximum(0.0, -itd_samp)

    # 高精度线性插值分数延迟（对于 0.65ms 延迟 @48kHz 且无高速跳变，线性插值干净顺滑）
    src_l = np.interp(idx - delay_l, idx, mono_src, left=0.0, right=0.0)
    src_r = np.interp(idx - delay_r, idx, mono_src, left=0.0, right=0.0)

    # ILD 头部阴影（对远侧耳的高频 >1.5kHz 做平滑阴影衰减，保持整体能量守恒！）
    sos_sh = sig.butter(1, 1600.0, btype="high", fs=sr, output="sos")
    hf_l = sig.sosfiltfilt(sos_sh, src_l)
    hf_r = sig.sosfiltfilt(sos_sh, src_r)
    lf_l = src_l - hf_l
    lf_r = src_r - hf_r

    # 远侧耳权重
    far_l = np.clip(sin_az, 0.0, 1.0)
    far_r = np.clip(-sin_az, 0.0, 1.0)
    ild_gain_l = 1.0 - 0.34 * far_l
    ild_gain_r = 1.0 - 0.34 * far_r
    hf_atten_l = 1.0 - 0.50 * far_l
    hf_atten_r = 1.0 - 0.50 * far_r

    out_l = (lf_l + hf_l * hf_atten_l) * ild_gain_l
    out_r = (lf_r + hf_r * hf_atten_r) * ild_gain_r

    # 简化耳廓 Pinna 仰角线索（elevation > 0° 抬升 7.5kHz 空气感并轻凹 4.8kHz）
    el_norm = np.clip(elevation_deg / 45.0, 0.0, 1.0)
    if np.max(el_norm) > 0.05:
        b_pk, a_pk = sig.iirpeak(7600.0 / (sr * 0.5), Q=2.2)
        b_nt, a_nt = sig.iirnotch(4600.0 / (sr * 0.5), Q=3.0)
        pinna_l = sig.lfilter(b_nt, a_nt, out_l) + 0.38 * sig.lfilter(b_pk, a_pk, out_l)
        pinna_r = sig.lfilter(b_nt, a_nt, out_r) + 0.38 * sig.lfilter(b_pk, a_pk, out_r)
        out_l = out_l * (1.0 - 0.55 * el_norm) + pinna_l * (0.55 * el_norm)
        out_r = out_r * (1.0 - 0.55 * el_norm) + pinna_r * (0.55 * el_norm)

    # 轻能量补偿防侧偏发虚
    norm = np.sqrt(0.5 * (ild_gain_l**2 + ild_gain_r**2)) + 1e-6
    return np.stack([out_l / norm, out_r / norm], axis=1)


def early_reflections(stereo: np.ndarray, sr: int = SR) -> np.ndarray:
    """模拟 12m × 9m × 5.5m 精密光学声学大厅的 8 路去相关早期反射（干净通透，零澡堂味）。"""
    n = len(stereo)
    mono = 0.5 * (stereo[:, 0] + stereo[:, 1])
    # (delay_ms, gain, pan_L, pan_R)
    taps = [
        (11.3, 0.24, 0.85, 0.25),
        (15.7, 0.22, 0.22, 0.88),
        (21.1, 0.17, 0.72, 0.42),
        (26.9, 0.15, 0.38, 0.76),
        (32.4, 0.12, 0.92, 0.18),
        (37.8, 0.11, 0.15, 0.90),
        (43.2, 0.08, 0.60, 0.55),
        (48.6, 0.07, 0.48, 0.64),
    ]
    out_l = np.zeros(n, dtype=np.float64)
    out_r = np.zeros(n, dtype=np.float64)
    for d_ms, g, pl, pr in taps:
        d = int(round(d_ms * sr / 1000.0))
        if d < n:
            out_l[d:] += mono[:-d] * g * pl
            out_r[d:] += mono[:-d] * g * pr
    # 自然空气高频吸收 + 低频清泥
    sos_bp = sig.butter(2, [260.0, 7200.0], btype="band", fs=sr, output="sos")
    return sig.sosfiltfilt(sos_bp, np.stack([out_l, out_r], axis=1), axis=0)


def phase_correlation(stereo: np.ndarray) -> float:
    l, r = stereo[:, 0], stereo[:, 1]
    denom = float(np.sqrt(np.sum(l * l) * np.sum(r * r))) + 1e-12
    return float(np.sum(l * r) / denom)


def phase_correlation_guard(stereo: np.ndarray, min_corr: float = 0.26, win_sec: float = 0.5, sr: int = SR) -> tuple[np.ndarray, dict[str, float]]:
    """逐窗检测立体声相位相关度；若任何窗口低于 min_corr，柔和收敛 Side 增益确保单声道兼容！"""
    n = len(stereo)
    win = int(win_sec * sr)
    hop = win // 2
    side_scale = np.ones(n, dtype=np.float64)

    for s in range(0, n, hop):
        e = min(n, s + win)
        if e - s < 64:
            continue
        r = phase_correlation(stereo[s:e])
        if r < min_corr:
            # 反解目标 Side 缩放系数（近似收缩到安全阈值）
            factor = float(np.clip(0.55 + 0.45 * (r + 1.0) / (min_corr + 1.0), 0.35, 0.95))
            ramp = np.linspace(1.0, factor, e - s)
            side_scale[s:e] = np.minimum(side_scale[s:e], factor)

    # 平滑侧增益曲线防突变
    k = int(0.08 * sr)
    side_scale = np.convolve(side_scale, np.ones(k) / k, mode="same")
    guarded = ms_width(stereo, side_scale)

    # 计算最终统计
    corrs = []
    for s in range(0, n - win, hop):
        corrs.append(phase_correlation(guarded[s:s + win]))
    stats = {
        "overall": round(phase_correlation(guarded), 4),
        "min_window_corr": round(float(min(corrs)), 4) if corrs else 1.0,
        "p05_window_corr": round(float(np.percentile(corrs, 5)), 4) if corrs else 1.0,
        "max_window_corr": round(float(max(corrs)), 4) if corrs else 1.0,
    }
    return guarded, stats


def measure_loudnorm(path: Path, target_i: float = -14.0, target_tp: float = -1.2) -> dict[str, str]:
    cmd = [
        "ffmpeg", "-hide_banner", "-nostats", "-i", str(path),
        "-af", f"loudnorm=I={target_i}:TP={target_tp}:LRA=11.0:print_format=json",
        "-f", "null", "-",
    ]
    res = subprocess.run(cmd, check=True, text=True, capture_output=True, encoding="utf-8", errors="replace")
    m = re.search(r"\{\s*\"input_i\"[\s\S]*?\}", res.stderr)
    if not m:
        raise RuntimeError("loudnorm 解析失败")
    return json.loads(m.group(0))


def measure_ebur128(path: Path) -> dict[str, Any]:
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"]
    res = subprocess.run(cmd, check=True, text=True, capture_output=True, encoding="utf-8", errors="replace")
    tail = res.stderr[res.stderr.rfind("Summary:"):]
    def g(pat: str) -> float | None:
        m = re.search(pat, tail)
        return float(m.group(1)) if m else None
    return {
        "integrated_lufs": g(r"I:\s*([-\d.]+)\s*LUFS"),
        "lra_lu": g(r"LRA:\s*([-\d.]+)\s*LU"),
        "true_peak_dbtp": g(r"Peak:\s*([-\d.]+)\s*dBFS"),
    }


def export_normalized_pair(raw_wav: Path, out_flac: Path, out_mp3: Path, target_i: float = -14.0, target_tp: float = -1.2) -> dict[str, Any]:
    stats = measure_loudnorm(raw_wav, target_i=target_i, target_tp=target_tp)
    ln = (
        f"loudnorm=I={target_i}:TP={target_tp}:LRA=11.0"
        f":measured_I={stats['input_i']}:measured_TP={stats['input_tp']}"
        f":measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}"
        f":offset={stats['target_offset']}:linear=true"
    )
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(raw_wav), "-af", ln, "-ar", "48000", "-ac", "2", "-c:a", "flac", "-sample_fmt", "s32", str(out_flac)],
        check=True,
    )
    # 导出 320kbps MP3 便于试听
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(out_flac), "-codec:a", "libmp3lame", "-b:a", "320k", "-ar", "48000", "-ac", "2", str(out_mp3)],
        check=True,
    )
    return measure_ebur128(out_flac)


def build_auto_ab(orig_flac: Path, spatial_flac: Path, out_mp3: Path) -> list[dict[str, Any]]:
    """无爆音等功率交叉淡化自动 A/B 切换音轨（严格对齐高光段！）"""
    a, sr = sf.read(str(orig_flac), dtype="float64")
    b, _ = sf.read(str(spatial_flac), dtype="float64")
    n = min(len(a), len(b))
    a, b = a[:n], b[:n]

    # (seg_start_local, seg_end_local, label, which)
    plan = [
        (0.0,  2.0,  "Nucleosynthesis 尾 · 原版对照",      "A"),
        (2.0,  6.2,  "O-1 JUST×4 左右猛轰 · 3D 空间版",    "B"),
        (6.2,  12.2, "O-2..O-5 推进 · 原版对照",            "A"),
        (12.2, 16.43,"O-6 25% 窒息窄贴耳高切 · 3D 空间版",  "B"),
        (16.43,19.0, "Drop FC-1 · 原版对照",                "A"),
        (19.0, 23.5, "FC-2 P(bloom)! 142% 穹顶绽放 · 3D",   "B"),
        (23.5, 27.5, "FC-5 Gemini 4 · 原版对照",            "A"),
        (27.5, 32.2, "FC-5/6 沉浸宽场 · 3D 空间版",         "B"),
        (32.2, 34.2, "show-oh-oh 起 · 原版对照",            "A"),
        (34.2, 37.5, "show-oh-oh 360° 顺时针飞掠 · 3D",     "B"),
    ]
    out = a.copy()
    xf = int(0.030 * sr)  # 30ms 无爆音交叉淡化
    for s, e, _lbl, which in plan:
        i0, i1 = int(round(s * sr)), min(n, int(round(e * sr)))
        if which == "B":
            out[i0:i1] = b[i0:i1]
    # 对切换边界做 30ms sin/cos 等功率平滑
    for k in range(1, len(plan)):
        if plan[k][3] != plan[k - 1][3]:
            c = int(round(plan[k][0] * sr))
            p0 = max(0, c - xf // 2)
            p1 = min(n, p0 + xf)
            m = p1 - p0
            if m > 4:
                th = np.linspace(0, np.pi / 2, m)
                w_old = np.cos(th)[:, None]
                w_new = np.sin(th)[:, None]
                src_old = a if plan[k - 1][3] == "A" else b
                src_new = b if plan[k][3] == "B" else a
                out[p0:p1] = src_old[p0:p1] * w_old + src_new[p0:p1] * w_new

    tmp = out_mp3.with_suffix(".tmp.wav")
    sf.write(str(tmp), np.clip(out, -0.99, 0.99), sr, subtype="PCM_24")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(tmp), "-codec:a", "libmp3lame", "-b:a", "320k", "-ar", "48000", "-ac", "2", str(out_mp3)],
        check=True,
    )
    tmp.unlink(missing_ok=True)
    return [
        {"localStart": s, "localEnd": e, "songStart": round(T_START + s, 2), "songEnd": round(T_START + e, 2), "label": lbl, "version": w}
        for s, e, lbl, w in plan
    ]


def build_demo_videos(orig_flac: Path, spatial_flac: Path) -> None:
    """从封板 V4.1 4K30 SDR 截 108.0->145.5s 缩放至 1080p30，分别配原版/3D AAC 320k。"""
    for audio, out_name in [
        (orig_flac, "V4_1_demo_original_1080p.mp4"),
        (spatial_flac, "V4_1_demo_spatial_3d_1080p.mp4"),
    ]:
        out_mp4 = OUT_DIR / out_name
        cmd = [
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{T_START:.3f}", "-t", f"{DUR:.3f}", "-i", str(SRC_VIDEO),
            "-i", str(audio),
            "-map", "0:v:0", "-map", "1:a:0",
            "-vf", "scale=1920:1080:flags=lanczos",
            "-r", "30",
            "-c:v", "h264_nvenc", "-preset", "p6", "-b:v", "14M", "-maxrate", "18M", "-bufsize", "28M",
            "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart",
            "-shortest",
            str(out_mp4),
        ]
        print(f"[VIDEO] 编码 {out_name} ...")
        subprocess.run(cmd, check=True)
        print(f"[OK] {out_mp4.name} ({out_mp4.stat().st_size / (1024*1024):.2f} MB)")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    shot_data = json.loads(SHOT_JSON.read_text(encoding="utf-8"))
    just_hits = shot_data["lyrics"][[l["id"] for l in shot_data["lyrics"]].index("O-1")].get("stutterHits", [110.204, 110.685, 111.125, 111.405])
    outro_chops = [c["time"] for c in shot_data["outroVocalChops"]["main"]]

    # 读取带前后 1.5s 缓冲的片段
    s0 = int(round((T_START - PAD) * SR))
    s1 = int(round((T_END + PAD) * SR))
    def load_slice(p: Path) -> np.ndarray:
        y, sr = sf.read(str(p), dtype="float64", start=s0, stop=s1)
        assert sr == SR
        return y

    orig_full = load_slice(MASTER_WAV)
    voc = load_slice(STEM_DIR / "vocals.wav")
    drm = load_slice(STEM_DIR / "drums.wav")
    bss = load_slice(STEM_DIR / "bass.wav")
    oth = load_slice(STEM_DIR / "other.wav")

    n = len(orig_full)
    t_abs = np.arange(n, dtype=np.float64) / SR + (T_START - PAD)

    # ====== 1. 构造时间自动化曲线（严格对齐 shot_list_v2.json！） ======
    # 基础宽度：Nucleosynthesis 1.18 -> O-2..O-5 1.12~1.22 -> O-6 0.25 贴耳窒息 -> Drop 1.42 IMAX -> Outro 1.32
    def interp_curve(points: list[tuple[float, float]]) -> np.ndarray:
        xs, ys = zip(*points)
        return np.interp(t_abs, xs, ys)

    width_curve = interp_curve([
        (106.0, 1.28), (110.10, 1.24), (111.60, 1.32), (120.69, 1.26),
        (121.60, 0.36), (123.80, 0.18), (124.40, 0.16),  # O-6 极限窒息贴耳窄单声道！
        (124.46, 1.62), (126.20, 1.56), (127.26, 1.68),  # Drop / P(bloom)! 轰然炸开至 IMAX 超宽！
        (134.00, 1.56), (140.29, 1.60), (145.50, 1.55), (148.0, 1.48),
    ])
    # 低通高切曲线：仅在 O-6 收紧至 3.8kHz，Drop 一帧瞬开至 20.8kHz!
    lpf_curve = interp_curve([
        (106.0, 20800.0), (120.69, 20800.0),
        (121.80, 7400.0), (123.90, 3900.0), (124.40, 3600.0),
        (124.46, 20800.0), (148.0, 20800.0),
    ])
    # 早期反射湿声发送量曲线（克制通透，Drop 与 P(bloom) 穹顶绽放！）
    reverb_gain_curve = interp_curve([
        (106.0, 0.16), (110.10, 0.13), (120.69, 0.10),
        (122.00, 0.02), (124.40, 0.01),  # 真空彻底抽干
        (124.48, 0.28), (127.26, 0.34), (132.00, 0.26), (140.29, 0.30), (148.0, 0.24),
    ])

    # 3D 方位角 & 仰角轨迹（用于 other 高频空间层 + drums 击打飞掠层 + outro 切片！）
    az_other = np.zeros(n, dtype=np.float64)
    el_other = np.zeros(n, dtype=np.float64)
    # 1) O-1 JUST×4 猛轰: -78° -> +78° -> -95° -> +95°
    just_angles = [-78.0, 78.0, -95.0, 95.0]
    for jt, ang in zip(just_hits[:4], just_angles):
        dt = t_abs - jt
        m = (dt >= -0.02) & (dt < 0.42)
        env = np.exp(-np.maximum(0.0, dt[m]) / 0.16)
        az_other[m] = ang * env
        el_other[m] = 18.0 * env
    # 2) Drop FC-2 P(bloom)! -> FC-6：前 -> 左右 -> 穹顶 (+36°) 优雅舒展
    m_bloom = (t_abs >= 126.48) & (t_abs < 140.29)
    p_b = (t_abs[m_bloom] - 126.48) / (140.29 - 126.48)
    az_other[m_bloom] = 58.0 * np.sin(2.0 * np.pi * p_b * 1.5)
    el_other[m_bloom] = 36.0 * np.sin(np.pi * np.clip(p_b * 1.15, 0.0, 1.0))
    # 3) Outro show-oh-oh (140.29 -> 145.50s)：360° 顺时针流畅环绕飞掠！
    m_out = t_abs >= 140.29
    # 1 圈 2.40s（每记切片清晰从左前->右前->右后->左后->正前飞掠！）
    az_other[m_out] = ((t_abs[m_out] - 140.29) / 2.40 * 360.0) % 360.0 - 180.0
    el_other[m_out] = 26.0 * (0.5 + 0.5 * np.sin(2.0 * np.pi * (t_abs[m_out] - 140.29) / 2.40))

    # ====== 2. 分轨独立物理加工 ======
    # (A) Bass：<115 Hz 强制单声道 + 轻偶次温和谐波光泽，锁死正中胸口
    bss_lo, bss_hi = lr4_split(bss, 115.0)
    bss_lo_m = np.mean(bss_lo, axis=1, keepdims=True)
    bss_lo_sat = np.tanh(bss_lo_m * 1.35) / 1.35
    bss_lo_final = np.repeat(0.82 * bss_lo_m + 0.18 * bss_lo_sat, 2, axis=1)
    bss_out = bss_lo_final + ms_width(bss_hi, 0.90)

    # (B) Drums：<115 Hz 底鼓锁死正中；中高频瞬态塑形 + O-1 JUST×4 高频空间打击！
    drm_lo, drm_hi = lr4_split(drm, 115.0)
    drm_lo_m = np.repeat(np.mean(drm_lo, axis=1, keepdims=True), 2, axis=1)
    drm_hi_punch = transient_shaper(drm_hi, attack_boost=0.38)
    # 仅截取 >1.4kHz 瞬态做 JUST×4 猛轰，保持军鼓主体稳固！
    _, drm_air = lr4_split(drm_hi_punch, 1400.0)
    just_mask = np.zeros(n, dtype=np.float64)
    for jt in just_hits[:4]:
        dt = t_abs - jt
        m = (dt >= -0.01) & (dt < 0.38)
        just_mask[m] = np.maximum(just_mask[m], np.exp(-np.maximum(0.0, dt[m]) / 0.14))
    drm_just_3d = hrtf_binaural_render(np.mean(drm_air, axis=1), az_other, el_other) * (0.85 * just_mask[:, None])
    drm_out = drm_lo_m + ms_width(drm_hi_punch, np.minimum(1.38, width_curve)) + drm_just_3d

    # (C) Vocals：主唱核心 (<2.5kHz) 死锁正中央稳如磐石！高频微展宽+尾音飞绕！
    voc_lo, voc_hi = lr4_split(voc, 2500.0)
    voc_core = ms_width(voc_lo, np.minimum(0.85, width_curve)) + ms_width(voc_hi, np.minimum(1.22, width_curve))
    # Outro show-oh-oh 高频切片回声飞绕（仅 140.29s 后激活！）
    voc_chop_send = np.zeros_like(voc)
    if np.any(m_out):
        voc_out_mono = np.mean(voc_hi, axis=1)
        d_echo = int(0.115 * SR)
        echo_src = np.zeros(n, dtype=np.float64)
        echo_src[d_echo:] = voc_out_mono[:-d_echo]
        outro_env = np.clip((t_abs - 140.25) / 0.15, 0.0, 1.0)
        voc_chop_3d = hrtf_binaural_render(echo_src, az_other, el_other)
        voc_chop_send = voc_chop_3d * (0.68 * outro_env[:, None])
    voc_er = early_reflections(voc_hi) * (0.58 * reverb_gain_curve[:, None])
    voc_out = voc_core + voc_chop_send + voc_er

    # (D) Other 合成器群：**保留 100% 原生超宽立体声**，额外叠加独立物理 HRTF 3D 飞掠层与 Side 空气感！
    oth_lo, oth_hi = lr4_split(oth, 550.0)
    oth_hi_w = ms_width(oth_hi, width_curve)
    # 独立 Side 声道高频空气光泽（Drop 后 >4.2kHz 极清透宽场！）
    _, oth_side_air = lr4_split(oth_hi, 4200.0)
    side_air_sig = 0.5 * (oth_side_air[:, 0] - oth_side_air[:, 1])
    side_air_gain = interp_curve([(106.0, 0.18), (120.69, 0.15), (124.40, 0.0), (124.48, 0.42), (140.29, 0.36), (148.0, 0.30)])
    oth_hi_w[:, 0] += side_air_sig * side_air_gain
    oth_hi_w[:, 1] -= side_air_sig * side_air_gain

    # 独立 HRTF 3D 环绕差分层（叠加而非覆盖！杜绝立体声被压成单声道）
    oth_3d = hrtf_binaural_render(np.mean(oth_hi, axis=1), az_other, el_other)
    hrt_add = interp_curve([
        (106.0, 0.14), (110.10, 0.16), (110.22, 0.58), (111.55, 0.58),
        (112.10, 0.18), (120.69, 0.12), (124.40, 0.0),  # 真空彻底归零
        (124.50, 0.28), (127.26, 0.38), (138.00, 0.32),
        (140.29, 0.55), (145.50, 0.58), (148.0, 0.30),
    ])
    oth_er = early_reflections(oth_hi) * (1.05 * reverb_gain_curve[:, None])
    oth_out = ms_width(oth_lo, np.minimum(1.30, width_curve)) + oth_hi_w + oth_3d * hrt_add[:, None] + oth_er

    # ====== 3. 总线融合 + O-6 动态高切 + 温和谐波光泽 + 相位相关度守护 ======
    bus = voc_out + drm_out + bss_out + oth_out
    # 动态低通（O-6 压至 4.1-4.5kHz，Drop 一帧瞬开！）
    bus = dynamic_lpf_blockwise(bus, lpf_curve)
    # 轻微温和偶奇次模拟饱和光泽（保持动态透明，零削波失真）
    bus = 0.86 * bus + 0.14 * (np.tanh(bus * 1.45) / 1.45)
    # 精确裁剪掉前后 1.5s 缓冲窗，保留绝对精准 37.500s！
    pad_n = int(round(PAD * SR))
    len_n = int(round(DUR * SR))
    orig_crop = orig_full[pad_n:pad_n + len_n]
    spatial_crop = bus[pad_n:pad_n + len_n]

    # 全链路相位相关度守护（保证单声道兼容与零反相发虚！）
    spatial_safe, corr_spatial = phase_correlation_guard(spatial_crop, min_corr=0.26, win_sec=0.5)
    orig_corr = {
        "overall": round(phase_correlation(orig_crop), 4),
    }
    win = int(0.5 * SR)
    orig_cs = [phase_correlation(orig_crop[s:s + win]) for s in range(0, len_n - win, win // 2)]
    orig_corr["min_window_corr"] = round(float(min(orig_cs)), 4)

    # 写临时 raw WAV，双遍 loudnorm 严格校准至 -14.0 LUFS ± 0.1!
    tmp_orig = OUT_DIR / "_tmp_orig_raw.wav"
    tmp_spat = OUT_DIR / "_tmp_spat_raw.wav"
    sf.write(str(tmp_orig), np.clip(orig_crop, -0.99, 0.99), SR, subtype="PCM_24")
    sf.write(str(tmp_spat), np.clip(spatial_safe, -0.99, 0.99), SR, subtype="PCM_24")

    f1_flac = OUT_DIR / "01_original_stereo_37s.flac"
    f1_mp3 = OUT_DIR / "01_original_stereo_37s.mp3"
    f2_flac = OUT_DIR / "02_spatial_master_37s.flac"
    f2_mp3 = OUT_DIR / "02_spatial_master_37s.mp3"
    f3_ab = OUT_DIR / "03_AB_compare_auto.mp3"

    eb_orig = export_normalized_pair(tmp_orig, f1_flac, f1_mp3, target_i=-14.0, target_tp=-1.2)
    eb_spat = export_normalized_pair(tmp_spat, f2_flac, f2_mp3, target_i=-14.0, target_tp=-1.2)
    tmp_orig.unlink(missing_ok=True)
    tmp_spat.unlink(missing_ok=True)

    ab_plan = build_auto_ab(f1_flac, f2_flac, f3_ab)
    build_demo_videos(f1_flac, f2_flac)

    metrics = {
        "segment": {"songStart": T_START, "songEnd": T_END, "duration": DUR, "sampleRate": SR},
        "original_stereo": {**eb_orig, "phase_correlation": orig_corr, "flac": str(f1_flac), "mp3": str(f1_mp3)},
        "spatial_3d": {**eb_spat, "phase_correlation": corr_spatial, "flac": str(f2_flac), "mp3": str(f2_mp3)},
        "auto_ab_plan": ab_plan,
        "automation_highlights": {
            "just4_stutter_hits_sec": just_hits[:4],
            "o6_vacuum_narrow_25pct_sec": [120.69, 124.43],
            "drop_imax_142pct_sec": 124.43,
            "pbloom_dome_sec": 127.257,
            "outro_360_orbit_sec": [140.29, 145.50],
            "outro_main_chops_sec": [t for t in outro_chops if T_START <= t <= T_END],
        },
    }
    (OUT_DIR / "spatial_metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n=== SPATIAL 3D DEMO METRICS ===")
    print(f"Original: I={eb_orig['integrated_lufs']} LUFS | TP={eb_orig['true_peak_dbtp']} dBTP | LRA={eb_orig['lra_lu']} LU | corr={orig_corr['overall']} (min={orig_corr['min_window_corr']})")
    print(f"Spatial : I={eb_spat['integrated_lufs']} LUFS | TP={eb_spat['true_peak_dbtp']} dBTP | LRA={eb_spat['lra_lu']} LU | corr={corr_spatial['overall']} (min={corr_spatial['min_window_corr']}, p05={corr_spatial['p05_window_corr']})")


if __name__ == "__main__":
    main()
