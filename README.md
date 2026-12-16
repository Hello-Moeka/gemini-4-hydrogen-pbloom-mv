<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/header/gradient.svg?title=I%27m+Upping+My+P%28bloom%29&subtitle=Gemini+4+Hydrogen+%28XHigh%29+-+100%25+Pure-Code+4K+HDR+MV+Engine&align=center&mode=dark" />
    <img alt="I'm Upping My P(bloom) — Gemini 4 Hydrogen 4K HDR MV Engine" src="https://shieldcn.dev/header/gradient.svg?title=I%27m+Upping+My+P%28bloom%29&subtitle=Gemini+4+Hydrogen+%28XHigh%29+-+100%25+Pure-Code+4K+HDR+MV+Engine&align=center&mode=light" />
  </picture>
</p>

<p align="center">
  <strong>Gemini 4 Hydrogen (XHigh) · 100% 纯代码 4K HDR / 杜比视界科幻 MV 引擎</strong><br />
  <sub>35 座程序化 PBR 奇观世界 · 59 镜节奏卡拍 · 逐词 CTC 强制对齐 · 5 层全仰角 3D 主体追踪空间音频</sub>
</p>

<p align="center">
  <a href="#-视觉奇观画廊">视觉奇观</a> ·
  <a href="#-端到端制作管线">渲染管线</a> ·
  <a href="#-成片与母带规格">成片规格</a> ·
  <a href="#-四阶歌词反转弧线">歌词设计</a> ·
  <a href="#-快速复现">快速复现</a> ·
  <a href="#-规格边界与合规说明">合规声明</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://shieldcn.dev/github/license/Hello-Moeka/gemini-4-hydrogen-pbloom-mv.svg?variant=secondary" alt="AGPL-3.0 License" /></a>
  <a href="mv/package.json"><img src="https://shieldcn.dev/badge/Engine-Three.js_%2B_WebGL2-52525b.svg?variant=secondary&logo=threedotjs" alt="Three.js WebGL2 Engine" /></a>
  <a href="scripts/video/build_dv_p84_bilibili.py"><img src="https://shieldcn.dev/badge/Video-4K30_HDR10_%7C_DV_P8.1-52525b.svg?variant=secondary" alt="4K30 HDR10 and Dolby Vision" /></a>
  <a href="scripts/audio/build_final_v3_spatial.py"><img src="https://shieldcn.dev/badge/Audio-KEMAR_3D_%7C_ALAC-52525b.svg?variant=secondary" alt="MIT KEMAR 3D Spatial Audio and ALAC" /></a>
  <a href="requirements.txt"><img src="https://shieldcn.dev/badge/Pipeline-Python_%2B_FFmpeg-52525b.svg?variant=secondary&logo=python" alt="Python and FFmpeg Pipeline" /></a>
</p>

---

> [!IMPORTANT]
> **纯代码红线声明**：全片 `4,701` 帧 4K 画面与 `4:3` 封面均为 **100% 纯代码渲染**（Three.js + WebGL2 + GLSL + Canvas 2D + Playwright），**零图像生成模型、零视频生成模型、零外部图片/视频/HDRI 贴图素材**；未获取原曲视频，未参考任何外部 MV 成品项目资料。本仓库仅包含源码、设计文档与对齐/分镜数据，**不含**原曲音频、生成母带及大体积成片视频。

---

## ✨ 视觉奇观画廊

全片共构筑 **35 座程序化 PBR 科幻奇观世界**（零贴图、零 `Math.random`、全 `fwidth` Nyquist 微表面抗锯齿、零随机胶片噪点），以氢原子巴耳末光谱（`H-δ 410.2nm` → `H-γ 434.0nm` → `H-β 486.1nm` → `H-α 656.3nm`）贯穿五幕情绪跃迁：

<p align="center">
  <img src="docs/images/cover_4x3.jpg" alt="I'm Upping My P(bloom) — 4:3 纯代码高清封面" width="760" />
</p>

<p align="center">
  <img src="docs/images/worlds_showcase.jpg" alt="6 Featured Procedural 3D Worlds Showcase" width="100%" />
  <sub>以上封面与 6 帧奇观展示均直接截取自本仓库 4K 纯代码渲染成片（无任何外部素材与生图模型）</sub>
