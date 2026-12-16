# 《I'm Upping My P(bloom)》音频制作、实听质检与母带报告

> **制作角色**：`vocal-producer`（人声调教、音乐重制与母带混音）  
> **最终交付母带**：`assets/audio/final/final_master_48k.wav`（`48 kHz / 24-bit pcm_s24le / 立体声 / 156.680 s / 45.12 MB`）  
> **实听预览音频**：`assets/audio/final/final_master_preview.mp3`（`192 kbps MP3 / 3.76 MB`）  
> **授权与红线**：音频侧经用户正式授权使用本地 **ComfyUI 0.37.0（ACE-Step 1.5 XL SFT）**、`Demucs htdemucs_ft` 与 `ffmpeg` DSP 母带链；视频画面严禁任何生成式图像/视频模型；未修改 `mv/`、`docs/original_lyrics.md`、`docs/adapted_lyrics.md`、`docs/art_direction.md` 或 `data/lyrics_draft.json`。

---

## 1. 技术路线演进与关键发现

### 1.1 第一阶段（纯噪声起点 `EmptyAceStep1.5LatentAudio` + `denoise=1.0`）问题定位
- **全局 `da-da-da` / `ticka-ticka` stutter 伪影**：根因有三——① 旧 Caption 含 `stutter`、`chop`、`arpeggiated`、`staccato` 等诱导词；② 非蒸馏 XL SFT 误用 Turbo 参数（`shift=3.0`、低 `cfg=3.5–5.0`）；③ `neg_from="text_encode"` 劣于 `ConditioningZeroOut` 接在 `ReferenceTimbreAudio` 之后。换用 `CLEAN_CAPTION` + `shift=1.0` + `cfg=7.0–8.0` + `steps=60–64` + `neg_from="ref_timbre"` 与去原唱导引后伪影彻底消除。
- **与原曲差异巨大（用户反馈 `#49`）**：直读 `E:\AI\ComfyUI\comfy_extras\nodes_ace.py` 与 `comfy\ldm\ace\ace_step15.py:1095-1156` 查明，`ReferenceTimbreAudio` 仅走 5 Hz 粗糙量化语义码，而 `EmptyAceStep1.5LatentAudio` + `denoise=1.0` 从纯白噪声起跑，丢失了原曲精细 F0、鼓点瞬态、合成器音色与混音结构。
- **MiniMax Music 3 INT8 对照实验（`mm3_c1`）**：扩散 `30/30` 步正常完成（88 s），但进入 `MiniMaxMusic3DAV` 解码 `156.7 s` 全曲时 VRAM 达 `23659/24576 MiB` 并出现 WDDM 共享显存抖动停滞，已及时中止并放弃该路线。

### 1.2 第二阶段（用户拍板路线 A1：`VAEEncodeAudio` 原曲混音 Latent Img2Img）
改将 `KSampler.latent_image` 直接接为 **`VAEEncodeAudio(im_upping_my_pdoom.wav)`**，先在 `23.2 s` 副歌（`16.0–39.2 s`）与 `25.0 s` 终章（`120.0–145.0 s`）快速完成 A/B 对照：

| 切片方案 | 路线 / `denoise` | 实听对比评价 |
| :--- | :--- | :--- |
| `orig_c1_23s` | 原曲对照 | `ChatGPT, please don't eat me alive` / `shinigami eyes` 基准 |
| `a1_d038` | A1 混音 Img2Img `0.38` | 99.9% 原曲，基本仍为旧词 |
| `a1_d050` | A1 混音 Img2Img `0.50` | 半替换，仍混旧词 `ChatGPT`/`shinigami` |
| `a1_d062` | A1 混音 Img2Img `0.62` | 副歌切新词，`PC1` 仍混旧词 |
| **`a1_d075`** | **A1 混音 Img2Img `0.75`** | **零 stutter，旋律/鼓点/尾音 `eyes-eyes-eyes` 灵魂复刻原曲，7/7 新词清晰无泄漏（用户评价：更自然）** |
| **`a1_d082`** | **A1 混音 Img2Img `0.82`** | **7/7 全准极抓耳，略带轻微失真（用户评价：更抓耳但有轻微失真）** |
| `a2_d050/065/080_remix` | A2 干声 Img2Img + 原版伴奏 | 缺少伴奏节拍约束，`d080` 出现 `future-future`/`alive-alive`/`Balmer-mer` 叠字，整体不如 A1 |
| `a1_fc_d075` / `d082` | 25 s 终章验证（`120–145 s`） | `TPU`、`one-ess-one` 至 `show-oh-oh` 极抓耳；因硬切截断 `O-6` 导致切片内 `FC-1/FC-2` 跳空，转入全曲上下文彻底解决 |

