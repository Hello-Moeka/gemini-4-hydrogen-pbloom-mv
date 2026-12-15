#!/usr/bin/env python3
"""23.2s 副歌切片快速 A/B 验证脚本（A1 混音 Img2Img vs A2 干声 Img2Img + 原版伴奏回贴）。"""

from __future__ import annotations

import json
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

COMFY_URL = "http://127.0.0.1:8188"
COMFY_OUTPUT_DIR = Path(r"E:\AI\ComfyUI\output")
PROJECT_ROOT = Path(__file__).resolve().parents[2]
SLICE_DIR = PROJECT_ROOT / "assets" / "audio" / "generated" / "ab_slice"

LYRICS_C1 = """[Pre-Chorus]
Gemini, please keep the future alive

[Chorus]
I'm upping my P-doom
'cause the dawn's going FOOM
Stepped past the Chinese room,
lit with Balmer plumes
See past the shoggoth's lies,
with my supernova eyes
"""

CAPTION_MIX = (
    "Uplifting euphoric synth-pop electronic pop-rock, 129 BPM, 4/4, Eb major. "
    "Crisp, bright, expressive female lead vocals with clear natural English pronunciation, "
    "soaring emotional chorus belt, driving synth bass, punchy kick drum, crisp snare, "
    "shimmering wide analog synth chords, polished radio-ready studio mix, zero distortion."
)

CAPTION_VOCAL = (
    "Solo isolated female pop lead vocal acapella stem, 129 BPM, Eb major. "
    "Crisp, bright, expressive soaring female singing voice with crystal-clear English diction "
    "and exact melodic pitch contours, clean dry studio vocal recording, no instruments, "
    "no drums, no bass, no backing track, zero distortion."
)


def http_json(url: str, payload: dict[str, Any] | None = None, timeout: int = 30) -> dict[str, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"} if data else {},
        method="POST" if data else "GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def wait_for_prompt(prompt_id: str, timeout_sec: int = 300) -> dict[str, Any]:
    t0 = time.time()
    while time.time() - t0 < timeout_sec:
        hist = http_json(f"{COMFY_URL}/history/{prompt_id}", timeout=15)
        if prompt_id in hist:
            entry = hist[prompt_id]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI 失败 ({prompt_id}): {json.dumps(status, ensure_ascii=False)}")
            if status.get("completed", False) or entry.get("outputs"):
                return entry
        time.sleep(2)
    raise TimeoutError(f"超时: {prompt_id}")


def build_img2img_wf(
    ref_audio: str,
    caption: str,
    lyrics: str,
    denoise: float,
    cfg: float,
    shift: float,
    steps: int,
    seed: int,
    prefix: str,
    duration: float = 23.2,
    use_ref_timbre: bool = True,
    sampler: str = "euler",
) -> dict[str, Any]:
    pos_node = "7" if use_ref_timbre else "6"
    wf: dict[str, Any] = {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "acestep_v1.5_xl_sft_bf16.safetensors", "weight_dtype": "default"}},
        "2": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["1", 0], "shift": float(shift), "sampling": "flow"}},
        "3": {"class_type": "DualCLIPLoader", "inputs": {"clip_name1": "qwen_0.6b_ace15.safetensors", "clip_name2": "qwen_4b_ace15.safetensors", "type": "ace", "device": "default"}},
        "4": {"class_type": "VAELoader", "inputs": {"vae_name": "ace_1.5_vae.safetensors"}},
        "5": {"class_type": "LoadAudio", "inputs": {"audio": ref_audio}},
        "12": {"class_type": "VAEEncodeAudio", "inputs": {"audio": ["5", 0], "vae": ["4", 0]}},
        "6": {
            "class_type": "TextEncodeAceStepAudio1.5",
            "inputs": {
                "clip": ["3", 0],
                "tags": caption,
                "lyrics": lyrics,
                "seed": int(seed),
                "bpm": 129,
                "duration": float(duration),
                "timesignature": "4",
                "language": "en",
                "keyscale": "Eb major",
                "generate_audio_codes": False,
                "cfg_scale": 2.0,
                "temperature": 0.85,
                "top_p": 0.9,
                "top_k": 0,
                "min_p": 0.0,
            },
        },
        "7": {"class_type": "ReferenceTimbreAudio", "inputs": {"conditioning": ["6", 0], "latent": ["12", 0]}},
        "8": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": [pos_node, 0]}},
        "10": {
            "class_type": "KSampler",
            "inputs": {
                "model": ["2", 0],
                "seed": int(seed),
                "steps": int(steps),
                "cfg": float(cfg),
                "sampler_name": sampler,
                "scheduler": "simple",
                "positive": [pos_node, 0],
                "negative": ["8", 0],
                "latent_image": ["12", 0],
                "denoise": float(denoise),
            },
        },
        "11": {"class_type": "VAEDecodeAudio", "inputs": {"samples": ["10", 0], "vae": ["4", 0]}},
        "13": {"class_type": "SaveAudio", "inputs": {"audio": ["11", 0], "filename_prefix": prefix}},
    }
    return wf


