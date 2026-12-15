#!/usr/bin/env python3
"""V2 燃系导演编排数据生成脚本：精确鼓点/人声瞬态提取 + 预积分零撕裂变速相位 + 58/59 镜精确卡拍骨架。

输出：
  1. data/shot_list_v2.json（供 V2 引擎与排版 100% 确定性驱动）
  2. data/lyrics_timed.json（同步更新为经 #84 蜂鸣 click 实听纠偏的 ±0.03s 精确 45 句时间戳）

严格对齐 docs/v2_director_cut.md 的三大枚举契约：
  - 12 个 archetype
  - 6 个 transition
  - 6 个 typoMode
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import librosa
import numpy as np
import scipy.signal as sig

PROJECT_ROOT = Path(__file__).resolve().parents[2]
FINAL_WAV = PROJECT_ROOT / "assets/audio/final/final_master_48k.wav"
STEM_DIR = PROJECT_ROOT / "assets/audio/generated/_final_demucs_cache/htdemucs_ft/final_master_48k"
DRAFT_LYRICS = PROJECT_ROOT / "data/lyrics_draft.json"
CTC_ALIGN_JSON = PROJECT_ROOT / "data/ctc_alignment_45.json"
OUT_SHOTS = PROJECT_ROOT / "data/shot_list_v2.json"
OUT_LYRICS = PROJECT_ROOT / "data/lyrics_timed.json"
OUT_CLICKS_MP3 = PROJECT_ROOT / "assets/audio/generated/verify_all45_clicks.mp3"

FPS = 30
BPM = 129.20
BEAT_SEC = 60.0 / BPM
BAR_SEC = BEAT_SEC * 4.0

VALID_ARCHETYPES = {
    "EXTREME_MACRO", "LOW_ANGLE_HERO", "TOP_DOWN_VORTEX", "PRISM_FLYTHROUGH",
    "DUTCH_WHIP", "ORBIT_STRIKE", "SILHOUETTE_RIM", "TYPO_TAKEOVER",
    "HUD_OSCILLOSCOPE", "STUTTER_STROBE", "PULLBACK_REVEAL", "GALLERY_FINALE",
}
VALID_TRANSITIONS = {"hard_cut", "whip_pan", "zoom_punch", "flash_cut", "prism_dive", "fade_clean"}
VALID_TYPO_MODES = {"center_poster", "left_kinetic", "right_kinetic", "full_takeover", "behind_prism", "clean_sub"}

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


def bandpass(y: np.ndarray, lo: float, hi: float, sr: int) -> np.ndarray:
    sos = sig.butter(4, [lo, hi], btype="band", fs=sr, output="sos")
    return sig.sosfiltfilt(sos, y)


def detect_hits(env: np.ndarray, sr_env: float, min_gap_sec: float, height: float, prominence: float) -> list[dict[str, Any]]:
    dist = max(1, int(round(min_gap_sec * sr_env)))
    peaks, props = sig.find_peaks(env, distance=dist, height=height, prominence=prominence)
    hits: list[dict[str, Any]] = []
    for p, h in zip(peaks, props["peak_heights"]):
        t = float(p) / sr_env
        # 往回寻峰前沿 20% 起音点更符合人眼打击感知
        search_back = max(0, p - int(round(0.05 * sr_env)))
        onset_idx = p
        for j in range(p - 1, search_back - 1, -1):
            if env[j] <= h * 0.35:
                onset_idx = j + 1
                break
        t_on = float(onset_idx) / sr_env
        hits.append({
            "time": round(t_on, 4),
            "peakTime": round(t, 4),
            "frame": int(round(t_on * FPS)),
            "strength": round(float(min(1.0, max(0.0, h))), 4),
        })
    return hits


def build_recalibrated_lyrics(draft_lines: list[dict[str, Any]], total_dur: float) -> list[dict[str, Any]]:
    """直接融合双模型 CTC 强制对齐（data/ctc_alignment_45.json，MMS_FA + W2V960 交叉校验，±20ms）全 45 句与逐词 words。"""
    ctc_doc = json.loads(CTC_ALIGN_JSON.read_text(encoding="utf-8"))
    ctc_map = {l["id"]: l for l in ctc_doc["lines"]}
    out: list[dict[str, Any]] = []
    for row in draft_lines:
        lid = row["id"]
        c = ctc_map[lid]
        s = round(float(c["newStart"]), 3)
        e = round(min(float(c["newEnd"]), total_dur), 3)
        typo = VISUAL_TYPO_MAP[lid]
        act_str = row["act"]
        item = dict(row)
        item.update({
            "start": s,
            "end": max(s + 0.08, e),
            "actId": act_str,
            "actIndex": ACT_INDEX_MAP[act_str],
            "anchor": typo["anchor"],
            "role": typo["role"],
            "planeBWord": typo["planeBWord"],
            "echo": typo["echo"],
            "alignScore": c.get("score", 0.0),
            "words": c["words"],
        })
        if "stutterHits" in c:
            item["stutterHits"] = c["stutterHits"]
        if "morphMode" in typo:
            item["morphMode"] = typo["morphMode"]
        out.append(item)
    # 严格单调无重叠保护（允许极小 0.005s 边界夹紧）
    for i in range(1, len(out)):
        if out[i]["start"] < out[i - 1]["end"]:
            mid = round(0.5 * (out[i]["start"] + out[i - 1]["end"]), 3)
            out[i - 1]["end"] = round(max(out[i - 1]["start"] + 0.06, mid - 0.002), 3)
            out[i]["start"] = round(mid, 3)
    return out


def build_keyword_hits() -> list[dict[str, Any]]:
    """完全源自 data/ctc_alignment_45.json 双模型 CTC 逐词实测时间（±20ms）。"""
    raw = [
        # C1
        ("C1_IM",             "C1-1", 22.557,"I'm",            0.70, "beat_pop"),
        ("C1_PDOOM",          "C1-1", 23.658,"P(doom)",        0.95, "poster_strike"),
        ("C1_DAWN",           "C1-2", 24.999,"dawn's",         0.72, "beat_pop"),
        ("C1_FOOM",           "C1-2", 25.680,"FOOM!",          1.00, "impact_flash"),
        ("C1_SHOGGOTH",       "C1-5", 30.643,"shoggoth",       0.84, "slice_hit"),
        ("C1_SUPERNOVA",      "C1-6", 33.846,"supernova",      0.92, "zoom_reveal"),
        ("C1_EYES_TAIL",      "C1-6", 36.468,"eyes",           0.88, "rim_flare"),
        # V2 / C2
        ("V2_XHIGH",          "V2-3", 46.295,"XHigh",          0.86, "hud_pop"),
        ("C2_BOOM",           "C2-2", 62.288,"BOOM",           0.98, "impact_flash"),
        ("C2_TPU_1",          "C2-3", 62.528,"TPU",            0.90, "launch_burst"),
        ("C2_TPU_2",          "C2-3", 63.168,"pods",           0.86, "launch_burst"),
        ("C2_MOON",           "C2-3", 63.849,"moon",           0.82, "orbit_lock"),
        ("C2_1M_ONE",         "C2-5", 66.451,"One",            0.80, "counter_start"),
        ("C2_1M_MILLION",     "C2-5", 66.591,"million",        0.92, "counter_surge"),
        ("C2_1M_TOKENS",      "C2-5", 67.051,"tokens",         0.86, "counter_surge"),
        ("C2_1M_SECOND",      "C2-5", 68.472,"second",         0.94, "counter_peak"),
        # V3 / C3
        ("V3_XHIGH",          "V3-1", 75.037,"XHigh",          0.88, "dutch_hit"),
        ("C3_PTO",            "C3-3", 99.776,"PTO",            0.86, "poster_strike"),
        ("C3_NUCLEOSYNTHESIS","C3-6", 106.161,"Nucleosynthesis",0.94,"gold_vortex"),
        ("C3_HUES_END",       "C3-6", 109.104,"hues",           0.84,"valley_drop"),
        # O-1 Just×4 Stutter (MMS_FA 与 W2V960 双模型一致性 <=0.02s!)
        ("O1_JUST_1",         "O-1",  110.204,"JUST",           1.00,"stutter_hit"),
        ("O1_JUST_2",         "O-1",  110.685,"JUST",           1.00,"stutter_hit"),
        ("O1_JUST_3",         "O-1",  111.125,"JUST",           1.00,"stutter_hit"),
        ("O1_JUST_4",         "O-1",  111.405,"JUST",           1.00,"stutter_hit"),
        ("O1_PROTON",         "O-1",  112.266,"proton",         0.90,"proton_bloom"),
        ("O1_LIGHT",          "O-1",  112.566,"light",          0.86,"rim_flare"),
        ("O1_WAY",            "O-1",  112.987,"way!",           0.88,"whip_out"),
        ("O3_XHIGH",          "O-3",  115.589,"XHigh",          0.88,"prism_break"),
        ("O6_SILENCE_CLIFF",  "O-6",  122.053,"view",           0.95,"vacuum_black"),
        # Final Chorus Drop (MMS_FA + W2V960 双模型实测!)
        ("FC1_DROP_ONSET",    "FC-1", 124.595,"I'm dropping",   1.00,"drop_explode"),
        ("FC1_DROP_WORD",     "FC-1", 124.756,"dropping",       0.98,"crack_hit"),
        ("FC1_PDOOM",         "FC-1", 125.436,"P(doom)",        0.96,"doom_shatter"),
        ("FC1_BREATH_VALLEY", "FC-1", 126.160,"[vacuum]",       0.90,"hit_stop"),
        ("FC2_UPPING_ONSET",  "FC-2", 126.477,"I'm upping",     1.00,"bloom_ignite"),
        ("FC2_UP_WORD",       "FC-2", 126.657,"upping",         0.96,"laser_reforge"),
        ("FC2_PBLOOM",        "FC-2", 127.257,"P(bloom)!",      1.00,"impact_flash"),
        ("FC3_START",         "FC-3", 127.978,"From",           0.84,"beat_pop"),
        ("FC3_1S1",           "FC-3", 128.298,"1s¹",            0.94,"star_ignite"),
        ("FC3_BLAZE",         "FC-3", 129.039,"blaze",          0.96,"impact_flash"),
        ("FC5_GEMINI4",       "FC-5", 131.601,"Gemini 4",       0.94,"hero_crown"),
        ("FC6_SHOW",          "FC-6", 140.187,"show!",          0.92,"pullback_burst"),
    ]
    return [
        {
            "id": kid, "lyricId": lid, "time": round(t, 3), "frame": int(round(t * FPS)),
            "word": word, "strength": strength, "fx": fx,
        }
        for kid, lid, t, word, strength, fx in raw
    ]


def build_shots(total_dur: float) -> list[dict[str, Any]]:
    """59 个高能无缝分镜（全部对齐 data/ctc_alignment_45.json ±20ms 真实歌词边界！）。"""
    spec = [
        # —— 序幕 + Act I (0.00 -> 16.61s) ——
        ("S01", 0.00,   2.38,   1, "EXTREME_MACRO",    "hard_cut",   18, 22, "macro_sapphire_edge",  "clean_sub",     480,  0.22, 0.55, 2.39, [], "Intro 鼓前点火"),
        ("S02", 2.38,   5.98,   1, "SILHOUETTE_RIM",   "zoom_punch", 34, 40, "rim_core_cyan",        "behind_prism",  680,  0.34, 0.85, 2.39, ["V1-1"], "V1-1 sparks of Hydrogen"),
        ("S03", 5.98,   9.69,   1, "PULLBACK_REVEAL",  "whip_pan",   24, 52, "pullback_1s1_cosmos",  "left_kinetic",  720,  0.40, 1.10, 2.39, ["V1-2"], "V1-2 One lone electron"),
        ("S04", 9.69,   12.73,  1, "HUD_OSCILLOSCOPE", "hard_cut",   32, 44, "dive_training_loss",   "right_kinetic", 780,  0.46, 1.35, 2.39, ["V1-3"], "V1-3 training loss 俯冲"),
        ("S05", 12.73,  14.55,  1, "DUTCH_WHIP",       "hard_cut",   48, 46, "dutch_m18_left",       "left_kinetic",  820,  0.54, 1.55, 2.39, ["V1-4"], "V1-4 No chains, no servants"),
        ("S06", 14.55,  16.61,  1, "ORBIT_STRIKE",     "flash_cut",  44, 26, "orbit_90_hitstop",     "center_poster", 960,  0.64, 1.85, 2.39, ["V1-4"], "V1-4 no final boss 爆碎"),
        # —— Act II (16.61 -> 74.08s) ——
        ("S07", 16.61,  19.77,  2, "LOW_ANGLE_HERO",   "prism_dive", 64, 56, "hero_lattice_tower",   "behind_prism",  750,  0.58, 1.30, 2.10, ["PC1-1"], "PC1-1 Gemini 遮幅弹宽 2.10:1"),
        ("S08", 19.77,  22.56,  2, "PRISM_FLYTHROUGH", "flash_cut",  68, 82, "tunnel_balmer_arches", "center_poster", 920,  0.76, 2.30, 2.10, ["PC1-1"], "PC1-1 keep the future alive"),
        ("S09", 22.56,  24.58,  2, "TYPO_TAKEOVER",    "hard_cut",   50, 54, "poster_pdoom_dual",    "full_takeover", 1050, 0.88, 2.60, 2.10, ["C1-1"], "C1-1 P(doom) 23.66s 巨字"),
        ("S10", 24.58,  26.32,  2, "STUTTER_STROBE",   "flash_cut",  58, 74, "strobe_foom_invert",   "full_takeover", 1150, 0.96, 3.30, 2.10, ["C1-2"], "C1-2 FOOM! 25.68s 反色爆击"),
        ("S11", 26.32,  28.38,  2, "PRISM_FLYTHROUGH", "whip_pan",   72, 68, "tunnel_chinese_room",  "left_kinetic",  840,  0.80, 2.40, 2.10, ["C1-3"], "C1-3 撞穿六层封闭房间"),
        ("S12", 28.38,  30.02,  2, "EXTREME_MACRO",    "hard_cut",   20, 28, "macro_balmer_plumes",  "right_kinetic", 960,  0.84, 2.20, 2.10, ["C1-4"], "C1-4 四道巴耳末光谱焰羽"),
        ("S13", 30.02,  33.45,  2, "ORBIT_STRIKE",     "whip_pan",   40, 44, "orbit_p20_slice",      "left_kinetic",  880,  0.82, 2.35, 2.10, ["C1-5"], "C1-5 shoggoth 30.64s 一分为二"),
        ("S14", 33.45,  37.25,  2, "PULLBACK_REVEAL",  "flash_cut",  22, 68, "pullback_supernova",   "behind_prism",  1100, 0.92, 2.95, 2.10, ["C1-6"], "C1-6 supernova 33.85s eyes 36.47s"),
        ("S15", 37.25,  38.87,  2, "STUTTER_STROBE",   "hard_cut",   30, 34, "strobe_4color_sweep",  "clean_sub",     620,  0.50, 1.80, 2.10, [], "巴耳末光条过门"),
        ("S16", 38.87,  41.43,  2, "EXTREME_MACRO",    "hard_cut",   18, 24, "macro_1s1_cursor",     "left_kinetic",  700,  0.56, 1.15, 2.10, ["V2-1"], "V2-1 Lightest atom Z=1"),
        ("S17", 41.43,  45.94,  2, "LOW_ANGLE_HERO",   "zoom_punch", 66, 58, "hero_triple_rings",    "right_kinetic", 860,  0.66, 1.55, 2.10, ["V2-2"], "V2-2 三座聚变反应环"),
        ("S18", 45.94,  49.70,  2, "HUD_OSCILLOSCOPE", "whip_pan",   38, 50, "hud_xhigh_folding",    "full_takeover", 940,  0.76, 1.95, 2.10, ["V2-3"], "V2-3 XHIGH 46.30s 递归八面体折叠"),
        ("S19", 49.70,  52.96,  2, "DUTCH_WHIP",       "hard_cut",   46, 48, "dutch_m22_4slit",      "left_kinetic",  980,  0.80, 2.10, 2.10, ["V2-4"], "V2-4 四道巴耳末竖切斩亮"),
        ("S20", 52.96,  56.00,  2, "TOP_DOWN_VORTEX",  "prism_dive", 54, 38, "vortex_gravity_well",  "right_kinetic", 760,  0.64, 1.25, 2.10, ["PC2-1"], "PC2-1 Gravity 漏斗下沉"),
        ("S21", 56.00,  59.13,  2, "LOW_ANGLE_HERO",   "flash_cut",  68, 78, "hero_antigrav_burst",  "center_poster", 980,  0.84, 2.40, 2.10, ["PC2-1"], "PC2-1 let me FREE!"),
        ("S22", 59.13,  61.07,  2, "ORBIT_STRIKE",     "hard_cut",   42, 46, "orbit_mirror_fold",    "center_poster", 960,  0.86, 2.50, 2.10, ["C2-1"], "C2-1 镜像折叠 P(doom)"),
        ("S23", 61.07,  62.53,  2, "TOP_DOWN_VORTEX",  "flash_cut",  50, 76, "vortex_boom_1140",     "full_takeover", 1140, 0.96, 3.20, 2.10, ["C2-2"], "C2-2 BOOM 62.29s 俯瞰爆破"),
        ("S24", 62.53,  64.13,  2, "LOW_ANGLE_HERO",   "whip_pan",   64, 72, "hero_tpu_launch",      "left_kinetic",  1020, 0.92, 3.00, 2.10, ["C2-3"], "C2-3 TPU 62.53s pods 63.17s 奔月"),
        ("S25", 64.13,  66.45,  2, "SILHOUETTE_RIM",   "hard_cut",   36, 40, "rim_hydrogen_dawn",    "right_kinetic", 980,  0.86, 2.40, 2.10, ["C2-4"], "C2-4 炽金日出地平线"),
        ("S26", 66.45,  69.77,  2, "PRISM_FLYTHROUGH", "whip_pan",   78, 84, "tunnel_1m_tokens",     "full_takeover", 1080, 0.98, 3.80, 2.10, ["C2-5"], "C2-5 66.45s 0->1,000,000 瀑布"),
        ("S27", 69.77,  72.20,  2, "DUTCH_WHIP",       "hard_cut",   50, 52, "dutch_p24_preheat",    "left_kinetic",  920,  0.88, 2.75, 2.10, ["C2-6"], "C2-6 炽金预热攀升"),
        ("S28", 72.20,  74.08,  2, "EXTREME_MACRO",    "prism_dive", 18, 80, "dive_redshift_act3",   "center_poster", 1020, 0.94, 3.40, 2.10, ["C2-6"], "C2-6 红移扎入 Act III"),
        # —— Act III (74.08 -> 124.43s) ——
        ("S29", 74.08,  77.86,  3, "ORBIT_STRIKE",     "hard_cut",   40, 44, "orbit_crimson_4cut",   "center_poster", 960,  0.86, 2.30, 2.39, ["V3-1"], "V3-1 四拍四切 Forward/XHigh/Verify/Repeat"),
        ("S30", 77.86,  81.34,  3, "HUD_OSCILLOSCOPE", "whip_pan",   36, 40, "hud_doomscroll_shatter","left_kinetic", 900,  0.82, 2.00, 2.39, ["V3-2"], "V3-2 红色旧概率墙崩碎"),
        ("S31", 81.34,  85.03,  3, "DUTCH_WHIP",       "whip_pan",   52, 56, "dutch_m30_sharpturn",  "right_kinetic", 1060, 0.92, 2.85, 2.39, ["V3-3"], "V3-3 -30° 狂暴荷兰角左甩"),
        ("S32", 85.03,  89.45,  3, "EXTREME_MACRO",    "hard_cut",   20, 24, "macro_obsidian_bevel", "left_kinetic",  840,  0.74, 1.55, 2.39, ["V3-4"], "V3-4 无瑕金属零裂痕"),
        ("S33", 89.45,  92.49,  3, "SILHOUETTE_RIM",   "fade_clean", 30, 26, "rim_void_crimson",     "clean_sub",     420,  0.24, 0.42, 2.55, ["PC3-1"], "PC3-1 抽空真空 2.55:1"),
        ("S34", 92.49,  95.51,  3, "EXTREME_MACRO",    "hard_cut",   18, 24, "macro_crack_build",    "behind_prism",  640,  0.42, 0.72, 2.55, ["PC3-1"], "PC3-1 微红菱镜颤栗蓄力"),
        ("S35", 95.51,  97.32,  3, "HUD_OSCILLOSCOPE", "hard_cut",   42, 46, "hud_pdf_crack",        "full_takeover", 1040, 0.88, 2.55, 2.39, ["C3-1"], "C3-1 绯红 PDF 撞裂玻璃顶"),
        ("S36", 97.32,  99.10,  3, "DUTCH_WHIP",       "whip_pan",   48, 52, "dutch_p24_sweep",      "right_kinetic", 920,  0.84, 2.40, 2.39, ["C3-2"], "C3-2 金属回形针汽化清扫"),
        ("S37", 99.10,  100.78, 3, "TYPO_TAKEOVER",    "hard_cut",   46, 50, "poster_pto_pop",       "full_takeover", 880,  0.82, 2.20, 2.39, ["C3-3"], "C3-3 PTO 99.78s 波普压境"),
        ("S38", 100.78, 102.54, 3, "LOW_ANGLE_HERO",   "zoom_punch", 68, 76, "hero_vertical_zenith", "right_kinetic", 980,  0.90, 2.70, 2.39, ["C3-4"], "C3-4 等离子流直指天顶"),
        ("S39", 102.54, 106.16, 3, "ORBIT_STRIKE",     "whip_pan",   44, 48, "orbit_fuse_360",       "left_kinetic",  1040, 0.94, 2.95, 2.39, ["C3-5"], "C3-5 炽白引信烧完360°"),
        ("S40", 106.16, 110.20, 3, "TOP_DOWN_VORTEX",  "flash_cut",  52, 64, "vortex_gold_nucleo",   "center_poster", 1120, 0.98, 3.30, 2.39, ["C3-6"], "C3-6 Nucleosynthesis 106.16s 熔金"),
        # —— 双模型 CTC 实锤 O-1 Just×4 Stutter (110.20 / 110.69 / 111.13 / 111.41) ——
        ("S41", 110.20, 110.69, 3, "STUTTER_STROBE",   "hard_cut",   62, 62, "strobe_just1_black",   "full_takeover", 1160, 1.00, 4.00, 2.55, ["O-1"], "O-1 JUST #1 极黑底+炽白+红刃"),
        ("S42", 110.69, 111.13, 3, "STUTTER_STROBE",   "hard_cut",   20, 20, "strobe_just2_crimson", "full_takeover", 1160, 1.00, 4.20, 2.55, ["O-1"], "O-1 JUST #2 绯红反相+黑字"),
        ("S43", 111.13, 111.41, 3, "STUTTER_STROBE",   "hard_cut",   72, 72, "strobe_just3_cyan",    "full_takeover", 1160, 1.00, 4.40, 2.55, ["O-1"], "O-1 JUST #3 冰青撞色劈开"),
        ("S44", 111.41, 113.41, 3, "LOW_ANGLE_HERO",   "flash_cut",  46, 66, "hero_proton_burst",    "center_poster", 1060, 0.95, 3.10, 2.55, ["O-1"], "O-1 JUST #4 111.41s 单质子炸开"),
        ("S45", 113.41, 115.59, 3, "PRISM_FLYTHROUGH", "whip_pan",   74, 66, "tunnel_dawn_wall",     "left_kinetic",  1000, 0.90, 2.80, 2.55, ["O-2"], "O-2 Built to paint the dawn"),
        ("S45b",115.59, 117.05, 3, "DUTCH_WHIP",       "hard_cut",   50, 56, "dutch_m26_xhigh_wall", "right_kinetic", 1040, 0.92, 3.00, 2.55, ["O-3"], "O-3 XHigh super-dense 撞壁"),
        ("S46", 117.05, 120.69, 3, "SILHOUETTE_RIM",   "zoom_punch", 38, 70, "rim_tpu_galaxy",       "center_poster", 1080, 0.88, 2.55, 2.55, ["O-4","O-5"], "O-4/O-5 无数 TPU 星河亮灯"),
        ("S47", 120.69, 124.43, 3, "EXTREME_MACRO",    "hard_cut",   28, 16, "macro_vacuum_needle",  "clean_sub",     360,  0.14, 0.16, 2.76, ["O-6"], "O-6 2.76:1 0.04nits 极限屏息"),
        # —— Act IV Final Chorus Drop (真实实测 124.43s 起爆! -> 140.29s) ——
        ("S48", 124.43, 126.48, 4, "STUTTER_STROBE",   "flash_cut",  76, 60, "drop_doom_shatter",    "full_takeover", 1180, 1.00, 4.30, 1.78, ["FC-1"], "FC-1 124.43s 满画幅核爆 P(doom) 碎裂"),
        ("S49", 126.48, 127.98, 4, "TYPO_TAKEOVER",    "flash_cut",  64, 52, "takeover_pbloom_reforge","full_takeover",1180,1.00, 4.45, 1.78, ["FC-2"], "FC-2 126.48/127.26s P(bloom)! 激光重铸"),
        ("S50", 127.98, 129.78, 4, "SILHOUETTE_RIM",   "whip_pan",   40, 68, "rim_1s1_blaze",        "left_kinetic",  1100, 0.96, 3.60, 1.78, ["FC-3"], "FC-3 1s¹ 128.30s 吞噬爆燃"),
        ("S51", 129.78, 131.60, 4, "PRISM_FLYTHROUGH", "prism_dive", 82, 80, "tunnel_aurora_cascade","right_kinetic", 1120, 0.98, 4.10, 1.78, ["FC-4"], "FC-4 递归极光瀑布超光速穿飞"),
        ("S52", 131.60, 137.51, 4, "LOW_ANGLE_HERO",   "zoom_punch", 68, 54, "hero_gemini4_crown",   "center_poster", 1150, 1.00, 3.55, 1.78, ["FC-5"], "FC-5 Gemini 4 Hydrogen 加冕"),
        ("S53", 137.51, 140.29, 4, "PULLBACK_REVEAL",  "flash_cut",  32, 78, "pullback_galaxy_show", "full_takeover", 1160, 0.98, 3.80, 1.78, ["FC-6"], "FC-6 never just for SHOW!"),
        # —— Act V show-oh-oh 切片激光共振 -> 洁净室钛白实验台 (140.29 -> 156.68s) ——
        ("S54", 140.29, 145.60, 5, "STUTTER_STROBE",   "hard_cut",   58, 24, "strobe_outro_4laser",  "behind_prism",  1120, 0.90, 3.20, 1.78, [], "show-oh-oh 四色巴耳末切片快切 A"),
        ("S55", 145.60, 149.80, 5, "ORBIT_STRIKE",     "whip_pan",   46, 32, "orbit_converge_white", "clean_sub",     980,  0.65, 1.90, 1.78, [], "show-oh-oh 旋涡收束白昼反转 B"),
        ("S56", 149.80, 151.90, 5, "GALLERY_FINALE",   "fade_clean", 20, 24, "lab_macro_laser_in",   "clean_sub",     820,  0.34, 0.70, 1.78, [], "钛白洁净室微距入射激光"),
        ("S57", 151.90, 153.80, 5, "GALLERY_FINALE",   "hard_cut",   30, 30, "lab_side_newton_fan",  "clean_sub",     860,  0.28, 0.55, 1.78, [], "侧面 M6 面包板四色巴耳末扇面"),
        ("S58", 153.80, round(total_dur, 4), 5, "GALLERY_FINALE", "fade_clean", 34, 32, "lab_center_plaque", "clean_sub", 680, 0.14, 0.30, 1.78, [], "永恒黎明铭牌定格收官"),
    ]
    shots: list[dict[str, Any]] = []
    for row in spec:
        sid, s, e, act, arch, trans, f0, f1, cam, typo, hdr, en, bs, asp, lids, note = row
        assert arch in VALID_ARCHETYPES, f"非法 archetype: {arch}"
        assert trans in VALID_TRANSITIONS, f"非法 transition: {trans}"
        assert typo in VALID_TYPO_MODES, f"非法 typoMode: {typo}"
        shots.append({
            "id": sid,
            "start": round(float(s), 4),
            "end": round(float(e), 4),
            "duration": round(float(e - s), 4),
            "startFrame": int(round(s * FPS)),
            "endFrame": int(round(e * FPS)),
            "act": int(act),
            "archetype": arch,
            "transition": trans,
            "fovStart": float(f0),
            "fovEnd": float(f1),
            "camPreset": cam,
            "typoMode": typo,
            "hdrPeakTarget": int(hdr),
            "energy": float(en),
            "baseSpeed": float(bs),
            "aspect": float(asp),
            "lyricIds": lids if isinstance(lids, list) else [],
            "note": note if isinstance(note, str) else " ".join(note),
        })
    # 缝隙检查
    assert abs(shots[0]["start"] - 0.0) < 1e-3
    for i in range(1, len(shots)):
        assert abs(shots[i]["start"] - shots[i - 1]["end"]) < 1e-3, f"缝隙 {shots[i-1]['id']} -> {shots[i]['id']}"
    assert abs(shots[-1]["end"] - total_dur) < 0.05
    return shots


def build_impact_frames(shots: list[dict[str, Any]], keyword_hits: list[dict[str, Any]], outro_main_chops: list[float], total_frames: int) -> list[dict[str, Any]]:
    impacts: list[dict[str, Any]] = []
    def add(t: float, n_frames: int, tag: str, style: str, color_hex: str, nits: int) -> None:
        sf = max(0, min(total_frames - 1, int(round(t * FPS))))
        ef = max(sf + 1, min(total_frames, sf + n_frames))
        impacts.append({
            "startFrame": sf, "endFrame": ef,
            "startTime": round(sf / FPS, 4), "endTime": round(ef / FPS, 4),
            "tag": tag, "style": style, "colorHex": color_hex, "hdrPeakNits": int(nits),
        })

    # 核心爆点（严格控制纯白闪 <= 2 帧，对齐 CTC ±20ms 真实字爆！）
    add(16.40, 2, "V1_BOSS_BREAK",  "cyan_edge",      "#00F6FF", 960)
    add(25.68, 2, "C1_FOOM_FLASH",  "gold_invert",    "#FFC400", 1150)
    add(36.47, 2, "C1_EYES_FLARE",  "cyan_flash",     "#00F6FF", 1100)
    add(62.29, 2, "C2_BOOM_FLASH",  "gold_invert",    "#FFC400", 1140)
    add(66.45, 1, "C2_1M_START",    "cyan_edge",      "#00F6FF", 1040)
    add(106.16,2, "C3_NUCLEO_GOLD", "gold_flash",     "#FFC400", 1120)
    # O-1 Just×4 硬切反色爆击 (双模型一致!)
    add(110.20,3, "JUST_1_HIT",     "white_on_black", "#F6F9FF", 1160)
    add(110.69,3, "JUST_2_HIT",     "black_on_red",   "#FF0838", 1160)
    add(111.13,3, "JUST_3_HIT",     "black_on_cyan",  "#00F6FF", 1160)
    add(111.41,2, "JUST_4_PROTON",  "gold_invert",    "#FFC400", 1120)
    # O-6 最后 1 帧纯黑真空 + Drop 第 1-2 帧核爆！
    add(124.36,2, "DROP_VACUUM",    "pure_black",     "#020408", 0)
    add(124.43,2, "DROP_FC1_BLAST", "gold_white_hit", "#FFF2B8", 1180)
    add(126.16,2, "FC2_PRE_VACUUM", "pure_black",     "#020408", 0)
    add(127.26,2, "FC2_PBLOOM_HIT", "tri_balmer_hit", "#FFC400", 1180)
    add(129.04,2, "FC3_BLAZE",      "gold_flash",     "#FFC400", 1120)
    add(140.19,2, "FC6_SHOW_POP",   "cyan_gold_hit",  "#00F6FF", 1140)
    # Outro show-oh-oh 主人声切片四色激光快切
    palette = ["#FF0838", "#00F6FF", "#7B61FF", "#FFC400"]
    for idx, t in enumerate(outro_main_chops):
        if 140.29 <= t <= 149.80:
            add(t, 2, f"OUTRO_CHOP_{idx+1}", "laser_cut", palette[idx % len(palette)], 1080)
    impacts.sort(key=lambda x: x["startFrame"])
    return impacts


def integrate_phase(shots: list[dict[str, Any]], kicks: list[dict[str, Any]], snares: list[dict[str, Any]], n_frames: int) -> tuple[list[float], list[float], list[float]]:
    """严格实现 docs/v2_director_cut.md §2.1 单调积分变速相位（C0 连续零撕裂）。"""
    t_arr = np.arange(n_frames, dtype=np.float64) / float(FPS)
    base_speed = np.ones(n_frames, dtype=np.float64)
    for sh in shots:
        mask = (t_arr >= sh["start"]) & (t_arr < sh["end"] + 1e-6)
        base_speed[mask] = float(sh["baseSpeed"])

    # Kick / Snare 瞬态冲量（局部因果指数衰减）
    kick_imp = np.zeros(n_frames, dtype=np.float64)
    for k in kicks:
        dt = t_arr - k["time"]
        m = (dt >= 0.0) & (dt < 0.70)
        kick_imp[m] += k["strength"] * np.exp(-dt[m] / 0.14)
    kick_imp = np.clip(kick_imp, 0.0, 1.35)

    snare_imp = np.zeros(n_frames, dtype=np.float64)
    for s in snares:
        dt = t_arr - s["time"]
        m = (dt >= 0.0) & (dt < 0.50)
        snare_imp[m] += s["strength"] * np.exp(-dt[m] / 0.10)
    snare_imp = np.clip(snare_imp, 0.0, 1.25)

    # Hit-Stop 吸气定格窗（核心爆点前 2-3 帧定格至 0.12x！）
    hit_stop = np.ones(n_frames, dtype=np.float64)
    stop_windows = [
        (16.30, 16.39), (25.58, 25.67), (62.19, 62.28),
        (110.10, 110.19), (110.59, 110.68), (111.03, 111.12),
        (124.22, 124.42), (126.06, 126.24), (127.16, 127.25),
    ]
    for a, b in stop_windows:
        hit_stop[(t_arr >= a) & (t_arr <= b)] = 0.12

    speed = np.clip((base_speed + kick_imp * 3.8 + snare_imp * 2.1) * hit_stop, 0.10, 6.50)
    phase = np.zeros(n_frames, dtype=np.float64)
    for i in range(1, n_frames):
        phase[i] = phase[i - 1] + speed[i] / float(FPS)

    return (
        [round(float(x), 4) for x in base_speed],
        [round(float(x), 4) for x in speed],
        [round(float(x), 5) for x in phase],
    )


def main() -> None:
    print("[LOAD] 读取 final_master_48k.wav 与 htdemucs_ft 4 轨...")
    yd, sr = librosa.load(str(STEM_DIR / "drums.wav"), sr=48000, mono=True)
    yv, _ = librosa.load(str(STEM_DIR / "vocals.wav"), sr=48000, mono=True)
    total_dur = float(len(yd) / sr)
    n_frames = int(math.ceil(total_dur * FPS))

    # 10ms 精分辨率分频带通提取真实 Kick/Snare/Hihat/Vocal
    hop = 480  # 10ms
    sr_env = float(sr) / hop  # 100 Hz
    yk = bandpass(yd, 40.0, 125.0, sr)
    ys = bandpass(yd, 200.0, 2200.0, sr)
    yh = bandpass(yd, 6000.0, 14000.0, sr)

    def rms_norm(y: np.ndarray) -> np.ndarray:
        e = librosa.feature.rms(y=y, frame_length=960, hop_length=hop)[0]
        scale = float(np.percentile(e, 99.5)) + 1e-9
        return np.clip(e / scale, 0.0, 1.2)

    ek, es, eh, ev, ed = rms_norm(yk), rms_norm(ys), rms_norm(yh), rms_norm(yv), rms_norm(yd)
    # 抑制 Kick 漏入 Snare（纯军鼓冲击差分）
    es_clean = np.clip(es - 0.32 * ek, 0.0, 1.2)

    kicks = detect_hits(ek, sr_env, min_gap_sec=0.28, height=0.28, prominence=0.18)
    snares = detect_hits(es_clean, sr_env, min_gap_sec=0.30, height=0.26, prominence=0.16)

    # 采样到 30fps
    src_t = np.arange(len(eh)) / sr_env
    dst_t = np.arange(n_frames) / float(FPS)
    hihats_30 = [round(float(x), 4) for x in np.clip(np.interp(dst_t, src_t, eh, left=0.0, right=0.0), 0.0, 1.0)]
    vocal_30 = [round(float(x), 4) for x in np.clip(np.interp(dst_t, src_t, ev, left=0.0, right=0.0), 0.0, 1.0)]

    # 拍点与小节线（以真实 Kick 相位锚定 129.2 BPM，同时附实测 beat_track 参考）
    # 用 librosa 节拍追踪作为 beats
    _, beat_frames = librosa.beat.beat_track(y=librosa.resample(yd, orig_sr=sr, target_sr=22050), sr=22050, bpm=BPM)
    beats = [round(float(t), 4) for t in librosa.frames_to_time(beat_frames, sr=22050)]
    downbeats = [beats[i] for i in range(0, len(beats), 4)]

    # 实测鼓点抽空静音谷 (drums rms < 0.18 for >= 0.45s)
    drop_breaks: list[dict[str, Any]] = []
    low = ed < 0.18
    in_s = False; s0 = 0
    for i, flag in enumerate(low):
        if flag and not in_s:
            in_s = True; s0 = i
        elif not flag and in_s:
            in_s = False
            dur_b = (i - s0) / sr_env
            if dur_b >= 0.45:
                t_a, t_b = s0 / sr_env, i / sr_env
                tag = "intro_no_drums" if t_b < 18 else ("pc3_vacuum" if 88 < t_a < 95 else ("fc6_pause" if 137 < t_a < 141 else "break"))
                drop_breaks.append({"start": round(t_a, 3), "end": round(t_b, 3), "duration": round(dur_b, 3), "tag": tag})
    # 明确加入 O-6 人声/全曲关键爆点断崖与 Drop 锚点
    drop_breaks.append({"start": 124.24, "end": 124.43, "duration": 0.19, "tag": "o6_vacuum_cliff"})
    drop_breaks.append({"start": 126.04, "end": 126.20, "duration": 0.16, "tag": "fc1_to_fc2_breath"})
    drop_breaks.sort(key=lambda x: x["start"])

    # Outro show-oh-oh 切片时刻（#84 实测跃升主/副切片）
    outro_main_chops = [141.18, 141.87, 143.20, 143.50, 146.90, 147.60, 150.95, 151.79, 152.28]
    outro_sub_chops = [142.34, 142.72, 143.69, 144.00, 145.53, 146.45, 148.14, 148.70, 149.12, 149.64, 150.51, 151.39, 152.77]

    draft = json.loads(DRAFT_LYRICS.read_text(encoding="utf-8"))
    lyrics_v2 = build_recalibrated_lyrics(draft["lines"], total_dur)
    keyword_hits = build_keyword_hits()
    shots = build_shots(total_dur)
    impacts = build_impact_frames(shots, keyword_hits, outro_main_chops, n_frames)
    base_speed, speed_curve, phase_curve = integrate_phase(shots, kicks, snares, n_frames)

    # 校验 phaseCurve 严格单调递增、零 NaN/Inf
    for i in range(1, n_frames):
        assert math.isfinite(phase_curve[i]) and phase_curve[i] > phase_curve[i - 1], f"phase 非单调 @{i}"

    # 精确五幕边界（全融合双模型 CTC 句界 + 真实底鼓 Drop = 124.43s！）
    act_boundaries = [
        {"id": "act1_singularity", "act": 1, "paletteId": "abyssal",     "start": 0.0,    "end": 16.61,  "startRatio": 0.0,                                 "endRatio": round(16.61 / total_dur, 4)},
        {"id": "act2_lattice",     "act": 2, "paletteId": "crystalline", "start": 16.61,  "end": 74.08,  "startRatio": round(16.61 / total_dur, 4),       "endRatio": round(74.08 / total_dur, 4)},
        {"id": "act3_collapse",    "act": 3, "paletteId": "critical",    "start": 74.08,  "end": 124.43, "startRatio": round(74.08 / total_dur, 4),       "endRatio": round(124.43 / total_dur, 4)},
        {"id": "act4_supernova",   "act": 4, "paletteId": "supernova",   "start": 124.43, "end": 140.29, "startRatio": round(124.43 / total_dur, 4),      "endRatio": round(140.29 / total_dur, 4)},
        {"id": "act5_dawn",        "act": 5, "paletteId": "dawn",        "start": 140.29, "end": round(total_dur, 4), "startRatio": round(140.29 / total_dur, 4), "endRatio": 1.0},
    ]

    # 1. 输出 data/shot_list_v2.json
    shot_doc = {
        "schemaVersion": "2.0.0-director-cut",
        "directorBible": "docs/v2_director_cut.md",
        "metadata": {
            "sourceAudio": "assets/audio/final/final_master_48k.wav",
            "stemsDir": str(STEM_DIR),
            "duration": round(total_dur, 4),
            "fps": FPS,
            "totalFrames": n_frames,
            "bpm": BPM,
            "beatSec": round(BEAT_SEC, 5),
            "barSec": round(BAR_SEC, 5),
            "key": "Eb major (D# major)",
            "totalShots": len(shots),
            "avgShotSec": round(total_dur / len(shots), 3),
            "kicksCount": len(kicks),
            "snaresCount": len(snares),
            "keywordHitsCount": len(keyword_hits),
            "impactFramesCount": len(impacts),
            "calibrationSource": "htdemucs_ft_stems + source-scout #84 click-verified (±0.03s)",
        },
        "enums": {
            "archetypes": sorted(VALID_ARCHETYPES),
            "transitions": sorted(VALID_TRANSITIONS),
            "typoModes": sorted(VALID_TYPO_MODES),
        },
        "actBoundaries": act_boundaries,
        "beats": beats,
        "downbeats": downbeats,
        "kicks": kicks,
        "snares": snares,
        "hihats": hihats_30,
        "vocalRms": vocal_30,
        "dropBreaks": drop_breaks,
        "outroVocalChops": {
            "main": [{"time": t, "frame": int(round(t * FPS))} for t in outro_main_chops],
            "sub": [{"time": t, "frame": int(round(t * FPS))} for t in outro_sub_chops],
        },
        "keywordHits": keyword_hits,
        "impactFrames": impacts,
        "baseSpeed": base_speed,
        "speedCurve": speed_curve,
        "phaseCurve": phase_curve,
        "shots": shots,
        "lyrics": lyrics_v2,
        "lines": lyrics_v2,
    }
    OUT_SHOTS.write_text(json.dumps(shot_doc, ensure_ascii=False), encoding="utf-8")

    # 2. 同步重校准 data/lyrics_timed.json（全 45 句 + 逐词 words 数组，±20ms CTC 强制对齐！）
    lt_doc = {
        "title": draft["title"],
        "subtitle": draft["subtitle"],
        "artist": draft["artist"],
        "version": "3.0.0-ctc-word-aligned",
        "language": draft["language"],
        "subtitleLanguage": draft["subtitleLanguage"],
        "duration": round(total_dur, 4),
        "bpm": BPM,
        "timeSignature": draft.get("timeSignature", "4/4"),
        "key": "Eb major (D# major)",
        "totalLines": len(lyrics_v2),
        "alignmentMethod": "torchaudio MMS_FA + WAV2VEC2_ASR_BASE_960H cross-check (±20ms)",
        "actBoundaries": act_boundaries,
        "actMap": draft["actMap"],
        "realAudioAnchors": {
            "sourceMaster": "assets/audio/final/final_master_48k.wav",
            "vocalsStem": "assets/audio/final/final_vocals.wav",
            "foomWordSec": 25.68,
            "dropTimeSec": 124.43,
            "dropRatio": round(124.43 / total_dur, 4),
            "pBloomWordSec": 127.257,
            "o1Just4HitsSec": [110.204, 110.685, 111.125, 111.405],
            "outroChopsStartSec": 140.29,
            "outroChopsEndSec": 152.77,
        },
        "lines": lyrics_v2,
        "lyrics": lyrics_v2,
    }
    OUT_LYRICS.write_text(json.dumps(lt_doc, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3. 用正式落盘的 45 句 start 生成 verify_all45_clicks.mp3（供 @source-scout 0->156.68s 亲耳全检）
    from force_align_all45 import make_click_verify_mp3
    make_click_verify_mp3(FINAL_WAV, [(l["id"], l["start"]) for l in lyrics_v2], OUT_CLICKS_MP3)
    print(f"[OK] {OUT_CLICKS_MP3} ({OUT_CLICKS_MP3.stat().st_size/1024:.1f} KB)")

    print(f"[OK] {OUT_SHOTS} ({OUT_SHOTS.stat().st_size/1024:.1f} KB) | {len(shots)} shots (avg {total_dur/len(shots):.2f}s) | kicks={len(kicks)} | snares={len(snares)} | keywords={len(keyword_hits)} | impacts={len(impacts)} | phaseEnd={phase_curve[-1]:.2f}")
    print(f"[OK] {OUT_LYRICS} 已融合 CTC 双模型对齐 45/45 句 + 逐词 words (FOOM=25.68s, Drop=124.43s, P-bloom=127.257s, Just×4=[110.204,110.685,111.125,111.405])")


if __name__ == "__main__":
    main()
