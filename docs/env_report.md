# 本地音视频与渲染环境探测报告

> 探测角色：`env-audio-probe`  
> 探测范围：仅限本地只读检查（未联网下载任何依赖/模型、未安装或修改任何环境、未生成任何临时垃圾文件）  
> 工作区：`<workspace>`  
> 说明：用户已授权「**人声允许使用 ComfyUI 或其他合成方案，视频和画面不允许**」；因此本文仅盘点 ComfyUI 中可用于**音频/人声/歌声**的节点与状态，严格禁止规划或使用任何图像/视频生成模型用于画面。

---

## 1. 硬件、操作系统与磁盘空间

| 项目 | 探测结果 | 备注 |
| --- | --- | --- |
| 操作系统 / Shell | Windows, PowerShell 5.1 | 命令脚本避免使用 `&&` / `||` |
| CPU | Intel 24 核 32 线程 (`Genuine Intel(R) 0000`) | 多核足以支撑音频 DSP 与多路管道编码 |
| 内存 (RAM) | `95.6 GB`（探测时可用 `71 GB`） | 非常充裕，可承载多帧内存缓冲 |
| GPU | **NVIDIA GeForce RTX 3090** | VRAM `24576 MiB`（空闲 `22248 MiB`），Compute Capability `8.6`，驱动 `621.14` |
| CUDA Toolkit (`nvcc`) | **未安装系统级 `nvcc`** | `E:\AI\ComfyUI\.venv` 自带 PyTorch CUDA 13.0 运行时 |

### 磁盘剩余空间

| 盘符 | 可用空间 | 已用空间 | 适用定位 |
| --- | ---: | ---: | --- |
| `C:` | `624.10 GB` | `328.15 GB` | 系统/程序盘（不建议放大量渲染临时帧） |
| `D:` | `206.72 GB` | `687.53 GB` | 本地可用盘 |
| **`E:`（工作区所在盘）** | **`174.55 GB`** | `1688.47 GB` | 足够支撑管道直通 4K 渲染与工程资产；**不足以存放全片未压缩 Raw 帧** |
| `F:` | `293.16 GB` | `660.71 GB` | 备用本地大盘（如需暂存 ProRes 母带） |
| `Z:` | `15787.35 GB` | `46776.81 GB` | 疑为网络盘/NAS，仅适合冷归档，不建议做高速帧缓存 |

---

## 2. Python 环境与依赖盘点

系统**未安装** `conda` / `mamba` / `pipx` / `poetry`，已安装 `uv 0.13.7`（`%USERPROFILE%\AppData\Local\Programs\Python\Python313\Scripts\uv.exe`）。

### 2.1 现有 Python 解释器 / 虚拟环境

| 环境路径 | Python 版本 | 关键已安装包 | CUDA / 加速状态 |
| --- | --- | --- | --- |
| `%USERPROFILE%\AppData\Local\Programs\Python\Python313\python.exe`（默认 `python`） | `3.13.17` | `numpy 2.5.4`, `scipy 1.18.1`, `pillow 13.0.0`, `opencv-python-headless 5.1.0.95`, `onnxruntime 1.32.0`, `PySide6 6.12.0` (含 `PySide6_WebEngine`), `dxcam 0.3.0`, `uv 0.13.7` | **无 `torch`**；`onnxruntime` 仅含 `CPUExecutionProvider` / `AzureExecutionProvider` |
| `%USERPROFILE%\AppData\Roaming\uv\python\cpython-3.11.18-windows-x86_64-none\python.exe` | `3.11.18` | 仅 `pip 26.2.2`, `setuptools 84.2.0` | 空环境（适合用 `uv` 克隆隔离音频工具 venv） |
| `%USERPROFILE%\AppData\Roaming\uv\python\cpython-3.14.10-windows-x86_64-none\python.exe` | `3.14.10` | `uv` 托管解释器（未逐项探测包） | 音频/ML 生态兼容性不如 3.11/3.12 |
| `E:\AI\ComfyUI\.venv\Scripts\python.exe`（现成 GPU venv，共 85 包） | `3.12.13` | `torch 2.14.0+cu130`, `torchaudio 2.11.0+cu130`, `torchvision 0.29.0+cu130`, `transformers 5.17.0`, `av 18.1.0`, `numpy 2.5.2`, `scipy 1.18.1`, `pillow 12.3.0`, `einops 0.8.2`, `safetensors 0.8.0`, `huggingface_hub 1.33.0`, `kornia 0.8.3` | **实测 CUDA 可用**：`torch.cuda.is_available() == True` (`NVIDIA GeForce RTX 3090`, CUDA `13.0`) |
| `E:\AI\comfy-mcp\.venv\Scripts\python.exe` | `3.12.13` | 无音频/ML 关键包 | 跳过 |

> **关键发现**：系统默认 Python 3.13 **未安装**以下任何音频/分离/人声/渲染包：  
> `torch`, `torchaudio`, `librosa`, `soundfile`, `demucs`, `audio-separator`, `edge-tts`, `pyttsx3`, `piper`, `kokoro`, `pyworld`, `parselmouth`, `pedalboard`, `mido`, `pretty_midi`, `playwright`, `pydub`, `pyrubberband`, `sox`, `whisper`, `faster-whisper`, `crepe`, `torchcrepe`, `basic_pitch`, `music21`, `essentia`。  
> 如后续需要 Python 音频/分离/MIDI 工具链，**不要污染** `E:\AI\ComfyUI\.venv` 或全局 Python，建议基于 `Python 3.11.18` 或 `3.12` 用 `uv` 在项目内建独立 `.venv`（注：PyTorch/torchaudio 可视需要决定是否复用或独立安装）。