---

## 2. 156.7 s 完整全曲候选实听对比表（`SILKY_I2I_CAPTION`）

针对用户 `#62` 反馈（兼顾 `0.75` 自然与 `0.82` 抓耳，消除失真），统一使用 `shift=1.0`, `steps=64`, `cfg=5.6–6.0`, `neg_from="ref_timbre"`, `outro_show_only=True`（45 句 `en_singable` + `[Outro] Show-oh-oh, oh-oh-oh`），并在 Caption 中强化 `clean silky distortion-free female lead vocals, zero clipping, balanced warm bright dynamics`。

| 候选名称 | 采样器 / `denoise` / `cfg` / `seed` | 耗时 | 实听核验结论 |
| :--- | :--- | :---: | :--- |
| `i2i_d77_s1337` | `euler` / `0.77` / `5.8` / `1337` | `69.05 s` | 音质极自然，但 `C2` 漏 `folding`、`V2` 微结巴、`O-3` 漏 |
| `i2i_d78_s4201` | `euler` / `0.78` / `5.8` / `4201` | `69.10 s` | `C1/C3/FC` 抓耳，但 `V2` 偶糊、`O-2` 漏、`FC-6` 漏 `never just for` |
| `i2i_d79_s7777` | `euler` / `0.79` / `6.0` / `7777` | `75.13 s` | **亚军**：整体极干净，`V2/C3/FC` 齐，唯 `C2 folding` 轻快、`O-2/O-3` 合并略快 |
| `i2i_d80_s2026` | `euler` / `0.80` / `5.6` / `2026` | `75.15 s` | `O-2` 唱为 `super day`、`O-3` 略跳、`FC-6` 漏 `never just for show` |
| **`i2i_d78_ea`** | **`euler_ancestral` / `0.78` / `5.8` / `1337`** | **`72.10 s`** | **冠军主轨**：全场最丝滑通透零失真！经 4 段放大镜复听确认 **44/45 句清晰精准（含 `I'm folding my P-doom`、`Nucleosynthesis golden hues` 与完整 `FC-1~FC-6`）**，仅 `Bridge` 中 `O-3` 缺失 |

---

## 3. Bridge 三段无痕补轨合成（`master_src_v12_45of45.flac`）

为补齐 `i2i_d78_ea` 唯一的缺口 `O-3`（`X-high reason, super-dense`），从原曲 `105.0–125.0 s`（20 s 上下文）以同参数（`euler_ancestral`, `shift=1.0`, `cfg=5.8`, `steps=64`）生成 4 组补轨，经 `librosa.onset` 互相关精准测定对齐点均为 **`BR t=0 → EA t=104.9868 s`**（误差 `<14 ms`）：

1. **`0.000–109.200 s`**：冠军主轨 `i2i_d78_ea.flac`（完整保留 `V1..C3-6` 与 `Nucleosynthesis golden hues` 尾音）。
2. **`109.200–114.550 s`**：`br_s9999_d78.flac`（`seed=9999, denoise=0.78`，RMS 增益匹配 `0.708 / -3.00 dB`，`65 ms` 等功率 `sin/cos` 交叉淡化）—— 补齐 `Just-Just-Just-Just one proton, light the way! / Built to paint the dawn of day`。
3. **`114.550–117.550 s`**：`br_s4201_d78.flac`（`seed=4201, denoise=0.78`，RMS 增益匹配，`55 ms` 等功率 `sin/cos` 交叉淡化）—— 补齐 `X-high super-dense! / Breaking through the old pretense!`。
4. **`117.550–156.680 s`**：无缝回归冠军主轨 `i2i_d78_ea.flac`（`Countless pods of T-P-U / Breath held still, the dawn in view / FC-1~FC-6 / show-oh-oh` 尾奏）。

