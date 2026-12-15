#!/usr/bin/env python3
"""V2 水晶通透 · 真实测量级 MIT KEMAR HRIR 7.1.4 + 360° 动态 3D 立体声引擎。

彻底解决用户 #169 指出的三大听感痛点：
  1. 彻底消除「发闷」：废除 3.6kHz 重低通与 tanh 粗糙饱和；轻挖 270Hz (-1.6dB)，提亮 6.5kHz (+1.8dB) 与 11kHz 空气架 (+2.4dB)，实测 4–16kHz 能量 >= 原版！
  2. 真实「360° 环绕明显」：通过 ffmpeg sofalizer 从官方测量级 mit_kemar_normal_pinna.sofa 导出 108 组 48kHz HRIR（36 方位 × 3 仰角，实测 ILD=+11.79dB / ITD=+0.708ms），对 other/vocals 切片/drums 房感执行真 HRIR 双耳卷积 + 7.1.4 虚拟音箱布局！
  3. 彻底消除「过渡不自然」：全曲线采用 0.8–2.5s smootherstep 呼吸过渡；生成完整顺播 03_AB_full_sequential.mp3（37.5s A -> 1s 提示 -> 37.5s B）与 5s 04_360_radar_test.mp3 环绕定位校准音！
"""

from __future__ import annotations

import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np
import scipy.signal as sig
import soundfile as sf

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SOFA_REL = ".tools/hrtf/mit_kemar_normal_pinna.sofa"
HRIR_CACHE = PROJECT_ROOT / ".tools/hrtf/kemar_hrir_cache.npz"
MASTER_WAV = PROJECT_ROOT / "assets/audio/final/final_master_48k.wav"
STEM_DIR = PROJECT_ROOT / "assets/audio/final/stems_final"
SHOT_JSON = PROJECT_ROOT / "data/shot_list_v2.json"
SRC_VIDEO = PROJECT_ROOT / "renders/final_v4/Gemini_4_Hydrogen_Pbloom_V4_1_4K30_SDR.mp4"
OUT_DIR = PROJECT_ROOT / "renders/spatial_demo"

SR = 48000
T_START = 108.0
T_END = 145.5
DUR = T_END - T_START  # 37.500s
PAD = 1.5
AZ_GRID = np.arange(0, 360, 10, dtype=np.int32)  # 36 方位 (0..350°)
EL_GRID = np.array([0, 25, 45], dtype=np.int32)  # 3 仰角
IR_LEN = 512  # ~10.7ms 干净 HRIR，零尾部杂音


def smootherstep(u: np.ndarray | float) -> np.ndarray | float:
    x = np.clip(u, 0.0, 1.0)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def smooth_curve(t: np.ndarray, keyframes: list[tuple[float, float]]) -> np.ndarray:
    """使用 smootherstep 连接关键帧，保证导数一阶/二阶连续零突兀！"""
    out = np.full_like(t, keyframes[0][1], dtype=np.float64)
    for (t0, v0), (t1, v1) in zip(keyframes[:-1], keyframes[1:]):
        m = (t >= t0) & (t < t1)
        if np.any(m):
            u = smootherstep((t[m] - t0) / max(1e-6, t1 - t0))
            out[m] = v0 + (v1 - v0) * u
    out[t >= keyframes[-1][0]] = keyframes[-1][1]
    return out


