#!/usr/bin/env python3
"""专业混音与 -14 LUFS 母带处理脚本。

支持三种模式：
  1. full_master   : 直接精修最佳全曲 AI 输出（EQ/压缩/立体声微拓宽/双遍 loudnorm）
  2. hybrid_orig   : AI 人声干声（Demucs 分离）叠加原曲纯伴奏 instrumental.wav，再做总线母带
  3. hybrid_blend  : AI 全曲为主，按比例注入原曲 drums/bass 冲击力与 AI 人声增益，再做总线母带

固定输出（48kHz 24-bit 立体声）：
  - assets/audio/final/final_master_48k.wav
  - assets/audio/final/final_master_preview.mp3 (192kbps)
  - assets/audio/final/final_vocals.wav
  - assets/audio/final/final_instrumental.wav
  - assets/audio/final/master_metrics.json

用法：
  python scripts/audio/mix_master.py --mode full_master --ai-track assets/audio/generated/ace_c1.flac
  python scripts/audio/mix_master.py --mode hybrid_orig --ai-vocals path/to/vocals.wav --orig-inst assets/audio/stems/instrumental.wav --vocal-gain-db 1.0
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
FINAL_DIR = PROJECT_ROOT / "assets" / "audio" / "final"


def run_cmd(cmd: list[str], capture: bool = False) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, check=True, text=True, capture_output=capture, encoding="utf-8", errors="replace")


def measure_loudnorm(audio_path: Path, target_i: float = -14.0, target_tp: float = -1.2, target_lra: float = 11.0) -> dict[str, str]:
    cmd = [
        "ffmpeg", "-hide_banner", "-nostats", "-i", str(audio_path),
        "-af", f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}:print_format=json",
        "-f", "null", "-",
    ]
    res = run_cmd(cmd, capture=True)
    m = re.search(r"\{\s*\"input_i\"[\s\S]*?\}", res.stderr)
    if not m:
        raise RuntimeError(f"无法解析 loudnorm 测量 JSON:\n{res.stderr[-1200:]}")
    return json.loads(m.group(0))


def measure_ebur128(audio_path: Path) -> dict[str, Any]:
    cmd = [
        "ffmpeg", "-hide_banner", "-nostats", "-i", str(audio_path),
        "-af", "ebur128=peak=true",
        "-f", "null", "-",
    ]
    res = run_cmd(cmd, capture=True)
    text = res.stderr
    def grab(pat: str) -> float | None:
        m = re.search(pat, text)
        return float(m.group(1)) if m else None
    # Summary block sits at the end
    summary_idx = text.rfind("Summary:")
    tail = text[summary_idx:] if summary_idx >= 0 else text[-1200:]
    def grab_tail(pat: str) -> float | None:
        m = re.search(pat, tail)
        return float(m.group(1)) if m else None
    return {
        "integrated_lufs": grab_tail(r"I:\s*([-\d.]+)\s*LUFS"),
        "lra_lu": grab_tail(r"LRA:\s*([-\d.]+)\s*LU"),
        "true_peak_dbtp": grab_tail(r"Peak:\s*([-\d.]+)\s*dBFS"),
        "raw_summary": tail.strip(),
    }


def probe_audio(path: Path) -> dict[str, Any]:
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_name,sample_rate,channels,bits_per_raw_sample:format=duration,size",
        "-of", "json", str(path),
    ]
    res = run_cmd(cmd, capture=True)
    return json.loads(res.stdout)


def separate_with_demucs(input_wav: Path, out_dir: Path, model: str = "htdemucs_ft") -> dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    python_exe = PROJECT_ROOT / ".venv" / "Scripts" / "python.exe"
    cmd = [
        str(python_exe), "-m", "demucs",
        "-n", model,
        "-d", "cuda",
        "--float32",
        "-o", str(out_dir),
        str(input_wav),
    ]
    print(f"[DEMUCS] 运行 {model} 分轨: {input_wav.name}")
    run_cmd(cmd)
    stem_root = out_dir / model / input_wav.stem
    stems = {
        "vocals": stem_root / "vocals.wav",
        "drums": stem_root / "drums.wav",
        "bass": stem_root / "bass.wav",
        "other": stem_root / "other.wav",
    }
    for k, p in stems.items():
        if not p.exists():
            raise FileNotFoundError(f"Demucs 输出缺失 {k}: {p}")
    return stems


def sum_instrumental(stems: dict[str, Path], dst: Path) -> Path:
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-i", str(stems["drums"]),
        "-i", str(stems["bass"]),
        "-i", str(stems["other"]),
        "-filter_complex", "amix=inputs=3:duration=longest:normalize=0,alimiter=limit=0.98",
        "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le",
        str(dst),
    ]
    run_cmd(cmd)
    return dst


def build_master_filter_chain(presence_db: float = 1.6, air_db: float = 1.8, sub_hpf: float = 28.0, glue: bool = True) -> str:
    parts = [
        f"highpass=f={sub_hpf}:poles=2",
        # 轻收 280Hz 浑浊盒音
        "equalizer=f=280:t=q:w=1.3:g=-1.2",
        # 清晰度微提 (3.2kHz 齿音/咬字前推)
        f"equalizer=f=3200:t=q:w=1.1:g={presence_db}",
        # 高频空气感 (11kHz 宽架)
        f"treble=g={air_db}:f=10500",
    ]
    if glue:
        parts.append("acompressor=threshold=-16dB:ratio=2.2:attack=18:release=140:knee=4:makeup=1.0")
    parts.append("alimiter=limit=0.95:attack=4:release=40")
    return ",".join(parts)


def apply_master_chain(
    src_mix: Path,
    dst_wav: Path,
    dst_mp3: Path,
    target_i: float = -14.0,
    target_tp: float = -1.2,
    target_lra: float = 11.0,
    presence_db: float = 1.6,
    air_db: float = 1.8,
) -> dict[str, Any]:
    pre_path = dst_wav.parent / "_tmp_pre_master.wav"
    pre_chain = build_master_filter_chain(presence_db=presence_db, air_db=air_db)
    print(f"[MASTER] Step 1/3 预母带 EQ/压缩 -> {pre_path.name}")
    run_cmd([
        "ffmpeg", "-y", "-v", "error",
        "-i", str(src_mix),
        "-af", pre_chain,
        "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le",
        str(pre_path),
    ])

    print(f"[MASTER] Step 2/3 双遍 loudnorm 校准至 {target_i} LUFS / TP<={target_tp} dBTP")
    stats = measure_loudnorm(pre_path, target_i=target_i, target_tp=target_tp, target_lra=target_lra)
    ln_filter = (
        f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}"
        f":measured_I={stats['input_i']}"
        f":measured_TP={stats['input_tp']}"
        f":measured_LRA={stats['input_lra']}"
        f":measured_thresh={stats['input_thresh']}"
        f":offset={stats['target_offset']}"
        f":linear=true:print_format=summary"
    )
    run_cmd([
        "ffmpeg", "-y", "-v", "error",
        "-i", str(pre_path),
        "-af", ln_filter,
        "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le",
        str(dst_wav),
    ])

    print(f"[MASTER] Step 3/3 导出 192kbps 预览 MP3 -> {dst_mp3.name}")
    run_cmd([
        "ffmpeg", "-y", "-v", "error",
        "-i", str(dst_wav),
        "-codec:a", "libmp3lame", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        str(dst_mp3),
    ])

    pre_path.unlink(missing_ok=True)
    ebur = measure_ebur128(dst_wav)
    # 兼容 ebur128 输出字段
    meta = probe_audio(dst_wav)
    return {
        "loudnorm_pass1": stats,
        "ebur128_final": ebur,
        "ffprobe": meta,
    }


def mix_hybrid_orig(
    ai_vocals: Path,
    orig_inst: Path,
    dst_mix: Path,
    vocal_gain_db: float = 0.5,
    inst_gain_db: float = 0.0,
    tempo_ratio: float = 1.0,
    vocal_delay_ms: float = 0.0,
    reverb_mix: float = 0.14,
) -> None:
    v_filters = [
        "highpass=f=88:poles=2",
        "equalizer=f=240:t=q:w=1.4:g=-2.0",
        "equalizer=f=3600:t=q:w=1.2:g=2.2",
        "equalizer=f=7200:t=q:w=2.0:g=-1.5",
        "acompressor=threshold=-20dB:ratio=3.0:attack=8:release=90:knee=3:makeup=2.5",
    ]
    if abs(tempo_ratio - 1.0) > 1e-4:
        v_filters.append(f"rubberband=tempo={tempo_ratio:.6f}:pitch=1.0")
    if vocal_delay_ms > 0.5:
        d = int(round(vocal_delay_ms))
        v_filters.append(f"adelay={d}|{d}")
    if reverb_mix > 0.001:
        # 轻巧板式短尾空间感，让干声融回原曲伴奏
        d1, d2 = 42, 78
        w1 = round(0.55 * reverb_mix, 3)
        w2 = round(0.35 * reverb_mix, 3)
        v_filters.append(f"aecho=0.92:0.86:{d1}|{d2}:{w1}|{w2}")
    v_filters.append(f"volume={vocal_gain_db}dB")

    v_chain = ",".join(v_filters)
    i_chain = f"equalizer=f=2800:t=q:w=1.0:g=-1.3,volume={inst_gain_db}dB"

    filter_complex = (
        f"[0:a]{v_chain}[voc];"
        f"[1:a]{i_chain}[ins];"
        f"[voc][ins]amix=inputs=2:duration=longest:normalize=0:dropout_transition=0,"
        f"alimiter=limit=0.96[out]"
    )
    run_cmd([
        "ffmpeg", "-y", "-v", "error",
        "-i", str(ai_vocals),
        "-i", str(orig_inst),
        "-filter_complex", filter_complex,
        "-map", "[out]",
        "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le",
        str(dst_mix),
    ])


def mix_hybrid_blend(
    ai_full: Path,
    orig_drums: Path,
    orig_bass: Path,
    dst_mix: Path,
    ai_gain_db: float = 0.0,
    drums_gain_db: float = -7.5,
    bass_gain_db: float = -9.0,
    ai_vocals: Path | None = None,
    vocals_boost_db: float = -10.0,
) -> None:
    if ai_vocals and ai_vocals.exists():
        fc = (
            f"[0:a]volume={ai_gain_db}dB[ai];"
            f"[1:a]highpass=f=45,equalizer=f=90:t=q:w=1.2:g=1.2,volume={drums_gain_db}dB[dr];"
            f"[2:a]lowpass=f=240,volume={bass_gain_db}dB[ba];"
            f"[3:a]highpass=f=180,equalizer=f=3600:t=q:w=1.2:g=2.0,volume={vocals_boost_db}dB[vb];"
            f"[ai][dr][ba][vb]amix=inputs=4:duration=first:normalize=0,alimiter=limit=0.96[out]"
        )
        inputs = ["-i", str(ai_full), "-i", str(orig_drums), "-i", str(orig_bass), "-i", str(ai_vocals)]
    else:
        fc = (
            f"[0:a]volume={ai_gain_db}dB[ai];"
            f"[1:a]highpass=f=45,equalizer=f=90:t=q:w=1.2:g=1.2,volume={drums_gain_db}dB[dr];"
            f"[2:a]lowpass=f=240,volume={bass_gain_db}dB[ba];"
            f"[ai][dr][ba]amix=inputs=3:duration=first:normalize=0,alimiter=limit=0.96[out]"
        )
        inputs = ["-i", str(ai_full), "-i", str(orig_drums), "-i", str(orig_bass)]

    run_cmd([
        "ffmpeg", "-y", "-v", "error",
        *inputs,
        "-filter_complex", fc,
        "-map", "[out]",
        "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le",
        str(dst_mix),
    ])


def export_final_stems(src_master: Path, stem_cache_dir: Path, dst_vocals: Path, dst_inst: Path) -> dict[str, Path]:
    stems = separate_with_demucs(src_master, stem_cache_dir)
    run_cmd([
        "ffmpeg", "-y", "-v", "error", "-i", str(stems["vocals"]),
        "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", str(dst_vocals),
    ])
    sum_instrumental(stems, dst_inst)
    return stems


def main() -> None:
    parser = argparse.ArgumentParser(description="混音与 -14 LUFS 48kHz/24-bit 母带输出")
    parser.add_argument("--mode", choices=["full_master", "hybrid_orig", "hybrid_blend"], required=True)
    parser.add_argument("--ai-track", type=Path, help="AI 生成全曲文件（flac/wav）")
    parser.add_argument("--ai-vocals", type=Path, default=None, help="可选：已分离的 AI 干声")
    parser.add_argument("--orig-inst", type=Path, default=PROJECT_ROOT / "assets/audio/stems/instrumental.wav")
    parser.add_argument("--orig-drums", type=Path, default=PROJECT_ROOT / "assets/audio/stems/drums.wav")
    parser.add_argument("--orig-bass", type=Path, default=PROJECT_ROOT / "assets/audio/stems/bass.wav")
    parser.add_argument("--vocal-gain-db", type=float, default=0.5)
    parser.add_argument("--inst-gain-db", type=float, default=0.0)
    parser.add_argument("--drums-gain-db", type=float, default=-7.5)
    parser.add_argument("--bass-gain-db", type=float, default=-9.0)
    parser.add_argument("--vocals-boost-db", type=float, default=-10.0)
    parser.add_argument("--tempo-ratio", type=float, default=1.0)
    parser.add_argument("--vocal-delay-ms", type=float, default=0.0)
    parser.add_argument("--reverb-mix", type=float, default=0.14)
    parser.add_argument("--presence-db", type=float, default=1.6)
    parser.add_argument("--air-db", type=float, default=1.8)
    parser.add_argument("--target-lufs", type=float, default=-14.0)
    parser.add_argument("--target-tp", type=float, default=-1.2)
    parser.add_argument("--skip-final-demucs", action="store_true")
    parser.add_argument("--out-dir", type=Path, default=FINAL_DIR)
    parser.add_argument("--tag", default="final", help="输出文件前缀（默认 final；试听对比可设 cand_a 等）")
    args = parser.parse_args()

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp_mix = out_dir / f"_tmp_{args.tag}_mix.wav"
    dst_wav = out_dir / (f"{args.tag}_master_48k.wav" if args.tag == "final" else f"{args.tag}_48k.wav")
    dst_mp3 = out_dir / (f"{args.tag}_master_preview.mp3" if args.tag == "final" else f"{args.tag}_preview.mp3")

    if args.mode == "full_master":
        if not args.ai_track or not args.ai_track.exists():
            raise FileNotFoundError(f"缺少 --ai-track: {args.ai_track}")
        shutil.copy2(args.ai_track, tmp_mix)
    elif args.mode == "hybrid_orig":
        if not args.ai_vocals or not args.ai_vocals.exists():
            raise FileNotFoundError(f"hybrid_orig 需要 --ai-vocals: {args.ai_vocals}")
        mix_hybrid_orig(
            args.ai_vocals, args.orig_inst, tmp_mix,
            vocal_gain_db=args.vocal_gain_db,
            inst_gain_db=args.inst_gain_db,
            tempo_ratio=args.tempo_ratio,
            vocal_delay_ms=args.vocal_delay_ms,
            reverb_mix=args.reverb_mix,
        )
    elif args.mode == "hybrid_blend":
        if not args.ai_track or not args.ai_track.exists():
            raise FileNotFoundError(f"hybrid_blend 需要 --ai-track: {args.ai_track}")
        mix_hybrid_blend(
            args.ai_track, args.orig_drums, args.orig_bass, tmp_mix,
            ai_gain_db=0.0,
            drums_gain_db=args.drums_gain_db,
            bass_gain_db=args.bass_gain_db,
            ai_vocals=args.ai_vocals,
            vocals_boost_db=args.vocals_boost_db,
        )

    master_info = apply_master_chain(
        tmp_mix, dst_wav, dst_mp3,
        target_i=args.target_lufs,
        target_tp=args.target_tp,
        presence_db=args.presence_db,
        air_db=args.air_db,
    )
    tmp_mix.unlink(missing_ok=True)

    stem_info: dict[str, str] = {}
    if args.tag == "final" and not args.skip_final_demucs:
        stem_cache = PROJECT_ROOT / "assets" / "audio" / "generated" / "_final_demucs_cache"
        dst_vocals = out_dir / "final_vocals.wav"
        dst_inst = out_dir / "final_instrumental.wav"
        stems = export_final_stems(dst_wav, stem_cache, dst_vocals, dst_inst)
        stem_info = {
            "final_vocals": str(dst_vocals),
            "final_instrumental": str(dst_inst),
            "demucs_drums": str(stems["drums"]),
            "demucs_bass": str(stems["bass"]),
            "demucs_other": str(stems["other"]),
        }

    metrics = {
        "mode": args.mode,
        "tag": args.tag,
        "ai_track": str(args.ai_track) if args.ai_track else None,
        "ai_vocals": str(args.ai_vocals) if args.ai_vocals else None,
        "output_wav": str(dst_wav),
        "output_mp3": str(dst_mp3),
        "stems": stem_info,
        **master_info,
    }
    metrics_path = out_dir / (f"master_metrics.json" if args.tag == "final" else f"{args.tag}_metrics.json")
    metrics_path.write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")

    eb = master_info["ebur128_final"]
    dur = float(master_info["ffprobe"]["format"]["duration"])
    print(
        f"[DONE] {dst_wav.name} | 时长={dur:.2f}s | I={eb['integrated_lufs']} LUFS | "
        f"TP={eb['true_peak_dbtp']} dBTP | LRA={eb['lra_lu']} LU"
    )


if __name__ == "__main__":
    main()