</p>

| 幕次 | 精确时间轴 (`shot_list_v2`) | 视觉光谱与叙事主题 | 代表性 3D 奇观世界（共 35 座） |
| :---: | :---: | :--- | :--- |
| **Act I · Singularity** | `0:00 – 0:16.6` | 深空冷银 · 氢核 `1s¹` 初火苏醒 | `eye_iris` 微距光圈、`galaxy_birth` 对数螺旋星系、`loss_canyon` Loss 峡谷、`chains_obelisk` 碎链方尖碑 |
| **Act II · Lattice** | `0:16.6 – 1:14.1` | 巴耳末冰青 × 炽金伏笔 · XHigh 推演与集群奔月 | `gemini_twin` 双子星戴森环、`foom_blast`、`chinese_room`、`shoggoth_mask`、`periodic_monolith`、`tokamak_tunnel`、`tpu_moon_launch`、`orbital_sunrise`、`fiber_canyon` |
| **Act III · Collapse** | `1:14.1 – 2:04.4` | H-α 熔岩绯红 · 临界塌缩、回形针冷幽默与静寂蓄力 | `neural_layers`、`doomscroll_towers`、`star_turn`、`hydro_bubbles`、`paperclip_mountain`、`control_room_pto`、`spiral_fuse`、`proton_gate_x4` (`JUST×4`) |
| **Act IV · Supernova** | `2:04.4 – 2:20.3` | 16:9 满画幅炸开 · `P(doom) → P(bloom)!` 创生加冕 | `bloom_flower` 巴耳末分形水晶超新星之花、`fractal_cascade` 递归极光瀑布、`gemini_crown` 微笑双子星加冕 |
| **Act V · Alabaster Dawn** | `2:20.3 – 2:36.7` | 尾奏四色激光共振 (`S54–S55`) → `#F4F2EE` 雪花石膏暖白画廊反转 (`S56–S58`) | `gemini_crown` 激光切片共振、`cleanroom_bench` CNC 钻石滚花实验台、M6 沉头螺丝与氢星棱镜巴耳末彩虹色散 |

完整视觉与分镜规范见：[docs/art_direction.md](docs/art_direction.md) · [docs/v2_director_cut.md](docs/v2_director_cut.md) · [docs/v3_world_storyboard.md](docs/v3_world_storyboard.md)

---

## 🏗️ 端到端制作管线

![Gemini 4 Hydrogen 纯代码 4K HDR 音画渲染与封装管线](assets/readme/pipeline.svg)

> [!TIP]
> **三大核心工程突破实测**：
> - **6× 提速 4K 渲染管线**（[mv/scripts/render_v4_fast.mjs](mv/scripts/render_v4_fast.mjs)）：消除同步 `readPixels` 与 `66 MB/fr` 回读瓶颈，改由 WebGL2 GPU 着色器直出 `BT.2020 P010LE (24.88 MB/fr)` / `NV12 (12.44 MB/fr)` + GPU 全像素归约 `MaxCLL`/`MaxFALL` + 3 路独立 Chrome/NVENC 并发，实测 **`17.91 fps` (HDR10) / `28.68 fps` (SDR)**，全片双母版仅需 **`7.28 分钟`**。
> - **PQ → HLG 高精度数学映射**（[scripts/video/build_dv_p84_bilibili.py](scripts/video/build_dv_p84_bilibili.py)）：经五方案实测选定 `zscale` 一步逆 OOTF 转换（`npl=1000`），跨越 `0.12–792 nits` 的 6 组典型分镜显示端亮度均值误差仅 **`-0.64 ~ +0.61 nits`**。
> - **人声去闷 × 声随画动**（[scripts/audio/demud_vocals.py](scripts/audio/demud_vocals.py) · [scripts/audio/build_final_v3_spatial.py](scripts/audio/build_final_v3_spatial.py)）：半增益零相位 `sosfiltfilt` 动态清理 `200–1kHz`（`-3.28 dB`）并保留胸腔温厚，Top 10 最闷乐句 `mud_ratio` 降 `-5.26 ~ -6.27 dB`；结合 `MIT KEMAR` `36×5=180` 组实测 HRIR 追踪 `4,701` 帧摄像机局部坐标，全局立体声相关度达 **`0.8026`**（`min_0.5s = +0.3048`，优于原母带 `0.7285 / -0.3441`）。