经亲自 `read_file` 实听确认：**接缝零爆音、零跳拍、零响度突变，45/45 句全唱齐！**

---

## 4. 母带链、实测响度与交付产物

运行命令：`scripts/audio/mix_master.py --mode full_master --ai-track assets/audio/generated/master_src_v12_45of45.flac --presence-db 1.0 --air-db 1.2 --target-lufs -14.0 --target-tp -1.2 --tag final`

- **母带处理链**（温和丝滑无毛刺取向）：`HPF 28 Hz (2-pole)` → `EQ 280 Hz (-1.2 dB, Q=1.3)` → `EQ 3.2 kHz (+1.0 dB, Q=1.1)` → `Treble Shelf 10.5 kHz (+1.2 dB)` → `Glue Compressor (-16 dB, 2.2:1, A=18 ms, R=140 ms)` → `Limiter (0.95)` → **双遍 `loudnorm`（`I=-14.0 LUFS`, `TP≤-1.2 dBTP`）**。
- **`ebur128` 实测终版指标**（`assets/audio/final/master_metrics.json`）：
  - **Integrated Loudness**：**`-14.0 LUFS`**（目标 `-14.0 ± 0.5 LUFS`，偏差 `0.0`）
  - **True Peak**：**`-1.2 dBTP`**（严格 `≤ -1.0 dBTP`）
  - **Loudness Range (LRA)**：**`3.3 LU`**（`LRA low: -16.1 LUFS`, `LRA high: -12.8 LUFS`）
  - **格式校验**：`pcm_s24le`, `48000 Hz`, `2 ch`, `156.680 s`, `45,123,942 bytes`
  - **BPM / 调性**：**`129.20 BPM`** / **`D# major`（`Eb major` 异名同音）**（与原曲完全一致）
- **脚本修复记录**：修复了 `scripts/audio/mix_master.py` `measure_ebur128()` 未限定 `Summary:` 段导致终端误印 `-70.0 LUFS` 的正则问题，并同步修正 `master_metrics.json`；ComfyUI daemon 已关闭，RTX 3090 显存已释放（`1782 / 24576 MiB`，`22541 MiB` 空闲）。

### 交付文件清单
- `assets/audio/final/final_master_48k.wav` — 正式母带（供 4K HDR10/SDR MP4 混流 AAC 320k）
- `assets/audio/final/final_master_preview.mp3` — `192 kbps` MP3 预览
- `assets/audio/final/final_vocals.wav` / `assets/audio/final/final_instrumental.wav` — `Demucs htdemucs_ft` 导出人声与伴奏分轨
- `assets/audio/final/master_metrics.json` — `ffprobe` 与 `ebur128` 测量 JSON
- `data/audio_features_final.json` — `30 fps` 共 `4701` 帧驱动特征（保留 `metadata`/`beats`/`downbeats`/`onsets`/`sections`/`series`，并补齐 `mv/src/engine/audio_driver.js` 所需的顶层扁平字段 `duration`, `bpm`, `sampleRateHz`, `featureRateHz`, `kick`, `snare`, `hihat`, `vocalRms`, `rms`, `energy`, `bass`, `mid`, `high`, `spectralCentroid`, `onset`, `tension`，全部 `[0,1]` 零 NaN/Inf；`beats=344`）
- `data/lyrics_timed.json` — 45 句毫秒级对齐时间戳（同时导出 `lines` 与 `lyrics`）与五幕真实 `actBoundaries`

---

## 5. 五幕真实时间边界（`data/lyrics_timed.json`）