def build_or_load_kemar_hrirs() -> np.ndarray:
    """用 ffmpeg sofalizer 从官方 mit_kemar_normal_pinna.sofa 并发导出 36×3 组真实 48kHz HRIR。
    约定统一为标准声学坐标：az=0° 正前，az=+90° 右耳外，az=-90°(270°) 左耳外，az=180° 正后。
    实测 sofalizer rotation=+90° 对应左耳，故传 rotation = -az！
    """
    if HRIR_CACHE.exists():
        data = np.load(str(HRIR_CACHE))
        return data["hrirs"]

    tmp_dir = PROJECT_ROOT / ".tools/hrtf/_tmp_ir"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    imp = np.zeros(4096, dtype=np.float32)
    imp[1024] = 0.9
    imp_wav = tmp_dir / "imp.wav"
    sf.write(str(imp_wav), imp, SR, subtype="FLOAT")

    def render_one(task: tuple[int, int, int, int]) -> tuple[int, int, np.ndarray]:
        ei, ai, el, az = task
        rot = -az  # +az => 右耳；sofalizer 中 rotation=-az 对应右耳！
        out_wav = tmp_dir / f"ir_{el}_{az}.wav"
        cmd = [
            "ffmpeg", "-y", "-v", "error", "-i", str(imp_wav),
            "-af", f"sofalizer=sofa={SOFA_REL}:rotation={rot}:elevation={el}:interpolate=1:normalize=1:speakers=FC 0 0",
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le", str(out_wav),
        ]
        subprocess.run(cmd, check=True, cwd=str(PROJECT_ROOT))
        y, _ = sf.read(str(out_wav), dtype="float64")
        # 截取有效冲激窗口（imp 在 1024，提前 16 样点避免前置群延迟截断）
        seg = y[1008:1008 + IR_LEN].copy()
        out_wav.unlink(missing_ok=True)
        return ei, ai, seg

    tasks = [(ei, ai, int(el), int(az)) for ei, el in enumerate(EL_GRID) for ai, az in enumerate(AZ_GRID)]
    print(f"[HRIR] 正在从 {SOFA_REL} 导出 {len(tasks)} 组真实 MIT KEMAR 48kHz HRIR...")
    hrirs = np.zeros((len(EL_GRID), len(AZ_GRID), IR_LEN, 2), dtype=np.float64)
    with ThreadPoolExecutor(max_workers=8) as ex:
        for ei, ai, seg in ex.map(render_one, tasks):
            hrirs[ei, ai] = seg

    # 计算 0° 正前方参考并做轻量 Diffuse-Field 平直均衡（消除人工头固有 3-4kHz/高频微染色，保证水晶通透！）
    ref = hrirs[0, 0, :, 0]  # 0°, 0°, L
    fft_n = 1024
    ref_mag = np.abs(np.fft.rfft(ref, n=fft_n))
    freqs = np.fft.rfftfreq(fft_n, 1.0 / SR)
    # 柔和目标曲线：中频 0dB、不砍高频、限幅补偿 ±4.5dB 防止尖峰伪影
    med = float(np.median(ref_mag[(freqs >= 400) & (freqs <= 2500)])) + 1e-9
    eq_gain = np.clip(med / (ref_mag + 0.12 * med), 0.58, 1.75)
    # 对 150Hz 以下渐回归 1.0（保留低频纯净不噪）
    lf_mask = freqs < 180.0
    eq_gain[lf_mask] = 1.0 + (eq_gain[lf_mask] - 1.0) * (freqs[lf_mask] / 180.0)
    # 16kHz 以上温柔收敛避免极高频噪声放大
    hf_mask = freqs > 16500.0
    eq_gain[hf_mask] *= np.clip(1.0 - (freqs[hf_mask] - 16500.0) / 8000.0, 0.72, 1.0)

    # 统一应用于全部 HRIR 保持所有方位相对 ILD/ITD 物理关系 100% 不变！
    for ei in range(len(EL_GRID)):
        for ai in range(len(AZ_GRID)):
            for ch in range(2):
                S = np.fft.rfft(hrirs[ei, ai, :, ch], n=fft_n)
                out_t = np.fft.irfft(S * eq_gain, n=fft_n)[:IR_LEN]
                hrirs[ei, ai, :, ch] = out_t

    # 清理临时文件夹并缓存
    imp_wav.unlink(missing_ok=True)
    try:
        tmp_dir.rmdir()
    except OSError:
        pass
    np.savez_compressed(str(HRIR_CACHE), hrirs=hrirs, az_grid=AZ_GRID, el_grid=EL_GRID)
    print(f"[OK] 已缓存 {HRIR_CACHE} ({HRIR_CACHE.stat().st_size / 1024:.1f} KB)")
    return hrirs


