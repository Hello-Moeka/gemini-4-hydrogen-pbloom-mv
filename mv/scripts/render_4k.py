"""
Playwright / Node 统一 4K 30fps 10-bit hevc_nvenc 渲染入口
优先转发至高速零 Base64 环回管线 render_4k_node.mjs（RTX 3090 Raw RGBA 直通 ffmpeg）
"""
import argparse
import pathlib
import subprocess
import sys

NODE_SCRIPT = pathlib.Path(__file__).resolve().parent / "render_4k_node.mjs"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--w", type=int, default=3840)
    parser.add_argument("--h", type=int, default=2160)
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--start", type=float, default=0.0)
    parser.add_argument("--duration", type=float, default=3.0)
    parser.add_argument("--qp", type=int, default=16)
    parser.add_argument("--out", required=True)
    parser.add_argument("--audio", default=None)
    parser.add_argument("--data", default=None)
    args = parser.parse_args()

    cmd = [
        "node",
        str(NODE_SCRIPT),
        "--w", str(args.w),
        "--h", str(args.h),
        "--fps", str(args.fps),
        "--start", str(args.start),
        "--duration", str(args.duration),
        "--qp", str(args.qp),
        "--out", str(pathlib.Path(args.out).resolve()),
    ]
    if args.audio:
        cmd.extend(["--audio", str(pathlib.Path(args.audio).resolve())])
    if args.data:
        cmd.extend(["--data", str(pathlib.Path(args.data).resolve())])

    sys.exit(subprocess.call(cmd))


if __name__ == "__main__":
    main()
