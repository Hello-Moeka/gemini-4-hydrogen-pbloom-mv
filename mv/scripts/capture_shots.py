"""
Playwright 版 4K 离线截帧脚本（供工作区 .venv 调用，复用本机 Chrome 硬件 WebGL2）
"""
import argparse
import base64
import hashlib
import http.server
import json
import mimetypes
import os
import pathlib
import socketserver
import threading
import time
from playwright.sync_api import sync_playwright

MV_ROOT = pathlib.Path(__file__).resolve().parent.parent
WORKSPACE_ROOT = MV_ROOT.parent
FONTS_DIR = pathlib.Path(
    os.environ.get(
        "MV_FONTS_DIR",
        os.path.join(
            os.environ.get("LOCALAPPDATA", str(pathlib.Path.home() / "AppData" / "Local")),
            "Microsoft", "Windows", "Fonts",
        ),
    )
)
DATA_DIR = WORKSPACE_ROOT / "data"
CHROME_EXE = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


class MVHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        clean = path.split("?")[0]
        if clean.startswith("/__fonts__/"):
            return str(FONTS_DIR / pathlib.PurePosixPath(clean[len("/__fonts__/"):]))
        if clean.startswith("/__data__/"):
            return str(DATA_DIR / pathlib.PurePosixPath(clean[len("/__data__/"):]))
        rel = "index.html" if clean == "/" else clean.lstrip("/")
        return str(MV_ROOT / rel)

    def log_message(self, fmt, *args):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--w", type=int, default=3840)
    parser.add_argument("--h", type=int, default=2160)
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--out", required=True)
    parser.add_argument("--shots", default="act1:18,act2:58,act3:105,act4:136,act5:175")
    parser.add_argument("--data", default=None)
    args = parser.parse_args()

    out_dir = pathlib.Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("font/ttf", ".ttf")

    httpd = socketserver.TCPServer(("127.0.0.1", 0), MVHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path=CHROME_EXE,
                headless=True,
                args=[
                    "--headless=new",
                    "--no-first-run",
                    "--no-default-browser-check",
                    "--disable-gpu-sandbox",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--use-gl=angle",
                    "--use-angle=d3d11",
                ],
            )
            page = browser.new_page(viewport={"width": min(args.w, 1920), "height": min(args.h, 1080)})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.goto(f"http://127.0.0.1:{port}/index.html?w={args.w}&h={args.h}")
            page.wait_for_function("() => window.__MV__ && window.__MV__.ready === true", timeout=45000)

            if args.data and os.path.exists(args.data):
                payload = json.loads(pathlib.Path(args.data).read_text(encoding="utf-8"))
                page.evaluate("(d) => window.__MV__.setDataSource(d)", payload)

            page.evaluate("([w, h]) => window.__MV__.setSize(w, h)", [args.w, args.h])

            results = []
            for item in args.shots.split(","):
                name, sec_s = item.split(":")
                sec = float(sec_s)
                fidx = round(sec * args.fps)
                t0 = time.time()
                meta = page.evaluate("([t, f]) => window.__MV__.renderFrame(t, f)", [sec, fidx])
                data_url = page.evaluate("() => window.__MV__.getFramePNGDataUrl()")
                raw = base64.b64decode(data_url.split(",", 1)[1])
                out_path = out_dir / f"{name}_{args.w}x{args.h}.png"
                out_path.write_bytes(raw)
                digest = hashlib.sha256(raw).hexdigest()
                print(f"[capture_py] {name} @ {sec}s -> {out_path} ({len(raw)/1048576:.2f} MB, {(time.time()-t0)*1000:.0f}ms)")
                results.append({"name": name, "t": sec, "sha256": digest, "meta": meta, "path": str(out_path)})

            stats = page.evaluate("() => window.__MV__.getStats()")
            (out_dir / "capture_report_py.json").write_text(
                json.dumps({"results": results, "stats": stats, "errors": errors}, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            browser.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