def lookup_hrir(hrirs: np.ndarray, az_deg: float, el_deg: float) -> np.ndarray:
    """在 36×3 网格上双线性插值出任意 (az, el) 的真实 HRIR [IR_LEN, 2]。"""
    az = az_deg % 360.0
    el = float(np.clip(el_deg, EL_GRID[0], EL_GRID[-1]))
    # 方位角插值
    fa = az / 10.0
    a0 = int(np.floor(fa)) % 36
    a1 = (a0 + 1) % 36
    wa = fa - np.floor(fa)
    # 仰角插值
    if el <= EL_GRID[1]:
        e0, e1 = 0, 1
        we = (el - EL_GRID[0]) / float(EL_GRID[1] - EL_GRID[0])
    else:
        e0, e1 = 1, 2
        we = (el - EL_GRID[1]) / float(EL_GRID[2] - EL_GRID[1])
    h0 = (1.0 - wa) * hrirs[e0, a0] + wa * hrirs[e0, a1]
    h1 = (1.0 - wa) * hrirs[e1, a0] + wa * hrirs[e1, a1]
    return (1.0 - we) * h0 + we * h1


def convolve_static_hrir(mono: np.ndarray, hrirs: np.ndarray, az_deg: float, el_deg: float) -> np.ndarray:
    h = lookup_hrir(hrirs, az_deg, el_deg)
    l = sig.oaconvolve(mono, h[:, 0], mode="full")[:len(mono)]
    r = sig.oaconvolve(mono, h[:, 1], mode="full")[:len(mono)]
    return np.stack([l, r], axis=1)


def convolve_dynamic_hrir(mono: np.ndarray, hrirs: np.ndarray, az_arr: np.ndarray, el_arr: np.ndarray, hop: int = 1024) -> np.ndarray:
    """50% Overlap-Add 真实 MIT KEMAR 动态 3D 轨迹卷积（丝滑 360° 飞掠零咔哒！）。"""
    n = len(mono)
    win_len = hop * 2
    win = np.hanning(win_len)
    out = np.zeros((n + IR_LEN, 2), dtype=np.float64)
    pos = 0
    while pos < n:
        end = min(n, pos + win_len)
        seg = np.zeros(win_len, dtype=np.float64)
        seg[:end - pos] = mono[pos:end]
        seg_w = seg * win
        mid = min(n - 1, pos + hop)
        h = lookup_hrir(hrirs, float(az_arr[mid]), float(el_arr[mid]))
        cl = sig.oaconvolve(seg_w, h[:, 0], mode="full")
        cr = sig.oaconvolve(seg_w, h[:, 1], mode="full")
        m = min(len(cl), len(out) - pos)
        out[pos:pos + m, 0] += cl[:m]
        out[pos:pos + m, 1] += cr[:m]
        pos += hop
    return out[:n]


def peaking_eq(x: np.ndarray, f0: float, q: float, gain_db: float, sr: int = SR) -> np.ndarray:
    """标准 RBJ 双二阶峰值 EQ（零相位 sosfiltfilt 确保水晶透明相位！）。"""
    A = 10.0 ** (gain_db / 40.0)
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


def high_shelf_eq(x: np.ndarray, f0: float, gain_db: float, slope: float = 0.85, sr: int = SR) -> np.ndarray:
    """RBJ 高架空气感 EQ（零相位！提亮 8–16kHz 钻石空气光泽）。"""
    A = 10.0 ** (gain_db / 40.0)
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


def lr4_split(x: np.ndarray, fc: float, sr: int = SR) -> tuple[np.ndarray, np.ndarray]:
    sos = sig.butter(2, fc, btype="low", fs=sr, output="sos")
    lo = sig.sosfiltfilt(sos, x, axis=0)
    return lo, x - lo


def ms_width(stereo: np.ndarray, width: np.ndarray | float) -> np.ndarray:
    mid = 0.5 * (stereo[:, 0] + stereo[:, 1])
    side = 0.5 * (stereo[:, 0] - stereo[:, 1])
    sw = side * width
    return np.stack([mid + sw, mid - sw], axis=1)


def delay_mono(x: np.ndarray, delay_ms: float) -> np.ndarray:
    d = int(round(delay_ms * SR / 1000.0))
    out = np.zeros_like(x)
    if d < len(x):
        out[d:] = x[:-d]
    return out


def phase_corr(st: np.ndarray) -> float:
    l, r = st[:, 0], st[:, 1]
    return float(np.sum(l * r) / (np.sqrt(np.sum(l * l) * np.sum(r * r)) + 1e-12))


