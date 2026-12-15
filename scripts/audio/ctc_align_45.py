#!/usr/bin/env python3
"""全 45 句纯净干声双模型 CTC 逐词强制对齐（MMS_FA 主 + WAV2VEC2_ASR_BASE_960H 交叉验证）。

输出：data/ctc_alignment_45.json（包含每句 start/end、每个 word 的精确 [start, end, score] 与旧时间戳偏差）
绝不直接修改 data/lyrics_timed.json（归 @vocal-producer 独占合并）。
"""

from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any

import torch
import torchaudio
import torchaudio.functional as F
import soundfile as sf
import numpy as np


VOCALS_PATH = Path("assets/audio/final/final_vocals.wav")
LYRICS_PATH = Path("data/lyrics_timed.json")
OUT_PATH = Path("data/ctc_alignment_45.json")

# 针对英文歌词缩写与连字符的可发音展开映射（保持与显示词一一对应）
DISPLAY_WORD_EXPANSIONS = {
    "p(doom)": ["p", "doom"],
    "p(bloom)": ["p", "bloom"],
    "p-doom": ["p", "doom"],
    "p-bloom": ["p", "bloom"],
    "xhigh": ["x", "high"],
    "x-high": ["x", "high"],
    "tpu": ["t", "p", "u"],
    "t-p-u": ["t", "p", "u"],
    "pto": ["p", "t", "o"],
    "p-t-o": ["p", "t", "o"],
    "1s¹": ["one", "s", "one"],
    "one-ess-one": ["one", "s", "one"],
    "super-dense": ["super", "dense"],
    "4": ["four"],
    "doomscrolls": ["doom", "scrolls"],
    "doomsayers": ["doom", "sayers"],
    "nucleosynthesis": ["nucleo", "synthesis"],
}


def clean_alpha(s: str, allow_apos: bool = True) -> str:
    s = s.lower()
    if allow_apos:
        s = s.replace("’", "'").replace("‘", "'")
        s = re.sub(r"[^a-z']", "", s)
    else:
        s = re.sub(r"[^a-z]", "", s)
    return s


def expand_line_to_words(line_en: str, line_id: str, expand_o1_stutter: bool = True, allow_apos: bool = True) -> list[dict[str, Any]]:
    """把显示句子切分为前端展示词，并记录每个展示词对应的发音对齐子词列表。"""
    # 处理 em-dash 如 "still—the" -> "still— the" 便于拆分展示
    raw_tokens = [t for t in re.split(r"\s+", line_en.replace("—", "— ").strip()) if t]
    word_items: list[dict[str, Any]] = []
    for idx, tok in enumerate(raw_tokens):
        # 去除首尾标点保留核心查找键
        stripped = tok.strip(".,!?;:\"“”'’—")
        key = stripped.lower()
        # 'cause 开头的单引号保留
        if tok.lower().startswith("'cause"):
            key = "cause"
        if key in DISPLAY_WORD_EXPANSIONS:
            sub = [clean_alpha(x, allow_apos=allow_apos) for x in DISPLAY_WORD_EXPANSIONS[key]]
        elif "-" in key:
            parts = [clean_alpha(p, allow_apos=allow_apos) for p in key.split("-")]
            sub = [p for p in parts if p]
        else:
            c = clean_alpha(stripped, allow_apos=allow_apos)
            sub = [c] if c else []
        # 针对 O-1 原曲 3-hit stutter 展开 ("Just, Just, Just, Just one proton...")
        if line_id == "O-1" and idx == 0 and expand_o1_stutter and key == "just":
            sub = ["just", "just", "just", "just"]
        if sub:
            word_items.append({
                "display": tok,
                "alignTokens": sub,
            })
    return word_items


