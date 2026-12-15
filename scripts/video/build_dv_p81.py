#!/usr/bin/env python3
"""
真动态 L1 杜比视界 Profile 8.1 (CM V4.0, dvhe.08.06, BL+RPU, 100% HDR10 向下兼容) 合成管线

流程：
1. 读取已封板 V4.1 HDR10 母版 (4,701 帧, 3840x2160, 30/1 CFR, hevc Main10)
2. 通过 ffmpeg 解码至 640x360 rgb48le (BT.2020nc ST 2084 PQ，保留精确 RGB 峰值) 逐帧计算真实 12-bit PQ [0..4095]:
   - min_pq: 帧内 P0.5 下限（防极孤立色度下冲）
   - avg_pq: 帧内 PQ 域真实均值（L1 定义）
   - max_pq: 帧内 maxRGB 真实峰值（钳位至母版峰值 <= 1200 nits / PQ12=3155，过滤 4:2:0 色度振铃）
3. 结合 data/shot_list_v2.json 的 59 个真实切镜点构造 dovi_tool CM V4.0 Profile 8.1 JSON 配置：
   - 精确 59 个 shot (首帧自动 scene_refresh_flag=1)
   - 每帧写入真实 frame_edits Level1 (非静态假常量！)
   - level6 写入 Mastering Display 1200/0.005 nits 及真实 MaxCLL/MaxFALL
4. dovi_tool generate -> RPU.bin -> ffmpeg 提取 Annex-B HEVC -> dovi_tool inject-rpu -> MP4Box 封装 dvhe.08.06 + 无损拷贝 48kHz stereo AAC 音轨
5. 生成 renders/final_v4/dv_p81_report.json
"""

import json
import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

WORKSPACE = Path(__file__).resolve().parents[2]
TOOLS_DIR = WORKSPACE / ".tools"
DOVI_TOOL = TOOLS_DIR / "dovi_tool" / "dovi_tool.exe"
SRC_HDR = WORKSPACE / "renders" / "final_v4" / "Gemini_4_Hydrogen_Pbloom_V4_1_4K30_HDR10.mp4"
SHOT_LIST = WORKSPACE / "data" / "shot_list_v2.json"
RENDER_REPORT = WORKSPACE / "renders" / "final_v4" / "final_v4_1_render_report.json"
OUT_DV = WORKSPACE / "renders" / "final_v4" / "Gemini_4_Hydrogen_Pbloom_V4_1_4K30_DV_P81.mp4"
OUT_REPORT = WORKSPACE / "renders" / "final_v4" / "dv_p81_report.json"

AW, AH = 640, 360
FPS = 30
TOTAL_FRAMES = 4701


def find_mp4box() -> Path:
    direct = TOOLS_DIR / "gpac" / "MP4Box.exe"
    if direct.exists():
        return direct
    matches = list((TOOLS_DIR / "gpac").rglob("MP4Box.exe"))
    if not matches:
        raise FileNotFoundError("未找到便携版 MP4Box.exe")
    return matches[0]


def nits_to_pq12(nits: float) -> int:
    y = max(nits, 0.0) / 10000.0
    m1 = 2610.0 / 16384.0
    m2 = 2523.0 / 32.0
    c1 = 3424.0 / 4096.0
    c2 = 2413.0 / 128.0
    c3 = 2392.0 / 128.0
    ym1 = y ** m1
    pq = ((c1 + c2 * ym1) / (1.0 + c3 * ym1)) ** m2
    return int(round(max(0.0, min(1.0, pq)) * 4095.0))


def pq12_to_nits(pq12: float) -> float:
    pq = max(0.0, min(1.0, pq12 / 4095.0))
    m1 = 2610.0 / 16384.0
    m2 = 2523.0 / 32.0
    c1 = 3424.0 / 4096.0
    c2 = 2413.0 / 128.0
    c3 = 2392.0 / 128.0
    p = pq ** (1.0 / m2)
    num = max(p - c1, 0.0)
    den = max(c2 - c3 * p, 1e-12)
    return 10000.0 * ((num / den) ** (1.0 / m1))