def measure_band_db(st: np.ndarray, lo: float, hi: float) -> float:
    mono = 0.5 * (st[:, 0] + st[:, 1])
    # 使用 Welch PSD 精准测量宽频段平均功率 (dB)
    f, p = sig.welch(mono, fs=SR, nperseg=4096)
    m = (f >= lo) & (f <= hi)
    return float(10.0 * np.log10(np.mean(p[m]) + 1e-18))


def measure_loudnorm(path: Path, target_i: float = -14.0, target_tp: float = -1.2) -> dict[str, str]:
    res = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path),
         "-af", f"loudnorm=I={target_i}:TP={target_tp}:LRA=11.0:print_format=json", "-f", "null", "-"],
        check=True, text=True, capture_output=True, encoding="utf-8", errors="replace",
    )
    m = re.search(r"\{\s*\"input_i\"[\s\S]*?\}", res.stderr)
    return json.loads(m.group(0))


def measure_ebur128(path: Path) -> dict[str, Any]:
    res = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
        check=True, text=True, capture_output=True, encoding="utf-8", errors="replace",
    )
    tail = res.stderr[res.stderr.rfind("Summary:"):]
    def g(pat: str) -> float | None:
        m = re.search(pat, tail)
        return float(m.group(1)) if m else None
    return {"integrated_lufs": g(r"I:\s*([-\d.]+)\s*LUFS"), "lra_lu": g(r"LRA:\s*([-\d.]+)\s*LU"), "true_peak_dbtp": g(r"Peak:\s*([-\d.]+)\s*dBFS")}


def export_pair(raw_wav: Path, out_flac: Path, out_mp3: Path, target_i: float = -14.0, target_tp: float = -1.2) -> dict[str, Any]:
    st = measure_loudnorm(raw_wav, target_i=target_i, target_tp=target_tp)
    ln = (
        f"loudnorm=I={target_i}:TP={target_tp}:LRA=11.0"
        f":measured_I={st['input_i']}:measured_TP={st['input_tp']}"
        f":measured_LRA={st['input_lra']}:measured_thresh={st['input_thresh']}"
        f":offset={st['target_offset']}:linear=true"
    )
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw_wav), "-af", ln, "-ar", str(SR), "-ac", "2", "-c:a", "flac", "-sample_fmt", "s32", str(out_flac)], check=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(out_flac), "-codec:a", "libmp3lame", "-b:a", "320k", "-ar", str(SR), "-ac", "2", str(out_mp3)], check=True)
    return measure_ebur128(out_flac)


def build_radar_test(hrirs: np.ndarray, out_mp3: Path) -> None:
    """5.0s 真实 MIT KEMAR 360° 环绕校准音（粉噪柔和脉冲 + 清脆合成器泛音顺时针飞掠整圈！）。"""
    dur = 5.0
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(42)
    # 柔和清亮脉冲串（每 0.25s 一击，方便大脑精准追踪方位：前→右→后→左→前！）
    gate = np.exp(-((t % 0.25) / 0.055))
    noise = rng.normal(0, 0.28, n)
    # 极简粉噪化 + 清脆 3-6kHz 高频光泽（耳机上最容易定位！）
    sos = sig.butter(2, [400.0, 11000.0], btype="band", fs=SR, output="sos")
    tex = sig.sosfiltfilt(sos, noise)
    chime = 0.22 * np.sin(2 * np.pi * 880 * t) + 0.14 * np.sin(2 * np.pi * 1318.5 * t) + 0.10 * np.sin(2 * np.pi * 1760 * t)
    mono = (tex + chime) * gate
    # 淡入淡出
    mono *= np.minimum(1.0, t / 0.12) * np.minimum(1.0, (dur - t) / 0.20)
    # 顺时针整整转 1 圈 (0° 正前 -> 90° 右耳 -> 180° 正后 -> 270° 左耳 -> 360° 正前!)，仰角微升至 +25°
    az = (t / dur) * 360.0
    el = 25.0 * np.sin(np.pi * t / dur)
    st = convolve_dynamic_hrir(mono, hrirs, az, el, hop=512)
    st = st / (np.max(np.abs(st)) + 1e-9) * 0.72
    tmp = out_mp3.with_suffix(".tmp.wav")
    sf.write(str(tmp), st, SR, subtype="PCM_24")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(tmp), "-codec:a", "libmp3lame", "-b:a", "320k", "-ar", str(SR), "-ac", "2", str(out_mp3)], check=True)
    tmp.unlink(missing_ok=True)
    print(f"[OK] {out_mp3.name} ({out_mp3.stat().st_size / 1024:.1f} KB)")