---

## 3. 本地音频/歌声工具、DAW、VST3 与模型缓存

### 3.1 开源/常见歌声合成与 CLI 工具探测结果

| 类别 | 状态 |
| --- | --- |
| 歌声合成 (`OpenUtau`, `Synthesizer V`, `UTAU`, `DiffSinger`, `ACE-Step`) | **未安装** |
| 变声/TTS/分离独立工具 (`RVC`, `GPT-SoVITS`, `UVR5`, `Audacity`, `MuseScore`) | **未安装** |
| 其他 DAW (`FL Studio`, `Ableton Live`, `Reaper`, `Cubase`, `Melodyne/Celemony`) | **未安装** |
| CLI 工具 (`yt-dlp`, `sox`, `rubberband`, `espeak-ng`, `fluidsynth`, `blender`) | **未安装** |
| Windows 内置离线 TTS | **有**：SAPI5 (`Microsoft Huihui Desktop` zh-CN, `Microsoft Zira Desktop` en-US)；OneCore (`Huihui`, `Kangkang`, `Yaoyao` zh-CN)。仅适合占位/机械语音采样，音质不适合作主唱 |

### 3.2 重大发现：已安装商业级专业音频制作与后期全家桶

虽然没有开源 SVS/RVC，但本机已配备**工作室级 DAW 与干声分离/修音/混音母带工具链**：

- **DAW**：`PreSonus Studio One 7` (`7.0.2.103351`, `C:\Program Files\PreSonus\Studio One 7`)
- **AI 干声分离 / 音频修复**：
  - `Acon Digital Remix 1.0.5`（`C:\Program Files\Common Files\VST3\Acon Digital\Remix.vst3`）—— 专业分轨/人声分离 VST3 插件
  - `iZotope RX 11 Audio Editor 11.1.0`（含独立程序与 VST3：`Dialogue Isolate`, `Voice De-noise`, `Spectral De-noise`, `De-reverb`, `De-ess`, `De-click`, `Breath Control`, `Spectral Editor` 等）
  - `Supertone Clear.vst3`（人声降噪/去混响）
- **人声修音 / 调性检测**：
  - `Antares Auto-Tune Pro 11.0.0`（`Auto-Tune Pro.vst3`, `Auto-Key.vst3`）
  - `Overloud Gem Voice-64`, `Gem Dopamine-64`, `Gem EQP-64`
- **顶级混音/母带/空间效果器（VST3）**：
  - `FabFilter Total Bundle 2024.12`（`Pro-Q 4`, `Pro-C 2`, `Pro-L 2`, `Pro-MB`, `Pro-DS`, `Pro-R 2`, `Saturn 2`, `Timeless 3`, `Twin 3`, `Volcano 3`）
  - `ValhallaDSP` 全系（`VintageVerb`, `Shimmer`, `Supermassive`, `Delay`, `Room`, `Plate`, `FreqEcho`, `SpaceModulator`, `UberMod`）
  - `Solid State Logic`（`Vocalstrip 2`, `Bus Compressor v6`, `X-EQ 2`, `X-Saturator` 等）
  - `Slate Digital Fresh Air`, `Softube Tube-Tech CL 1B mk II`, `Cradle The God Particle`, `ThreeBodyTech VOTT(64)`, `Fuse Audio Labs OCELOT Limiter`, `iZotope Insight 2`, `Plugin Alliance`（70+ 插件，含 `Shadow Hills Mastering Comp`, `Maag EQ4`, `Black Box HG-2MS` 等）, `KLEVGR. FX` 全系
- **视频/路由辅助**：`Adobe Premiere Pro 2026` (`26.5.2`), `OBS Studio 33.0.1` (+ `Spout 2 OBS Plugin`), `loopMIDI`, `teVirtualMIDI64`

> 注：以上 VST3 插件属于商业桌面软件插件（非无头 CLI），适合由用户在 Studio One 7 / RX 11 中手动精修或导出；如果希望**全自动命令行流水线**，则需走 Python/`ffmpeg` 路线。

### 3.3 本地 ComfyUI 音频/人声/歌声能力专项探测（新增）