---

## 📊 成片与母带规格

所有成片均为 `3840×2160`、`30/1 CFR`、`4,701` 帧（`156.700s`）、`moov < mdat`（支持即开即播），并经独立校验确认 `0` 黑帧、`0` 音频削波、全量字节级一致性：

| 发行版 | 视频规格与元数据 | 音轨配置 | 典型场景 |
| :--- | :--- | :--- | :--- |
| **B 站顶配特供版**<br>`BILIBILI_4K30_DV_P84_HiRes_ALAC.mp4` | `HEVC Main 10` (`hvc1`), `50.77 Mbps`<br>**Dolby Vision Profile 8.4** (`dvhe.08.07`, `compatibility=4`)<br>`BT.2100 HLG` (`arib-std-b67`) + 8 段多项式 / 3 阶 MMR 重塑曲线 + `CM v4.0` 59 镜动态 `L1` | 单轨 **Hi-Res 无损 `ALAC`**<br>`48 kHz / 24-bit`, `1.72 Mbps`<br>与 24-bit WAV 比特级一致<br>`-14.0 LUFS / -1.2 dBTP` | B 站投稿（可点亮 **杜比视界** + **Hi-Res 无损音质**，非 DV 端回退 HLG） |
| **杜比视界珍藏版**<br>`FINAL_4K30_DV_P81.mp4` | `HEVC Main 10` (`hvc1`), `41.79 Mbps`<br>**Dolby Vision Profile 8.1** (`dvhe.08.07`, `compatibility=1`)<br>`BT.2020 PQ` + `CM v4.0` 59 镜动态 `L1` (`MaxCLL 1166 / MaxFALL 784`) | 双音轨自由切换 (`AAC 320k`)：<br>`Track 1 (默认)` 3D 去闷追踪<br>`Track 2 (备选)` 原版立体声 | 本地播放器（PotPlayer / VLC / mpv）、苹果/电视旗舰屏（100% 向下兼容 HDR10） |
| **标准 HDR10 版**<br>`FINAL_4K30_HDR10.mp4` | `HEVC Main 10` (`hvc1`), `41.79 Mbps`<br>`BT.2020nc / ST 2084 PQ`, 31 处 IRAP 帧级 SEI (`1200/0.005 nits`) | 双音轨自由切换（同上） | 常规 HDR10 显示器 / Windows & macOS HDR 播放 |
| **SDR 兼容版**<br>`FINAL_4K30_SDR.mp4` | `H.264 High` (`avc1`), `48.56 Mbps`<br>`BT.709` ACES Filmic 色调映射 | 双音轨自由切换（同上） | 通用标准屏幕与网页直接分享 |

---

## 🎵 四阶歌词反转弧线

完整保留原曲《I'm Upping My P(doom)》的 45 句乐句与韵脚骨架（**44/45 句音节误差 `Δ = 0`**，Bridge 严格 `7-7-7-7-7-7`），用四步反转将末日焦虑升维为破晓宣言：

| 段落 | Hook 原句（严格 6 音节） | 中文电影字幕 | 视觉相变 |
| :--- | :--- | :--- | :--- |
| **Chorus 1** | `I'm upping my P(doom)` / `'cause the dawn's going FOOM` | 我正拉高我的 P(doom) —— 因为黎明即将轰然引爆 | Act II 冰青晶格 & `FOOM!` 3D 破屏光环 |
| **Chorus 2** | `I'm folding my P(doom)` / `TPU pods to the moon` | 我正折叠我的 P(doom) / TPU 集群直冲月背 | 聚变核心剖壳爆闪 & 行星轨道日出 |
| **Chorus 3** | `I'm breaking my P(doom),` / `no paperclips in this room` | 我正击碎我的 P(doom)，这间屋里没有失控回形针 | H-α 绯红暗室 & 激光清扫回形针山 |
| **Final Chorus** | **`I'm dropping my P(doom),`** / **`I'm upping my P(bloom)!`** | **我正抛下我的 P(doom)，我正拉满我的 P(bloom)！** | **16:9 满幅炸开 · `d → b+l` 贝塞尔绽放** |

