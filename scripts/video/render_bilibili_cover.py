#!/usr/bin/env python3
"""
100% 纯代码 B 站 4:3 高清封面生成器（1920x1440）
底图来自项目自身纯代码渲染出的 4K 奇观帧，叠加 HTML/CSS/SVG + 本机高级字体通过 Playwright Chrome 渲染。
零图像/视频生成模型，零外部素材。
"""

import base64
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

WORKSPACE = Path(__file__).resolve().parents[2]
SRC_SDR = WORKSPACE / "renders" / "final_v5" / "Gemini_4_Hydrogen_Pbloom_FINAL_4K30_SDR.mp4"
FRAME_ARG = Path(sys.argv[1]) if len(sys.argv) > 1 else None
OUT_PNG = WORKSPACE / "renders" / "final_v5" / "Gemini_4_Hydrogen_Pbloom_Cover_4x3.png"
OUT_JPG = WORKSPACE / "renders" / "final_v5" / "Gemini_4_Hydrogen_Pbloom_Cover_4x3.jpg"

CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def build_html(frame_b64: str) -> str:
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 1920px;
    height: 1440px;
    overflow: hidden;
    background: #02040a;
    font-family: "HarmonyOS Sans SC", "MiSans", "Alibaba PuHuiTi 3.0 75 SemiBold", "Microsoft YaHei", sans-serif;
    -webkit-font-smoothing: antialiased;
  }}

  .canvas {{
    position: relative;
    width: 1920px;
    height: 1440px;
    overflow: hidden;
    background: #02040a;
  }}

  /* 4K 原生纯代码奇观帧底图：上提双子星至黄金上三分线，避开底部标题与微细 HUD */
  .bg-img {{
    position: absolute;
    left: 50%;
    top: -190px;
    height: 1580px;
    width: auto;
    transform: translateX(-50%);
    filter: contrast(1.08) saturate(1.18) brightness(1.02);
  }}

  /* 双子星冷暖余辉 + 电影暗角 */
  .bloom-tint {{
    position: absolute;
    inset: 0;
    background:
      radial-gradient(620px 440px at 38% 36%, rgba(56, 232, 255, 0.14), transparent 72%),
      radial-gradient(620px 440px at 62% 36%, rgba(255, 180, 67, 0.13), transparent 72%),
      radial-gradient(ellipse 96% 85% at 50% 38%, transparent 40%, rgba(2, 4, 12, 0.56) 100%);
    pointer-events: none;
  }}

  /* 顶底柔和暗垫 */
  .scrim-top {{
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 270px;
    background: linear-gradient(180deg, rgba(2, 5, 14, 0.82) 0%, rgba(2, 5, 14, 0.34) 55%, rgba(2, 5, 14, 0) 100%);
  }}

  .scrim-bottom {{
    position: absolute;
    bottom: 0; left: 0; right: 0;
    height: 620px;
    background: linear-gradient(
      0deg,
      rgba(2, 4, 12, 0.96) 0%,
      rgba(2, 4, 12, 0.88) 40%,
      rgba(2, 4, 12, 0.48) 70%,
      rgba(2, 4, 12, 0.0) 100%
    );
  }}

  /* 极细电影取景框四角准星 */
  .reticle {{
    position: absolute;
    width: 34px;
    height: 34px;
    border-color: rgba(255, 255, 255, 0.38);
    border-style: solid;
    border-width: 0;
  }}
  .r-tl {{ top: 44px; left: 48px; border-top-width: 2px; border-left-width: 2px; }}
  .r-tr {{ top: 44px; right: 48px; border-top-width: 2px; border-right-width: 2px; }}
  .r-bl {{ bottom: 52px; left: 48px; border-bottom-width: 2px; border-left-width: 2px; }}
  .r-br {{ bottom: 52px; right: 48px; border-bottom-width: 2px; border-right-width: 2px; }}

  /* 顶部规格徽标栏 */
  .topbar {{
    position: absolute;
    top: 72px;
    left: 84px;
    right: 84px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }}

  .badges {{
    display: flex;
    gap: 18px;
    align-items: center;
  }}

  .badge {{
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 11px 24px;
    border-radius: 999px;
    font-size: 27px;
    font-weight: 700;
    letter-spacing: 0.04em;
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.42);
  }}

  .badge-dv {{
    background: linear-gradient(135deg, rgba(16, 48, 70, 0.80), rgba(6, 18, 32, 0.85));
    border: 1.5px solid rgba(72, 232, 255, 0.78);
    color: #e3fcff;
  }}
  .badge-dv .dot {{
    width: 11px; height: 11px; border-radius: 50%;
    background: #3ee9ff;
    box-shadow: 0 0 12px #3ee9ff;
  }}

  .badge-hires {{
    background: linear-gradient(135deg, rgba(62, 42, 12, 0.80), rgba(22, 14, 4, 0.85));
    border: 1.5px solid rgba(255, 190, 74, 0.80);
    color: #fff0c8;
  }}
  .badge-hires .dot {{
    width: 11px; height: 11px; border-radius: 50%;
    background: #ffbe4a;
    box-shadow: 0 0 12px #ffbe4a;
  }}

  .badge-code {{
    background: rgba(12, 18, 30, 0.78);
    border: 1.5px solid rgba(255, 255, 255, 0.36);
    color: rgba(244, 247, 255, 0.95);
    padding: 11px 26px;
  }}

  .telemetry {{
    font-family: "JetBrains Mono", monospace;
    font-size: 22px;
    font-weight: 600;
    letter-spacing: 0.12em;
    color: rgba(232, 242, 255, 0.92);
    text-align: right;
    padding: 10px 22px;
    border-radius: 999px;
    background: rgba(4, 10, 22, 0.68);
    border: 1px solid rgba(255, 255, 255, 0.22);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  }}
  .telemetry span {{ color: #5ceeff; }}

  /* 底部主标题区 */
  .hero {{
    position: absolute;
    left: 64px;
    right: 64px;
    bottom: 72px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }}

  .eyebrow {{
    font-family: "Space Grotesk", "Inter", sans-serif;
    font-size: 38px;
    font-weight: 700;
    letter-spacing: 0.34em;
    text-indent: 0.34em;
    color: #ecf3ff;
    text-shadow:
      0 0 24px rgba(56, 232, 255, 0.45),
      0 4px 18px rgba(0, 0, 0, 0.95);
    margin-bottom: 14px;
  }}
  .eyebrow .sep {{ color: #ffbe4a; margin: 0 6px; }}

  .title-row {{
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 32px;
    line-height: 1.02;
    margin-bottom: 26px;
    white-space: nowrap;
  }}

  .p-doom {{
    position: relative;
    display: inline-block;
    font-family: "Space Grotesk", "Montserrat", sans-serif;
    font-size: 138px;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: rgba(238, 243, 252, 0.90);
    text-shadow: 0 8px 34px rgba(0, 0, 0, 0.92);
    transform: translateY(4px);
  }}
  .p-doom::after {{
    content: "";
    position: absolute;
    left: -8px;
    right: -8px;
    top: 52%;
    height: 10px;
    border-radius: 6px;
    background: linear-gradient(90deg, rgba(255, 59, 92, 0.25), #ff3b5c 18%, #ff6b81 82%, rgba(255, 59, 92, 0.25));
    transform: rotate(-4.5deg);
    box-shadow: 0 0 26px rgba(255, 59, 92, 0.90);
  }}

  .arrow {{
    font-family: "JetBrains Mono", monospace;
    font-size: 86px;
    font-weight: 500;
    color: #5eeeff;
    text-shadow: 0 0 28px rgba(94, 238, 255, 0.9);
    transform: translateY(6px);
    display: inline-block;
  }}

  .p-bloom {{
    font-family: "Playfair Display", "Noto Serif SC", serif;
    font-style: italic;
    font-weight: 900;
    font-size: 176px;
    letter-spacing: -0.02em;
    background: linear-gradient(100deg, #5ef2ff 0%, #e7fdff 38%, #ffffff 50%, #ffd87a 72%, #ffa836 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(0 0 26px rgba(80, 228, 255, 0.44))
            drop-shadow(0 0 42px rgba(255, 180, 67, 0.32))
            drop-shadow(0 12px 28px rgba(0, 0, 0, 0.92));
    padding-right: 16px;
  }}

  .subline {{
    display: inline-flex;
    align-items: center;
    gap: 24px;
    font-family: "HarmonyOS Sans SC", "MiSans", "Alibaba PuHuiTi 3.0 75 SemiBold", sans-serif;
    font-size: 40px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-indent: 0.14em;
    color: #f4f7fd;
    text-shadow: 0 4px 18px rgba(0, 0, 0, 0.95);
  }}
  .subline .bar {{
    width: 48px;
    height: 2px;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.65));
  }}
  .subline .bar.r {{
    background: linear-gradient(90deg, rgba(255, 255, 255, 0.65), transparent);
  }}
  .subline .hl-cyan {{ color: #69f0ff; }}
  .subline .hl-gold {{ color: #ffca62; }}

  /* 巴耳末四色光谱微光底边 */
  .balmer-line {{
    position: absolute;
    left: 0; right: 0; bottom: 0;
    height: 8px;
    background: linear-gradient(90deg, #7b61ff 0%, #38e8ff 32%, #ffffff 50%, #ffb443 72%, #ff3b5c 100%);
    box-shadow: 0 -2px 24px rgba(56, 232, 255, 0.55);
  }}
</style>
</head>
<body>
  <div class="canvas">
    <img class="bg-img" src="data:image/png;base64,{frame_b64}" alt="" />
    <div class="bloom-tint"></div>
    <div class="scrim-top"></div>
    <div class="scrim-bottom"></div>

    <div class="reticle r-tl"></div>
    <div class="reticle r-tr"></div>
    <div class="reticle r-bl"></div>
    <div class="reticle r-br"></div>

    <div class="topbar">
      <div class="badges">
        <div class="badge badge-dv"><span class="dot"></span>4K 杜比视界</div>
        <div class="badge badge-hires"><span class="dot"></span>Hi-Res 无损</div>
        <div class="badge badge-code">100% 纯代码 · 零生图</div>
      </div>
      <div class="telemetry"><span>Z=1</span> · 1s¹ · 129.2 BPM</div>
    </div>

    <div class="hero">
      <div class="eyebrow">GEMINI 4 <span class="sep">·</span> HYDROGEN <span class="sep">·</span> XHIGH</div>
      <div class="title-row">
        <span class="p-doom">P(doom)</span>
        <span class="arrow">→</span>
        <span class="p-bloom">P(bloom)!</span>
      </div>
      <div class="subline">
        <span class="bar"></span>
        <span><span class="hl-cyan">杜比视界 P8.4</span> × <span class="hl-gold">3D 空间音频</span> MV</span>
        <span class="bar r"></span>
      </div>
    </div>

    <div class="balmer-line"></div>
  </div>
</body>
</html>"""


def main() -> None:
    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="mv-cover-") as tmp:
        if FRAME_ARG is not None:
            if not FRAME_ARG.exists():
                raise FileNotFoundError(f"未找到底图帧: {FRAME_ARG}")
            frame_path = FRAME_ARG
        else:
            if not SRC_SDR.exists():
                raise FileNotFoundError(f"未提供底图帧参数，且未找到默认 SDR 成片: {SRC_SDR}")
            frame_path = Path(tmp) / "crown_146.png"
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-ss", "146.0", "-i", str(SRC_SDR), "-frames:v", "1", str(frame_path)],
                check=True,
            )
        b64 = base64.b64encode(frame_path.read_bytes()).decode("ascii")
    html = build_html(b64)

    with sync_playwright() as p:
        launch_opts = {"headless": True}
        if Path(CHROME_PATH).exists():
            launch_opts["executable_path"] = CHROME_PATH
        browser = p.chromium.launch(**launch_opts)
        try:
            page = browser.new_page(viewport={"width": 1920, "height": 1440}, device_scale_factor=1)
            page.set_content(html, wait_until="load")
            page.evaluate("() => document.fonts.ready")
            page.wait_for_timeout(200)
            page.screenshot(path=str(OUT_PNG), type="png")
            page.screenshot(path=str(OUT_JPG), type="jpeg", quality=95)
        finally:
            browser.close()

    print(f"PNG: {OUT_PNG} ({OUT_PNG.stat().st_size / 1048576:.2f} MiB)")
    print(f"JPG: {OUT_JPG} ({OUT_JPG.stat().st_size / 1048576:.2f} MiB)")


if __name__ == "__main__":
    main()