def load_audio_16k(path: Path, target_sr: int = 16000) -> tuple[torch.Tensor, float]:
    data, sr = sf.read(str(path), dtype="float32", always_2d=True)
    mono = np.mean(data, axis=1)
    dur = len(mono) / float(sr)
    wav = torch.from_numpy(mono).unsqueeze(0)
    if sr != target_sr:
        wav = torchaudio.functional.resample(wav, sr, target_sr)
    return wav, dur


def compute_emissions_chunked(model: torch.nn.Module, wav: torch.Tensor, device: str, chunk_sec: float = 35.0, overlap_sec: float = 4.0, sr: int = 16000) -> torch.Tensor:
    """带重叠滑窗提取全曲 log_softmax CTC emissions，消除边界伪影且防 OOM。"""
    total_samples = wav.shape[1]
    chunk_samples = int(chunk_sec * sr)
    overlap_samples = int(overlap_sec * sr)
    step_samples = chunk_samples - 2 * overlap_samples

    parts: list[torch.Tensor] = []
    pos = 0
    with torch.inference_mode():
        while pos < total_samples:
            win_start = max(0, pos - overlap_samples)
            win_end = min(total_samples, pos + step_samples + overlap_samples)
            seg = wav[:, win_start:win_end].to(device)
            em, _ = model(seg)
            em = torch.log_softmax(em, dim=-1).cpu()
            n_frames = em.shape[1]
            seg_len = win_end - win_start
            fps = n_frames / float(seg_len)

            # 裁掉左右 overlap 区域，只保留核心步长
            keep_start_s = pos - win_start
            keep_end_s = min(total_samples, pos + step_samples) - win_start
            f0 = int(round(keep_start_s * fps))
            f1 = int(round(keep_end_s * fps)) if win_end < total_samples else n_frames
            parts.append(em[:, f0:f1, :])
            if pos + step_samples >= total_samples:
                break
            pos += step_samples
    return torch.cat(parts, dim=1)


