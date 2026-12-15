#!/usr/bin/env python3
"""Demucs 分轨脚本：将原曲分离为 vocals / drums / bass / other，以及纯伴奏 instrumental.wav。

用法：
    python scripts/audio/separate_stems.py --input assets/audio/original/song.wav --output assets/audio/stems [--model htdemucs_ft] [--device cuda]

注意：
    - 默认自动探测 CUDA (RTX 3090)，不可用时回退 CPU。
    - 同时生成 4 个原始分轨 (vocals.wav / drums.wav / bass.wav / other.wav) 与合成后的纯伴奏 (instrumental.wav)。
    - 可直接把输出目录传给 scripts/audio/analyze_track.py --stems assets/audio/stems 以获得更精准的鼓组与人声包络。
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch


def run_separation(
    input_path: Path,
    output_dir: Path,
    model_name: str = "htdemucs_ft",
    device: str = "auto",
    shifts: int = 1,
    overlap: float = 0.25,
    two_stems: bool = False,
) -> dict[str, Path]:
    if not input_path.exists():
        raise FileNotFoundError(f"输入音频不存在: {input_path}")

    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"

    output_dir.mkdir(parents=True, exist_ok=True)
    tmp_out = output_dir / "_demucs_raw"
    if tmp_out.exists():
        shutil.rmtree(tmp_out)

    cmd = [
        sys.executable,
        "-m",
        "demucs.separate",
        "-n",
        model_name,
        "-d",
        device,
        "--shifts",
        str(shifts),
        "--overlap",
        str(overlap),
        "-o",
        str(tmp_out),
    ]
    if two_stems:
        cmd.extend(["--two-stems", "vocals"])
    cmd.append(str(input_path))

    print(f"[RUN] {' '.join(cmd)}")
    proc = subprocess.run(cmd, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Demucs 分离失败，退出码: {proc.returncode}")

    stem_subdir = tmp_out / model_name / input_path.stem
    if not stem_subdir.exists():
        candidates = list(tmp_out.glob(f"{model_name}/*"))
        if not candidates:
            raise RuntimeError(f"未找到 Demucs 输出分轨目录: {tmp_out}")
        stem_subdir = candidates[0]

    outputs: dict[str, Path] = {}
    for wav in stem_subdir.glob("*.wav"):
        dst = output_dir / wav.name
        shutil.move(str(wav), str(dst))
        outputs[wav.stem] = dst

    shutil.rmtree(tmp_out, ignore_errors=True)

    # 生成合并纯伴奏 instrumental.wav（若不是 two_stems 模式）
    if "instrumental" not in outputs and all(k in outputs for k in ("drums", "bass", "other")):
        acc = None
        sr_ref = None
        for k in ("drums", "bass", "other"):
            data, sr = sf.read(str(outputs[k]), dtype="float32", always_2d=True)
            sr_ref = sr
            acc = data if acc is None else acc + data
        peak = float(np.max(np.abs(acc))) if acc is not None else 0.0
        if peak > 0.99:
            acc = acc * (0.98 / peak)
        inst_path = output_dir / "instrumental.wav"
        sf.write(str(inst_path), acc, sr_ref, subtype="PCM_24")
        outputs["instrumental"] = inst_path
    elif "no_vocals" in outputs and "instrumental" not in outputs:
        inst_path = output_dir / "instrumental.wav"
        shutil.copy2(str(outputs["no_vocals"]), str(inst_path))
        outputs["instrumental"] = inst_path

    return outputs


def main() -> None:
    parser = argparse.ArgumentParser(description="使用 Demucs 分离音频人声与伴奏分轨")
    parser.add_argument("--input", "-i", required=True, type=Path, help="输入音频路径")
    parser.add_argument("--output", "-o", default=Path("assets/audio/stems"), type=Path, help="输出分轨目录")
    parser.add_argument("--model", "-m", default="htdemucs_ft", help="Demucs 模型名 (推荐 htdemucs_ft 或 htdemucs)")
    parser.add_argument("--device", "-d", default="auto", choices=["auto", "cuda", "cpu"], help="运行设备")
    parser.add_argument("--shifts", type=int, default=1, help="随机移位平均次数 (质量/耗时权衡)")
    parser.add_argument("--two-stems", action="store_true", help="仅分离 vocals 与 no_vocals")
    args = parser.parse_args()

    out = run_separation(
        args.input,
        args.output,
        model_name=args.model,
        device=args.device,
        shifts=args.shifts,
        two_stems=args.two_stems,
    )
    print("[OK] 分轨完成：")
    for k, p in sorted(out.items()):
        size_mb = p.stat().st_size / (1024 * 1024)
        print(f"  - {k}: {p} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