| 项目 | 探测结果 |
| --- | --- |
| 安装路径与版本 | `E:\AI\ComfyUI`，版本 **`0.37.0`**（启动脚本 `E:\AI\start-comfyui.ps1`，监听 `127.0.0.1:8188`） |
| 运行与端口状态 | **`127.0.0.1:8188` 当前未启动**（无 8188/8189/7860/9880/9872 等监听端口）；系统中存在 `comfy-mcp` 进程（PID `8268`），未连接本地 ComfyUI 服务 |
| `custom_nodes` | **无第三方音频/TTS/SVC/分离节点**（仅 `__pycache__`、`example_node.py.example`、`websocket_image_save.py`） |
| **原生内置音频/歌声节点**（`comfy_extras/`） | - **`nodes_ace.py`（ACE-Step 1.0 / 1.5 原生支持）**：`TextEncodeAceStepAudio`、`TextEncodeAceStepAudio1.5`、`EmptyAceStepLatentAudio`、`EmptyAceStep1.5LatentAudio`、`ReferenceTimbreAudio`（Set Reference Audio，支持参考音色！）<br>- **`nodes_minimax_music.py`（MiniMax Music 3 原生支持）**：`MiniMaxMusic3TextEncode`（支持 `caption` + `lyrics` + `max_duration`）、`EmptyMiniMaxMusic3LatentAudio`<br>- **`nodes_audio_encoder.py`**：`AudioEncoderLoader`、`AudioEncoderEncode`、**`SheetSage2AudioToABC`**（音频转 ABC 乐谱！）<br>- **`nodes_audio.py`**：`LoadAudio`、`RecordAudio`、`SaveAudio`（含 MP3/Opus/Advanced）、`TrimAudioDuration`、`SplitAudioChannels`、`JoinAudioChannels`、`AudioConcat`、`AudioMerge`、`AudioAdjustVolume`、`AudioEqualizer3Band`、`ConditioningStableAudio`、`VAEEncodeAudio` / `VAEDecodeAudio`<br>- **`nodes_lt_audio.py`**：`LTXVAudioVAELoader` / Encode / Decode（音频 VAE 编解码组件） |
| **云端 API 节点**（`comfy_api_nodes/`） | 存在 `nodes_elevenlabs.py`、`nodes_fishaudio.py`、`nodes_minimax.py`（需 API Key 与联网计费，非本地离线模型） |
| **本地音频/歌声模型权重** | **`E:\AI\ComfyUI\models\audio_encoders` 为空（0 文件）**；`text_encoders`、`vae` 子目录均为空；`extra_model_paths.yaml` 指向 `E:\AI\Models`，其中仅存在 `minimax_h3_audio_vae_fp32.safetensors`（577.2 MB，配套音频 VAE），**无任何已下载的 ACE-Step 1.0/1.5、MiniMax Music 3、Stable Audio、SheetSage2、RVC 或人声分离权重** |
| 本地音频 Workflow | `E:\AI\Workflows` 中**无任何音频/歌声工作流** |

> **关键结论**：ComfyUI `0.37.0` 的**代码架构原生就绪**（内置了 `ACE-Step 1.5`、`MiniMax Music 3`、`ReferenceTimbreAudio` 与 `SheetSage2AudioToABC` 等顶级音频/歌声节点，且 RTX 3090 24GB VRAM + PyTorch 2.14 CUDA 13.0 完全满足推理），**但尚未下载对应的开源音频模型权重**（也未安装第三方 TTS/RVC/分离 custom nodes）。

### 3.4 本地模型缓存盘点

| 缓存路径 | 已有模型 | 体积 | 对本项目的价值 |
| --- | --- | ---: | --- |
| `%USERPROFILE%\.cache\huggingface\hub` | `Intel/dpt-hybrid-midas`（其余目录为空） | `933.9 MB` | 无音频/歌声/分离权重 |
| `%USERPROFILE%\.cache\modelscope\models` | `iic--SenseVoiceSmall` (`896.5 MB`)<br>`iic--speech_paraformer-large-vad-punc...` (`867.5 MB`)<br>`iic--speech_seaco_paraformer_large...` (`952.7 MB`)<br>`iic--punc_ct-transformer_cn-en...` (`1131.8 MB`)<br>`iic--speech_fsmn_vad...` (`3.8 MB`) | 合计 `~3.85 GB` | 全套中文/中英 **ASR 语音识别**模型（需安装 `funasr` 运行时才能调用），可用于辅助歌词时间戳对齐，**非 TTS/SVC/分离模型** |
| `E:\AI\Models\vae` | `minimax_h3_audio_vae_fp32.safetensors` | `577.2 MB` | 仅音频 VAE 组件，非独立歌声/TTS 模型 |
| 其它（`demucs`/`whisper`/`rvc`/`kokoro`/`piper`/`ace-step`/`minimax_music`） | **无缓存** | `0 MB` | 无现成 `ggml`/`htdemucs`/`rmvpe`/`hubert`/歌声权重 |

---

## 4. Node.js 与 FFmpeg 能力探测

### 4.1 Node.js 环境
- `Node`: **`v26.13.0`**；`npm`: **`11.20.0`**；`npx` 可用。
- 无 `pnpm` / `yarn` / `bun` / `deno` / 全局 `playwright`。
- 全局包：`rea-agents@7.1.0`。
- `_npx` 缓存：`chrome-devtools-mcp@^1.16.0`、`get-shit-done-cc@^1.42.3`、`@opengsd/gsd-core@^1.20.1`。
- **无** Playwright/Puppeteer 自带浏览器缓存（但系统已装 Chrome 158 与 Edge 159，可复用系统浏览器，**无需额外下载浏览器二进制**）。

### 4.2 FFmpeg 9.1 / FFprobe 9.1 (`gyan.dev full_build`)

- **硬件加速后端 (`-hwaccels`)**：`cuda`, `d3d11va`, `d3d12va`, `vulkan`, `opencl`, `dxva2`, `vaapi`, `qsv`, `amf`。
- **4K60 硬件编码实测（Null 输出测试）**：
  - `h264_nvenc`：**通过**（`3840×2160 @ 60fps`）
  - `hevc_nvenc`：**通过**（`3840×2160 @ 60fps`，支持 10-bit 主 profile 抗色带）
  - `av1_nvenc`：**不可用**（报错 `No capable devices found` —— RTX 3090 为 Ampere 架构，仅支持 AV1 硬解，不支持硬编；RTX 40 系起才支持）