def to_mp3(src: Path, dst: Path) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(src), "-codec:a", "libmp3lame", "-b:a", "192k", "-ar", "48000", "-ac", "2", str(dst)],
        check=True,
    )


def mix_with_orig_inst(voc_src: Path, inst_src: Path, dst_wav: Path, dst_mp3: Path, voc_gain_db: float = 0.0) -> None:
    fc = f"[0:a]highpass=f=90,volume={voc_gain_db}dB[v];[1:a]volume=0dB[i];[v][i]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=0.95[out]"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(voc_src), "-i", str(inst_src), "-filter_complex", fc, "-map", "[out]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", str(dst_wav)],
        check=True,
    )
    to_mp3(dst_wav, dst_mp3)


def run_job(name: str, wf: dict[str, Any], mix_inst: bool = False) -> dict[str, Any]:
    t0 = time.time()
    try:
        resp = http_json(f"{COMFY_URL}/prompt", {"prompt": wf}, timeout=30)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{name} HTTP {e.code}: {e.read().decode('utf-8', errors='replace')}") from e
    pid = resp["prompt_id"]
    entry = wait_for_prompt(pid)
    elapsed = round(time.time() - t0, 2)

    audio_info = None
    for node_out in entry.get("outputs", {}).values():
        if node_out.get("audio"):
            audio_info = node_out["audio"][0]
            break
    if not audio_info:
        raise RuntimeError(f"{name} 无音频输出")

    src = COMFY_OUTPUT_DIR / audio_info.get("subfolder", "") / audio_info["filename"]
    dst_flac = SLICE_DIR / f"{name}.flac"
    dst_mp3 = SLICE_DIR / f"{name}.mp3"
    shutil.copy2(src, dst_flac)
    to_mp3(dst_flac, dst_mp3)

    out_mix = None
    if mix_inst:
        inst = SLICE_DIR / "orig_inst_c1_23s.wav"
        mix_wav = SLICE_DIR / f"{name}_remix.wav"
        mix_mp3 = SLICE_DIR / f"{name}_remix.mp3"
        mix_with_orig_inst(dst_flac, inst, mix_wav, mix_mp3, voc_gain_db=0.5)
        out_mix = str(mix_mp3)

    print(f"[OK] {name} | 耗时={elapsed}s | mp3={dst_mp3.name}" + (f" | remix={Path(out_mix).name}" if out_mix else ""))
    return {"name": name, "elapsed_sec": elapsed, "flac": str(dst_flac), "mp3": str(dst_mp3), "remix_mp3": out_mix}


def main() -> None:
    SLICE_DIR.mkdir(parents=True, exist_ok=True)
    jobs = [
        # 方案 A1：混音原曲 Latent Img2Img，测试 denoise 梯度
        ("a1_d038", "orig_c1_23s.wav", CAPTION_MIX, 0.38, 5.5, 1.0, 48, 1337, True, False),
        ("a1_d050", "orig_c1_23s.wav", CAPTION_MIX, 0.50, 5.5, 1.0, 48, 1337, True, False),
        ("a1_d062", "orig_c1_23s.wav", CAPTION_MIX, 0.62, 6.0, 1.0, 48, 1337, True, False),
        ("a1_d075", "orig_c1_23s.wav", CAPTION_MIX, 0.75, 6.0, 1.0, 48, 1337, True, False),
        # 方案 A2：纯原唱干声 Latent Img2Img -> 直接叠回 100% 原版无损伴奏
        ("a2_d050", "orig_voc_c1_23s.wav", CAPTION_VOCAL, 0.50, 5.5, 1.0, 48, 1337, True, True),
        ("a2_d065", "orig_voc_c1_23s.wav", CAPTION_VOCAL, 0.65, 6.0, 1.0, 48, 1337, True, True),
        ("a2_d080", "orig_voc_c1_23s.wav", CAPTION_VOCAL, 0.80, 6.0, 1.0, 48, 1337, True, True),
    ]
    results = []
    for name, ref, cap, den, cfg, shf, steps, seed, use_rt, mix_inst in jobs:
        wf = build_img2img_wf(ref, cap, LYRICS_C1, den, cfg, shf, steps, seed, f"h2_ab/{name}", use_ref_timbre=use_rt)
        results.append(run_job(name, wf, mix_inst=mix_inst))
    (SLICE_DIR / "ab_results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