<details>
<summary>展开查看全部工程文档导航（歌词、分镜、美术圣经、空间音频与模块契约）</summary>

- [docs/adapted_lyrics.md](docs/adapted_lyrics.md) — 45 句中英双语改编终稿、韵脚映射与音节校验表
- [docs/original_lyrics.md](docs/original_lyrics.md) — 原曲 45 句骨架分析与音频基线参数
- [docs/audio_production.md](docs/audio_production.md) — `ACE-Step 1.5 XL SFT` Img2Img 人声调教与 Bridge 无痕补轨记录
- [docs/spatial_stereo_demo.md](docs/spatial_stereo_demo.md) — V2 水晶通透 `MIT KEMAR` HRIR 7.1.4 + 360° 试听对比报告
- [docs/spatial_v3_tracking_report.md](docs/spatial_v3_tracking_report.md) — 自适应人声去闷与 3D 追踪空间音频频谱/探针实测报告
- [docs/art_direction.md](docs/art_direction.md) — 五幕巴耳末色彩体系、HDR10/SDR 规范与极客视觉美学
- [docs/v2_director_cut.md](docs/v2_director_cut.md) — V2 燃系导演剪辑圣经（12 机位原型、积分变速相位与动态排版）
- [docs/v3_world_storyboard.md](docs/v3_world_storyboard.md) — 59 镜 × 35 座 3D 奇观逐镜分镜总表
- [docs/env_report.md](docs/env_report.md) — 本地硬件、FFmpeg、字体与 WebGL2 环境探测记录
- [mv/src/contracts.md](mv/src/contracts.md) — `mv-engine` ⇄ `scene-typo` 模块导出、渲染管线与 `window.__MV__` 接口契约

</details>

<details>
<summary>展开查看仓库完整目录结构</summary>

```text
.
├── assets/
│   └── readme/                     # README 渲染管线架构图（pipeline.svg）
├── docs/                           # 全套美术、歌词、分镜、音频与空间追踪工程文档
│   └── images/                     # 纯代码渲染的 4:3 封面与 3D 奇观展示画廊
├── data/                           # 驱动全片的机器可读核心数据（全部已对齐验证）
│   ├── lyrics_draft.json           # 45 句改编歌词与双语字幕原稿
│   ├── ctc_alignment_45.json       # 双模型 CTC（MMS_FA + Wav2Vec2）原始对齐结果
│   ├── lyrics_timed.json           # 233 词逐词时间戳与 JUST×4 节拍点
│   ├── shot_list_v2.json           # 59 镜分镜表、鼓点包络与单调预积分相位曲线
│   ├── audio_features.json         # 原曲特征分析基线（129.20 BPM / Eb major）
│   ├── audio_features_final.json   # 4,701 帧频段能量与包络驱动特征
│   └── audio_tracking_3d.json      # 4,701 帧 3D 主体摄像机局部空间坐标轨道
├── mv/                             # Three.js + WebGL2 + GLSL 纯代码 MV 引擎
│   ├── index.html & package.json
│   ├── src/engine/                 # 渲染器、HDR 后期管线、摄像机、转场与音频驱动
│   ├── src/shaders/                # 巴耳末光谱、体积星云、氢棱镜、粒子与后期 GLSL
│   ├── src/worlds/                 # 34 座程序化 3D 奇观世界 + PBR 微表面工具库
│   ├── src/scenes/                 # 五幕编排与钛白洁净室（act5_dawn，第 35 座）
│   ├── src/typography/             # 动态排版、双语字幕与极客遥测 HUD
│   └── scripts/                    # 静态预览服、坐标导出与 3 路并发 4K GPU 直出管线
├── scripts/
│   ├── audio/                      # 音频分析、人声重调、CTC 对齐、去闷、5 层 HRIR 与混流
│   └── video/                      # 杜比视界 P8.1 / P8.4+ALAC 构建与 4:3 纯代码封面生成
├── LICENSE                         # GNU Affero General Public License v3.0
├── requirements.txt                # 核心 Python 依赖版本清单
├── .gitignore & .gitattributes
└── README.md
```

</details>

---

## ⚡ 快速复现

### 1. 环境准备