- **其他可用编码器**：
  - 视频软编/中间档：`libx264`, `libx265`, `libsvtav1`, `prores_ks`, `prores_ks_vulkan`, `dnxhd`
  - 音频：`flac`, `pcm_s24le`, `pcm_f32le`, `libopus`, `aac`, `libmp3lame`, `libvorbis`
- **关键音频滤镜（已确认编译）**：
  - **`rubberband`（实测运行通过）** —— 高质量不变调变速 / 变调
  - `asetrate`, `atempo`, `afftdn`, `arnndn`, `anlmdn`, `loudnorm`, `ebur128`, `sidechaincompress`, `stereotools`, `equalizer`, `anequalizer`, `acompressor`, `alimiter`, `agate`, `compand`, `highpass`, `lowpass`, `asdr`
  - `whisper`（`whisper.cpp` 集成，支持 `use_gpu=true`，需外部提供 `ggml` 模型路径）
- **关键视频/合成滤镜**：
  - `ass`, `subtitles`, `drawtext`, `overlay_cuda`, `xfade`, `tblend`, `minterpolate`, `zscale`, `tonemap`, `cas`, `hqdn3d`, `unsharp`, `colorspace`, `showwaves`, `showspectrum`, `showfreqs`, `avectorscope`

---

## 5. 本地字体资源盘点（441 个文件 / 469 个注册项）

本机用户字体目录（`%USERPROFILE%\AppData\Local\Microsoft\Windows\Fonts`）与系统字体目录（`C:\Windows\Fonts`）**字体储备极其豪华，零联网下载即可实现电影级中英文科技排版**：

| 排版角色 | 推荐本地字体（文件名确认存在） | 风格特征 |
| --- | --- | --- |
| **英文 Display / 主标题** | `ClashDisplay`（Extralight~Bold + Variable）<br>`SpaceGrotesk[wght]`<br>`BebasNeue-Regular`<br>`Oswald[wght]`<br>`DelaGothicOne-Regular` | 几何先锋/高对比电影海报感；`ClashDisplay` + `SpaceGrotesk` 极契合“氢/聚变/xHigh 推理”美学 |
| **英文 Sans / 副标题与正文** | `Inter`（`opsz,wght` + Italic）<br>`Satoshi`（Light~Black + Variable）<br>`IBMPlexSans[wdth,wght]`<br>`Montserrat[wght]` / `Poppins` (Thin~Black)<br>`SourceSans3[wght]` / `Jost[wght]`<br>`Bahnschrift`（系统 DIN 感可变体） | `Inter` / `Satoshi` 现代精准；`Bahnschrift` 适合工业级参数与指标标签 |
| **英文 Serif / 诗意反差** | `CormorantGaramond[wght]`（+ Italic）<br>`PlayfairDisplay[wght]`（+ Italic）<br>`EBGaramond[wght]`<br>`IBMPlexSerif`（Thin~Bold） | 极适合高光幕间“静默→黎明”的典雅电影片头/引语反差 |
| **Mono / HUD 遥测与代码** | `JetBrainsMono[wght]`<br>`IBMPlexMono`（Thin~Bold + Italic）<br>`SourceCodePro[wght]`<br>`RobotoMono[wght]` / `UbuntuSansMono[wght]`<br>`CascadiaCode` / `Consolas`（系统） | 精确等宽数字，适合 `P(doom) → P(bloom)` 公式、坐标、频谱刻度与时间码 |
| **中文 Sans / 主力字幕** | `HarmonyOS_Sans_SC`（Thin~Black 全字重）<br>`MiSans`（Thin~Heavy + VF）<br>`AlibabaPuHuiTi-3`（35 Thin ~ 115 Black 共 10 档）<br>`NotoSansSC[wght]`<br>`OPPO Sans 4.0` | 极细与极粗反差拉满，变量/多字重适合做节奏呼吸缩放与字重动画 |
| **中文 Display / 冲击力标题** | `SmileySans-Oblique`（得意黑）<br>`优设标题黑` / `站酷高端黑` / `站酷酷黑体`<br>`ZCOOLQingKeHuangYou` / `仓耳渔阳体 W01~W05`<br>`DotGothic16`（点阵科技感） | `SmileySans-Oblique` 兼具几何凌厉与动态倾角，非常适合副歌卡点大字 |
| **中文 Serif / 东方意境** | `NotoSerifSC[wght]`<br>`ZhuqueFangsong`（朱雀仿宋）<br>`Huiwenmincho-improved`（汇文明朝）<br>`ShipporiMincho` / `ZenOldMincho`（日文汉字极优） | 可与 `CormorantGaramond` 混排营造高雅电影字幕感 |

> 提醒：WebGL/Canvas/Headless Chrome 渲染时，请通过 CSS `local()` 或将所需字体以 `@font-face` 直接引用绝对/项目内路径（先做 `document.fonts.ready` 等待），以确保无回退字形并锁定字重。

---

## 6. Headless 浏览器 GPU WebGL2 渲染实测