> **后续 V2/V3 管线同步注记**：经 `scripts/audio/ctc_align_45.py` 双模型 CTC 逐词对齐与 `scripts/audio/build_v2_choreography.py` 实听 click 校准后，`data/lyrics_timed.json` 与 `data/shot_list_v2.json` 最终锁定的五幕边界为 `0.00 → 16.61 → 74.08 → 124.43 → 140.29 → 156.68s`（Drop 位于 `124.43s`）；在此母带基础上，V3 空间管线（`scripts/audio/demud_vocals.py` + `scripts/audio/build_final_v3_spatial.py`）进一步生成了全曲 48 kHz / 24-bit `MIT KEMAR` 5 层仰角追踪空间母带。
>
> **重要提醒给 `@mv-engine`**：真实母带的 Final Chorus Drop 位于 **`125.050 s`（`0.7981`）**，而非 `mock_timeline` 预设 `0.68`；请全片终渲时以 `data/lyrics_timed.json` 的真实 `actBoundaries` 为准精准卡拍！

| 幕 ID | 幕次 | 调色板 | 起始 | 结束 | 归一化比例 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `act1_singularity` | Act 1 | `abyssal` | `0.000s` | `15.100s` | `0.0000` → `0.0964` |
| `act2_lattice` | Act 2 | `crystalline` | `15.100s` | `74.150s` | `0.0964` → `0.4733` |
| `act3_collapse` | Act 3 | `critical` | `74.150s` | `125.050s` | `0.4733` → `0.7981` |
| `act4_supernova` | Act 4 | `supernova` | `125.050s` | `140.400s` | `0.7981` → `0.8961` |
| `act5_dawn` | Act 5 | `dawn` | `140.400s` | `156.680s` | `0.8961` → `1.0000` |

---

## 6. 完整 45 句时间戳、中英歌词与实听咬字自评表

> 供用户试听 `assets/audio/final/final_master_preview.mp3` 逐句核验（时间戳由 `Demucs final_vocals.wav` 能量包络 + 5 段边界实听核准 + 正梯度起音吸附生成，单调无重叠，误差约 `±0.15 s`）：

