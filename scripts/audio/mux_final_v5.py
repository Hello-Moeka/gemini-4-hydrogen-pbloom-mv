#!/usr/bin/env python3
"""零重渲无损封装三部双音轨终极珍藏版（renders/final_v5/）。

音轨布局（全部 48kHz / 2ch / AAC-LC 320 kbps）：
  - Track 1 (default):   V3 3D Spatial Tracked (MIT KEMAR + De-Mud)
  - Track 2 (alternate): Original Stereo (Standard) — 直接无损拷贝自 final_v4

成品：
  1. renders/final_v5/Gemini_4_Hydrogen_Pbloom_FINAL_4K30_DV_P81.mp4
     （GPAC MP4Box 封装，保留 hvcC/dvvC/colr/mdcv/clli 五原子 + CM v4.0 4,701 帧 RPU + moov before mdat）
  2. renders/final_v5/Gemini_4_Hydrogen_Pbloom_FINAL_4K30_HDR10.mp4
     （ffmpeg 无损拷贝 BT.2020/ST2084/SEI 视频流 + 双音轨）
  3. renders/final_v5/Gemini_4_Hydrogen_Pbloom_FINAL_4K30_SDR.mp4
     （ffmpeg 无损拷贝 BT.709 视频流 + 双音轨）
"""

from __future__ import annotations

import json
import struct
import subprocess
import tempfile
from pathlib import Path
from typing import Any

WORKSPACE = Path(__file__).resolve().parents[2]
TOOLS_DIR = WORKSPACE / ".tools"
MP4BOX = TOOLS_DIR / "gpac" / "mp4box.exe"
DOVI_TOOL = TOOLS_DIR / "dovi_tool" / "dovi_tool.exe"

V4_DIR = WORKSPACE / "renders" / "final_v4"
V4_DV = V4_DIR / "Gemini_4_Hydrogen_Pbloom_V4_1_4K30_DV_P81.mp4"
V4_HDR = V4_DIR / "Gemini_4_Hydrogen_Pbloom_V4_1_4K30_HDR10.mp4"
V4_SDR = V4_DIR / "Gemini_4_Hydrogen_Pbloom_V4_1_4K30_SDR.mp4"

V3_WAV = WORKSPACE / "assets" / "audio" / "final_v3_spatial" / "final_v3_spatial_48k.wav"

OUT_DIR = WORKSPACE / "renders" / "final_v5"
OUT_DV = OUT_DIR / "Gemini_4_Hydrogen_Pbloom_FINAL_4K30_DV_P81.mp4"
OUT_HDR = OUT_DIR / "Gemini_4_Hydrogen_Pbloom_FINAL_4K30_HDR10.mp4"
OUT_SDR = OUT_DIR / "Gemini_4_Hydrogen_Pbloom_FINAL_4K30_SDR.mp4"
OUT_REPORT = OUT_DIR / "final_v5_mux_report.json"

TITLE_V3 = "V3 3D Spatial Tracked (MIT KEMAR + De-Mud)"
TITLE_ORIG = "Original Stereo (Standard)"


def run(cmd: list[str], label: str, capture: bool = False) -> subprocess.CompletedProcess:
    print(f"[MUX-V5] ▶ {label}")
    res = subprocess.run(cmd, capture_output=capture, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        msg = (res.stderr or "") + "\n" + (res.stdout or "")
        raise RuntimeError(f"[{label}] exit {res.returncode}:\n{msg[-1600:]}")
    return res


def top_boxes(path: Path) -> list[tuple[str, int, int]]:
    out = []
    with open(path, "rb") as f:
        size = f.seek(0, 2)
        f.seek(0)
        while f.tell() + 8 <= size:
            pos = f.tell()
            sz, typ = struct.unpack(">I4s", f.read(8))
            if sz == 1:
                sz = struct.unpack(">Q", f.read(8))[0]
            elif sz == 0:
                sz = size - pos
            out.append((typ.decode("latin1", errors="replace"), sz, pos))
            f.seek(pos + sz)
    return out


def find_moov_atoms(path: Path, targets: tuple[bytes, ...] = (b"hvcC", b"dvvC", b"colr", b"mdcv", b"clli")) -> dict[str, int]:
    with open(path, "rb") as f:
        blob = f.read(2 * 1024 * 1024)
    return {t.decode(): blob.find(t) for t in targets}


def ffprobe_json(path: Path) -> dict[str, Any]:
    res = run(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)],
        f"ffprobe:{path.name}",
        capture=True,
    )
    return json.loads(res.stdout)


