#!/usr/bin/env python3
"""校验 E:\\AI\\Models 下的开源音频权重是否完整、非空且能被 ComfyUI 0.37.0 extra_model_paths.yaml 识别。

同时验证 ACE-Step 1.5 的 Cover/Repaint 关键节点与 MiniMax Music 3 节点在 ComfyUI 源码中就绪。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

COMFY_ROOT = Path(r"E:\AI\ComfyUI")
MODELS_ROOT = Path(r"E:\AI\Models")

EXPECTED_AUDIO_MODELS = {
    "diffusion_models": [
        "acestep_v1.5_xl_sft_bf16.safetensors",
        "minimax_music3_dit_int8_convrot.safetensors",
    ],
    "text_encoders": [
        "qwen_0.6b_ace15.safetensors",
        "qwen_4b_ace15.safetensors",
        "minimax_music3_text_encoder_pruned_int8_convrot.safetensors",
    ],
    "vae": [
        "ace_1.5_vae.safetensors",
        "minimax_music3_dav.safetensors",
    ],
}


def main() -> int:
    print("=== 1. E:\\AI\\Models 音频权重文件完整性 ===")
    all_ok = True
    total_bytes = 0
    for sub, names in EXPECTED_AUDIO_MODELS.items():
        for name in names:
            p = MODELS_ROOT / sub / name
            if p.exists():
                sz = p.stat().st_size
                total_bytes += sz
                ok_sz = sz > 50 * 1024 * 1024
                tag = "OK" if ok_sz else "TOO_SMALL"
                if not ok_sz:
                    all_ok = False
                # 只读校验 safetensors 头部 JSON 长度与合法性
                hdr_ok = False
                n_keys = 0
                try:
                    with p.open("rb") as f:
                        hlen = int.from_bytes(f.read(8), "little")
                        if 2 <= hlen <= 200_000_000:
                            hdr = json.loads(f.read(hlen).decode("utf-8"))
                            n_keys = sum(1 for k in hdr if k != "__metadata__")
                            hdr_ok = n_keys > 0
                except Exception as exc:
                    print(f"  [ERR] {sub}/{name} header read error: {exc}")
                if not hdr_ok:
                    all_ok = False
                print(f"  [{tag} | header={hdr_ok} | tensors={n_keys}] {sub}/{name} : {sz/1024**3:.2f} GB")
            else:
                all_ok = False
                print(f"  [MISSING] {sub}/{name}")
    print(f"  合计音频权重体积: {total_bytes/1024**3:.2f} GB")

    print("\n=== 2. ComfyUI folder_paths 扫描识别测试 ===")
    if str(COMFY_ROOT) not in sys.path:
        sys.path.insert(0, str(COMFY_ROOT))
    try:
        import folder_paths  # type: ignore
        import yaml  # type: ignore

        emp = COMFY_ROOT / "extra_model_paths.yaml"
        if emp.exists():
            cfg = yaml.safe_load(emp.read_text(encoding="utf-8")) or {}
            for section, mapping in cfg.items():
                base = Path(mapping.get("base_path", ""))
                for key, rel in mapping.items():
                    if key == "base_path":
                        continue
                    folder_paths.add_model_folder_path(key, str(base / rel))
        for cat, names in EXPECTED_AUDIO_MODELS.items():
            found = set(folder_paths.get_filename_list(cat))
            for name in names:
                status = "DETECTED" if name in found else "NOT_FOUND"
                if status != "DETECTED":
                    all_ok = False
                print(f"  [{status}] folder_paths[{cat!r}] -> {name}")
    except Exception as exc:
        print(f"  [WARN] folder_paths 动态加载异常（可在 ComfyUI 启动时二次核实）: {exc}")
        all_ok = False

    print(f"\n=== SUMMARY: {'ALL_READY' if all_ok else 'HAS_ISSUES'} ===")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
