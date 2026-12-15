#!/usr/bin/env python3
"""ComfyUI 音频生成管线：ACE-Step 1.5 XL SFT (Cover 语义骨架翻唱) + MiniMax Music 3 INT8。

功能：
  - 从 data/lyrics_draft.json 读取全部 45 句 en_singable，自动组装无舞台提示括号的纯净唱词
  - 调用本地 ComfyUI (127.0.0.1:8188) 执行多组 A/B 候选生成
  - 将无损 FLAC 输出拷贝到 assets/audio/generated/，并转码 192kbps MP3 便于实听质检
  - 记录每个候选的完整工作流参数、耗时、采样率与时长到 manifest JSON

用法：
  python scripts/audio/produce_vocals.py --candidates ace_c1,ace_c2,ace_c3,ace_c4
  python scripts/audio/produce_vocals.py --candidates mm3_c1
  python scripts/audio/produce_vocals.py --candidates custom --seed 999 --cfg 5.5 --shift 2.5 --ref im_upping_my_pdoom.wav
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

COMFY_URL = "http://127.0.0.1:8188"
COMFY_INPUT_DIR = Path(r"E:\AI\ComfyUI\input")
COMFY_OUTPUT_DIR = Path(r"E:\AI\ComfyUI\output")
PROJECT_ROOT = Path(__file__).resolve().parents[2]
LYRICS_JSON = PROJECT_ROOT / "data" / "lyrics_draft.json"
OUT_DIR = PROJECT_ROOT / "assets" / "audio" / "generated"

DEFAULT_CAPTION = (
    "Uplifting euphoric synth-pop meets anthemic electronic synth-rock, 129 BPM, 4/4, Eb major. "
    "Crisp, bright, charismatic expressive female lead vocals with clear English diction and natural breath, "
    "playful confidence in the verses, soaring emotional belt and layered octave harmonies in the choruses, "
    "tight staccato rhythmic delivery in the bridge starting with a three-hit stutter hook, "
    "dramatic brief quiet pause before an explosive anthemic final chorus flowing into a shimmering vocal-chop outro. "
    "Shimmering arpeggiated analog synthesizers, punchy four-on-the-floor kick drums, crisp gated snares, "
    "driving melodic synth bass, crystalline glass pads, wide stereo vocal delay, heroic festival synth chords. "
    "Ultra-clean modern studio mix, lead vocals upfront and crystal clear, goosebump-inducing sci-fi dawn atmosphere."
)

# 明确告知模型演唱节奏感的分段标签映射
SECTION_HEADERS = {
    "Verse 1": "[Verse 1]",
    "Pre-Chorus 1": "[Pre-Chorus]",
    "Chorus 1": "[Chorus]",
    "Verse 2": "[Verse 2]",
    "Pre-Chorus 2": "[Pre-Chorus]",
    "Chorus 2": "[Chorus]",
    "Verse 3": "[Verse 3]",
    "Pre-Chorus 3": "[Pre-Chorus]",
    "Chorus 3": "[Chorus]",
    "Bridge (Outro)": "[Bridge]",
    "Final Chorus": "[Final Chorus]",
}

CLEAN_CAPTION = (
    "Uplifting euphoric synth-pop meets anthemic electronic pop-rock, 129 BPM, 4/4, Eb major. "
    "Warm, crystal-clear, bright expressive female lead vocals with crisp natural English pronunciation, "
    "smooth melodic phrasing in the verses, soaring powerful emotional belt with wide lush harmonies in the choruses, "
    "clean energetic bridge building into a brief quiet breath pause, then a massive triumphant radiant final chorus "
    "and graceful melodic synth outro. Smooth lush analog synth pads, bright shimmering chords, punchy kick drum, "
    "crisp snare, warm driving melodic synth bass, subtle piano sparkles, polished wide stereo radio-ready studio mix. "
    "Upfront clean lead vocals, zero distortion, luminous uplifting sci-fi dawn atmosphere."
)

SILKY_I2I_CAPTION = (
    "Uplifting euphoric synth-pop meets anthemic electronic pop-rock, 129 BPM, 4/4, Eb major. "
    "Clean silky distortion-free female lead vocals, zero clipping, balanced warm bright dynamics, "
    "catchy crisp natural English diction, playful confidence in verses, soaring anthemic chorus belt with lush octave harmonies, "
    "clean rhythmic bridge with brief quiet breath pause before a radiant triumphant final chorus and melodic vocal outro. "
    "Punchy clean kick drum, crisp snare, smooth driving synth bass, shimmering analog synth chords, studio-mastered clarity."
)

PRESETS: dict[str, dict[str, Any]] = {
    "ace_c1": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover | neg=ref_timbre | cfg=4.5 | shift=3.0 | steps=45 | seed=4201",
        "seed": 4201,
        "steps": 45,
        "cfg": 4.5,
        "shift": 3.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav",
        "stutter_o1": True,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_c2": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover | neg=text_encode | cfg=5.0 | shift=3.0 | steps=45 | seed=4201",
        "seed": 4201,
        "steps": 45,
        "cfg": 5.0,
        "shift": 3.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "text_encode",
        "ref_audio": "im_upping_my_pdoom.wav",
        "stutter_o1": True,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_c3": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover | neg=ref_timbre | cfg=6.5 | shift=2.0 | steps=50 | seed=1337",
        "seed": 1337,
        "steps": 50,
        "cfg": 6.5,
        "shift": 2.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav",
        "stutter_o1": True,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_c4": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover | neg=text_encode | cfg=3.5 | shift=1.73 | steps=50 | seed=8848",
        "seed": 8848,
        "steps": 50,
        "cfg": 3.5,
        "shift": 1.73,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "text_encode",
        "ref_audio": "im_upping_my_pdoom.wav",
        "stutter_o1": True,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_c5": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover CLEAN | neg=ref_timbre | cfg=7.5 | shift=1.0 | steps=60 | euler | seed=1337",
        "seed": 1337,
        "steps": 60,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_c6": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover CLEAN | neg=ref_timbre | cfg=8.0 | shift=1.0 | steps=64 | euler_ancestral | seed=2026",
        "seed": 2026,
        "steps": 64,
        "cfg": 8.0,
        "shift": 1.0,
        "sampler": "euler_ancestral",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_c7": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover CLEAN | neg=ref_timbre | cfg=7.0 | shift=1.5 | steps=60 | dpmpp_2m | seed=7777",
        "seed": 7777,
        "steps": 60,
        "cfg": 7.0,
        "shift": 1.5,
        "sampler": "dpmpp_2m",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_c8": {
        "engine": "ace15",
        "desc": "ACE15 XL SFT Cover CLEAN (INST REF) | neg=ref_timbre | cfg=7.5 | shift=1.0 | steps=60 | euler | seed=1337",
        "seed": 1337,
        "steps": 60,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "instrumental.wav",
        "stutter_o1": False,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_i1": {
        "engine": "ace15",
        "desc": "ACE15 INST REF | cfg=7.0 | shift=1.0 | steps=60 | euler | seed=101",
        "seed": 101,
        "steps": 60,
        "cfg": 7.0,
        "shift": 1.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "instrumental.wav",
        "stutter_o1": False,
        "include_outro_chops": True,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_i2": {
        "engine": "ace15",
        "desc": "ACE15 INST REF | cfg=8.0 | shift=1.0 | steps=64 | euler | seed=2026",
        "seed": 2026,
        "steps": 64,
        "cfg": 8.0,
        "shift": 1.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "instrumental.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_i3": {
        "engine": "ace15",
        "desc": "ACE15 INST REF | cfg=7.5 | shift=1.0 | steps=60 | euler_ancestral | seed=7777",
        "seed": 7777,
        "steps": 60,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "euler_ancestral",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "instrumental.wav",
        "stutter_o1": False,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_i4": {
        "engine": "ace15",
        "desc": "ACE15 INST REF | cfg=7.5 | shift=1.0 | steps=64 | dpmpp_2m | seed=31415",
        "seed": 31415,
        "steps": 64,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "dpmpp_2m",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "instrumental.wav",
        "stutter_o1": False,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_soft1": {
        "engine": "ace15",
        "desc": "ACE15 SOFT MELODY REF (inst + -10dB LPF1600 vocals) | cfg=7.5 | shift=1.0 | steps=60 | euler | seed=1337",
        "seed": 1337,
        "steps": 60,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "inst_plus_soft_melody.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_soft2": {
        "engine": "ace15",
        "desc": "ACE15 SOFT MELODY REF | cfg=7.5 | shift=1.0 | steps=60 | euler_ancestral | seed=7777",
        "seed": 7777,
        "steps": 60,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "euler_ancestral",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "inst_plus_soft_melody.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_soft3": {
        "engine": "ace15",
        "desc": "ACE15 SOFT MELODY REF | cfg=8.0 | shift=1.0 | steps=64 | euler | seed=2026",
        "seed": 2026,
        "steps": 64,
        "cfg": 8.0,
        "shift": 1.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "inst_plus_soft_melody.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_med1": {
        "engine": "ace15",
        "desc": "ACE15 MED MELODY REF (inst + -6.5dB LPF2200 vocals) | cfg=7.5 | shift=1.0 | steps=60 | euler | seed=1337",
        "seed": 1337,
        "steps": 60,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "euler",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "inst_plus_med_melody.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "ace_med2": {
        "engine": "ace15",
        "desc": "ACE15 MED MELODY REF (inst + -6.5dB LPF2200 vocals) | cfg=7.5 | shift=1.0 | steps=60 | euler_ancestral | seed=4201",
        "seed": 4201,
        "steps": 60,
        "cfg": 7.5,
        "shift": 1.0,
        "sampler": "euler_ancestral",
        "scheduler": "simple",
        "neg_from": "ref_timbre",
        "ref_audio": "inst_plus_med_melody.wav",
        "stutter_o1": True,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.7,
        "bpm": 129,
        "keyscale": "Eb major",
    },
    "mm3_c1": {
        "engine": "minimax3",
        "desc": "MiniMax Music 3 INT8 | fresh synthesis | cfg=1.7 | ar_cfg=1.5 | steps=30 | seed=2026",
        "seed": 2026,
        "steps": 30,
        "cfg": 1.7,
        "ar_cfg": 1.5,
        "top_k": 50,
        "sampler": "euler",
        "scheduler": "simple",
        "stutter_o1": False,
        "include_outro_chops": False,
        "caption": CLEAN_CAPTION,
        "duration": 156.72,
    },
    # ====== A1 正式全曲 Latent Img2Img 黄金矩阵（用户 #62 拍板） ======
    "i2i_d77_s1337": {
        "engine": "ace15_i2i",
        "desc": "ACE15 Img2Img | denoise=0.77 | cfg=5.8 | shift=1.0 | steps=64 | euler | seed=1337",
        "seed": 1337, "steps": 64, "cfg": 5.8, "shift": 1.0, "denoise": 0.77,
        "sampler": "euler", "scheduler": "simple", "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav", "stutter_o1": True, "outro_show_only": True,
        "caption": SILKY_I2I_CAPTION, "duration": 156.7, "bpm": 129, "keyscale": "Eb major",
    },
    "i2i_d78_s4201": {
        "engine": "ace15_i2i",
        "desc": "ACE15 Img2Img | denoise=0.78 | cfg=5.8 | shift=1.0 | steps=64 | euler | seed=4201",
        "seed": 4201, "steps": 64, "cfg": 5.8, "shift": 1.0, "denoise": 0.78,
        "sampler": "euler", "scheduler": "simple", "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav", "stutter_o1": True, "outro_show_only": True,
        "caption": SILKY_I2I_CAPTION, "duration": 156.7, "bpm": 129, "keyscale": "Eb major",
    },
    "i2i_d79_s7777": {
        "engine": "ace15_i2i",
        "desc": "ACE15 Img2Img | denoise=0.79 | cfg=6.0 | shift=1.0 | steps=64 | euler | seed=7777",
        "seed": 7777, "steps": 64, "cfg": 6.0, "shift": 1.0, "denoise": 0.79,
        "sampler": "euler", "scheduler": "simple", "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav", "stutter_o1": True, "outro_show_only": True,
        "caption": SILKY_I2I_CAPTION, "duration": 156.7, "bpm": 129, "keyscale": "Eb major",
    },
    "i2i_d80_s2026": {
        "engine": "ace15_i2i",
        "desc": "ACE15 Img2Img | denoise=0.80 | cfg=5.6 | shift=1.0 | steps=64 | euler | seed=2026",
        "seed": 2026, "steps": 64, "cfg": 5.6, "shift": 1.0, "denoise": 0.80,
        "sampler": "euler", "scheduler": "simple", "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav", "stutter_o1": True, "outro_show_only": True,
        "caption": SILKY_I2I_CAPTION, "duration": 156.7, "bpm": 129, "keyscale": "Eb major",
    },
    "i2i_d78_ea": {
        "engine": "ace15_i2i",
        "desc": "ACE15 Img2Img | denoise=0.78 | cfg=5.8 | shift=1.0 | steps=64 | euler_ancestral | seed=1337",
        "seed": 1337, "steps": 64, "cfg": 5.8, "shift": 1.0, "denoise": 0.78,
        "sampler": "euler_ancestral", "scheduler": "simple", "neg_from": "ref_timbre",
        "ref_audio": "im_upping_my_pdoom.wav", "stutter_o1": True, "outro_show_only": True,
        "caption": SILKY_I2I_CAPTION, "duration": 156.7, "bpm": 129, "keyscale": "Eb major",
    },
}


def build_clean_lyrics(stutter_o1: bool = True, include_outro_chops: bool = True, outro_show_only: bool = False) -> str:
    data = json.loads(LYRICS_JSON.read_text(encoding="utf-8"))
    lines = data["lines"]
    assert len(lines) == 45, f"预期 45 句歌词，实际 {len(lines)}"

    blocks: list[str] = ["[Intro]"]
    current_section: str | None = None
    for row in lines:
        sec = row["section"]
        if sec != current_section:
            header = SECTION_HEADERS[sec]
            blocks.append(f"\n{header}")
            current_section = sec
        text = row["en_singable"].strip()
        if row["id"] == "O-1" and stutter_o1 and not text.lower().startswith("just-just-just"):
            text = "Just-Just-Just one proton, light the way!"
        blocks.append(text)

    if outro_show_only:
        blocks.append("\n[Outro]")
        blocks.append("Show-oh-oh, oh-oh-oh")
    elif include_outro_chops:
        blocks.append("\n[Outro]")
        blocks.append("Show-oh-oh, oh-oh-oh")
        blocks.append("P-bloom, X-high")

    return "\n".join(blocks).strip() + "\n"


def build_ace15_workflow(params: dict[str, Any], caption: str, lyrics: str, prefix: str) -> dict[str, Any]:
    neg_source = "7" if params["neg_from"] == "ref_timbre" else "6"
    wf: dict[str, Any] = {
        "1": {
            "class_type": "UNETLoader",
            "inputs": {
                "unet_name": "acestep_v1.5_xl_sft_bf16.safetensors",
                "weight_dtype": "default",
            },
        },
        "2": {
            "class_type": "ModelSamplingAuraFlow",
            "inputs": {
                "model": ["1", 0],
                "shift": float(params["shift"]),
                "sampling": "flow",
            },
        },
        "3": {
            "class_type": "DualCLIPLoader",
            "inputs": {
                "clip_name1": "qwen_0.6b_ace15.safetensors",
                "clip_name2": "qwen_4b_ace15.safetensors",
                "type": "ace",
                "device": "default",
            },
        },
        "4": {
            "class_type": "VAELoader",
            "inputs": {
                "vae_name": "ace_1.5_vae.safetensors",
            },
        },
        "5": {
            "class_type": "LoadAudio",
            "inputs": {
                "audio": params["ref_audio"],
            },
        },
        "12": {
            "class_type": "VAEEncodeAudio",
            "inputs": {
                "audio": ["5", 0],
                "vae": ["4", 0],
            },
        },
        "6": {
            "class_type": "TextEncodeAceStepAudio1.5",
            "inputs": {
                "clip": ["3", 0],
                "tags": caption,
                "lyrics": lyrics,
                "seed": int(params["seed"]),
                "bpm": int(params["bpm"]),
                "duration": float(params["duration"]),
                "timesignature": "4",
                "language": "en",
                "keyscale": params["keyscale"],
                "generate_audio_codes": False,
                "cfg_scale": 2.0,
                "temperature": 0.85,
                "top_p": 0.9,
                "top_k": 0,
                "min_p": 0.0,
            },
        },
        "7": {
            "class_type": "ReferenceTimbreAudio",
            "inputs": {
                "conditioning": ["6", 0],
                "latent": ["12", 0],
            },
        },
        "8": {
            "class_type": "ConditioningZeroOut",
            "inputs": {
                "conditioning": [neg_source, 0],
            },
        },
        "9": {
            "class_type": "EmptyAceStep1.5LatentAudio",
            "inputs": {
                "seconds": float(params["duration"]),
                "batch_size": 1,
            },
        },
        "10": {
            "class_type": "KSampler",
            "inputs": {
                "model": ["2", 0],
                "seed": int(params["seed"]),
                "steps": int(params["steps"]),
                "cfg": float(params["cfg"]),
                "sampler_name": params["sampler"],
                "scheduler": params["scheduler"],
                "positive": ["7", 0],
                "negative": ["8", 0],
                "latent_image": ["9", 0],
                "denoise": 1.0,
            },
        },
        "11": {
            "class_type": "VAEDecodeAudio",
            "inputs": {
                "samples": ["10", 0],
                "vae": ["4", 0],
            },
        },
        "13": {
            "class_type": "SaveAudio",
            "inputs": {
                "audio": ["11", 0],
                "filename_prefix": prefix,
            },
        },
    }
    return wf


def build_minimax3_workflow(params: dict[str, Any], caption: str, lyrics: str, prefix: str) -> dict[str, Any]:
    return {
        "1": {
            "class_type": "UNETLoader",
            "inputs": {
                "unet_name": "minimax_music3_dit_int8_convrot.safetensors",
                "weight_dtype": "default",
            },
        },
        "2": {
            "class_type": "CLIPLoader",
            "inputs": {
                "clip_name": "minimax_music3_text_encoder_pruned_int8_convrot.safetensors",
                "type": "minimax",
                "device": "default",
            },
        },
        "3": {
            "class_type": "VAELoader",
            "inputs": {
                "vae_name": "minimax_music3_dav.safetensors",
            },
        },
        "4": {
            "class_type": "MiniMaxMusic3TextEncode",
            "inputs": {
                "clip": ["2", 0],
                "caption": caption,
                "lyrics": lyrics,
                "seed": int(params["seed"]),
                "max_duration": float(params["duration"]),
                "cfg_scale": float(params.get("ar_cfg", 1.5)),
                "top_k": int(params.get("top_k", 50)),
            },
        },
        "5": {
            "class_type": "ConditioningZeroOut",
            "inputs": {
                "conditioning": ["4", 0],
            },
        },
        "6": {
            "class_type": "EmptyMiniMaxMusic3LatentAudio",
            "inputs": {
                "seconds": ["4", 1],
                "batch_size": 1,
            },
        },
        "7": {
            "class_type": "KSampler",
            "inputs": {
                "model": ["1", 0],
                "seed": int(params["seed"]),
                "steps": int(params["steps"]),
                "cfg": float(params["cfg"]),
                "sampler_name": params["sampler"],
                "scheduler": params["scheduler"],
                "positive": ["4", 0],
                "negative": ["5", 0],
                "latent_image": ["6", 0],
                "denoise": 1.0,
            },
        },
        "8": {
            "class_type": "VAEDecodeAudio",
            "inputs": {
                "samples": ["7", 0],
                "vae": ["3", 0],
            },
        },
        "9": {
            "class_type": "SaveAudio",
            "inputs": {
                "audio": ["8", 0],
                "filename_prefix": prefix,
            },
        },
    }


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


def wait_for_prompt(prompt_id: str, timeout_sec: int = 900) -> dict[str, Any]:
    t0 = time.time()
    while time.time() - t0 < timeout_sec:
        hist = http_json(f"{COMFY_URL}/history/{prompt_id}", timeout=15)
        if prompt_id in hist:
            entry = hist[prompt_id]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI 任务失败 ({prompt_id}): {json.dumps(status, ensure_ascii=False)}")
            if status.get("completed", False) or entry.get("outputs"):
                return entry
        time.sleep(3)
    raise TimeoutError(f"ComfyUI 任务超时 ({timeout_sec}s): {prompt_id}")


def probe_audio(path: Path) -> dict[str, Any]:
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "stream=codec_name,sample_rate,channels:format=duration,size",
        "-of", "json",
        str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def to_mp3_192k(src: Path, dst: Path) -> None:
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(src),
            "-codec:a", "libmp3lame", "-b:a", "192k", "-ar", "48000", "-ac", "2",
            str(dst),
        ],
        check=True,
    )


def ensure_ref_in_comfy(ref_name: str) -> None:
    dst = COMFY_INPUT_DIR / ref_name
    if dst.exists():
        return
    candidates = [
        PROJECT_ROOT / "assets" / "audio" / "original" / ref_name,
        PROJECT_ROOT / "assets" / "audio" / "stems" / ref_name,
    ]
    for src in candidates:
        if src.exists():
            shutil.copy2(src, dst)
            print(f"[INFO] 已复制参考音频到 {dst}")
            return
    raise FileNotFoundError(f"找不到参考音频: {ref_name}")


def run_candidate(name: str, params: dict[str, Any], caption: str, lyrics: str) -> dict[str, Any]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    prefix = f"h2_mv/{name}"
    if params["engine"] == "ace15":
        ensure_ref_in_comfy(params["ref_audio"])
        wf = build_ace15_workflow(params, caption, lyrics, prefix)
    elif params["engine"] == "ace15_i2i":
        ensure_ref_in_comfy(params["ref_audio"])
        wf = build_ace15_workflow(params, caption, lyrics, prefix)
        # 切换为 VAEEncodeAudio 原曲潜在空间起点 + 指定 denoise（彻底锁死原曲旋律/节奏/编曲）
        wf.pop("9", None)
        wf["10"]["inputs"]["latent_image"] = ["12", 0]
        wf["10"]["inputs"]["denoise"] = float(params["denoise"])
    elif params["engine"] == "minimax3":
        wf = build_minimax3_workflow(params, caption, lyrics, prefix)
    else:
        raise ValueError(f"未知引擎: {params['engine']}")

    wf_path = OUT_DIR / f"{name}_workflow.json"
    wf_path.write_text(json.dumps(wf, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[RUN] {name}: {params['desc']}")
    t0 = time.time()
    try:
        resp = http_json(f"{COMFY_URL}/prompt", {"prompt": wf}, timeout=30)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"提交工作流 HTTP {e.code}: {body}") from e

    prompt_id = resp["prompt_id"]
    print(f"[QUEUED] {name} -> prompt_id={prompt_id}")
    entry = wait_for_prompt(prompt_id, timeout_sec=1200)
    elapsed = round(time.time() - t0, 2)

    audio_info = None
    for node_out in entry.get("outputs", {}).values():
        if "audio" in node_out and node_out["audio"]:
            audio_info = node_out["audio"][0]
            break
    if not audio_info:
        raise RuntimeError(f"未在 ComfyUI 输出中找到 audio: {json.dumps(entry.get('outputs', {}), ensure_ascii=False)}")

    src_file = COMFY_OUTPUT_DIR / audio_info.get("subfolder", "") / audio_info["filename"]
    dst_flac = OUT_DIR / f"{name}.flac"
    dst_mp3 = OUT_DIR / f"{name}_192k.mp3"
    shutil.copy2(src_file, dst_flac)
    to_mp3_192k(dst_flac, dst_mp3)

    meta = probe_audio(dst_flac)
    dur = float(meta["format"]["duration"])
    sr = int(meta["streams"][0]["sample_rate"])
    ch = int(meta["streams"][0]["channels"])
    size_mb = round(dst_flac.stat().st_size / (1024 * 1024), 2)
    print(f"[OK] {name} 完成 | 耗时={elapsed}s | 时长={dur:.2f}s | {sr}Hz {ch}ch | {size_mb} MB | MP3={dst_mp3.name}")

    return {
        "name": name,
        "engine": params["engine"],
        "params": params,
        "prompt_id": prompt_id,
        "elapsed_sec": elapsed,
        "duration_sec": round(dur, 4),
        "sample_rate": sr,
        "channels": ch,
        "flac_path": str(dst_flac),
        "mp3_path": str(dst_mp3),
        "comfy_output": str(src_file),
    }


def update_manifest(record: dict[str, Any]) -> None:
    manifest_path = OUT_DIR / "manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"candidates": []}
    manifest["candidates"] = [c for c in manifest["candidates"] if c["name"] != record["name"]]
    manifest["candidates"].append(record)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="批量或单项运行 ComfyUI 音频翻唱/生成")
    parser.add_argument("--candidates", default="ace_c1", help="逗号分隔预设名: ace_c1,ace_c2,ace_c3,ace_c4,mm3_c1 或 custom")
    parser.add_argument("--name", default="ace_custom", help="custom 模式输出名称")
    parser.add_argument("--seed", type=int, default=4201)
    parser.add_argument("--steps", type=int, default=45)
    parser.add_argument("--cfg", type=float, default=5.0)
    parser.add_argument("--shift", type=float, default=3.0)
    parser.add_argument("--sampler", default="euler")
    parser.add_argument("--scheduler", default="simple")
    parser.add_argument("--neg-from", choices=["ref_timbre", "text_encode"], default="ref_timbre")
    parser.add_argument("--ref", default="im_upping_my_pdoom.wav")
    parser.add_argument("--duration", type=float, default=156.7)
    parser.add_argument("--bpm", type=int, default=129)
    parser.add_argument("--keyscale", default="Eb major")
    parser.add_argument("--caption", default=DEFAULT_CAPTION)
    parser.add_argument("--no-stutter", action="store_true")
    parser.add_argument("--no-outro-chops", action="store_true")
    parser.add_argument("--lyrics-file", type=Path, default=None, help="可选自定义唱词文件（覆盖默认 45 句组装）")
    parser.add_argument("--print-lyrics", action="store_true")
    args = parser.parse_args()

    if args.lyrics_file and args.lyrics_file.exists():
        lyrics = args.lyrics_file.read_text(encoding="utf-8")
    else:
        lyrics = build_clean_lyrics(stutter_o1=not args.no_stutter, include_outro_chops=not args.no_outro_chops)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "_clean_lyrics_used.txt").write_text(lyrics, encoding="utf-8")
    if args.print_lyrics:
        print(lyrics)
        return

    names = [x.strip() for x in args.candidates.split(",") if x.strip()]
    for name in names:
        if name == "custom":
            params = {
                "engine": "ace15",
                "desc": f"ACE15 Custom | neg={args.neg_from} | ref={args.ref} | cfg={args.cfg} | shift={args.shift} | steps={args.steps} | seed={args.seed}",
                "seed": args.seed,
                "steps": args.steps,
                "cfg": args.cfg,
                "shift": args.shift,
                "sampler": args.sampler,
                "scheduler": args.scheduler,
                "neg_from": args.neg_from,
                "ref_audio": args.ref,
                "stutter_o1": not args.no_stutter,
                "duration": args.duration,
                "bpm": args.bpm,
                "keyscale": args.keyscale,
            }
            out_name = args.name
        else:
            if name not in PRESETS:
                raise ValueError(f"未知预设 {name}，可选: {list(PRESETS.keys())}")
            params = PRESETS[name].copy()
            out_name = name

        cand_caption = params.get("caption", args.caption)
        cand_lyrics = lyrics if args.lyrics_file else build_clean_lyrics(
            stutter_o1=params.get("stutter_o1", not args.no_stutter),
            include_outro_chops=params.get("include_outro_chops", not args.no_outro_chops),
            outro_show_only=params.get("outro_show_only", False),
        )
        rec = run_candidate(out_name, params, cand_caption, cand_lyrics)
        update_manifest(rec)


if __name__ == "__main__":
    main()