| 浏览器 | 可执行路径 | 版本 | Headless GPU 实测结果 |
| --- | --- | --- | --- |
| **Google Chrome** | `C:\Program Files\Google\Chrome\Application\chrome.exe` | `158.0.8127.108` | **EXIT 0 · 完全硬件加速 RTX 3090** |
| **Microsoft Edge** | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` | `159.0.4402.55` | **EXIT 0 · 完全硬件加速 RTX 3090** |

实测参数：`--headless=new --no-first-run --no-default-browser-check --disable-gpu-sandbox --enable-webgl --ignore-gpu-blocklist --use-gl=angle --use-angle=d3d11`

实测返回的 WebGL2 能力 JSON（Chrome 与 Edge 完全一致）：
- `webgl2`: `true`
- `vendor`: `"Google Inc. (NVIDIA)"`
- `renderer`: `"ANGLE (NVIDIA, NVIDIA GeForce RTX 3090 (0x00002204) Direct3D11 vs_5_0 ps_5_0, D3D11)"`
- `maxTex`: `16384`（足以承载 4K 多通道 FBO、Bloom 与高分辨率 SDF/LUT 纹理）
- `EXT_color_buffer_float`: `true` / `EXT_color_buffer_half_float`: `true`（**支持 HDR 浮点渲染与 ACES Filmic 色调映射**）
- `OffscreenCanvas`: `true`；`navigator.gpu`（WebGPU）: `true`

---

## 7. 三大核心工程可行方案与对比

### 7.1 伴奏与人声分离可行方案

| 方案 | 依赖与准备成本 | 分离质量 | 自动化程度 | 适用场景 |
| --- | --- | --- | --- | --- |
| **A. 本地专业软件分离（推荐零下载保底）**：**Acon Digital Remix 1.0.5**（挂入 Studio One 7）或 **iZotope RX 11 Music Rebalance** | **零下载 / 立即可用** | ★★★★★（商业级，含 Vocals/Drums/Bass/Piano/Other 实时/离线分轨，且可用 RX 11 `Dialogue Isolate` / `De-reverb` 二次净化） | 手动 GUI 导出 `instrumental.wav` 与 `vocals.wav` | 追求极致干净的纯伴奏、且用户愿意点几下导出 |
| **B. 开源 GPU 全自动分离（需用户同意联网安装）**：新建项目 `.venv`，安装 `demucs` (`htdemucs_ft`) 或 `audio-separator` (`BS-RoFormer` / `MDX-Net`) + CUDA 版 `torch` | 需下载依赖与权重（~2–4 GB，RTX 3090 单曲分离仅 5–20 秒） | ★★★★☆ ~ ★★★★★（`BS-RoFormer` 当前人声分离天花板） | 100% CLI 全自动脚本 | 希望全流水线可复现、免手动操作 DAW |
| **C. 纯 FFmpeg `stereotools` 中置相消（不推荐作为成品）** | 零下载 | ★☆☆☆☆（会丢掉居中的 Kick/Snare/Bass，且残留混响人声） | 100% CLI | 仅作临时粗听/结构参考，**不可用于成片** |

---

### 7.2 “重新调教人声”的本地可用技术路线对比

> **核心瓶颈提示**：本机目前**没有任何**开源歌声合成（SVS）/ 语音克隆 / 歌声转换（SVC）环境或权重缓存（无 OpenUtau / SynthV / DiffSinger / RVC / GPT-SoVITS / ACE-Step），仅存在 Windows 自带机械 TTS（`Huihui`/`Zira`/`Kangkang`/`Yaoyao`）与商业修音插件（`Auto-Tune Pro 11`）。

| 路线 | 具体技术栈 | 效果预期 | 成本与前提 |
| --- | --- | --- | --- |
| **路线 1：纯本地零下载现成工具** | **(1a) 用户/真人哼唱干声 + Studio One 7 + Auto-Tune Pro 11 + Valhalla/FabFilter 链** | ★★★★★（最有灵魂、情感与咬字最准，可调出机械/电音/机器人或自然人声） | 需要用户提供干声录音（哪怕清唱或节奏念白），再进 Auto-Tune Pro 11 锁调精修 |
| | **(1b) Windows SAPI5/OneCore TTS + `ffmpeg rubberband` / `Auto-Tune Pro 11` 音高量化** | ★★☆☆☆（典型“机器朗读强行压调/Vocoder 感”，英文仅 `Zira` 可用、音色偏生硬） | 零下载、纯本地；只适合刻意做“AI 系统宣言/赛博合成器人声”风格，**难以媲美真实歌唱情绪** |
| **路线 2：ComfyUI 原生歌声/音乐合成（已获用户授权仅用于人声/音频）** | **启动 `E:\AI\start-comfyui.ps1` + ComfyUI `0.37.0` 内置 `ACE-Step 1.5`（含 `ReferenceTimbreAudio` 参考音色）或 `MiniMax Music 3` 节点**（另可配合 `SheetSage2AudioToABC` 辅助扒谱）→ 导出人声干声后用 `Acon Digital Remix` / `BS-RoFormer` 剥离干净并送入 Studio One 7 + Auto-Tune Pro 11 混音 | ★★★★☆ ~ ★★★★★（真正完整唱出改编歌词、旋律与情绪，RTX 3090 24GB VRAM 算力极充足；**注意**：ACE-Step 生成偏向整曲/风格重唱，需配合原曲伴奏对齐节奏/调性，或将其作为干声来源重配伴奏） | 需用户允许下载 **ACE-Step 1.5 或 MiniMax Music 3** 开源权重至 `E:\AI\ComfyUI\models\`（目前均未下载，0 个音频权重）；严格只用于音频，不用于任何画面 |
| **路线 3：开源独立 SVS / TTS + 音高精调 Vocoder（需用户批准联网安装）** | **(3a) 轻量级神经网络 TTS（如 `Kokoro` / `edge-tts` / `F5-TTS`）+ `CREPE`/`Parselmouth` 提取原曲人声 F0 音高曲线 + `pyworld` / `Auto-Tune Pro 11` 贴合旋律重合成** | ★★★☆☆ ~ ★★★★☆（音色自然度远胜 SAPI5；结合原曲干声提取的精确 F0 曲线与时长对齐，可做出电子流行/Synth-Pop AI 演唱质感） | 需用户允许联网建 `.venv` 并下载 TTS 模型（数百 MB ~ 2 GB）；无需手动逐音符画 MIDI |
| | **(3b) 专用歌声合成/转换**：`OpenUtau` + `DiffSinger`（如免费声库）或 **原曲人声 + `RVC` / `Seed-VC` 音色转换** | ★★★★☆ ~ ★★★★★（真正“唱出来”的咬字、颤音与强弱动态；若用 `RVC`/`Seed-VC` 转换用户或原曲干声，旋律与律动 100% 保留） | 需用户批准安装对应工具与声库/权重（约 1–4 GB），且注意避免侵犯第三方歌手声线版权 |
| **路线 4：外部商业/在线歌声服务（或 ComfyUI 云端 `ElevenLabs`/`FishAudio` 节点）+ 本地专业混音母带** | 外部工具生成干声（如 Synthesizer V / Vocaloid / ACE Studio / API）→ 回到本机 **Studio One 7 + Auto-Tune Pro 11 + FabFilter + Valhalla + RX 11** 完成工业级混音与母带（并可导出多轨 stem 驱动画面） | ★★★★★（省时且达到商业单曲听感） | 需用户确认是否拥有相关授权工具或 API Key |

**需向用户确认的关键决策点**：
1. 新版人声偏向**自然歌喉**、**空灵合成器 AI 声**（Vocaloid/DiffSinger 风格），还是**带硬核电音/Vocoder 机械质感的科技说唱**？
2. 是否**允许下载开源音频/歌声/分离权重**（如 **ComfyUI 原生 `ACE-Step 1.5` / `MiniMax Music 3`** 音频权重，或在项目隔离 `.venv` 中安装 `demucs`/`audio-separator`/`librosa`/`soundfile`/`pyworld`/`kokoro`）？
3. 是否愿意使用本机已有的 **Studio One 7 + Acon Digital Remix / RX 11 + Auto-Tune Pro 11**（或用户自有干声/外部 SVS 导出）来做关键分离与母带精修？

---

### 7.3 4K (3840×2160) 纯代码渲染 + RTX 3090 NVENC 编码管线与磁盘估算

本机硬件组合（**Chrome 158 RTX 3090 硬件 WebGL2 + 24 核 32 线程 + 95.6 GB RAM + ffmpeg 9.1 `h264_nvenc`/`hevc_nvenc` + E 盘 174.55 GB**）是 4K 纯代码 MV 的**理想执行环境**。

#### 推荐渲染管线：确定性逐帧 + 管道直通（Zero-Temp Frame Pipe）

```text
[Three.js / GLSL Shader / Canvas 2D 确定性渲染页面]
    └── window.__setFrame(frameIndex, timeSec, audioFeatures)  // 锁帧驱动，彻底杜绝掉帧与音画不同步
         └── Playwright (or Node CDP/WebSocket 驱动系统 Chrome 158, --headless=new, D3D11 RTX 3090)
              └── Readback 像素缓冲（Raw RGBA 或 JPEG/PNG 内存流，优先 Raw RGBA / BMP 绕开 PNG 压缩 CPU 瓶颈）
                   └── stdout / stdin 管道直推 ffmpeg 9.1
                        ├── 中间分段档（每 15~30s 一段，支持断点续渲与局部重渲）：
                        │    hevc_nvenc (yuv420p10le / p010le, -preset p7 -tune hq -rc constqp -qp 12)
                        └── 最终母带合并 + 混音封装：
                             ffmpeg concat + FLAC/AAC/PCM 音轨
                             ├── 存档母带：4K60 HEVC 10-bit (45–80 Mbps)
                             └── 通用发布：4K60 H.264 8-bit (`h264_nvenc`, 35–60 Mbps) 或 4K30 档位