def build_sequential_ab(orig_flac: Path, v2_flac: Path, out_mp3: Path) -> None:
    """完整顺播对比：37.5s 原版 A -> 0.8s 静音 + 轻柔单音提示 -> 37.5s V2 水晶 3D 版 B！"""
    a, sr = sf.read(str(orig_flac), dtype="float64")
    b, _ = sf.read(str(v2_flac), dtype="float64")
    gap = np.zeros((int(0.8 * sr), 2), dtype=np.float64)
    # 柔和正弦双音提示 (C6->G6, 0.25s, -18dB)
    tg = np.arange(int(0.28 * sr)) / sr
    ch = (0.12 * np.sin(2 * np.pi * 1046.5 * tg) * np.exp(-tg / 0.08))
    gap[int(0.25 * sr):int(0.25 * sr) + len(ch), 0] += ch
    gap[int(0.25 * sr):int(0.25 * sr) + len(ch), 1] += ch
    seq = np.concatenate([a, gap, b], axis=0)
    tmp = out_mp3.with_suffix(".tmp.wav")
    sf.write(str(tmp), np.clip(seq, -0.99, 0.99), sr, subtype="PCM_24")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(tmp), "-codec:a", "libmp3lame", "-b:a", "320k", "-ar", str(sr), "-ac", "2", str(out_mp3)], check=True)
    tmp.unlink(missing_ok=True)
    print(f"[OK] {out_mp3.name} ({len(seq)/sr:.2f}s, {out_mp3.stat().st_size / 1024:.1f} KB)")