def align_with_pipeline(
    wav: torch.Tensor,
    dur: float,
    lines: list[dict[str, Any]],
    bundle: Any,
    device: str,
    model_name: str,
    expand_o1_stutter: bool = True,
    allow_apos: bool = True,
    use_star: bool = False,
) -> dict[str, Any]:
    t0 = time.time()
    print(f"[{model_name}] loading model on {device}...", flush=True)
    model = bundle.get_model(with_star=use_star).to(device) if use_star else bundle.get_model().to(device)
    model.eval()
    labels = bundle.get_labels(star=None) if "MMS" in model_name else bundle.get_labels()
    if isinstance(labels, tuple):
        labels = list(labels)
    # 统一映射小写字母字典
    dictionary = {c.lower(): i for i, c in enumerate(labels)}
    # 分词分隔符（MMS_FA 使用 '-'，WAV2VEC2 使用 '|'）
    sep_token = dictionary.get("-", dictionary.get("|", None))
    blank_id = dictionary.get("-", 0) if "WAV2VEC2" in model_name else 0
    if "WAV2VEC2" in model_name:
        # torchaudio WAV2VEC2_ASR_BASE_960H: labels[0] == '-' (blank), '|' is word boundary
        blank_id = 0
        sep_token = dictionary.get("|", None)
    else:
        # MMS_FA: labels[0] == '-', '*' optionally at end
        blank_id = 0
        sep_token = dictionary.get("-", None)
    print(f"[{model_name}] labels({len(labels)})={labels[:10]}... blank={blank_id} sep={sep_token}", flush=True)

    emissions = compute_emissions_chunked(model, wav, device=device)
    n_frames = emissions.shape[1]
    frame_sec = dur / float(n_frames)
    print(f"[{model_name}] emissions shape={tuple(emissions.shape)} frame_sec={frame_sec*1000:.2f}ms ({time.time()-t0:.1f}s)", flush=True)

    # 展开全部 45 句词元序列
    line_word_maps: list[list[dict[str, Any]]] = []
    flat_tokens: list[int] = []
    # 记录每个对齐子词在 flat_tokens 中的 [char_start, char_end)
    flat_subwords: list[dict[str, Any]] = []

    for l_idx, ln in enumerate(lines):
        w_items = expand_line_to_words(ln["en"], ln["id"], expand_o1_stutter=expand_o1_stutter, allow_apos=allow_apos)
        for w_idx, w in enumerate(w_items):
            for s_idx, sw in enumerate(w["alignTokens"]):
                tok_ids = [dictionary[ch] for ch in sw if ch in dictionary]
                if not tok_ids:
                    continue
                t_start = len(flat_tokens)
                flat_tokens.extend(tok_ids)
                t_end = len(flat_tokens)
                flat_subwords.append({
                    "lineIdx": l_idx,
                    "wordIdx": w_idx,
                    "subword": sw,
                    "tokStart": t_start,
                    "tokEnd": t_end,
                })
                if "WAV2VEC2" in model_name and sep_token is not None:
                    flat_tokens.append(sep_token)
        line_word_maps.append(w_items)

    # 去掉末尾多余分隔符
    if "WAV2VEC2" in model_name and flat_tokens and flat_tokens[-1] == sep_token:
        flat_tokens.pop()

    targets = torch.tensor([flat_tokens], dtype=torch.int32)
    aligned_tokens, scores = F.forced_align(emissions, targets, blank=blank_id)
    aligned_tokens = aligned_tokens[0]
    scores = scores[0].exp()  # 转为概率 0..1

    # merge_tokens 得到每个目标字符的精确时间跨度
    token_spans = F.merge_tokens(aligned_tokens, scores, blank=blank_id)
    print(f"[{model_name}] aligned {len(token_spans)}/{len(flat_tokens)} chars in {time.time()-t0:.1f}s", flush=True)

    # 聚合回子词 -> 展示词 -> 句子
    aligned_lines: list[dict[str, Any]] = []
    for l_idx, ln in enumerate(lines):
        w_items = line_word_maps[l_idx]
        words_out: list[dict[str, Any]] = []
        for w_idx, w in enumerate(w_items):
            subs = [sw for sw in flat_subwords if sw["lineIdx"] == l_idx and sw["wordIdx"] == w_idx]
            if not subs:
                continue
            sp_list = []
            for sw in subs:
                sp_list.extend(token_spans[sw["tokStart"]:sw["tokEnd"]])
            ws = sp_list[0].start * frame_sec
            we = sp_list[-1].end * frame_sec
            mean_sc = float(sum(sp.score * max(1, sp.end - sp.start) for sp in sp_list) / max(1, sum(max(1, sp.end - sp.start) for sp in sp_list)))
            w_entry = {
                "text": w["display"],
                "start": round(ws, 3),
                "end": round(we, 3),
                "score": round(mean_sc, 3),
            }
            if len(subs) > 1 and ln["id"] == "O-1" and w_idx == 0:
                # 记录 stutter 4 击具体时间
                w_entry["stutterHits"] = [
                    round(token_spans[sw["tokStart"]].start * frame_sec, 3) for sw in subs
                ]
            words_out.append(w_entry)

        ls = words_out[0]["start"] if words_out else ln["start"]
        le = words_out[-1]["end"] if words_out else ln["end"]
        avg_sc = float(np.mean([w["score"] for w in words_out])) if words_out else 0.0
        aligned_lines.append({
            "id": ln["id"],
            "section": ln["section"],
            "en": ln["en"],
            "oldStart": ln["start"],
            "oldEnd": ln["end"],
            "newStart": round(ls, 3),
            "newEnd": round(le, 3),
            "deltaStart": round(ls - ln["start"], 3),
            "deltaEnd": round(le - ln["end"], 3),
            "score": round(avg_sc, 3),
            "words": words_out,
        })

    # 释放显存
    del model
    if device == "cuda":
        torch.cuda.empty_cache()

    return {
        "model": model_name,
        "duration": round(dur, 4),
        "frameStepMs": round(frame_sec * 1000, 3),
        "lines": aligned_lines,
    }