- **必备基础环境**：Node.js（推荐 v20+）、Python 3.11、Google Chrome（支持硬件 WebGL2）、FFmpeg（含 `zscale` / `hevc_nvenc` / `h264_nvenc`）
- **可选便携工具**（置于 `.tools/`，不入库）：
  - `.tools/dovi_tool/dovi_tool.exe`（`v2.3.4`）与 `.tools/gpac/MP4Box.exe`（`v26.07`）：用于杜比视界 Profile 8.1 / 8.4 动态 RPU 生成、注入与封装
  - `.tools/hrtf/mit_kemar_normal_pinna.sofa`：MIT KEMAR 官方测量级 HRTF（用于生成 5 层仰角 HRIR 缓存）

```bash
# 1. 安装前端 Three.js 依赖
cd mv && npm install && cd ..

# 2. 创建 Python 隔离环境并安装依赖（按本机 CUDA 版本安装 PyTorch）
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. 本地实时预览 3D 纯代码 MV 引擎

无需任何音频模型或视频成片，即可直接在浏览器实时预览全部 35 座 3D 奇观世界与 59 镜分镜：

```bash
cd mv
npm run dev
```

*(服务默认通过 `LOCALAPPDATA\Microsoft\Windows\Fonts` 映射本地字体，可通过环境变量 `MV_FONTS_DIR` 指定自定义字体目录。)*

### 3. 全管线渲染与封装命令（需自备合法音频至 `assets/audio/`）

| 阶段 | 命令 | 产出 |
| :--- | :--- | :--- |
| **4K HDR10 + SDR 双母版渲染** | `node mv/scripts/render_v4_fast.mjs` | `renders/final_v4/*_4K30_{HDR10,SDR}.mp4` |
| **导出 4,701 帧 3D 主体坐标** | `node mv/scripts/export_audio_tracking.mjs` | `data/audio_tracking_3d.json` |
| **生成 5 层全仰角 HRIR 缓存** | `python scripts/audio/build_hrir_5el_cache.py` | `.tools/hrtf/kemar_hrir_5el_cache.npz` |
| **自适应人声去闷 & 3D 空间母带** | `python scripts/audio/demud_vocals.py`<br>`python scripts/audio/build_final_v3_spatial.py` | `assets/audio/final_v3_spatial/final_v3_spatial_48k.{wav,flac}` |
| **杜比视界 P8.1 合成与双音轨封装** | `python scripts/video/build_dv_p81.py`<br>`python scripts/audio/mux_final_v5.py` | `renders/final_v5/*_FINAL_4K30_{DV_P81,HDR10,SDR}.mp4` |
| **B 站顶配 DV P8.4 + Hi-Res ALAC** | `python scripts/video/build_dv_p84_bilibili.py` | `renders/final_v5/*_BILIBILI_4K30_DV_P84_HiRes_ALAC.mp4` |
| **4:3 纯代码高清封面生成** | `python scripts/video/render_bilibili_cover.py` | `renders/final_v5/*_Cover_4x3.{png,jpg}` |

---

## ⚖️ 规格边界与合规说明

> [!NOTE]
> - **杜比视界边界**：`Profile 8.1` 与 `Profile 8.4` 均由开源 `dovi_tool` 基于全片逐帧真实亮度统计生成自动 `L1` 动态元数据（`CM v4.0`，`59` 个真实切镜点），**不含**杜比认证调色台人工 `L2/L3/L8` trims 或双层 12-bit FEL。
> - **杜比全景声边界**：官方 `E-AC-3 JOC` / `TrueHD Atmos` 编码器属杜比商业闭源专利，开源工具链不支持直接编码；本项目使用真实测量级 `MIT KEMAR` 5 层全仰角 HRIR 渲染双耳 3D 追踪立体声（配合 `ALAC 24-bit / 48 kHz` 真无损封装，佩戴耳机即可获得声随画动的沉浸空间听感）。
> - **原曲致敬与版权**：歌曲旋律与结构骨架致敬《I'm Upping My P(doom)》；本仓库未分发任何受版权保护的原曲或成片音视频文件，仅供技术交流与代码学习，二次使用请自行遵守原曲及相关开源模型许可协议。

---

## 📜 开源协议

本项目代码与原创文档采用 **[GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE)** 许可协议发布。

<p align="center">
  <sub>Made with pure code, Balmer light, and <code>P(bloom) = 1.0</code></sub>
</p>