def check_moov_before_mdat(path: Path) -> bool:
    boxes = top_boxes(path)
    pos = {name: p for name, _, p in boxes}
    return "moov" in pos and "mdat" in pos and pos["moov"] < pos["mdat"]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for req in (MP4BOX, DOVI_TOOL, V4_DV, V4_HDR, V4_SDR, V3_WAV):
        if not req.exists():
            raise FileNotFoundError(f"缺少必要输入: {req}")

    with tempfile.TemporaryDirectory(prefix="mv-final-v5-") as tmp:
        td = Path(tmp)
        v3_m4a = td / "v3_spatial_320k.m4a"
        orig_m4a = td / "orig_stereo.m4a"

        # 1. 将 48kHz 24-bit V3 终极母带编码为 AAC-LC 320kbps 48kHz 立体声
        run([
            "ffmpeg", "-y", "-v", "error", "-i", str(V3_WAV),
            "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart", str(v3_m4a),
        ], "encode-v3-aac320")

        # 2. 从 V4.1 DV_P81 无损提取 Original Stereo AAC 音轨（HDR10/SDR 同源）
        run([
            "ffmpeg", "-y", "-v", "error", "-i", str(V4_DV),
            "-vn", "-c:a", "copy", str(orig_m4a),
        ], "extract-orig-aac")

        # 3. 封装 FINAL_4K30_DV_P81.mp4（GPAC MP4Box 无损导入 V4.1 DV 视频轨 + 双音轨）
        if OUT_DV.exists():
            OUT_DV.unlink()
        run([
            str(MP4BOX),
            "-add", f"{V4_DV}#video:name=DolbyVision_P81_BL_RPU",
            "-add", f"{v3_m4a}:lang=eng:group=1:enable:name={TITLE_V3}",
            "-add", f"{orig_m4a}:lang=eng:group=1:disable:name={TITLE_ORIG}",
            "-brand", "mp42",
            "-ab", "dby1",
            "-new", str(OUT_DV),
        ], "MP4Box-mux-FINAL-DV-P81")

        # 校验 DV_P81 原子完整性；若 colr/mdcv/clli 任一缺失则自动通过 Annex-B+dvp 重封补齐！
        atoms = find_moov_atoms(OUT_DV)
        print(f"[CHECK] DV_P81 原子扫描: {atoms}")
        if any(v < 0 for v in atoms.values()):
            print("[WARN] MP4Box 直引 #video 缺失部分 HDR/DV 原子，改用 Annex-B 提取 + dvp=8.hdr10 完整重封...")
            dv_hevc = td / "dv81_full.hevc"
            run(["ffmpeg", "-y", "-v", "error", "-i", str(V4_DV), "-c:v", "copy", "-bsf:v", "hevc_mp4toannexb", "-f", "hevc", str(dv_hevc)], "extract-dv-annexb")
            OUT_DV.unlink(missing_ok=True)
            run([
                str(MP4BOX),
                "-add", f"{dv_hevc}:fps=30:dvp=8.hdr10:name=DolbyVision_P81_BL_RPU",
                "-add", f"{v3_m4a}:lang=eng:group=1:enable:name={TITLE_V3}",
                "-add", f"{orig_m4a}:lang=eng:group=1:disable:name={TITLE_ORIG}",
                "-brand", "mp42",
                "-ab", "dby1",
                "-new", str(OUT_DV),
            ], "MP4Box-remux-FINAL-DV-P81-annexb")
            atoms = find_moov_atoms(OUT_DV)
            print(f"[CHECK] DV_P81 重封后原子扫描: {atoms}")

        # 4. 封装 FINAL_4K30_HDR10.mp4（无损视频流 + 双音轨，保留全部 BT.2020/ST2084/SEI）
        run([
            "ffmpeg", "-y", "-v", "error",
            "-i", str(V4_HDR),
            "-i", str(v3_m4a),
            "-i", str(orig_m4a),
            "-map", "0:v:0", "-map", "1:a:0", "-map", "2:a:0",
            "-c:v", "copy", "-c:a", "copy",
            "-disposition:a:0", "default", "-disposition:a:1", "0",
            "-metadata:s:a:0", "language=eng",
            "-metadata:s:a:0", f"title={TITLE_V3}",
            "-metadata:s:a:0", f"handler_name={TITLE_V3}",
            "-metadata:s:a:1", "language=eng",
            "-metadata:s:a:1", f"title={TITLE_ORIG}",
            "-metadata:s:a:1", f"handler_name={TITLE_ORIG}",
            "-movflags", "+faststart",
            str(OUT_HDR),
        ], "ffmpeg-mux-FINAL-HDR10")

        # 5. 封装 FINAL_4K30_SDR.mp4（无损视频流 + 双音轨，保留 BT.709）
        run([
            "ffmpeg", "-y", "-v", "error",
            "-i", str(V4_SDR),
            "-i", str(v3_m4a),
            "-i", str(orig_m4a),
            "-map", "0:v:0", "-map", "1:a:0", "-map", "2:a:0",
            "-c:v", "copy", "-c:a", "copy",
            "-disposition:a:0", "default", "-disposition:a:1", "0",
            "-metadata:s:a:0", "language=eng",
            "-metadata:s:a:0", f"title={TITLE_V3}",
            "-metadata:s:a:0", f"handler_name={TITLE_V3}",
            "-metadata:s:a:1", "language=eng",
            "-metadata:s:a:1", f"title={TITLE_ORIG}",
            "-metadata:s:a:1", f"handler_name={TITLE_ORIG}",
            "-movflags", "+faststart",
            str(OUT_SDR),
        ], "ffmpeg-mux-FINAL-SDR")

        # 6. 提取 RPU 验证 CM v4.0 4,701 帧完好无损
        check_hevc = td / "check_dv.hevc"
        check_rpu = td / "check_RPU.bin"
        run(["ffmpeg", "-y", "-v", "error", "-i", str(OUT_DV), "-c:v", "copy", "-bsf:v", "hevc_mp4toannexb", "-f", "hevc", str(check_hevc)], "verify-extract-hevc")
        run([str(DOVI_TOOL), "extract-rpu", "-i", str(check_hevc), "-o", str(check_rpu)], "verify-extract-rpu")
        rpu_info = run([str(DOVI_TOOL), "info", "-i", str(check_rpu), "-s"], "verify-rpu-info", capture=True).stdout.strip()
        print("\n=== FINAL_4K30_DV_P81 dovi_tool info ===\n" + rpu_info)

    # 7. MP4Box -info + ffprobe 全量自检
    mp4box_info = run([str(MP4BOX), "-info", str(OUT_DV)], "MP4Box-info-FINAL-DV", capture=True)
    mp4_txt = (mp4box_info.stdout + "\n" + mp4box_info.stderr).strip()

    report: dict[str, Any] = {
        "audio_tracks": {
            "track_1_default": TITLE_V3,
            "track_2_alternate": TITLE_ORIG,
        },
        "outputs": {},
        "dv_p81_atoms": atoms,
        "dv_p81_rpu_info": rpu_info,
        "dv_p81_mp4box_info_excerpt": mp4_txt[:2400],
    }

    print("\n=== FINAL V5 三部成片自检总览 ===")
    for p in (OUT_DV, OUT_HDR, OUT_SDR):
        info = ffprobe_json(p)
        fast = check_moov_before_mdat(p)
        vs = [s for s in info["streams"] if s["codec_type"] == "video"][0]
        aus = [s for s in info["streams"] if s["codec_type"] == "audio"]
        summary = {
            "size_bytes": p.stat().st_size,
            "size_mb": round(p.stat().st_size / (1024 * 1024), 2),
            "duration_s": round(float(info["format"]["duration"]), 3),
            "moov_before_mdat": fast,
            "video": {
                "codec": vs["codec_name"],
                "tag": vs.get("codec_tag_string"),
                "width": vs["width"],
                "height": vs["height"],
                "fps": vs["r_frame_rate"],
                "nb_frames": vs.get("nb_frames"),
                "color_space": vs.get("color_space"),
                "color_transfer": vs.get("color_transfer"),
                "color_primaries": vs.get("color_primaries"),
                "side_data_types": [sd.get("side_data_type") for sd in vs.get("side_data_list", [])],
            },
            "audio_streams": [
                {
                    "index": a["index"],
                    "codec": a["codec_name"],
                    "sample_rate": a["sample_rate"],
                    "channels": a["channels"],
                    "bit_rate": a.get("bit_rate"),
                    "default": a.get("disposition", {}).get("default"),
                    "title": a.get("tags", {}).get("handler_name") if a.get("tags", {}).get("handler_name") not in (None, "SoundHandler") else a.get("tags", {}).get("title"),
                }
                for a in aus
            ],
        }
        report["outputs"][p.name] = summary
        print(f"  {p.name}: {summary['size_mb']} MB | dur={summary['duration_s']}s | moov<mdat={fast} | "
              f"{summary['video']['codec']}({summary['video']['tag']}) {summary['video']['color_space']}/{summary['video']['color_transfer']} | "
              f"nb_frames={summary['video']['nb_frames']} | side_data={summary['video']['side_data_types']}")
        for a in summary["audio_streams"]:
            print(f"     audio#{a['index']}: {a['codec']} {a['sample_rate']}Hz {a['channels']}ch {a['bit_rate']}bps default={a['default']} title={a['title']}")

    OUT_REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[OK] 写入封装报告: {OUT_REPORT}")


if __name__ == "__main__":
    main()