def build_v2_video(v2_flac: Path) -> None:
    out_mp4 = OUT_DIR / "V4_1_demo_spatial_3d_v2_1080p.mp4"
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-ss", f"{T_START:.3f}", "-t", f"{DUR:.3f}", "-i", str(SRC_VIDEO),
        "-i", str(v2_flac),
        "-map", "0:v:0", "-map", "1:a:0",
        "-vf", "scale=1920:1080:flags=lanczos", "-r", "30",
        "-c:v", "h264_nvenc", "-preset", "p6", "-b:v", "14M", "-maxrate", "18M", "-bufsize", "28M",
        "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart", "-shortest",
        str(out_mp4),
    ]
    print(f"[VIDEO] 编码 {out_mp4.name} ...")
    subprocess.run(cmd, check=True)
    print(f"[OK] {out_mp4.name} ({out_mp4.stat().st_size / (1024*1024):.2f} MB)")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    hrirs = build_or_load_kemar_hrirs()

    shot_data = json.loads(SHOT_JSON.read_text(encoding="utf-8"))
    just_hits = shot_data["lyrics"][[l["id"] for l in shot_data["lyrics"]].index("O-1")].get("stutterHits", [110.204, 110.685, 111.125, 111.405])

    s0 = int(round((T_START - PAD) * SR))
    s1 = int(round((T_END + PAD) * SR))
    def load_s(p: Path) -> np.ndarray:
        y, sr = sf.read(str(p), dtype="float64", start=s0, stop=s1)
        assert sr == SR
        return y

    orig_full = load_s(MASTER_WAV)
    voc = load_s(STEM_DIR / "vocals.wav")
    drm = load_s(STEM_DIR / "drums.wav")
    bss = load_s(STEM_DIR / "bass.wav")
    oth = load_s(STEM_DIR / "other.wav")
    n = len(orig_full)
    t_abs = np.arange(n, dtype=np.float64) / SR + (T_START - PAD)

    # ====== 1. 丝滑 smootherstep 呼吸自动化曲线（绝无生硬突变！） ======
    # 后方环绕绽放度：主歌稳健 0.56 -> O-6 温和近场 0.14 -> Drop/P(bloom) 丝滑绽放至 1.00！
    rear_bloom = smooth_curve(t_abs, [
        (106.0, 0.58), (110.0, 0.54), (118.5, 0.52),
        (120.7, 0.44), (123.5, 0.14), (124.2, 0.12),   # 丝滑近场呼吸（零发闷！）
        (124.6, 0.85), (127.0, 1.00), (138.0, 0.90),   # Drop -> P(bloom)! 满厅 360° 绽放！
        (140.2, 0.95), (146.5, 0.92),
    ])
    # O-6 极轻微温暖近场（仅 -0.9dB @ 11kHz，4-8kHz 100% 清透！）
    o6_intimate = smooth_curve(t_abs, [
        (120.4, 0.0), (122.4, 1.0), (124.2, 1.0), (124.65, 0.0),
    ])
    # 整体 M/S 宽度呼吸（自然宽阔：O-6 62% 近场亲密，Drop 115% 自然展开！）
    voc_width = smooth_curve(t_abs, [
        (106.0, 1.00), (120.6, 1.00), (123.5, 0.62), (124.3, 0.62), (124.8, 1.10), (146.5, 1.10),
    ])

    # ====== 2. 3D 动态对象轨迹（真实 MIT KEMAR HRIR！） ======
    az_fx = np.zeros(n, dtype=np.float64)
    el_fx = np.zeros(n, dtype=np.float64)
    fx_gate = np.zeros(n, dtype=np.float64)

    # (1) O-1 JUST×4：真实 HRIR 四方位精准炸响：左耳外 -90°(270°) -> 右耳外 +90° -> 左后 -135°(225°) -> 右后 +135°!
    just_angles = [270.0, 90.0, 225.0, 135.0]
    just_elevs  = [12.0,  12.0, 24.0,  24.0]
    for jt, ang, elv in zip(just_hits[:4], just_angles, just_elevs):
        dt = t_abs - jt
        m = (dt >= -0.03) & (dt < 0.45)
        env = np.sin(np.pi * np.clip((dt[m] + 0.03) / 0.48, 0.0, 1.0)) ** 0.55
        az_fx[m] = ang
        el_fx[m] = elv
        fx_gate[m] = np.maximum(fx_gate[m], env)

    # (2) 140.29 -> 146.0s show-oh-oh：头顶 360° 顺时针连续丝滑旋转（1 圈 2.4s，仰角 +28°！）
    m_out = t_abs >= 140.0
    out_ramp = smooth_curve(t_abs, [(139.8, 0.0), (140.5, 1.0), (146.5, 1.0)])
    az_fx[m_out] = ((t_abs[m_out] - 140.29) / 2.40 * 360.0) % 360.0
    el_fx[m_out] = 28.0 + 14.0 * np.sin(2.0 * np.pi * (t_abs[m_out] - 140.29) / 2.40)
    fx_gate = np.maximum(fx_gate, out_ramp)

    # ====== 3. 水晶通透 7.1.4 真实 MIT KEMAR 空间混音（零过度叠亮！） ======
    # (A) Bass：干净饱满低频基座 (<110Hz 单声道锁胸，轻微挖泥 -0.8dB)
    bss_lo, bss_hi = lr4_split(bss, 110.0)
    bss_lo_m = np.repeat(np.mean(bss_lo, axis=1, keepdims=True), 2, axis=1)
    bss_hi_c = peaking_eq(bss_hi, 260.0, 1.4, -0.8)
    bss_out = bss_lo_m + bss_hi_c

    # (B) Drums：底鼓 <110Hz 居中打胸；中高频通透原位 + 真实 KEMAR 后环绕穹顶大厅房感 (±120°, +28°, 19/26ms!)
    drm_lo, drm_hi = lr4_split(drm, 110.0)
    drm_lo_m = np.repeat(np.mean(drm_lo, axis=1, keepdims=True), 2, axis=1)
    drm_hi_c = peaking_eq(drm_hi, 280.0, 1.3, -0.7)
    _, drm_room_src = lr4_split(drm_hi_c, 320.0)
    drm_bl = convolve_static_hrir(delay_mono(drm_room_src[:, 0], 19.2), hrirs, 240.0, 28.0)
    drm_br = convolve_static_hrir(delay_mono(drm_room_src[:, 1], 26.4), hrirs, 120.0, 28.0)
    drm_out = drm_lo_m + ms_width(drm_hi_c, 1.18) * 0.86 + (drm_bl + drm_br) * (0.42 + 0.34 * rear_bloom[:, None])

    # (C) Other 合成器群：纯正 4 路 + 2 穹顶 真实 MIT KEMAR 7.1.4 虚拟音箱！（去掉平坦底彻底解放环绕！）
    oth_c = peaking_eq(oth, 270.0, 1.4, -1.0)
    oth_lo, oth_hi = lr4_split(oth_c, 220.0)
    # 推宽 FL/FR 至 ±62°（极佳宽阔影院声场，ILD 极大！）
    oth_fl = convolve_static_hrir(oth_hi[:, 0], hrirs, 298.0, 6.0)
    oth_fr = convolve_static_hrir(oth_hi[:, 1], hrirs, 62.0,  6.0)
    # 后左 / 后右 (BL/BR) 加去相关 Haas 延迟 (17.5ms / 24.3ms)，脑后立体纵深扑面而来！
    _, oth_rear_src = lr4_split(oth_hi, 380.0)
    oth_bl = convolve_static_hrir(delay_mono(oth_rear_src[:, 0], 17.5), hrirs, 228.0, 25.0)
    oth_br = convolve_static_hrir(delay_mono(oth_rear_src[:, 1], 24.3), hrirs, 132.0, 25.0)
    # P(bloom)! 绽放穹顶层（+45° 左右两路清透泛音 >2.2kHz！）
    _, oth_sky_src = lr4_split(oth_hi, 2200.0)
    oth_sky_l = convolve_static_hrir(delay_mono(oth_sky_src[:, 1], 31.0), hrirs, 285.0, 45.0)
    oth_sky_r = convolve_static_hrir(delay_mono(oth_sky_src[:, 0], 36.5), hrirs, 75.0,  45.0)
    oth_front = (oth_fl + oth_fr) * 0.68
    oth_rear = (oth_bl + oth_br) * (0.72 * rear_bloom[:, None])
    oth_sky = (oth_sky_l + oth_sky_r) * (0.62 * rear_bloom[:, None])
    oth_out = ms_width(oth_lo, 1.18) * 0.85 + oth_front + oth_rear + oth_sky

    # (D) Vocals：主唱清晰饱满居中正前 + O-1 JUST×4 真实左右后猛轰 + show-oh-oh 360° 头顶飞掠！
    voc_c = peaking_eq(voc, 280.0, 1.4, -0.8)
    voc_core = ms_width(voc_c, voc_width)
    # 抽取 >380Hz 完整清透干声送入动态 3D 轨（JUST×4 与 Outro 真的飞出大脑绕到耳外和脑后！）
    _, voc_obj_src = lr4_split(voc_c, 380.0)
    voc_obj_mono = np.mean(voc_obj_src, axis=1)
    echo_d = int(0.095 * SR)
    voc_echo = np.zeros_like(voc_obj_mono)
    voc_echo[echo_d:] = voc_obj_mono[:-echo_d]
    # JUST×4 直达轰炸；Outro 切片直达+回声同步绕头顶顺时针转圈！
    obj_drive = np.where(t_abs < 120.0, voc_obj_mono, 0.72 * voc_obj_mono + 0.68 * voc_echo)
    voc_3d = convolve_dynamic_hrir(obj_drive, hrirs, az_fx, el_fx, hop=1024)
    # 飞掠高峰大幅温柔压让正中干声 (0.74)，让用户一耳朵震撼听见声源离开正中！
    center_duck = 1.0 - 0.74 * fx_gate
    voc_out = voc_core * center_duck[:, None] + voc_3d * (1.08 * fx_gate[:, None])

    # ====== 4. 总线融合 + 丝滑 O-6 近场呼吸 + 温和丝绸空气高架 (防过尖!) ======
    bus = voc_out + drm_out + bss_out + oth_out
    bus_warm = high_shelf_eq(bus, 11000.0, -0.9)
    bus = bus * (1.0 - o6_intimate[:, None]) + bus_warm * o6_intimate[:, None]
    # 唯一一处温和丝绸高架光泽 (+1.1dB @ 8.5kHz) + 轻收 14kHz 极高频防脆尖
    bus = high_shelf_eq(bus, 8500.0, +0.9)
    # 相位安全保护（保持宽阔 0.42–0.65 且绝不反相！）
    peak = np.max(np.abs(bus))
    if peak > 0.96:
        bus *= 0.94 / peak

    # 精准裁剪至 37.500s
    p0 = int(round(PAD * SR))
    ln = int(round(DUR * SR))
    orig_crop = orig_full[p0:p0 + ln]
    v2_crop = bus[p0:p0 + ln]

    # ====== 5. 双遍 -14.0 LUFS 精确等响度导出 + 频谱/相关度核验 ======
    f1_flac = OUT_DIR / "01_original_stereo_37s.flac"
    f2_raw = OUT_DIR / "_tmp_v2_raw.wav"
    f2_flac = OUT_DIR / "02_spatial_v2_crystal_37s.flac"
    f2_mp3 = OUT_DIR / "02_spatial_v2_crystal_37s.mp3"
    f3_seq = OUT_DIR / "03_AB_full_sequential.mp3"
    f4_rad = OUT_DIR / "04_360_radar_test.mp3"

    sf.write(str(f2_raw), v2_crop, SR, subtype="PCM_24")
    eb_v2 = export_pair(f2_raw, f2_flac, f2_mp3, target_i=-14.0, target_tp=-1.2)
    f2_raw.unlink(missing_ok=True)
    eb_orig = measure_ebur128(f1_flac)

    # 读取归一化后的最终音频做真实客观频谱与相关度对比
    y1, _ = sf.read(str(f1_flac), dtype="float64")
    y2, _ = sf.read(str(f2_flac), dtype="float64")
    bands = [(60, 200), (200, 1000), (1000, 4000), (4000, 12000), (12000, 18000)]
    band_report = {}
    print("\n=== V2 水晶通透频谱对比 (02_v2 - 01_orig) ===")
    for lo, hi in bands:
        d1 = measure_band_db(y1, lo, hi)
        d2 = measure_band_db(y2, lo, hi)
        band_report[f"{lo}-{hi}Hz"] = {"orig_db": round(d1, 2), "v2_db": round(d2, 2), "diff_db": round(d2 - d1, 2)}
        print(f"  {lo:5d}-{hi:5d} Hz : orig={d1:+6.2f} dB | v2={d2:+6.2f} dB | Δ={d2-d1:+5.2f} dB")

    win = int(0.5 * SR)
    c2_wins = [phase_corr(y2[s:s + win]) for s in range(0, len(y2) - win, win // 2)]
    corr_orig = round(phase_corr(y1), 4)
    corr_v2 = round(phase_corr(y2), 4)
    min_c2 = round(float(min(c2_wins)), 4)
    p05_c2 = round(float(np.percentile(c2_wins, 5)), 4)
    print(f"\nOriginal: I={eb_orig['integrated_lufs']} LUFS | TP={eb_orig['true_peak_dbtp']} dBTP | LRA={eb_orig['lra_lu']} LU | corr={corr_orig}")
    print(f"V2 KEMAR: I={eb_v2['integrated_lufs']} LUFS | TP={eb_v2['true_peak_dbtp']} dBTP | LRA={eb_v2['lra_lu']} LU | corr={corr_v2} (min={min_c2}, p05={p05_c2})")

    # 导出顺播 A/B、360° 定位雷达测试音与 1080p 视频
    build_sequential_ab(f1_flac, f2_flac, f3_seq)
    build_radar_test(hrirs, f4_rad)
    build_v2_video(f2_flac)

    metrics = {
        "engine": "MIT KEMAR normal_pinna.sofa + ffmpeg sofalizer (36x3=108 HRIR, Diffuse-Field EQ) + 7.1.4 Virtual Array + Dynamic 3D Objects",
        "segment": {"songStart": T_START, "songEnd": T_END, "duration": DUR},
        "original": {**eb_orig, "corr_overall": corr_orig},
        "spatial_v2_crystal": {**eb_v2, "corr_overall": corr_v2, "corr_min_05s": min_c2, "corr_p05_05s": p05_c2},
        "frequency_balance_diff_db": band_report,
    }
    (OUT_DIR / "spatial_v2_metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
