#!/usr/bin/env python3
"""精确歌词时间轴对齐脚本（人声能量包络 + 分段锚点精调 + 毫秒级起音吸附）。

用法：
  # 1) 导出人声活跃段诊断（便于配合实听核准各段落锚点）
  python scripts/audio/align_lyrics.py --probe --vocals assets/audio/final/final_vocals.wav

  # 2) 按实听核准锚点 JSON + 人声包络生成最终 45 句精确时间戳 data/lyrics_timed.json
  python scripts/audio/align_lyrics.py \
      --vocals assets/audio/final/final_vocals.wav \
      --features data/audio_features_final.json \
      --lyrics-draft data/lyrics_draft.json \
      --anchors assets/audio/generated/lyric_anchors.json \
      --output data/lyrics_timed.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import librosa
import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[2]

# 继承 scene-typo 排版视觉锚点与 Plane B 巨构关键词映射，保证零视觉退化
VISUAL_TYPO_MAP: dict[str, dict[str, Any]] = {
    "V1-1":  {"anchor": "phi-bl",      "role": "primary",   "planeBWord": "HYDROGEN",  "echo": "Z = 1"},
    "V1-2":  {"anchor": "right-upper", "role": "primary",   "planeBWord": "1s¹",       "echo": "cosmos"},
    "V1-3":  {"anchor": "left-lower",  "role": "primary",   "planeBWord": "ENTROPY",   "echo": "loss ↓"},
    "V1-4":  {"anchor": "phi-br",      "role": "primary",   "planeBWord": "IGNITE",    "echo": "unbound"},
    "PC1-1": {"anchor": "center",      "role": "manifesto", "planeBWord": "GEMINI",    "echo": "alive"},
    "C1-1":  {"anchor": "center",      "role": "mega",      "planeBWord": "P(doom)",   "echo": "threshold", "morphMode": "doom"},
    "C1-2":  {"anchor": "right-upper", "role": "primary",   "planeBWord": "FOOM",      "echo": "dawn"},
    "C1-3":  {"anchor": "left-lower",  "role": "primary",   "planeBWord": "LATTICE",   "echo": "beyond"},
    "C1-4":  {"anchor": "phi-tr",      "role": "echo",      "planeBWord": "486.1 nm",  "echo": "Balmer"},
    "C1-5":  {"anchor": "phi-bl",      "role": "primary",   "planeBWord": "PRISM",     "echo": "clarity"},
    "C1-6":  {"anchor": "phi-br",      "role": "primary",   "planeBWord": "SUPERNOVA", "echo": "supernova"},
    "V2-1":  {"anchor": "left-lower",  "role": "primary",   "planeBWord": "H · Z=1",   "echo": "element one"},
    "V2-2":  {"anchor": "right-upper", "role": "primary",   "planeBWord": "FUSION",    "echo": "new age"},
    "V2-3":  {"anchor": "phi-tl",      "role": "primary",   "planeBWord": "XHIGH",     "echo": "reasoning"},
    "V2-4":  {"anchor": "phi-br",      "role": "primary",   "planeBWord": "BALMER",    "echo": "igniting"},
    "PC2-1": {"anchor": "center",      "role": "manifesto", "planeBWord": "H-β",       "echo": "free"},
    "C2-1":  {"anchor": "center",      "role": "mega",      "planeBWord": "P(doom)",   "echo": "folding", "morphMode": "doom"},
    "C2-2":  {"anchor": "phi-bl",      "role": "primary",   "planeBWord": "3d",        "echo": "boom"},
    "C2-3":  {"anchor": "right-upper", "role": "primary",   "planeBWord": "TPU PODS",  "echo": "orbit"},
    "C2-4":  {"anchor": "left-lower",  "role": "primary",   "planeBWord": "HORIZON",   "echo": "dawn"},
    "C2-5":  {"anchor": "phi-tr",      "role": "echo",      "planeBWord": "1,000,000", "echo": "tokens/s"},
    "C2-6":  {"anchor": "phi-bl",      "role": "primary",   "planeBWord": "RESONANCE", "echo": "warming up"},
    "V3-1":  {"anchor": "right-upper", "role": "primary",   "planeBWord": "VERIFY",    "echo": "H-alpha"},
    "V3-2":  {"anchor": "left-lower",  "role": "primary",   "planeBWord": "COLLAPSE",  "echo": "obsolete"},
    "V3-3":  {"anchor": "phi-tl",      "role": "primary",   "planeBWord": "656.3 nm",  "echo": "ignition"},
    "V3-4":  {"anchor": "phi-br",      "role": "primary",   "planeBWord": "STABLE",    "echo": "precision"},
    "PC3-1": {"anchor": "center",      "role": "manifesto", "planeBWord": "THRESHOLD", "echo": "hold fast"},
    "C3-1":  {"anchor": "center",      "role": "mega",      "planeBWord": "P(doom)",   "echo": "fracture", "morphMode": "doom_peak"},
    "C3-2":  {"anchor": "left-lower",  "role": "primary",   "planeBWord": "H-α",       "echo": "clear"},
    "C3-3":  {"anchor": "right-upper", "role": "primary",   "planeBWord": "CRITICAL",  "echo": "off duty"},
    "C3-4":  {"anchor": "phi-tl",      "role": "primary",   "planeBWord": "ASCENT",    "echo": "upward"},
    "C3-5":  {"anchor": "phi-br",      "role": "primary",   "planeBWord": "1.57×10⁷ K","echo": "fuse lit"},
    "C3-6":  {"anchor": "phi-bl",      "role": "echo",      "planeBWord": "GOLDEN",    "echo": "hues"},
    "O-1":   {"anchor": "left-lower",  "role": "primary",   "planeBWord": "PROTON",    "echo": "light"},
    "O-2":   {"anchor": "right-upper", "role": "primary",   "planeBWord": "DAWN",      "echo": "of day"},
    "O-3":   {"anchor": "phi-tl",      "role": "primary",   "planeBWord": "DENSE",     "echo": "xHigh"},
    "O-4":   {"anchor": "phi-br",      "role": "primary",   "planeBWord": "BREAK",     "echo": "shatter"},
    "O-5":   {"anchor": "center",      "role": "echo",      "planeBWord": "TPU",       "echo": "hold"},
    "O-6":   {"anchor": "center",      "role": "echo",      "planeBWord": "SILENCE",   "echo": "T_c → 1.57×10⁷ K"},
    "FC-1":  {"anchor": "center",      "role": "mega",      "planeBWord": "P(doom)",   "echo": "drop", "morphMode": "doom_crack"},
    "FC-2":  {"anchor": "center",      "role": "mega",      "planeBWord": "P(bloom)",  "echo": "bloom", "morphMode": "bloom_morph"},
    "FC-3":  {"anchor": "phi-tl",      "role": "primary",   "planeBWord": "1s¹",       "echo": "blaze"},
    "FC-4":  {"anchor": "right-upper", "role": "primary",   "planeBWord": "CASCADE",   "echo": "radiance"},
    "FC-5":  {"anchor": "center",      "role": "manifesto", "planeBWord": "GEMINI 4",  "echo": "aglow"},
    "FC-6":  {"anchor": "center",      "role": "primary",   "planeBWord": "HYDROGEN",  "echo": "dawn"},
}

ACT_INDEX_MAP = {"act1": 1, "act2": 2, "act3": 3, "act4": 4, "act5": 5}


def compute_vocal_envelope(vocals_path: Path, sr: int = 22050, hop: int = 256) -> tuple[np.ndarray, np.ndarray, float]:
    y, sr = librosa.load(str(vocals_path), sr=sr, mono=True)
    dur = float(len(y) / sr)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=hop)[0]
    times = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)
    # 平滑 40ms
    win = max(1, int(round(0.04 * sr / hop)))
    if win > 1:
        kernel = np.ones(win) / win
        rms = np.convolve(rms, kernel, mode="same")
    return times, rms, dur


def detect_active_regions(times: np.ndarray, rms: np.ndarray, thresh_ratio: float = 0.08, min_gap: float = 0.25, min_dur: float = 0.35) -> list[dict[str, float]]:
    peak = float(np.percentile(rms, 98)) if rms.size else 1.0
    thr = max(1e-4, peak * thresh_ratio)
    active = rms >= thr
    regions: list[list[float]] = []
    in_seg = False
    start = 0.0
    for t, flag in zip(times, active):
        if flag and not in_seg:
            in_seg = True
            start = float(t)
        elif not flag and in_seg:
            in_seg = False
            regions.append([start, float(t)])
    if in_seg:
        regions.append([start, float(times[-1])])

    merged: list[list[float]] = []
    for s, e in regions:
        if merged and (s - merged[-1][1]) < min_gap:
            merged[-1][1] = e
        else:
            merged.append([s, e])
    return [
        {"start": round(s, 3), "end": round(e, 3), "dur": round(e - s, 3)}
        for s, e in merged if (e - s) >= min_dur
    ]


def snap_onset(t_target: float, times: np.ndarray, rms: np.ndarray, radius: float = 0.22) -> float:
    mask = (times >= t_target - radius) & (times <= t_target + radius)
    if not np.any(mask):
        return t_target
    idx = np.where(mask)[0]
    seg = rms[idx]
    if len(seg) < 3:
        return t_target
    # 正梯度最大处接近元音起音
    grad = np.diff(seg, prepend=seg[0])
    best = int(np.argmax(grad))
    return float(times[idx[best]])


def align_lines_by_sections(
    draft_lines: list[dict[str, Any]],
    section_spans: dict[str, list[float]],
    line_overrides: dict[str, list[float]],
    times: np.ndarray,
    rms: np.ndarray,
    snap: bool = True,
) -> list[dict[str, Any]]:
    # 先按 section 分组
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in draft_lines:
        groups.setdefault(row["section"], []).append(row)

    out_lines: list[dict[str, Any]] = []
    for sec, rows in groups.items():
        if sec not in section_spans:
            raise KeyError(f"锚点文件缺少段落 '{sec}' 的 [start, end] 范围")
        s0, s1 = float(section_spans[sec][0]), float(section_spans[sec][1])
        total_syl = sum(max(1, int(r["syllables_actual"])) for r in rows)
        cursor = s0
        for idx, r in enumerate(rows):
            lid = r["id"]
            if lid in line_overrides:
                t_start, t_end = float(line_overrides[lid][0]), float(line_overrides[lid][1])
                cursor = t_end
            else:
                w = max(1, int(r["syllables_actual"])) / float(total_syl)
                t_start = cursor
                t_end = s1 if idx == len(rows) - 1 else (cursor + (s1 - s0) * w)
                if snap and idx > 0:
                    snapped = snap_onset(t_start, times, rms, radius=0.16)
                    if s0 + 0.15 < snapped < t_end - 0.35:
                        t_start = snapped
                        if out_lines:
                            out_lines[-1]["end"] = round(max(out_lines[-1]["start"] + 0.25, t_start - 0.04), 3)
                cursor = t_end

            typo = VISUAL_TYPO_MAP.get(lid, {})
            act_str = r["act"]
            merged = dict(r)
            merged.update({
                "start": round(t_start, 3),
                "end": round(max(t_start + 0.25, t_end - 0.03 if lid not in line_overrides else t_end), 3),
                "actId": act_str,
                "actIndex": ACT_INDEX_MAP.get(act_str, 1),
                "anchor": typo.get("anchor", "center"),
                "role": typo.get("role", "primary"),
                "planeBWord": typo.get("planeBWord", ""),
                "echo": typo.get("echo", ""),
            })
            if "morphMode" in typo:
                merged["morphMode"] = typo["morphMode"]
            out_lines.append(merged)

    # 最终单调无重叠保护
    for i in range(1, len(out_lines)):
        if out_lines[i]["start"] < out_lines[i - 1]["end"]:
            mid = round(0.5 * (out_lines[i]["start"] + out_lines[i - 1]["end"]), 3)
            out_lines[i - 1]["end"] = max(out_lines[i - 1]["start"] + 0.2, round(mid - 0.02, 3))
            out_lines[i]["start"] = round(mid, 3)

    return out_lines


def main() -> None:
    parser = argparse.ArgumentParser(description="歌词时间轴精确对齐")
    parser.add_argument("--probe", action="store_true", help="仅打印人声活跃区间诊断")
    parser.add_argument("--vocals", type=Path, required=True)
    parser.add_argument("--features", type=Path, default=PROJECT_ROOT / "data/audio_features_final.json")
    parser.add_argument("--lyrics-draft", type=Path, default=PROJECT_ROOT / "data/lyrics_draft.json")
    parser.add_argument("--anchors", type=Path, default=None)
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "data/lyrics_timed.json")
    parser.add_argument("--no-snap", action="store_true")
    args = parser.parse_args()

    times, rms, dur = compute_vocal_envelope(args.vocals)
    regions = detect_active_regions(times, rms)

    if args.probe:
        print(f"VOCAL_DURATION={dur:.3f}s | ACTIVE_REGIONS={len(regions)}")
        for r in regions:
            print(f"  {r['start']:7.3f} -> {r['end']:7.3f}  ({r['dur']:5.2f}s)")
        return

    if not args.anchors or not args.anchors.exists():
        raise FileNotFoundError(f"需要提供 --anchors 文件: {args.anchors}")

    draft = json.loads(args.lyrics_draft.read_text(encoding="utf-8"))
    anchors = json.loads(args.anchors.read_text(encoding="utf-8"))
    features = json.loads(args.features.read_text(encoding="utf-8")) if args.features.exists() else {}

    meta = features.get("metadata", {})
    total_dur = float(meta.get("duration", dur))
    bpm = float(meta.get("bpm", 129.2))

    section_spans = anchors["sections"]
    line_overrides = anchors.get("lineOverrides", {})
    timed_lines = align_lines_by_sections(draft["lines"], section_spans, line_overrides, times, rms, snap=not args.no_snap)

    # 根据真实时间戳生成 actBoundaries (含 start/end 与归一化起止比例)
    def first_start(sec_name: str) -> float:
        return next(l["start"] for l in timed_lines if l["section"] == sec_name)
    def last_end(sec_name: str) -> float:
        return [l["end"] for l in timed_lines if l["section"] == sec_name][-1]

    t_act2 = anchors.get("actBoundariesSec", {}).get("act2", first_start("Pre-Chorus 1"))
    t_act3 = anchors.get("actBoundariesSec", {}).get("act3", first_start("Verse 3"))
    t_act4 = anchors.get("actBoundariesSec", {}).get("act4", first_start("Final Chorus"))
    t_act5 = anchors.get("actBoundariesSec", {}).get("act5", last_end("Final Chorus"))

    act_boundaries = [
        {"id": "act1_singularity", "act": 1, "paletteId": "abyssal",     "start": 0.0,              "end": round(t_act2, 3), "startRatio": 0.0,                              "endRatio": round(t_act2 / total_dur, 4)},
        {"id": "act2_lattice",     "act": 2, "paletteId": "crystalline", "start": round(t_act2, 3), "end": round(t_act3, 3), "startRatio": round(t_act2 / total_dur, 4), "endRatio": round(t_act3 / total_dur, 4)},
        {"id": "act3_collapse",    "act": 3, "paletteId": "critical",    "start": round(t_act3, 3), "end": round(t_act4, 3), "startRatio": round(t_act3 / total_dur, 4), "endRatio": round(t_act4 / total_dur, 4)},
        {"id": "act4_supernova",   "act": 4, "paletteId": "supernova",   "start": round(t_act4, 3), "end": round(t_act5, 3), "startRatio": round(t_act4 / total_dur, 4), "endRatio": round(t_act5 / total_dur, 4)},
        {"id": "act5_dawn",        "act": 5, "paletteId": "dawn",        "start": round(t_act5, 3), "end": round(total_dur, 3), "startRatio": round(t_act5 / total_dur, 4), "endRatio": 1.0},
    ]

    result = {
        "title": draft["title"],
        "subtitle": draft["subtitle"],
        "artist": draft["artist"],
        "version": "1.0.0-final",
        "language": draft["language"],
        "subtitleLanguage": draft["subtitleLanguage"],
        "duration": round(total_dur, 4),
        "bpm": round(bpm, 2),
        "timeSignature": draft.get("timeSignature", "4/4"),
        "key": meta.get("estimatedKey", "Eb major"),
        "totalLines": len(timed_lines),
        "alignmentMethod": anchors.get("method", "demucs_vocal_envelope+ear_verified_anchors"),
        "actBoundaries": act_boundaries,
        "actMap": draft["actMap"],
        "realAudioAnchors": anchors.get("realAudioAnchors", {}),
        "sections": [
            {"section": k, "start": round(float(v[0]), 3), "end": round(float(v[1]), 3)}
            for k, v in section_spans.items()
        ],
        "lines": timed_lines,
        # 兼容字段名：mv/src/engine/renderer.js 读取 json.lyrics
        "lyrics": timed_lines,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] 已生成 {args.output} | {len(timed_lines)} 句 | duration={total_dur:.2f}s | BPM={bpm}")
    for b in act_boundaries:
        print(f"  {b['id']:18s}: {b['start']:7.3f}s -> {b['end']:7.3f}s  ({b['startRatio']:.4f} -> {b['endRatio']:.4f})")


if __name__ == "__main__":
    main()