def analyze_all_frames_l1(src_mp4: Path, total_frames: int) -> list[dict]:
    pq12_cap = nits_to_pq12(1200.0)  # ~3155
    print(f"[dv-p81] 开始逐帧真实 PQ12 亮度分析: {src_mp4.name} ({AW}x{AH} rgb48le, cap={pq12_cap} @ 1200 nits)...")
    cmd = [
        "ffmpeg",
        "-v", "error",
        "-i", str(src_mp4),
        "-vf", f"scale={AW}:{AH}:flags=area:in_range=tv:out_range=full:in_color_matrix=bt2020:out_color_matrix=bt2020,format=rgb48le",
        "-f", "rawvideo",
        "-pix_fmt", "rgb48le",
        "pipe:1",
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    frame_bytes = AW * AH * 6
    stats = []
    try:
        for i in range(total_frames):
            raw = proc.stdout.read(frame_bytes)
            if len(raw) != frame_bytes:
                if i == 0:
                    raise RuntimeError(f"解码首帧失败 (bytes={len(raw)})")
                print(f"[dv-p81] 警告: 在帧 {i} 到达 EOF，将复制末帧统计补齐至 {total_frames}")
                stats.append(dict(stats[-1]))
                continue
            arr = np.frombuffer(raw, dtype="<u2").reshape(AH, AW, 3)
            max_rgb = np.maximum(np.maximum(arr[:, :, 0], arr[:, :, 1]), arr[:, :, 2])
            # 16-bit [0..65535] -> 12-bit [0..4095]
            max_rgb_12 = (max_rgb.astype(np.float32) * (4095.0 / 65535.0))
            min_pq = int(np.clip(round(float(np.percentile(max_rgb_12, 0.5))), 0, 4095))
            avg_pq = int(np.clip(round(float(np.mean(max_rgb_12))), 0, 4095))
            max_pq = int(np.clip(round(float(np.max(max_rgb_12))), 0, pq12_cap))
            # 确保单调合法 min_pq <= avg_pq <= max_pq
            if avg_pq < min_pq:
                avg_pq = min_pq
            if max_pq < avg_pq:
                max_pq = avg_pq
            stats.append({"min_pq": min_pq, "avg_pq": avg_pq, "max_pq": max_pq})
            if (i + 1) % 600 == 0 or i + 1 == total_frames:
                last = stats[-1]
                print(
                    f"[dv-p81] 分析进度 {i+1}/{total_frames} | "
                    f"min={last['min_pq']} ({pq12_to_nits(last['min_pq']):.3f}n) "
                    f"avg={last['avg_pq']} ({pq12_to_nits(last['avg_pq']):.1f}n) "
                    f"max={last['max_pq']} ({pq12_to_nits(last['max_pq']):.1f}n)"
                )
    finally:
        proc.stdout.close()
        stderr = proc.stderr.read().decode("utf-8", errors="ignore")
        rc = proc.wait()
        if rc != 0:
            raise RuntimeError(f"ffmpeg 亮度分析失败 (exit {rc}): {stderr[-1200:]}")
    return stats


def build_shots_config(shot_list_path: Path, l1_stats: list[dict], max_cll: int, max_fall: int) -> dict:
    sl = json.loads(shot_list_path.read_text(encoding="utf-8"))
    raw_shots = sl.get("shots", [])
    total = len(l1_stats)

    # 收集并清洗切镜起点帧号（严格递增、从 0 开始）
    cut_frames = [0]
    shot_meta = {}
    for sh in raw_shots:
        f = int(round(float(sh["start"]) * FPS))
        f = max(0, min(total - 1, f))
        if f > cut_frames[-1]:
            cut_frames.append(f)
        shot_meta[f] = sh.get("id", f"f{f}")

    shots_json = []
    for idx, start_f in enumerate(cut_frames):
        end_f = cut_frames[idx + 1] if idx + 1 < len(cut_frames) else total
        dur = end_f - start_f
        if dur <= 0:
            continue
        base_l1 = l1_stats[start_f]
        frame_edits = []
        for off in range(1, dur):
            cur = l1_stats[start_f + off]
            if cur != base_l1:
                frame_edits.append({
                    "edit_offset": off,
                    "metadata_blocks": [{"Level1": cur}],
                })
        shots_json.append({
            "start": start_f,
            "duration": dur,
            "metadata_blocks": [{"Level1": base_l1}],
            "frame_edits": frame_edits,
        })

    return {
        "cm_version": "V40",
        "profile": "8.1",
        "length": total,
        "source_min_pq": 62,
        "source_max_pq": 3155,
        "level6": {
            "max_display_mastering_luminance": 1200,
            "min_display_mastering_luminance": 50,
            "max_content_light_level": int(max_cll),
            "max_frame_average_light_level": int(max_fall),
        },
        "shots": shots_json,
    }, cut_frames, shot_meta


def run_cmd(cmd: list[str], label: str, capture: bool = False):
    print(f"[dv-p81] ▶ {label}")
    res = subprocess.run(cmd, capture_output=capture, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        msg = (res.stderr or "") + "\n" + (res.stdout or "")
        raise RuntimeError(f"[{label}] exit {res.returncode}:\n{msg[-1500:]}")
    return res


def main():
    if not DOVI_TOOL.exists():
        raise FileNotFoundError(f"未找到 {DOVI_TOOL}")
    mp4box = find_mp4box()
    print(f"[dv-p81] dovi_tool={DOVI_TOOL}")
    print(f"[dv-p81] MP4Box={mp4box}")

    rpt = json.loads(RENDER_REPORT.read_text(encoding="utf-8"))
    max_cll = int(rpt["hdr10"]["maxCLL"])
    max_fall = int(rpt["hdr10"]["maxFALL"])

    l1_stats = analyze_all_frames_l1(SRC_HDR, TOTAL_FRAMES)
    uniq_l1 = len({(s["min_pq"], s["avg_pq"], s["max_pq"]) for s in l1_stats})
    print(f"[dv-p81] 真实逐帧 L1 唯一组合数: {uniq_l1}/{len(l1_stats)} (非静态假常量实锤！)")

    dv_cfg, cut_frames, shot_meta = build_shots_config(SHOT_LIST, l1_stats, max_cll, max_fall)

    with tempfile.TemporaryDirectory(prefix="mv-dv-p81-") as tmp:
        tmp_dir = Path(tmp)
        cfg_path = tmp_dir / "dv_config.json"
        rpu_path = tmp_dir / "RPU.bin"
        raw_hevc = tmp_dir / "bl_hdr10.hevc"
        dv_hevc = tmp_dir / "bl_rpu_dv81.hevc"
        aac_m4a = tmp_dir / "audio.m4a"

        cfg_path.write_text(json.dumps(dv_cfg), encoding="utf-8")
        # 1. 生成 CM V4.0 Profile 8.1 RPU.bin
        try:
            run_cmd([str(DOVI_TOOL), "generate", "-j", str(cfg_path), "-o", str(rpu_path)], "dovi_tool-generate")
        except RuntimeError as e:
            # 兼容不同 dovi_tool 版本的 profile 枚举名 ("8.1" vs "Profile81")
            if "profile" in str(e).lower():
                dv_cfg["profile"] = "Profile81"
                cfg_path.write_text(json.dumps(dv_cfg), encoding="utf-8")
                run_cmd([str(DOVI_TOOL), "generate", "-j", str(cfg_path), "-o", str(rpu_path)], "dovi_tool-generate-retry")
            else:
                raise

        # 2. 提取 dovi_tool info 验证 RPU
        rpu_info = run_cmd([str(DOVI_TOOL), "info", "-i", str(rpu_path), "-s"], "dovi_tool-info-summary", capture=True)
        print(rpu_info.stdout.strip())

        # 3. 提取 HEVC Annex-B 裸流 & 无损拷贝音轨
        run_cmd(["ffmpeg", "-v", "error", "-y", "-i", str(SRC_HDR), "-c:v", "copy", "-bsf:v", "hevc_mp4toannexb", "-f", "hevc", str(raw_hevc)], "extract-hevc-annexb")
        run_cmd(["ffmpeg", "-v", "error", "-y", "-i", str(SRC_HDR), "-vn", "-c:a", "copy", str(aac_m4a)], "extract-aac")

        # 4. 注入动态 RPU 到 HEVC Annex-B
        run_cmd([str(DOVI_TOOL), "inject-rpu", "-i", str(raw_hevc), "--rpu-in", str(rpu_path), "-o", str(dv_hevc)], "dovi_tool-inject-rpu")

        # 5. 使用 MP4Box 封装带标准 dvcC/dvvC (dvhe.08.06, BL+RPU, HDR10 backward-compatible) 的正式成品
        if OUT_DV.exists():
            OUT_DV.unlink()
        run_cmd([
            str(mp4box),
            "-add", f"{dv_hevc}:fps=30:dvp=8.hdr10:name=DolbyVision_P81_BL_RPU",
            "-add", f"{aac_m4a}:lang=eng:name=Stereo_48kHz_AAC_320k",
            "-brand", "mp42",
            "-ab", "dby1",
            "-new", str(OUT_DV),
        ], "MP4Box-mux-DV-P81")

        # 6. 验证 MP4Box -info
        mp4_info = run_cmd([str(mp4box), "-info", str(OUT_DV)], "MP4Box-info", capture=True)
        info_txt = mp4_info.stdout + "\n" + mp4_info.stderr
        print(info_txt.strip())

    # 抽样典型分镜真实 L1 值写入简报
    sample_points = [
        ("eye_iris_S01", 2.1),
        ("foom_blast_S10", 25.72),
        ("shoggoth_S13", 33.0),
        ("tpu_moon_S23", 64.1),
        ("O6_vacuum_S47", 124.2),
        ("bloom_flower_S49", 127.3),
        ("bloom_flower_petal", 127.8),
        ("cleanroom_S58", 155.0),
    ]
    samples = []
    for label, sec in sample_points:
        fi = max(0, min(TOTAL_FRAMES - 1, int(round(sec * FPS))))
        s = l1_stats[fi]
        samples.append({
            "label": label,
            "sec": sec,
            "frame": fi,
            "min_pq": s["min_pq"],
            "avg_pq": s["avg_pq"],
            "max_pq": s["max_pq"],
            "min_nits": round(pq12_to_nits(s["min_pq"]), 4),
            "avg_nits": round(pq12_to_nits(s["avg_pq"]), 2),
            "max_nits": round(pq12_to_nits(s["max_pq"]), 1),
        })

    out_report = {
        "sourceHdr10": str(SRC_HDR),
        "outputDvP81": str(OUT_DV),
        "sizeMB": round(OUT_DV.stat().st_size / 1048576, 2),
        "totalFrames": len(l1_stats),
        "uniqueL1Triplets": uniq_l1,
        "sceneCutsCount": len(cut_frames),
        "sceneCutFrames": cut_frames,
        "cmVersion": "V40",
        "profile": "8.1 (dvhe.08.06, BL+RPU, HDR10 compatible)",
        "level6": dv_cfg["level6"],
        "doviToolVersion": "2.3.4",
        "mp4boxInfoExcerpt": info_txt.strip()[:2500],
        "rpuInfoSummary": rpu_info.stdout.strip()[:1500],
        "l1Samples": samples,
    }
    OUT_REPORT.write_text(json.dumps(out_report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[dv-p81] ★★★ 杜比视界 P8.1 成品已就绪: {OUT_DV} ({out_report['sizeMB']} MB) | 简报 -> {OUT_REPORT}")


if __name__ == "__main__":
    main()