```

> **为什么推荐 10-bit `hevc_nvenc`**：纯代码 MV 含大量深空黑底、体积光辉光（Bloom）、星云渐变，8-bit H.264 极易产生色带（Banding）；RTX 3090 的 `hevc_nvenc` 支持 10-bit 编码与高速硬件压制，色带抑制远优于 8-bit，同时保留极小体积。

> **关于采集驱动**：目前未装 `playwright`，后续只需在项目目录轻量安装 `playwright-core` 或使用原生 Node `ws` 直连 Chrome DevTools Protocol（无需下载 Chromium，直接指派 `C:\Program Files\Google\Chrome\Application\chrome.exe`）。

#### 磁盘空间估算（以 3 分钟 = 180s / 4 分钟 = 240s 为例）

| 方案 | 帧率 | 单帧/码率估算 | 3 分钟 (180s) | 4 分钟 (240s) | 对 E 盘 (`174.55 GB`) 可行性 |
| --- | --- | --- | ---: | ---: | --- |
| **未压缩 Raw RGBA 落盘** | 60fps | `3840×2160×4 = 31.64 MiB/帧` | `333.7 GiB` | `445.0 GiB` | **不可行（爆盘）** |
| 未压缩 Raw RGBA 落盘 | 30fps | `31.64 MiB/帧` | `166.9 GiB` | `222.5 GiB` | **极度危险（几乎爆盘）** |
| PNG 无损序列落盘 | 60fps | ~`4–12 MiB/帧`（视粒子/颗粒复杂度） | `42–127 GiB` | `56–169 GiB` | **风险高（易满盘且 I/O 慢）** |
| PNG 无损序列落盘 | 30fps | ~`4–12 MiB/帧` | `21–63 GiB` | `28–84 GiB` | 可行但远不如管道直通 |
| **分段管道直通 → `prores_ks` HQ** | 60fps | ~`700–900 Mbps` | `15–20 GiB` | `20–26 GiB` | 宽裕（适合进 Premiere Pro 终剪） |
| **分段管道直通 → `hevc_nvenc` QP12（推荐中间档）** | 60fps | ~`80–120 Mbps` | `1.7–2.5 GiB` | `2.2–3.4 GiB` | **极度宽裕（不到 2% 磁盘）** |
| **成片 `hevc_nvenc` 10-bit / `h264_nvenc`** | 60fps | `40–60 Mbps` | `0.9–1.3 GiB` | `1.2–1.8 GiB` | **极度宽裕** |
| 成片 `hevc_nvenc` 10-bit / `h264_nvenc` | 30fps | `25–40 Mbps` | `0.55–0.9 GiB` | `0.7–1.2 GiB` | **极度宽裕** |

*音频工程文件（WAV 48kHz / 24-bit 立体声，单轨 3 分钟 ≈ `50 MB`，10 轨分轨 + 缓存 ≈ `0.5–1.5 GB`），磁盘压力极低。*

---

## 8. 关键瓶颈与下一步建议

1. **最大瓶颈 —— 人声与音频依赖空白**：当前 Python 默认环境无 `librosa` / `soundfile` / `demucs` / `torch` / `edge-tts` / `pyworld` / `playwright`，也无 OpenUtau / SynthV / RVC 等开源 SVS/SVC 环境。
2. **重要限制 —— 硬件 AV1 硬编缺失**：RTX 3090 实测 `av1_nvenc` 不可用；编码目标锁定 **`hevc_nvenc`（10-bit 推荐）** 与 **`h264_nvenc`**（如需 AV1 只能用 CPU `libsvtav1`，速度慢得多）。
3. **最大优势 —— 顶级硬件 + 工作室级音频全家桶 + 豪华中英字体库 + 实测可用的 Chrome GPU WebGL2**：只要确定原曲音频获取方式与“重调教人声”技术路线，本地完全有能力产出**电影级 4K 60fps 10-bit** 成品！
4. **渲染开发建议**：优先先以 `1920×1080 @ 30fps` 做快速预览迭代（比 4K60 快 8 倍），锁死镜头与卡拍后再用分段管道直通输出 `3840×2160 @ 60fps`（或 30fps）终版母带。

---

## 9. 阶段二落地结果（隔离环境、音频权重、真实原曲分轨与分析）

> 落地状态：**全部就绪（ALL_READY）**。严格遵守红线：未污染系统 Python 或 `E:\AI\ComfyUI\.venv`，未下载任何图像/视频生成权重，未触碰任何外部 MV 成品项目资料。

### 9.1 工作区隔离虚拟环境 `.venv`
- **路径**：`<workspace>\.venv`（Python `3.11.18`，`uv` 创建）
- **核心已安装包（实测 `import` 全通过）**：
  - GPU 计算：`torch 2.14.1+cu126`（实测 `cuda: True`, `NVIDIA GeForce RTX 3090`）、`torchaudio 2.11.0+cu126`
  - 音频分离与分析：`demucs 4.1.0`、`librosa 0.11.0`、`soundfile 0.14.0`、`soxr 1.2.0`、`numpy 2.2.6`、`scipy 1.17.1`、`numba 0.68.1`、`mido 1.3.3`、`pretty-midi 0.2.11.post0`、`pydub 0.25.1`
  - 渲染采集与权重工具：`playwright 1.66.0`（**实测免下载浏览器**，直接唤起 `C:\Program Files\Google\Chrome\Application\chrome.exe` 并开启 RTX 3090 硬件 WebGL2, `maxTex=16384`）、`pillow 13.0.0`、`huggingface-hub 2.7.0`、`hf-transfer 0.1.9`、`hf-xet 1.8.2`

### 9.2 已下载开源本地音频权重清单（合计 `29.61 GB`）

全部落盘于 `E:\AI\Models\`（直接命中 `E:\AI\ComfyUI\extra_model_paths.yaml`），经 `scripts/audio/verify_comfy_audio.py` 逐件校验 `.safetensors` 头部与 ComfyUI `folder_paths` 识别 **7/7 `[DETECTED]`**：

| 引擎 | 相对路径（`E:\AI\Models\`） | 体积 | 张量数 | 校验状态 |
| --- | --- | ---: | ---: | --- |
| **ACE-Step 1.5 XL SFT** | `diffusion_models/acestep_v1.5_xl_sft_bf16.safetensors` | `9.29 GB` | `829` | `OK / DETECTED` |
| **ACE-Step 1.5 Text Enc.** | `text_encoders/qwen_0.6b_ace15.safetensors` | `1.11 GB` | `310` | `OK / DETECTED` |
| **ACE-Step 1.5 LM Planner** | `text_encoders/qwen_4b_ace15.safetensors` | `7.80 GB` | `398` | `OK / DETECTED` |
| **ACE-Step 1.5 VAE** | `vae/ace_1.5_vae.safetensors` | `0.31 GB` | `365` | `OK / DETECTED` |
| **MiniMax Music 3 INT8** | `diffusion_models/minimax_music3_dit_int8_convrot.safetensors` | `2.33 GB` | `662` | `OK / DETECTED` |
| **MiniMax Music 3 TE INT8** | `text_encoders/minimax_music3_text_encoder_pruned_int8_convrot.safetensors` | `8.57 GB` | `648` | `OK / DETECTED` |
| **MiniMax Music 3 DAV** | `vae/minimax_music3_dav.safetensors` | `0.20 GB` | `121` | `OK / DETECTED` |
| Demucs `htdemucs_ft` | Hugging Face 缓存（`adefossez/HTDemucs-ft`） | 自动缓存 | 4 模型集成袋 | 已成功推理 |

- **磁盘剩余空间（下载与分轨后）**：`E:` 剩余 **`140.18 GB`**（远高于 60 GB 安全线），`C:` 剩余 **`618.87 GB`**。

### 9.3 ComfyUI 0.37.0 ACE-Step 1.5 Cover/Repaint 源码核实结论
- `DualCLIPLoader(type="ace")` 需成对加载 **`qwen_0.6b_ace15.safetensors` + `qwen_4b_ace15.safetensors`**（`comfy/sd.py:2097` 自动选 `lm_model="qwen3_4b"`）。
- `comfy/ldm/ace/ace_step15.py:1081-1141` 原生实装 **Cover 语义骨架翻唱模式**：将原曲经 `VAEEncodeAudio` 传入 `ReferenceTimbreAudio` 节点（`generate_audio_codes=False`、`is_covers=None/True`），模型自动对原曲潜变量提取 **5Hz 语义旋律/结构码 → 25Hz `lm_hints`** 作为 `src_latents`，从而保留原曲旋律/律动/结构并重唱 `docs/adapted_lyrics.md` 的 45 句新英文歌词！
- **`acestep_v1.5_xl_sft_bf16`**（4B SFT）为 Cover / Repaint 边界融合与人声咬字最佳版本。

### 9.4 真实原曲分轨与精确音频特征分析

- **脚本工具（均已落盘并实测通过）**：
  - `scripts/audio/separate_stems.py`：Demucs `htdemucs_ft` CUDA 分轨并自动合成 24-bit 纯伴奏 `instrumental.wav`
  - `scripts/audio/analyze_track.py`：导出 BPM / 拍点 / 重拍 / 瞬态 / 段落能量 / 30fps `rms`·`kick`·`snare`·`hihat`·`spectralCentroid`·`onset`·`vocalRms` 至 `data/audio_features.json`
  - `scripts/audio/verify_comfy_audio.py`：校验权重 `.safetensors` 头部与 ComfyUI `folder_paths`
- **原曲分轨产物（`assets/audio/stems/`，44100 Hz 立体声，`156.711 s`）**：
  - `vocals.wav`（`26.36 MB`, RMS `-24.30 dBFS`, Peak `-6.70 dBFS`）
  - `drums.wav`（`26.36 MB`, RMS `-21.40 dBFS`, Peak `-4.45 dBFS`）
  - `bass.wav`（`26.36 MB`, RMS `-26.70 dBFS`, Peak `-8.71 dBFS`）
  - `other.wav`（`26.36 MB`, RMS `-27.55 dBFS`, Peak `-8.90 dBFS`）
  - `instrumental.wav`（`39.54 MB`, `PCM_24`, RMS `-19.12 dBFS`, Peak `-3.95 dBFS`）
- **原曲核心乐理与特征（`data/audio_features.json`）**：
  - 时长：**`156.7115 s`**（`2:36.71`）｜采样率：`44100 Hz` 2ch `PCM_16`
  - BPM：**`129.20 BPM`**（拍间隔中位数 `0.4644s`，std `0.0161s`，首拍 `0.743s` → 尾拍 `146.216s`，共 `320` 拍点 / `596` 起音 / `4702` 帧 @ 30fps）
  - 调性：**`Eb major`**（Krumhansl 相关系数 **`0.9298`**；JSON 中同音异名记作 `D# major`，次高候选 `C minor` `0.6765`）
  - 原曲主唱音域（`pyin` 有效浊音 `1238` 帧）：`p5 = C4 (60.0)`、`median = F4 (65.0)`、`p95 = D#5 / Eb5 (74.9)`（标准清亮流行女声/中性高音音域）
  - 能量骨架（8s 窗）：`0–16s` 极静 Intro (`0.228–0.283`) → `16–88s` 推进 (`0.372–0.542`) → **`88–104s` 骤降抽空 (`0.314→0.265`)** → `104–112s` Stutter 冲锋 (Peak `0.995`) → `112–136s` 高能推进 (`0.581–0.600`) → **`144–152s` 全曲峰值 (`mean 0.666`, Peak `1.000`)** → `152–156.7s` 衰减收束 (`0.263`)
  - **推荐 ACE-Step 1.5 生成参数锚点**：`bpm=129`, `duration=156.7`, `timesignature="4"`, `language="en"`, `keyscale="Eb major"`。