def main() -> None:
    device = "cuda" if torch.cuda.is_available() else "cpu"
    data = json.loads(LYRICS_PATH.read_text(encoding="utf-8"))
    lines = data["lines"]
    print(f"Loaded {len(lines)} lines from {LYRICS_PATH}")
    wav, dur = load_audio_16k(VOCALS_PATH, 16000)
    print(f"Loaded vocals: {VOCALS_PATH} ({dur:.4f}s, {tuple(wav.shape)}) on {device}")

    # 1. MMS_FA (专精强制对齐主引擎)
    mms_res = align_with_pipeline(
        wav, dur, lines,
        bundle=torchaudio.pipelines.MMS_FA,
        device=device,
        model_name="MMS_FA",
        expand_o1_stutter=True,
        allow_apos=True,
    )

    # 2. WAV2VEC2_ASR_BASE_960H (独立英语 ASR 交叉核验引擎)
    w2v_res = align_with_pipeline(
        wav, dur, lines,
        bundle=torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H,
        device=device,
        model_name="WAV2VEC2_ASR_BASE_960H",
        expand_o1_stutter=True,
        allow_apos=True,
    )

    # 打印 45 句完整对照表
    print("\n=== 全 45 句强制对齐对照表 (旧 lyrics_timed.json vs MMS_FA vs W2V960) ===")
    print(f"{'ID':6s} | {'OldStart':>8s} {'OldEnd':>7s} | {'MMSStart':>8s} {'MMSEnd':>7s} | {'ΔStart':>7s} {'ΔEnd':>7s} | {'W2VΔ':>7s} | {'Score':>5s} | {'Text'}")
    print("-" * 125)
    large_diffs = []
    cross_diffs = []
    for m, w in zip(mms_res["lines"], w2v_res["lines"]):
        cross = m["newStart"] - w["newStart"]
        flag = ""
        if abs(m["deltaStart"]) >= 0.15 or abs(m["deltaEnd"]) >= 0.25:
            large_diffs.append(m["id"])
            flag += " [!OLD]"
        if abs(cross) >= 0.15:
            cross_diffs.append(m["id"])
            flag += " [!XVAL]"
        print(
            f"{m['id']:6s} | {m['oldStart']:8.3f} {m['oldEnd']:7.3f} | "
            f"{m['newStart']:8.3f} {m['newEnd']:7.3f} | "
            f"{m['deltaStart']:+7.3f} {m['deltaEnd']:+7.3f} | "
            f"{cross:+7.3f} | {m['score']:5.3f} | {m['en']}{flag}"
        )

    # O-1 stutter hits
    o1 = next(x for x in mms_res["lines"] if x["id"] == "O-1")
    print(f"\nO-1 stutter hits (MMS_FA): {o1['words'][0].get('stutterHits')}")
    o1w = next(x for x in w2v_res["lines"] if x["id"] == "O-1")
    print(f"O-1 stutter hits (W2V960): {o1w['words'][0].get('stutterHits')}")
    print(f"\n旧表偏差 >=0.15s(start) 或 >=0.25s(end) 句数: {len(large_diffs)} -> {large_diffs}")
    print(f"双模型交叉差异 >=0.15s 句数: {len(cross_diffs)} -> {cross_diffs}")

    out = {
        "schemaVersion": "1.0",
        "vocalsPath": str(VOCALS_PATH),
        "duration": round(dur, 4),
        "primaryModel": "MMS_FA",
        "crossCheckModel": "WAV2VEC2_ASR_BASE_960H",
        "largeOldDiffIds": large_diffs,
        "crossModelDiffIds": cross_diffs,
        "lines": mms_res["lines"],
        "crossCheckLines": w2v_res["lines"],
    }
    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[OK] 已保存 {OUT_PATH} ({OUT_PATH.stat().st_size/1024:.1f} KB)")


if __name__ == "__main__":
    main()
