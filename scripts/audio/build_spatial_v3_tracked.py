#!/usr/bin/env python3
"""V3 声随画动 · 水晶去闷人声 + MIT KEMAR 真实 3D 逐帧主体追踪引擎。

升级要点（对比 V2）：
  1. 彻底治本原版人声局部发闷：输入采用 demud_vocals.py 产出的 vocals_demud_crystal.wav
     （Top 10 最闷乐句实测 mud_ratio 降低 -5.03 ~ -6.29 dB，保留温厚胸腔与细腻空气感）。
  2. 修正零相位 EQ sosfiltfilt 半增益设计（gain_db / 80.0），确保每颗 EQ 增益精确等于标称 dB。
  3. 逐帧读取 data/audio_tracking_3d.json（4,701 帧 @ 30fps，纯数学真实 3D 摄像机局部坐标）：
     - primary / secondary 双声源真 MIT KEMAR HRIR 动态双耳卷积（az=0° 正前，+90° 右，270° 左）
     - 负仰角柔和地面音色提示 + 正仰角 0..45° 真实耳廓高度滤波（激光上下清扫一耳朵可辨！）
     - spreadDeg 动态驱动 7.1.4 虚拟音箱张角与后环绕绽放；roomSize 动态驱动穹顶早期反射
     - 保留并升级 O-1 JUST×4 四方位炸响、O-6 亲密近场呼吸、show-oh-oh 头顶 360° 飞掠
  4. 导出交付物（均严格双遍 loudnorm 至 -14.0 LUFS, TP <= -1.2 dBTP）：
     - renders/spatial_demo/v3_tracked_climax.{flac,mp3} & v3_tracked_climax_1080p.mp4 (108.0->145.5s)
     - renders/spatial_demo/v3_tracked_showcase.{flac,mp3} & v3_tracked_showcase_1080p.mp4 (89.2->110.5s)
     - renders/spatial_demo/v3_spatial_metrics.json（频谱/响度/相关度 + 关键镜声场实测 L/R 平衡）
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import scipy.signal as sig
import soundfile as sf

# 复用 V2 的 MIT KEMAR HRIR 缓存与测量工具（不修改 V2 脚本本身）
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_spatial_v2_crystal as v2  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parents[2]
MASTER_WAV = PROJECT_ROOT / "assets/audio/final/final_master_48k.wav"
STEM_DIR = PROJECT_ROOT / "assets/audio/final/stems_final"
VOCALS_DEMUD = STEM_DIR / "vocals_demud_crystal.wav"
TRACK_JSON = PROJECT_ROOT / "data/audio_tracking_3d.json"
SHOT_JSON = PROJECT_ROOT / "data/shot_list_v2.json"
SRC_VIDEO = PROJECT_ROOT / "renders/final_v4/Gemini_4_Hydrogen_Pbloom_V4_1_4K30_SDR.mp4"
OUT_DIR = PROJECT_ROOT / "renders/spatial_demo"

SR = 48000
PAD = 1.6  # 前后预留 1.6s 消除滤波与 HRIR 边界瞬态


def exact_peaking_eq(x: np.ndarray, f0: float, q: float, gain_db: float, sr: int = SR) -> np.ndarray:
    """精确零相位 RBJ 峰值 EQ（sosfiltfilt 双遍滤波故使用半增益 gain_db/2）。"""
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


def exact_high_shelf_eq(x: np.ndarray, f0: float, gain_db: float, slope: float = 0.85, sr: int = SR) -> np.ndarray:
    """精确零相位 RBJ 高架 EQ（sosfiltfilt 双遍滤波故使用半增益 gain_db/2）。"""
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


def expand_cinema_az(az_deg: np.ndarray) -> np.ndarray:
    """电影级双耳声像适度展开（保持正负方向、交叉时刻与先后顺序 100% 忠实！）。

    解释：窄视角 50° 镜头里双星 ±11° 在耳机上偏克制；适度展开 ~2.55× 后变成 ±28° 清晰左右互绕，
    ±19° PTO 横摇变成 ±48° 宽幅环绕掠过，大角主体（±50°~±170° 门扇）平滑衔接忠实侧后方位。
    """
    a = np.asarray(az_deg, dtype=np.float64)
    mag = np.abs(a)
    sgn = np.sign(a)
    # 在 0..40° 区间约 2.55× 柔和放大，平滑衔接至 90..180° 原值
    boost = 1.0 + 1.55 * np.exp(-((mag / 42.0) ** 2))
    out = np.clip(mag * boost, 0.0, 178.0) * sgn
    return out


def unwrap_within_shots(vals: np.ndarray, shot_ids: list[str]) -> np.ndarray:
    """仅在同一镜头内部展开角度跳变 (±180°)，切镜时保留真实新方位。"""
    out = vals.copy()
    for i in range(1, len(out)):
        if shot_ids[i] == shot_ids[i - 1]:
            d = out[i] - out[i - 1]
            while d > 180.0:
                out[i] -= 360.0
                d = out[i] - out[i - 1]
            while d < -180.0:
                out[i] += 360.0
                d = out[i] - out[i - 1]
    return out


def build_tracking_arrays(frames: list[dict[str, Any]], t_abs: np.ndarray) -> dict[str, Any]:
    """将 30fps data/audio_tracking_3d.json 丝滑插值到 48kHz 采样轴，并输出精确追踪向量。"""
    tf = np.array([fr["t"] for fr in frames], dtype=np.float64)
    shot_ids = [fr["shotId"] for fr in frames]
    world_ids = [fr["worldId"] for fr in frames]

    p_az_raw = unwrap_within_shots(np.array([fr["primary"]["azDeg"] for fr in frames], dtype=np.float64), shot_ids)
    p_el_raw = np.array([fr["primary"]["elDeg"] for fr in frames], dtype=np.float64)
    p_d_raw = np.array([fr["primary"]["dist"] for fr in frames], dtype=np.float64)

    has_sec = np.array([1.0 if fr.get("secondary") else 0.0 for fr in frames], dtype=np.float64)
    s_az_raw = np.array([fr["secondary"]["azDeg"] if fr.get("secondary") else fr["primary"]["azDeg"] for fr in frames], dtype=np.float64)
    s_az_raw = unwrap_within_shots(s_az_raw, shot_ids)
    s_el_raw = np.array([fr["secondary"]["elDeg"] if fr.get("secondary") else fr["primary"]["elDeg"] for fr in frames], dtype=np.float64)
    s_d_raw = np.array([fr["secondary"]["dist"] if fr.get("secondary") else fr["primary"]["dist"] for fr in frames], dtype=np.float64)

    sp_raw = np.array([fr["spreadDeg"] for fr in frames], dtype=np.float64)
    rm_raw = np.array([fr["roomSize"] for fr in frames], dtype=np.float64)

    # 30fps -> 48kHz 线性插值
    def interp_sm(arr: np.ndarray, smooth_ms: float = 48.0) -> np.ndarray:
        y = np.interp(t_abs, tf, arr)
        w = max(3, int(round(smooth_ms * 1e-3 * SR)))
        if w % 2 == 0:
            w += 1
        k = np.hanning(w); k /= np.sum(k)
        return np.convolve(y, k, mode="same")

    p_az = interp_sm(p_az_raw, 48.0)
    p_el = interp_sm(p_el_raw, 48.0)
    p_d = np.maximum(0.8, interp_sm(p_d_raw, 55.0))
    s_az = interp_sm(s_az_raw, 48.0)
    s_el = interp_sm(s_el_raw, 48.0)
    s_d = np.maximum(0.8, interp_sm(s_d_raw, 55.0))
    sec_w = np.clip(interp_sm(has_sec, 90.0), 0.0, 1.0)
    spread = np.clip(interp_sm(sp_raw, 110.0), 12.0, 75.0)
    room = np.clip(interp_sm(rm_raw, 120.0), 0.20, 1.00)

    # 特定场景掩码（用于精确激光垂直扫与火花近场增幅，严格匹配真实 worldId）
    idx_nearest = np.clip(np.searchsorted(tf, t_abs), 0, len(frames) - 1)
    is_laser_blade = np.array([1.0 if world_ids[i] == "paperclip_mountain" else 0.0 for i in idx_nearest], dtype=np.float64)
    is_spiral_fuse = np.array([1.0 if world_ids[i] == "spiral_fuse" else 0.0 for i in idx_nearest], dtype=np.float64)
    is_gemini_crown = np.array([1.0 if world_ids[i] == "gemini_crown" else 0.0 for i in idx_nearest], dtype=np.float64)
    is_pto_room = np.array([1.0 if world_ids[i] == "control_room_pto" else 0.0 for i in idx_nearest], dtype=np.float64)
    k_m = np.hanning(int(0.09 * SR)); k_m /= np.sum(k_m)
    is_laser_blade = np.convolve(is_laser_blade, k_m, mode="same")
    is_spiral_fuse = np.convolve(is_spiral_fuse, k_m, mode="same")
    is_gemini_crown = np.convolve(is_gemini_crown, k_m, mode="same")
    is_pto_room = np.convolve(is_pto_room, k_m, mode="same")

    return {
        "p_az_raw": p_az,
        "p_az_cam": expand_cinema_az(p_az),
        "p_el_raw": p_el,
        "p_d": p_d,
        "s_az_raw": s_az,
        "s_az_cam": expand_cinema_az(s_az),
        "s_el_raw": s_el,
        "s_d": s_d,
        "sec_w": sec_w,
        "spread": spread,
        "room": room,
        "is_laser_blade": is_laser_blade,
        "is_spiral_fuse": is_spiral_fuse,
        "is_gemini_crown": is_gemini_crown,
        "is_pto_room": is_pto_room,
    }


def apply_vertical_tilt_cue(st: np.ndarray, el_deg: np.ndarray) -> np.ndarray:
    """对真实负仰角（如激光扫到画面下方 el=-18°）叠加极细腻的地面/耳廓下方音色线索，
    正仰角保留极轻微高度开阔感；绝不发闷，让垂直扫掠在普通耳机上也一眼可辨！"""
    # el_norm: +35° -> +1.0, 0° -> 0.0, -25° -> -1.0
    neg = np.clip(-el_deg / 24.0, 0.0, 1.0)
    pos = np.clip(el_deg / 36.0, 0.0, 1.0)
    # 地面向：柔和削减 7kHz 极少量 (-1.8dB max) + 微暖 240Hz (+1.2dB max)
    st_low = exact_peaking_eq(exact_high_shelf_eq(st, 6800.0, -1.8), 240.0, 1.1, +1.2)
    # 高空向：轻微提亮 8.5kHz (+1.6dB max) + 收净 280Hz (-0.8dB max)
    st_high = exact_peaking_eq(exact_high_shelf_eq(st, 8500.0, +1.6), 280.0, 1.2, -0.8)
    return st * (1.0 - neg[:, None] - pos[:, None]) + st_low * neg[:, None] + st_high * pos[:, None]


def render_tracked_segment(
    t_start: float,
    t_end: float,
    hrirs: np.ndarray,
    frames: list[dict[str, Any]],
    just_hits: list[float],
    tag: str,
) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """渲染指定时间段的 V3 声随画动 MIT KEMAR 3D 音频。"""
    dur = t_end - t_start
    s0 = max(0, int(round((t_start - PAD) * SR)))
    total_len = sf.info(str(MASTER_WAV)).frames
    s1 = min(total_len, int(round((t_end + PAD) * SR)))

    def load_s(p: Path) -> np.ndarray:
        y, sr = sf.read(str(p), dtype="float64", start=s0, stop=s1)
        assert sr == SR
        return y

    orig_full = load_s(MASTER_WAV)
    voc = load_s(VOCALS_DEMUD)  # 使用救声去闷后的晶莹人声！
    drm = load_s(STEM_DIR / "drums.wav")
    bss = load_s(STEM_DIR / "bass.wav")
    oth = load_s(STEM_DIR / "other.wav")

    n = len(orig_full)
    t_abs = np.arange(n, dtype=np.float64) / SR + s0 / SR
    tr = build_tracking_arrays(frames, t_abs)

    # 1. 动态空间参数（全部来自真实 data/audio_tracking_3d.json + 艺术呼吸曲线！）
    # 后环绕基底稳健铺底 (0.48..1.00)，确保 showcase 段同样拥有宽阔 7.1.4 环绕包裹感！
    rear_bloom = np.clip(0.36 + 0.64 * (tr["spread"] - 16.0) / 48.0, 0.34, 1.00)
    # roomSize 控制穹顶/后方反射（仅 O-6 亲密呼吸大幅收近！）
    room_gain = 0.32 + 0.68 * np.clip((tr["room"] - 0.25) / 0.70, 0.0, 1.0)
    # O-6 呼吸近场（轻微丝滑暖润，绝不发闷！）
    o6_intimate = v2.smooth_curve(t_abs, [(120.4, 0.0), (122.4, 1.0), (124.2, 1.0), (124.65, 0.0)])
    rear_bloom = rear_bloom * (1.0 - 0.62 * o6_intimate) + 0.16 * o6_intimate
    # 主唱宽度：常态宽阔自然，O-6 亲密收窄
    voc_width = np.clip(0.92 + 0.24 * rear_bloom, 0.62, 1.16) * (1.0 - 0.32 * o6_intimate)

    # 2. 低频基座 Bass（<110Hz 单声道锁胸，精确 -0.9 dB @ 260Hz 去浑）
    bss_lo, bss_hi = v2.lr4_split(bss, 110.0)
    bss_lo_m = np.repeat(np.mean(bss_lo, axis=1, keepdims=True), 2, axis=1)
    bss_hi_c = exact_peaking_eq(bss_hi, 260.0, 1.35, -0.9)
    bss_out = bss_lo_m + bss_hi_c

    # 3. 打击乐 Drums（<110Hz 打胸 + 宽阔原位 + 随 roomSize 动态变化的 MIT KEMAR 后环绕厅感！）
    drm_lo, drm_hi = v2.lr4_split(drm, 110.0)
    drm_lo_m = np.repeat(np.mean(drm_lo, axis=1, keepdims=True), 2, axis=1)
    drm_hi_c = exact_peaking_eq(drm_hi, 280.0, 1.30, -0.8)
    _, drm_room_src = v2.lr4_split(drm_hi_c, 320.0)
    drm_bl = v2.convolve_static_hrir(v2.delay_mono(drm_room_src[:, 0], 19.2), hrirs, 240.0, 28.0)
    drm_br = v2.convolve_static_hrir(v2.delay_mono(drm_room_src[:, 1], 26.4), hrirs, 120.0, 28.0)
    drm_out = drm_lo_m + v2.ms_width(drm_hi_c, 1.24) * 0.85 + (drm_bl + drm_br) * (0.34 + 0.46 * room_gain[:, None] * rear_bloom[:, None])

    # 4. Other 合成器群：宽阔 7.1.4 虚拟音箱床 + 真实逐帧 primary/secondary 动态 3D 追踪！
    oth_c = exact_peaking_eq(oth, 275.0, 1.35, -1.2)
    oth_lo, oth_hi = v2.lr4_split(oth_c, 220.0)
    # 7.1.4 基础宽声场床（FL/FR 拉开至 ±66°，BL/BR 去相关 Haas 延迟制造真脑后立体感！）
    oth_fl = v2.convolve_static_hrir(oth_hi[:, 0], hrirs, 294.0, 6.0)
    oth_fr = v2.convolve_static_hrir(oth_hi[:, 1], hrirs, 66.0, 6.0)
    _, oth_rear_src = v2.lr4_split(oth_hi, 360.0)
    oth_bl = v2.convolve_static_hrir(v2.delay_mono(oth_rear_src[:, 0], 17.5), hrirs, 226.0, 25.0)
    oth_br = v2.convolve_static_hrir(v2.delay_mono(oth_rear_src[:, 1], 24.3), hrirs, 134.0, 25.0)
    _, oth_sky_src = v2.lr4_split(oth_hi, 2200.0)
    oth_sky_l = v2.convolve_static_hrir(v2.delay_mono(oth_sky_src[:, 1], 31.0), hrirs, 282.0, 45.0)
    oth_sky_r = v2.convolve_static_hrir(v2.delay_mono(oth_sky_src[:, 0], 36.5), hrirs, 78.0, 45.0)

    # 动态追踪对象 A（primary）：以清晰 >320Hz 主干音色精准追随画面主体 (p_az_cam, p_el_raw)
    _, oth_p_src = v2.lr4_split(oth_hi, 320.0)
    # 在双星场景让 primary (star_cyan 冰青星) 聚焦 2.1kHz+ 晶亮星芒，secondary (star_gold 金白星) 聚焦 340-2.1kHz 温厚星辉，彻底消除相互抵消！
    oth_mid_band, oth_cyan_band = v2.lr4_split(oth_p_src, 2100.0)
    p_base = np.mean(oth_p_src, axis=1)
    p_cyan = np.mean(oth_cyan_band, axis=1) * 1.45
    p_mono = p_base * (1.0 - tr["is_gemini_crown"]) + p_cyan * tr["is_gemini_crown"]

    p_az_kemar = tr["p_az_cam"] % 360.0
    p_el_kemar = np.clip(tr["p_el_raw"], 0.0, 45.0)
    obj_p_3d = v2.convolve_dynamic_hrir(p_mono, hrirs, p_az_kemar, p_el_kemar, hop=768)
    obj_p_3d = apply_vertical_tilt_cue(obj_p_3d, tr["p_el_raw"])

    # 动态追踪对象 B（secondary，仅在有第二声源如双星/激光刀锋/TPU舰队/门扇/色散扇面时启动！）
    _, oth_s_src = v2.lr4_split(oth_hi, 650.0)
    s_base = 0.25 * oth_s_src[:, 0] + 0.75 * oth_s_src[:, 1]
    s_gold = np.mean(oth_mid_band, axis=1) * 1.25
    s_mono = s_base * (1.0 - tr["is_gemini_crown"]) + s_gold * tr["is_gemini_crown"]
    s_az_kemar = tr["s_az_cam"] % 360.0
    s_el_kemar = np.clip(tr["s_el_raw"], 0.0, 45.0)
    obj_s_3d = v2.convolve_dynamic_hrir(s_mono, hrirs, s_az_kemar, s_el_kemar, hop=768)
    obj_s_3d = apply_vertical_tilt_cue(obj_s_3d, tr["s_el_raw"])

    # 重点追踪场景物理增强（全由真实坐标驱动，绝无编造！）：
    # (a) paperclip_mountain 激光刀锋垂直上下清扫：>1.1kHz 清晰激光声像钉在 cyan_laser_blade！
    _, blade_hi = v2.lr4_split(oth_hi, 1100.0)
    blade_3d = v2.convolve_dynamic_hrir(np.mean(blade_hi, axis=1), hrirs, s_az_kemar, s_el_kemar, hop=512)
    blade_3d = apply_vertical_tilt_cue(blade_3d, tr["s_el_raw"]) * (1.05 * tr["is_laser_blade"][:, None])

    # (b) spiral_fuse 狂奔火花：随真实距离 dist 逼近 (13 -> 5.5m) 柔和增强存在感！
    fuse_prox = np.clip(11.0 / np.maximum(4.2, tr["p_d"]), 0.78, 1.75)
    fuse_boost = 1.0 + (fuse_prox - 1.0) * tr["is_spiral_fuse"]

    # 强追踪段明显压让静态前床 bed_duck，把真实移动声源彻底解放出来（宽阔 + 明确声像位移！）
    trk_gain_p = (0.45 + 0.35 * tr["sec_w"] + 0.45 * tr["is_gemini_crown"] + 0.78 * tr["is_pto_room"] + 0.45 * tr["is_spiral_fuse"]) * fuse_boost
    trk_gain_s = (0.65 + 0.55 * tr["is_gemini_crown"]) * tr["sec_w"]
    bed_duck = np.clip(1.0 - 0.42 * tr["sec_w"] - 0.34 * tr["is_pto_room"] - 0.25 * tr["is_laser_blade"] - 0.22 * tr["is_spiral_fuse"], 0.38, 1.0)

    oth_front = (oth_fl + oth_fr) * (0.58 * bed_duck[:, None])
    oth_rear = (oth_bl + oth_br) * (0.78 * rear_bloom[:, None] * room_gain[:, None])
    oth_sky = (oth_sky_l + oth_sky_r) * (0.62 * rear_bloom[:, None] * room_gain[:, None])
    oth_out = v2.ms_width(oth_lo, 1.24) * 0.85 + oth_front + oth_rear + oth_sky + obj_p_3d * trk_gain_p[:, None] + obj_s_3d * trk_gain_s[:, None] + blade_3d

    # 5. 人声 Vocals（demud 救声晶莹版！主干稳居正前微随主体轻倾，特技段炸响 360°！）
    voc_core = v2.ms_width(voc, voc_width)
    # 主唱轻柔跟随主体方位 (PTO 横摇等强单主体移动时适度扩展至 ±22°，双星场景保持正中稳固！）
    voc_pan_scale = 0.34 + 0.58 * tr["is_pto_room"] + 0.28 * tr["is_spiral_fuse"]
    voc_az_gentle = np.clip(tr["p_az_raw"] * voc_pan_scale, -24.0, 24.0) % 360.0
    voc_el_gentle = np.clip(tr["p_el_raw"] * 0.45, 0.0, 20.0)
    _, voc_obj_src = v2.lr4_split(voc, 380.0)
    voc_obj_mono = np.mean(voc_obj_src, axis=1)

    # 特技轨迹：O-1 JUST×4 四方位炸响 + show-oh-oh 360° 头顶顺时针连续飞掠！
    az_fx = voc_az_gentle.copy()
    el_fx = voc_el_gentle.copy()
    fx_gate = np.zeros(n, dtype=np.float64)

    just_angles = [270.0, 90.0, 225.0, 135.0]
    just_elevs = [12.0, 12.0, 24.0, 24.0]
    for jt, ang, elv in zip(just_hits[:4], just_angles, just_elevs):
        dt = t_abs - jt
        m = (dt >= -0.03) & (dt < 0.45)
        if np.any(m):
            env = np.sin(np.pi * np.clip((dt[m] + 0.03) / 0.48, 0.0, 1.0)) ** 0.55
            az_fx[m] = ang
            el_fx[m] = elv
            fx_gate[m] = np.maximum(fx_gate[m], env)

    m_out = t_abs >= 140.0
    if np.any(m_out):
        out_ramp = v2.smooth_curve(t_abs, [(139.8, 0.0), (140.5, 1.0), (147.0, 1.0)])
        az_fx[m_out] = ((t_abs[m_out] - 140.29) / 2.40 * 360.0) % 360.0
        el_fx[m_out] = 28.0 + 14.0 * np.sin(2.0 * np.pi * (t_abs[m_out] - 140.29) / 2.40)
        fx_gate = np.maximum(fx_gate, out_ramp)

    echo_d = int(0.095 * SR)
    voc_echo = np.zeros_like(voc_obj_mono)
    voc_echo[echo_d:] = voc_obj_mono[:-echo_d]
    obj_drive = np.where((t_abs >= 120.0) & (t_abs < 147.0), 0.72 * voc_obj_mono + 0.68 * voc_echo, voc_obj_mono)
    # 强横摇段温和放大跟随权重，特技门打开拉满 1.12 并压让正中 0.78，让声源真正跳出正中！
    base_follow = 0.24 + 0.34 * tr["is_pto_room"] + 0.20 * tr["is_spiral_fuse"]
    voc_follow_amt = np.clip(base_follow * (1.0 - fx_gate) + 1.12 * fx_gate, 0.0, 1.12)
    voc_3d = v2.convolve_dynamic_hrir(obj_drive, hrirs, az_fx, el_fx, hop=1024)
    center_duck = 1.0 - (0.18 + 0.24 * tr["is_pto_room"]) * (1.0 - fx_gate) - 0.78 * fx_gate
    voc_out = voc_core * center_duck[:, None] + voc_3d * voc_follow_amt[:, None]

    # 6. 总线融合 + 丝滑 O-6 近场呼吸（取消多余总线高架叠加，避免 showcase 12-18kHz 偏尖！）
    bus = voc_out + drm_out + bss_out + oth_out
    bus_warm = exact_high_shelf_eq(bus, 11000.0, -0.8)
    bus = bus * (1.0 - o6_intimate[:, None]) + bus_warm * o6_intimate[:, None]

    peak = float(np.max(np.abs(bus)))
    if peak > 0.96:
        bus *= 0.94 / peak

    # 精准裁剪至 [t_start, t_end]
    c0 = int(round(t_start * SR)) - s0
    c_len = int(round(dur * SR))
    orig_crop = orig_full[c0:c0 + c_len]
    v3_crop = bus[c0:c0 + c_len]

    # 测量重点时间点的实际输出声道 L/R 能量差 (dB, R - L)，用硬数字证明声随画动真实生效！
    probes = []
    for fr in frames:
        t = fr["t"]
        if t_start + 0.15 <= t <= t_end - 0.15:
            # 抽样每个关键世界代表点（每 1.0s 或指定时刻）
            key_ts = [90.5, 96.2, 97.5, 98.0, 98.8, 99.5, 100.5, 103.5, 105.5, 107.5,
                      110.25, 110.75, 111.18, 111.48, 115.0, 122.5, 127.3, 132.0, 134.0, 137.0, 141.5, 143.0]
            if any(abs(t - kt) < 0.018 for kt in key_ts):
                pi = int(round((t - t_start) * SR))
                w = int(0.18 * SR)
                seg_v3 = v3_crop[max(0, pi - w // 2):min(len(v3_crop), pi + w // 2)]
                seg_or = orig_crop[max(0, pi - w // 2):min(len(orig_crop), pi + w // 2)]
                lr_v3 = float(10.0 * np.log10((np.mean(seg_v3[:, 1] ** 2) + 1e-12) / (np.mean(seg_v3[:, 0] ** 2) + 1e-12)))
                lr_or = float(10.0 * np.log10((np.mean(seg_or[:, 1] ** 2) + 1e-12) / (np.mean(seg_or[:, 0] ** 2) + 1e-12)))
                # 同步测高频段 (2.2–10kHz) R-L，检验双星冰青星芒 / 激光刀锋的真实声像左右切换！
                sos_hf = sig.butter(2, [2200.0, 10000.0], btype="band", fs=SR, output="sos")
                sv_hf = sig.sosfiltfilt(sos_hf, seg_v3, axis=0)
                lr_hf_v3 = float(10.0 * np.log10((np.mean(sv_hf[:, 1] ** 2) + 1e-12) / (np.mean(sv_hf[:, 0] ** 2) + 1e-12)))
                entry = {
                    "t": round(t, 2),
                    "worldId": fr["worldId"],
                    "primary_label": fr["primary"]["label"],
                    "primary_az_raw": fr["primary"]["azDeg"],
                    "primary_el_raw": fr["primary"]["elDeg"],
                    "primary_dist": fr["primary"]["dist"],
                    "spreadDeg": fr["spreadDeg"],
                    "roomSize": fr["roomSize"],
                    "rendered_lr_diff_db": round(lr_v3, 2),
                    "rendered_hf_lr_diff_db": round(lr_hf_v3, 2),
                    "orig_lr_diff_db": round(lr_or, 2),
                }
                if fr.get("secondary"):
                    entry["secondary_label"] = fr["secondary"]["label"]
                    entry["secondary_az_raw"] = fr["secondary"]["azDeg"]
                    entry["secondary_el_raw"] = fr["secondary"]["elDeg"]
                probes.append(entry)

    return orig_crop, v3_crop, {"tag": tag, "probes": probes}


def mux_1080p(t_start: float, dur: float, flac_path: Path, out_mp4: Path) -> None:
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-ss", f"{t_start:.3f}", "-t", f"{dur:.3f}", "-i", str(SRC_VIDEO),
        "-i", str(flac_path),
        "-map", "0:v:0", "-map", "1:a:0",
        "-vf", "scale=1920:1080:flags=lanczos", "-r", "30",
        "-c:v", "h264_nvenc", "-preset", "p6", "-b:v", "14M", "-maxrate", "18M", "-bufsize", "28M",
        "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart", "-shortest",
        str(out_mp4),
    ]
    print(f"[VIDEO] 封装 {out_mp4.name} ({t_start:.2f}s, dur={dur:.2f}s) ...")
    subprocess.run(cmd, check=True)
    print(f"[OK] {out_mp4.name} ({out_mp4.stat().st_size / (1024 * 1024):.2f} MB)")


def evaluate_pair(name: str, orig_flac: Path, v3_flac: Path) -> dict[str, Any]:
    y1, _ = sf.read(str(orig_flac), dtype="float64")
    y3, _ = sf.read(str(v3_flac), dtype="float64")
    eb_o = v2.measure_ebur128(orig_flac)
    eb_v = v2.measure_ebur128(v3_flac)
    bands = [(60, 200), (200, 1000), (1000, 4000), (4000, 12000), (12000, 18000)]
    diff_map = {}
    print(f"\n=== [{name}] 客观频谱与响度核验 (V3 - 原版) ===")
    for lo, hi in bands:
        d1 = v2.measure_band_db(y1, lo, hi)
        d3 = v2.measure_band_db(y3, lo, hi)
        diff_map[f"{lo}-{hi}Hz"] = {"orig_db": round(d1, 2), "v3_db": round(d3, 2), "diff_db": round(d3 - d1, 2)}
        print(f"  {lo:5d}-{hi:5d} Hz : orig={d1:+6.2f} dB | v3={d3:+6.2f} dB | Δ={d3 - d1:+5.2f} dB")
    win = int(0.5 * SR)
    c_wins = [v2.phase_corr(y3[s:s + win]) for s in range(0, len(y3) - win, win // 2)]
    c_orig = round(v2.phase_corr(y1), 4)
    c_v3 = round(v2.phase_corr(y3), 4)
    min_c = round(float(min(c_wins)), 4)
    p05_c = round(float(np.percentile(c_wins, 5)), 4)
    print(f"  Original: I={eb_o['integrated_lufs']} LUFS | TP={eb_o['true_peak_dbtp']} dBTP | LRA={eb_o['lra_lu']} LU | corr={c_orig}")
    print(f"  V3 Track: I={eb_v['integrated_lufs']} LUFS | TP={eb_v['true_peak_dbtp']} dBTP | LRA={eb_v['lra_lu']} LU | corr={c_v3} (min={min_c}, p05={p05_c})")
    return {
        "original": {**eb_o, "corr_overall": c_orig},
        "v3_tracked": {**eb_v, "corr_overall": c_v3, "corr_min_05s": min_c, "corr_p05_05s": p05_c},
        "frequency_balance_diff_db": diff_map,
    }


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    hrirs = v2.build_or_load_kemar_hrirs()
    track_data = json.loads(TRACK_JSON.read_text(encoding="utf-8"))
    frames = track_data["frames"]
    shot_data = json.loads(SHOT_JSON.read_text(encoding="utf-8"))
    just_hits = shot_data["lyrics"][[l["id"] for l in shot_data["lyrics"]].index("O-1")].get(
        "stutterHits", [110.204, 110.685, 111.125, 111.405]
    )

    configs = [
        ("climax", 108.0, 145.5, "v3_tracked_climax"),
        ("showcase", 89.2, 110.5, "v3_tracked_showcase"),
    ]

    full_report: dict[str, Any] = {
        "engine": "V3 Subject-Tracked MIT KEMAR normal_pinna.sofa (36x3=108 HRIR) + Adaptive Demud Crystal Vocals + Exact Zero-Phase EQ",
        "tracking_source": str(TRACK_JSON),
        "vocals_source": str(VOCALS_DEMUD),
        "segments": {},
    }

    for tag, t0, t1, stem in configs:
        print(f"\n[RENDER] {tag}: {t0:.2f}s -> {t1:.2f}s ({t1 - t0:.2f}s) ...")
        orig_seg, v3_seg, info = render_tracked_segment(t0, t1, hrirs, frames, just_hits, tag)
        orig_raw = OUT_DIR / f"_tmp_{stem}_orig.wav"
        v3_raw = OUT_DIR / f"_tmp_{stem}_v3.wav"
        orig_flac = OUT_DIR / f"_tmp_{stem}_orig.flac"
        v3_flac = OUT_DIR / f"{stem}.flac"
        v3_mp3 = OUT_DIR / f"{stem}.mp3"
        orig_mp3 = OUT_DIR / f"_tmp_{stem}_orig.mp3"
        out_mp4 = OUT_DIR / f"{stem}_1080p.mp4"

        sf.write(str(orig_raw), orig_seg, SR, subtype="PCM_24")
        sf.write(str(v3_raw), v3_seg, SR, subtype="PCM_24")
        v2.export_pair(orig_raw, orig_flac, orig_mp3, target_i=-14.0, target_tp=-1.2)
        v2.export_pair(v3_raw, v3_flac, v3_mp3, target_i=-14.0, target_tp=-1.2)
        metrics = evaluate_pair(tag, orig_flac, v3_flac)

        mux_1080p(t0, t1 - t0, v3_flac, out_mp4)
        for p in (orig_raw, v3_raw, orig_flac, orig_mp3):
            p.unlink(missing_ok=True)

        print(f"\n--- [{tag}] 关键时间点追踪实测 (R-L 声道差对比原版) ---")
        for pr in info["probes"]:
            sec = f" | S:{pr['secondary_label']}({pr['secondary_az_raw']:+.1f}°,{pr['secondary_el_raw']:+.1f}°)" if "secondary_label" in pr else ""
            print(
                f"  t={pr['t']:6.2f}s {pr['worldId']:<18} P:{pr['primary_label']}({pr['primary_az_raw']:+.1f}°,{pr['primary_el_raw']:+.1f}°){sec} "
                f"| sp={pr['spreadDeg']:2.0f} rm={pr['roomSize']:.2f} | R-L: orig={pr['orig_lr_diff_db']:+5.2f} -> v3={pr['rendered_lr_diff_db']:+5.2f} (HF={pr['rendered_hf_lr_diff_db']:+5.2f}) dB"
            )

        full_report["segments"][tag] = {
            "songStart": t0,
            "songEnd": t1,
            "duration": round(t1 - t0, 3),
            "files": {"flac": str(v3_flac), "mp3": str(v3_mp3), "mp4": str(out_mp4)},
            "metrics": metrics,
            "tracking_probes": info["probes"],
        }

    metrics_path = OUT_DIR / "v3_spatial_metrics.json"
    metrics_path.write_text(json.dumps(full_report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[OK] 写入完整指标报告: {metrics_path}")


if __name__ == "__main__":
    main()