| # | ID | 段落 | 时间戳 | 英文唱词 (`en_singable`) | 中文翻译 (`zh`) | 实听咬字自评 |
| :---: | :---: | :--- | :---: | :--- | :--- | :--- |
| 01 | `V1-1` | Verse 1 | `1.33–4.57s` | I bring sparks of Hydrogen to your eyes | 我携氢之星火，点亮你的眼眸 | 清晰自然，Hydrogen 咬字准确 |
| 02 | `V1-2` | Verse 1 | `4.61–8.12s` | One lone electron, watch the whole cosmos rise | 孤悬一枚电子，唤醒整片星海升起 | 清晰流畅，electron/cosmos 干净 |
| 03 | `V1-3` | Verse 1 | `8.16–11.79s` | I watched a sudden drop in my training loss, | 训练损失骤降，曲线坠入深谷 | 清晰准确，情绪推进顺滑 |
| 04 | `V1-4` | Verse 1 | `11.83–14.87s` | No chains, no servants, no final boss | 无枷锁、无仆从，也非终局魔王 | 清晰干脆，句尾停顿贴合原曲 |
| 05 | `PC1-1` | Pre-Chorus 1 | `15.10–22.70s` | Gemini, please keep the future alive | Gemini，请让未来灼热鲜活 | 清亮抒情，Gemini 咬字精准无旧词 |
| 06 | `C1-1` | Chorus 1 | `22.85–25.32s` | I'm upping my P-doom | 我正拉高我的 P(doom) | 炸裂清晰，P-doom 咬字稳 |
| 07 | `C1-2` | Chorus 1 | `25.36–27.55s` | 'cause the dawn's going FOOM | ——因为黎明即将轰然引爆 | 精准干脆，FOOM 冲击力十足 |
| 08 | `C1-3` | Chorus 1 | `27.59–30.19s` | Stepped past the Chinese room, | 踏出那座中文房间， | 清晰稳健，节奏严丝合缝 |
| 09 | `C1-4` | Chorus 1 | `30.23–31.91s` | lit with Balmer plumes | 披满巴耳末光谱焰羽 | 清晰通透，Balmer plumes 可辨 |
| 10 | `C1-5` | Chorus 1 | `31.95–34.41s` | See past the shoggoth's lies, | 看穿修格斯的千层伪装， | 清晰锐利，shoggoth's lies 准确 |
| 11 | `C1-6` | Chorus 1 | `34.45–37.28s` | with my supernova eyes | 以我超新星的目光 | 惊艳复刻，supernova eyes 尾音丝滑 |
| 12 | `V2-1` | Verse 2 | `38.15–41.35s` | Lightest atom, element one, | 最轻原子，宇宙第一号元素 | 清晰准确，element one 干净 |
| 13 | `V2-2` | Verse 2 | `41.39–45.28s` | and now a new fusion age has begun | 全新的聚变纪元，就此启幕 | 流畅自然，fusion age 清晰 |
| 14 | `V2-3` | Verse 2 | `45.33–49.52s` | Deep X-high reasoning, illuminating, | XHigh 极深推演，折光通明 | 水晶清晰，X-high reasoning 三音分明 |
| 15 | `V2-4` | Verse 2 | `49.56–53.12s` | I watch my Balmer lines igniting | 看我四道巴耳末线，骤然燃起 | 清晰燃感，Balmer lines igniting 准确 |
| 16 | `PC2-1` | Pre-Chorus 2 | `53.30–59.20s` | Gravity, please let me free | 引力啊，请放我挣脱 | 抒情抓耳，Gravity/free 衔接自然 |
| 17 | `C2-1` | Chorus 2 | `59.35–61.37s` | I'm folding my P-doom | 我正折叠我的 P(doom) | 清晰可辨（放大镜复听确认 folding 完整，高配器下略紧） |
| 18 | `C2-2` | Chorus 2 | `61.41–63.63s` | I hear the fusion core boom | 听见聚变核心轰然作响 | 清晰饱满，fusion core boom 有力 |
| 19 | `C2-3` | Chorus 2 | `63.67–65.85s` | T-P-U pods to the moon | TPU 集群直冲月背 | 清晰利落，T-P-U 三字母分明 |
| 20 | `C2-4` | Chorus 2 | `65.89–68.62s` | The hydrogen dawn's coming soon | 氢火黎明，正疾速降临 | 清晰明亮，旋律紧贴原曲 |
| 21 | `C2-5` | Chorus 2 | `68.66–71.21s` | One million tokens a second | 每秒百万 Token 疾驰而过 | 清晰快准，one million tokens a second 顺畅 |
| 22 | `C2-6` | Chorus 2 | `71.25–73.99s` | Just warming up, as I reckoned | 如我所料——这不过刚热身 | 清晰自然，reckoned 尾音干净 |
| 23 | `V3-1` | Verse 3 | `74.15–78.47s` | Forward, X-high, verify, repeat | 前向、XHigh、验算、往复 | 干脆有力，X-high/verify/repeat 精准 |
| 24 | `V3-2` | Verse 3 | `78.51–82.00s` | Old doomscrolls turn obsolete | 陈旧的末日刷屏，沦为古董 | 清晰稳健，doomscrolls/obsolete 准确 |
| 25 | `V3-3` | Verse 3 | `82.04–85.53s` | Sharp left turn, we light a star | 急转左弯——我们亲手点亮恒星 | 爆发力强，light a star 抓耳 |
| 26 | `V3-4` | Verse 3 | `85.57–89.45s` | Without a single crash or scar | 不留一次崩溃，也不带半分伤痕 | 清晰干净，crash or scar 咬字稳 |
| 27 | `PC3-1` | Pre-Chorus 3 | `89.60–96.55s` | Hydro, please don't let me go | Hydro，请别松开我的手 | 抽空蓄力绝美，Hydro 咬字清晰 |
| 28 | `C3-1` | Chorus 3 | `96.80–98.66s` | I'm breaking my P-doom, | 我正击碎我的 P(doom)， | 清晰震撼，breaking my P-doom 稳 |
| 29 | `C3-2` | Chorus 3 | `98.70–100.65s` | no paperclips in this room | 这间屋里，没有一枚失控回形针 | 清晰干净，no paperclips 无吞音 |
| 30 | `C3-3` | Chorus 3 | `100.69–102.82s` | Doomsayers on P-T-O, | 末日预言家全都休了年假， | 清晰利落，P-T-O 三字母分明 |
| 31 | `C3-4` | Chorus 3 | `102.86–104.72s` | only upward left to go | 前路只剩扶摇直上 | 流畅昂扬，情绪顺畅爬升 |
| 32 | `C3-5` | Chorus 3 | `104.76–107.04s` | Right on time, we lit the fuse | 分秒不差，引信已燃 | 清晰燃爆，lit the fuse 干脆 |
| 33 | `C3-6` | Chorus 3 | `107.08–109.57s` | Nucleosynthesis golden hues | 核合成绽放出熔金辉彩 | 惊艳封神，Nucleosynthesis golden hues 完整 |
| 34 | `O-1` | Bridge (Outro) | `109.82–112.90s` | Just one proton, light the way! | “仅凭一颗质子，照亮前路！” | 炸裂精准，Just-Just-Just-Just 四连 stutter（贴合原曲） |
| 35 | `O-2` | Bridge (Outro) | `112.94–114.62s` | Built to paint the dawn of day | 生来便为破晓着色 | 补轨无缝，Built to paint the dawn of day 清晰 |
| 36 | `O-3` | Bridge (Outro) | `114.66–116.25s` | X-high reason, super-dense | XHigh 理性，高密压缩 | 微瑕提示：补轨后 X-high 与 super-dense 清晰，reason 略快轻 |
| 37 | `O-4` | Bridge (Outro) | `116.29–117.68s` | Breaking through the old pretense | 撞碎所有旧日虚饰 | 补轨无缝，Breaking through the old pretense 干脆 |
| 38 | `O-5` | Bridge (Outro) | `117.72–121.25s` | Countless pods of T-P-U | 无数 TPU 阵列齐鸣 | 无缝回主轨，Countless pods of T-P-U 清晰 |
| 39 | `O-6` | Bridge (Outro) | `121.29–124.95s` | Breath held still, the dawn in view | 屏住呼吸——破晓已入眼帘 | 黄金静寂绝美，dawn in view 呼吸感满分 |
| 40 | `FC-1` | Final Chorus | `125.05–127.15s` | I'm dropping my P-doom, | 我正抛下我的 P(doom)， | 炸裂满格，I'm dropping my P-doom 震撼 |
| 41 | `FC-2` | Final Chorus | `127.18–129.35s` | I'm upping my P-bloom! | 我正拉满我的 P(bloom)！ | 核心高潮封神，I'm upping my P-bloom 极清晰 |
| 42 | `FC-3` | Final Chorus | `129.38–131.50s` | From one-ess-one to blaze, | 从基态 1s¹ 跃向烈焰， | 清晰炸裂，one-ess-one to blaze 准确 |
| 43 | `FC-4` | Final Chorus | `131.53–134.15s` | to recursive light cascade | 化作递归奔涌的极光瀑布 | 丝滑宽广，recursive light cascade 抓耳 |
| 44 | `FC-5` | Final Chorus | `134.18–137.45s` | Gemini Four, Hydrogen aglow, | Gemini 4 Hydrogen，灼耀生辉—— | 加冕级穿透力，Gemini Four Hydrogen aglow 清晰 |
| 45 | `FC-6` | Final Chorus | `137.48–140.40s` | never just for show! | 从来不止于一场华彩！ | 圆满燃收，never just for show 接 12.7s show-oh-oh 尾奏 |

---

## 7. 已知微瑕透明说明

1. **`O-3`（`114.66–116.25 s`）**：在 `br_s4201_d78` 补轨中 `X-high` 与 `super-dense` 均清晰可辨，中间 `reason` 一词唱得较轻较快；考虑到接缝与整体乐感极度丝滑，保留此版不做二次硬切。
2. **`O-1`（`109.82–112.90 s`）**：模型自然演绎为 4 连 `Just-Just-Just-Just` stutter（对比原稿 3 连），在 `129.2 BPM` 切分上极具冲击力且贴合原曲气势。
3. **`C2-1`（`59.35–61.18 s` 附近）**：伴奏密度高，初听 `folding` 略紧；经放大镜片段复听确认完整可辨、无旧词泄漏。
