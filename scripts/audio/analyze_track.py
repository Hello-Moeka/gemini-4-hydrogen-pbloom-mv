#!/usr/bin/env python3
"""音频特征提取脚本：将任意歌曲/伴奏导出为 MV 渲染引擎可用的 JSON 时间轴特征。

用法：
    python scripts/audio/analyze_track.py --input assets/audio/original/song.wav --output data/audio_features.json [--stems assets/audio/stems] [--fps 30]

输出字段：
    - metadata: 路径、采样率、声道、时长、估算 BPM、拍号(假设4/4)、调性估算、帧率
    - beats: 拍点时间戳数组（秒）
    - downbeats: 小节重拍时间戳数组（每4拍）
    - onsets: 瞬态起音时间戳数组（秒）
    - sections: 粗粒度能量段落分段（起止时间与相对能量等级）
    - frames: 按目标 fps (默认30) 采样的逐帧特征（rms, bass/kick, mid/snare, high/hihat, spectral_centroid, onset_strength, vocal_rms）
      同时提供紧凑数组 `series`（同长度浮点数列表）便于前端高效 O(1) 查表。
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import librosa
import numpy as np
import soundfile as sf


KEY_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
# Krumhansl-Schmuckler 调性轮廓
MAJOR_PROFILE = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR_PROFILE = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def norm01(arr: np.ndarray, p_low: float = 1.0, p_high: float = 99.0) -> np.ndarray:
    if arr.size == 0:
        return arr
    lo = float(np.percentile(arr, p_low))
    hi = float(np.percentile(arr, p_high))
    if hi - lo < 1e-9:
        return np.zeros_like(arr, dtype=np.float32)
    return np.clip((arr - lo) / (hi - lo), 0.0, 1.0).astype(np.float32)


def band_energy_env(S_power: np.ndarray, freqs: np.ndarray, f_lo: float, f_hi: float) -> np.ndarray:
    mask = (freqs >= f_lo) & (freqs <= f_hi)
    if not np.any(mask):
        return np.zeros(S_power.shape[1], dtype=np.float32)
    band = np.sqrt(np.mean(S_power[mask, :], axis=0) + 1e-12)
    return norm01(band)


def estimate_key(y: np.ndarray, sr: int) -> str:
    try:
        chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
        mean_chroma = np.mean(chroma, axis=1)
        if np.linalg.norm(mean_chroma) < 1e-8:
            return "Unknown"
        best_score = -1e9
        best_key = "Unknown"
        for i in range(12):
            maj = np.corrcoef(mean_chroma, np.roll(MAJOR_PROFILE, i))[0, 1]
            if maj > best_score:
                best_score = maj
                best_key = f"{KEY_NAMES[i]} major"
            mn = np.corrcoef(mean_chroma, np.roll(MINOR_PROFILE, i))[0, 1]
            if mn > best_score:
                best_score = mn
                best_key = f"{KEY_NAMES[i]} minor"
        return best_key
    except Exception:
        return "Unknown"


def build_sections(times: np.ndarray, rms: np.ndarray, window_sec: float = 8.0) -> list[dict[str, Any]]:
    duration = float(times[-1]) if times.size > 0 else 0.0
    if duration <= 0.0:
        return []
    n_win = max(1, int(math.ceil(duration / window_sec)))
    sections: list[dict[str, Any]] = []
    for i in range(n_win):
        t0 = round(i * window_sec, 3)
        t1 = round(min(duration, (i + 1) * window_sec), 3)
        mask = (times >= t0) & (times <= t1)
        energy = float(np.mean(rms[mask])) if np.any(mask) else 0.0
        peak = float(np.max(rms[mask])) if np.any(mask) else 0.0
        level = "quiet" if energy < 0.25 else ("build" if energy < 0.55 else ("drive" if energy < 0.78 else "climax"))
        sections.append({
            "index": i,
            "start": t0,
            "end": t1,
            "meanEnergy": round(energy, 4),
            "peakEnergy": round(peak, 4),
            "level": level,
        })
    return sections


def resample_env(src_times: np.ndarray, src_vals: np.ndarray, dst_times: np.ndarray) -> np.ndarray:
    if src_times.size == 0 or src_vals.size == 0:
        return np.zeros_like(dst_times, dtype=np.float32)
    return np.interp(dst_times, src_times, src_vals, left=0.0, right=0.0).astype(np.float32)


def round_list(arr: np.ndarray, digits: int = 4) -> list[float]:
    return [round(float(x), digits) for x in arr]


def analyze_audio(
    input_path: Path,
    output_path: Path,
    stems_dir: Path | None = None,
    fps: int = 30,
    sr_target: int = 22050,
    hop_length: int = 512,
) -> dict[str, Any]:
    if not input_path.exists():
        raise FileNotFoundError(f"输入音频不存在: {input_path}")

    info = sf.info(str(input_path))
    y, sr = librosa.load(str(input_path), sr=sr_target, mono=True)
    duration = float(len(y) / sr)

    # STFT 功率谱与分频能量（用于 Kick / Snare / Hi-hat / 能量驱动）
    n_fft = 2048
    stft_mag = np.abs(librosa.stft(y, n_fft=n_fft, hop_length=hop_length))
    stft_pow = stft_mag ** 2
    freqs = librosa.fft_frequencies(sr=sr, n_fft=n_fft)
    frame_times = librosa.frames_to_time(np.arange(stft_mag.shape[1]), sr=sr, hop_length=hop_length)

    rms_raw = librosa.feature.rms(S=stft_mag, frame_length=n_fft, hop_length=hop_length)[0]
    rms_norm = norm01(rms_raw)

    centroid_raw = librosa.feature.spectral_centroid(S=stft_mag, sr=sr, freq=freqs)[0]
    centroid_norm = norm01(centroid_raw)

    # 频率子带：
    # kick: 35–130 Hz (底鼓/超低音)
    # snare: 180–2800 Hz (军鼓主体与击打瞬态)
    # hihat: 5500–10500 Hz (踩镲与高频空气感)
    kick_env = band_energy_env(stft_pow, freqs, 35.0, 130.0)
    snare_env = band_energy_env(stft_pow, freqs, 180.0, 2800.0)
    hihat_env = band_energy_env(stft_pow, freqs, 5500.0, min(10500.0, sr * 0.49))

    # 瞬态与拍点检测
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
    onset_norm = norm01(onset_env)
    onset_frames = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, hop_length=hop_length, backtrack=False)
    onsets = [round(float(t), 4) for t in librosa.frames_to_time(onset_frames, sr=sr, hop_length=hop_length)]

    tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr, hop_length=hop_length)
    bpm = float(np.atleast_1d(tempo)[0]) if np.size(tempo) > 0 else 0.0
    beats = [round(float(t), 4) for t in librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop_length)]
    downbeats = [beats[i] for i in range(0, len(beats), 4)]

    # 若有 Demucs 分轨，提取精准的 vocal_rms / drum_kick / bass_rms
    vocal_env_src: np.ndarray | None = None
    vocal_times_src: np.ndarray | None = None
    if stems_dir is not None and stems_dir.exists():
        vocal_path = stems_dir / "vocals.wav"
        if vocal_path.exists():
            yv, srv = librosa.load(str(vocal_path), sr=sr_target, mono=True)
            Sv = np.abs(librosa.stft(yv, n_fft=n_fft, hop_length=hop_length))
            vocal_env_src = norm01(librosa.feature.rms(S=Sv, frame_length=n_fft, hop_length=hop_length)[0])
            vocal_times_src = librosa.frames_to_time(np.arange(Sv.shape[1]), sr=srv, hop_length=hop_length)
        drums_path = stems_dir / "drums.wav"
        if drums_path.exists():
            yd, _ = librosa.load(str(drums_path), sr=sr_target, mono=True)
            Sd = np.abs(librosa.stft(yd, n_fft=n_fft, hop_length=hop_length)) ** 2
            kick_env = band_energy_env(Sd, freqs, 35.0, 140.0)
            snare_env = band_energy_env(Sd, freqs, 180.0, 2800.0)
            hihat_env = band_energy_env(Sd, freqs, 5500.0, min(10500.0, sr * 0.49))

    # 重采样到渲染帧率 (默认 30fps)
    n_frames = max(1, int(math.ceil(duration * fps)))
    dst_times = np.arange(n_frames, dtype=np.float32) / float(fps)

    # 匹配 onset_env 时间轴
    onset_times = librosa.frames_to_time(np.arange(onset_norm.shape[0]), sr=sr, hop_length=hop_length)

    s_rms = resample_env(frame_times, rms_norm, dst_times)
    s_kick = resample_env(frame_times, kick_env, dst_times)
    s_snare = resample_env(frame_times, snare_env, dst_times)
    s_hihat = resample_env(frame_times, hihat_env, dst_times)
    s_centroid = resample_env(frame_times, centroid_norm, dst_times)
    s_onset = resample_env(onset_times, onset_norm, dst_times)
    if vocal_env_src is not None and vocal_times_src is not None:
        s_vocal = resample_env(vocal_times_src, vocal_env_src, dst_times)
        vocal_source = "stem:vocals.wav"
    else:
        # 无独立人声轨时使用中频段 (300–3400Hz) 作为近似代理
        vocal_proxy = band_energy_env(stft_pow, freqs, 300.0, 3400.0)
        s_vocal = resample_env(frame_times, vocal_proxy, dst_times)
        vocal_source = "proxy:midband_300_3400Hz"

    result: dict[str, Any] = {
        "schemaVersion": "1.0",
        "metadata": {
            "sourcePath": str(input_path.resolve()),
            "sampleRate": int(info.samplerate),
            "channels": int(info.channels),
            "subtype": info.subtype,
            "duration": round(duration, 4),
            "fps": fps,
            "totalFrames": n_frames,
            "bpm": round(bpm, 2),
            "timeSignature": "4/4",
            "estimatedKey": estimate_key(y, sr),
            "vocalSource": vocal_source,
            "analysisSampleRate": sr,
            "hopLength": hop_length,
        },
        "beats": beats,
        "downbeats": downbeats,
        "onsets": onsets,
        "sections": build_sections(dst_times, s_rms, window_sec=8.0),
        "series": {
            "rms": round_list(s_rms),
            "kick": round_list(s_kick),
            "snare": round_list(s_snare),
            "hihat": round_list(s_hihat),
            "spectralCentroid": round_list(s_centroid),
            "onset": round_list(s_onset),
            "vocalRms": round_list(s_vocal),
        },
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="提取音频特征 JSON 供 MV 渲染引擎驱动")
    parser.add_argument("--input", "-i", required=True, type=Path, help="输入音频文件 (wav/mp3/flac 等)")
    parser.add_argument("--output", "-o", default=Path("data/audio_features.json"), type=Path, help="输出 JSON 路径")
    parser.add_argument("--stems", "-s", default=None, type=Path, help="可选 Demucs 分轨目录 (含 vocals.wav / drums.wav)")
    parser.add_argument("--fps", type=int, default=30, help="特征采样帧率 (默认 30)")
    args = parser.parse_args()

    res = analyze_audio(args.input, args.output, stems_dir=args.stems, fps=args.fps)
    m = res["metadata"]
    print(
        f"[OK] 已生成 {args.output} | 时长={m['duration']}s | BPM={m['bpm']} | 调性={m['estimatedKey']} "
        f"| 拍点数={len(res['beats'])} | 帧数={m['totalFrames']} ({m['fps']}fps) | 人声来源={m['vocalSource']}"
    )


if __name__ == "__main__":
    main()
