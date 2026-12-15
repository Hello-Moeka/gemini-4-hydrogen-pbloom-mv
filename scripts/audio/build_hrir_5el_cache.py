#!/usr/bin/env python3
"""从官方测量级 mit_kemar_normal_pinna.sofa 并发导出 5 层全仰角 48kHz HRIR 缓存。

网格：36 方位 (0..350°, 步长 10°) × 5 仰角 (-40°, -20°, 0°, +20°, +45°) = 180 组真实 HRIR。
保留原有 .tools/hrtf/kemar_hrir_cache.npz (3 层) 不变，新建 .tools/hrtf/kemar_hrir_5el_cache.npz。
"""

from __future__ import annotations

import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SOFA_REL = ".tools/hrtf/mit_kemar_normal_pinna.sofa"
CACHE_OUT = PROJECT_ROOT / ".tools/hrtf/kemar_hrir_5el_cache.npz"

SR = 48000
AZ_GRID = np.arange(0, 360, 10, dtype=np.int32)
EL_GRID = np.array([-40, -20, 0, 20, 45], dtype=np.int32)
IR_LEN = 512


def main() -> None:
    tmp_dir = PROJECT_ROOT / ".tools/hrtf/_tmp_ir5"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    imp = np.zeros(4096, dtype=np.float32)
    imp[1024] = 0.9
    imp_wav = tmp_dir / "imp.wav"
    sf.write(str(imp_wav), imp, SR, subtype="FLOAT")

    def render_one(task: tuple[int, int, int, int]) -> tuple[int, int, np.ndarray]:
        ei, ai, el, az = task
        rot = -az  # sofalizer 中 rotation=-az 对应标准声学右耳 +az
        out_wav = tmp_dir / f"ir_{el}_{az}.wav"
        cmd = [
            "ffmpeg", "-y", "-v", "error", "-i", str(imp_wav),
            "-af", f"sofalizer=sofa={SOFA_REL}:rotation={rot}:elevation={el}:interpolate=1:normalize=1:speakers=FC 0 0",
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le", str(out_wav),
        ]
        subprocess.run(cmd, check=True, cwd=str(PROJECT_ROOT))
        y, _ = sf.read(str(out_wav), dtype="float64")
        seg = y[1008:1008 + IR_LEN].copy()
        out_wav.unlink(missing_ok=True)
        return ei, ai, seg

    tasks = [(ei, ai, int(el), int(az)) for ei, el in enumerate(EL_GRID) for ai, az in enumerate(AZ_GRID)]
    print(f"[HRIR-5EL] 正在从 {SOFA_REL} 导出 {len(tasks)} 组真实 48kHz HRIR ({list(EL_GRID)}) ...")
    hrirs = np.zeros((len(EL_GRID), len(AZ_GRID), IR_LEN, 2), dtype=np.float64)
    with ThreadPoolExecutor(max_workers=8) as ex:
        for ei, ai, seg in ex.map(render_one, tasks):
            hrirs[ei, ai] = seg

    # 统一以 0° 水平正前方 (el_idx=2, az_idx=0) 做柔和 Diffuse-Field 平直均衡，保留全部 5 层仰角与 36 方位的真实物理 ILD/ITD/耳廓凹口关系！
    ref = hrirs[2, 0, :, 0]
    fft_n = 1024
    ref_mag = np.abs(np.fft.rfft(ref, n=fft_n))
    freqs = np.fft.rfftfreq(fft_n, 1.0 / SR)
    med = float(np.median(ref_mag[(freqs >= 400) & (freqs <= 2500)])) + 1e-9
    eq_gain = np.clip(med / (ref_mag + 0.12 * med), 0.58, 1.75)
    lf_mask = freqs < 180.0
    eq_gain[lf_mask] = 1.0 + (eq_gain[lf_mask] - 1.0) * (freqs[lf_mask] / 180.0)
    hf_mask = freqs > 16500.0
    eq_gain[hf_mask] *= np.clip(1.0 - (freqs[hf_mask] - 16500.0) / 8000.0, 0.72, 1.0)

    for ei in range(len(EL_GRID)):
        for ai in range(len(AZ_GRID)):
            for ch in range(2):
                S = np.fft.rfft(hrirs[ei, ai, :, ch], n=fft_n)
                hrirs[ei, ai, :, ch] = np.fft.irfft(S * eq_gain, n=fft_n)[:IR_LEN]

    imp_wav.unlink(missing_ok=True)
    try:
        tmp_dir.rmdir()
    except OSError:
        pass

    # 物理对称与仰角校验
    def itd_ild(el_i: int, az_deg: int) -> tuple[float, float]:
        ai = int((az_deg % 360) // 10)
        h = hrirs[el_i, ai]
        il = int(np.argmax(np.abs(h[:, 0])))
        ir = int(np.argmax(np.abs(h[:, 1])))
        itd_ms = (il - ir) / SR * 1000.0  # 右耳先到则 ir < il => +ITD
        ild_db = 10.0 * np.log10((np.sum(h[:, 1] ** 2) + 1e-12) / (np.sum(h[:, 0] ** 2) + 1e-12))
        return round(itd_ms, 3), round(ild_db, 2)

    print(f"  +90° 右耳(el=0°): ITD/ILD={itd_ild(2, 90)}")
    print(f"  270° 左耳(el=0°): ITD/ILD={itd_ild(2, 270)}")
    for ei, el in enumerate(EL_GRID):
        h0 = hrirs[ei, 0, :, 0]
        S0 = np.abs(np.fft.rfft(h0, n=1024))
        b_mid = 20.0 * np.log10(np.mean(S0[(freqs >= 2000) & (freqs <= 5000)]) + 1e-9)
        b_hi = 20.0 * np.log10(np.mean(S0[(freqs >= 6000) & (freqs <= 12000)]) + 1e-9)
        print(f"  正前 el={el:+3d}° DF均衡后: 2-5k={b_mid:+5.2f} dB | 6-12k={b_hi:+5.2f} dB")

    np.savez_compressed(str(CACHE_OUT), hrirs=hrirs, az_grid=AZ_GRID, el_grid=EL_GRID)
    print(f"[OK] 已缓存 {CACHE_OUT} ({CACHE_OUT.stat().st_size / 1024:.1f} KB, shape={hrirs.shape})")


if __name__ == "__main__":
    main()
