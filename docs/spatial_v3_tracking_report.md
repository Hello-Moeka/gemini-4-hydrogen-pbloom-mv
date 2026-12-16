# V3 透明去闷救声 × 3D 主体追踪空间立体声报告

> **核心目标**：响应用户反馈「原版部分人声发闷 + 希望声源定位精确追踪画面主体」，本版在不修改正式成片 `renders/final_v4/Gemini_4_Hydrogen_Pbloom_V4_1_4K30_SDR.mp4` 及 V2 资产的前提下，完成：
> 1. **原版人声局部发闷诊断与自适应透明救声**（[demud_vocals.py](../scripts/audio/demud_vocals.py)）
> 2. **接入全片 `4,701` 帧真实摄像机局部 3D 主体追踪坐标的 `MIT KEMAR` 动态卷积引擎**（[build_spatial_v3_tracked.py](../scripts/audio/build_spatial_v3_tracked.py)）

---

## 1. 交付产物清单（推荐试听顺序）

| 序号 | 文件 | 时长 / 体积 | 说明与推荐用法 |
| :-: | :--- | :--- | :--- |
| 1 | `renders/spatial_demo/v3_vocal_demud_AB.mp3` | `~24s` / `935.7 KB` | **Top 4 最闷真实乐句等响度干声 A/B**（每句：`原版 → 提示音 → 去闷救声版`） |
| 2 | `renders/spatial_demo/v3_tracked_showcase_1080p.mp4` | `21.300s` / `37.04 MB` | **`89.2 → 110.5s` 强追踪展示版**（涵盖 `4` 句 Top 10 救声句、`paperclip_mountain` 激光垂直清扫、`control_room_pto` 横摇、`spiral_fuse` 火花逼近、`nucleosynthesis` 绽放） |
| 3 | `renders/spatial_demo/v3_tracked_climax_1080p.mp4` | `37.500s` / `67.68 MB` | **`108.0 → 145.5s` 终章高潮追踪版**（与 V2 同区间可直接对比：`JUST×4` → `O-6` 近场 → `bloom_flower` → `gemini_crown` 双星左右互绕 → `show-oh-oh` 360° 飞掠） |
| 4 | `renders/spatial_demo/v3_tracked_climax.flac` / `renders/spatial_demo/v3_tracked_climax.mp3` | `37.500s` / `7.62 MB` / `1.43 MB` | 纯音频无损/320k 试听版 |
| 5 | `renders/spatial_demo/v3_tracked_showcase.flac` / `renders/spatial_demo/v3_tracked_showcase.mp3` | `21.300s` / `4.20 MB` / `0.81 MB` | 纯音频无损/320k 试听版 |
| 6 | `assets/audio/final/stems_final/vocals_demud_crystal.wav` | `156.680s` / `43.03 MB` | 全曲 `48kHz 24-bit` 自适应去闷救声干声 |
| 7 | `renders/spatial_demo/v3_vocal_demud_report.json` / `renders/spatial_demo/v3_spatial_metrics.json` | `30 KB` / `10 KB` | 全 45 句去闷频谱指标、V3 响度/相位/频带差与追踪探针原始 JSON |

> **A/B 干声试听时间点导航**（`renders/spatial_demo/v3_vocal_demud_AB.mp3`）：
> `V3-2` (`orig@0.0s / fixed@3.97s`) · `V1-3` (`orig@8.14s / fixed@11.48s`) · `C1-4` (`orig@15.01s / fixed@17.0s`) · `C3-2` (`orig@19.19s / fixed@21.44s`)

---

## 2. 人声发闷诊断与自适应去闷救声（`demud_vocals.py`）

### 2.1 关键技术修正：零相位 `sosfiltfilt` 半增益校准
初版实听发现：对 RBJ 双二阶 EQ 调用 `scipy.signal.sosfiltfilt` 会正反滤波两次，导致实际 dB 增益翻倍（例如 `-4.8 dB` 变为 `-9.6 dB`），使 `V3-2` 出现约 `-12 dB` 的低中频骤降而略微偏薄。
修正为 **`A = 10 ** (gain_db / 80.0)`** 半增益设计后，实际总幅频响应精确等于标称 dB 值：
- **高通清理**：`80 Hz` 2 阶零相位高通去除亚低频隆隆声；
- **帧级闷度权重 `w_mud`**：按 `240–420 Hz / 2.0–5.0 kHz` 的 `180ms` + `120ms` 双级 Hann 平滑包络自适应映射（`p25 = -10.42 dB`, `p90 = +10.68 dB`, `mean_w_mud_active = 0.397`）；
- **并行动态去闷**：`330 Hz (Q=1.25)` 实际总削减 **`-1.6 ~ -5.2 dB`**，保留 `160–220 Hz` 胸腔温厚；
- **动态临场提亮**：`3.5 kHz (Q=1.00)` 实际总提升 **`+1.0 ~ +3.2 dB`**；
- **谐波空气激励 + 丝绸高架**：从 `3.8–8.2 kHz` 衍生极轻 `8.2–16.5 kHz` 偶/奇次谐波补足原版缺失泛音，并施加 **`+2.4 dB @ 9.2 kHz`** 空气高架；
- **动态 De-Esser**：守卫 `6.0–9.0 kHz`（最大压减 `-3.6 dB`，人声活跃区平均压减仅 **`0.31 dB`**），确保去闷后零齿音刺耳；
- **公平响度匹配**：活跃区 RMS 匹配比例 **`1.0413`**，杜绝靠拉大音量欺骗听感。

### 2.2 全曲最发闷 Top 10 乐句修复前后客观频谱对比
> 定义：`mud_ratio_db = E[220–450 Hz] − E[2–5 kHz]`（越低越清透不发闷）；`air_ratio_db = E[6–14 kHz] − E[1–3 kHz]`（越高越通透有空气感）。

| 排名 | 乐句 ID | 段落 & 时间 | 歌词原文 | `mud_ratio` (修复前 → 后) | `Δmud` | `air_ratio` (修复前 → 后) | `Δair` |
| :-: | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| 1 | `V3-2` | Verse 3 (`77.86–81.24s`) | `Old doomscrolls turn obsolete` | `+18.10 → +11.81 dB` | **`-6.29 dB`** | `-7.47 → -6.37 dB` | `+1.10 dB` |
| 2 | `V1-3` | Verse 1 (`9.69–12.43s`) | `I watched a sudden drop in my training loss,` | `+17.61 → +11.44 dB` | **`-6.17 dB`** | `-12.17 → -12.65 dB` | `-0.48 dB` |
| 3 | `C1-4` | Chorus 1 (`28.38–29.78s`) | `lit with Balmer plumes` | `+17.01 → +11.63 dB` | **`-5.38 dB`** | `-12.58 → -11.69 dB` | `+0.89 dB` |
| 4 | `C3-2` | Chorus 3 (`97.31–98.98s`) | `no paperclips in this room` | `+16.66 → +10.98 dB` | **`-5.68 dB`** | `-5.83 → -5.81 dB` | `+0.02 dB` |
| 5 | `V1-4` | Verse 1 (`12.73–16.43s`) | `No chains, no servants, no final boss` | `+16.14 → +10.16 dB` | **`-5.98 dB`** | `-9.83 → -9.60 dB` | `+0.23 dB` |
| 6 | `C3-5` | Chorus 3 (`102.54–105.94s`) | `Right on time, we lit the fuse` | `+15.82 → +10.73 dB` | **`-5.09 dB`** | `-11.56 → -10.99 dB` | `+0.57 dB` |
| 7 | `C3-1` | Chorus 3 (`95.51–96.93s`) | `I'm breaking my P(doom),` | `+15.65 → +10.29 dB` | **`-5.36 dB`** | `-12.92 → -12.55 dB` | `+0.37 dB` |
| 8 | `V1-1` | Verse 1 (`2.38–5.86s`) | `I bring sparks of Hydrogen to your eyes` | `+15.51 → +10.48 dB` | **`-5.03 dB`** | `-10.04 → -10.28 dB` | `-0.24 dB` |
| 9 | `C3-3` | Chorus 3 (`99.10–100.36s`) | `Doomsayers on PTO,` | `+15.37 → +9.85 dB` | **`-5.52 dB`** | `-5.05 → -4.92 dB` | `+0.13 dB` |
| 10 | `C1-2` | Chorus 1 (`24.58–26.00s`) | `'cause the dawn's going FOOM` | `+15.03 → +9.83 dB` | **`-5.20 dB`** | `-9.20 → -8.20 dB` | `+1.00 dB` |

**实听结论**：`read_file` 复听 `renders/spatial_demo/v3_vocal_demud_AB.mp3` 确认 4 组最闷句均显著褪去“纸箱/保鲜膜”浑浊层，辅音咬字清晰明亮、女声胸腔温厚完整保留、零刺耳齿音、`C3-2` 句尾已避开 `C3-3` 串字。

---

## 3. V3 声随画动架构（`build_spatial_v3_tracked.py`）

- **真实输入**：`4,701` 帧 [audio_tracking_3d.json](../data/audio_tracking_3d.json)（`30fps → 48kHz` 镜头内解卷绕 + `48–120ms` Hann 平滑插值）+ `.tools/hrtf/kemar_hrir_cache.npz`（`MIT KEMAR` 108 组 48kHz 真实双耳冲激响应，`az=0°` 正前、`+90°` 右耳、`270°` 左耳）。
- **电影级声像适度展开（`expand_cinema_az`）**：由于窄视场角镜头内双星 `±11°` 在耳机里较克制，在 `0..42°` 区间施加平滑 `~2.55×` 展开（如双星 `±11° → ±28°`、PTO `±19° → ±48°`），大角度（`±50°~±170°`）平滑归回真实值，**100% 保留左右正负方向、交叉时刻与先后顺序**。
- **双对象分频防抵消（`gemini_crown`）**：`star_cyan`（`primary`）承载 `>2.1 kHz` 冰青星芒高频，`star_gold`（`secondary`）承载 `340–2.1 kHz` 金白温厚中频，随真实公转坐标左右互换耳朵，彻底消除宽带对称抵消。
- **去重叠加与防过尖**：取消 V2 总线重复高架叠加（仅在 `O-6` 亲密呼吸处施加 `-0.8 dB @ 11 kHz` 丝滑过渡），全片采用半增益精确零相位 EQ；双遍 `loudnorm` 严格锁至 **`-14.0 LUFS / -1.2 dBTP`**。
- **物理诚实说明（负仰角限制）**：`kemar_hrir_cache.npz` 实测仰角覆盖 `[0°, 25°, 45°]`；对于 `elDeg < 0°`（如 `paperclip_mountain` 激光扫到画面下方 `-17.4°`），HRIR 查找钳至 `0°` 并叠加以柔和地面音色线索（`6.8 kHz -1.8 dB`、`240 Hz +1.2 dB` 上限）。该线索在 `blade_3d` 支路上有效，但在混入去闷晶莹主唱的全曲混音中相对柔和，不作夸大。

---

## 4. 关键镜头追踪坐标与输出声场实测

| 片段 | 时间 (`s`) | 镜头 / 世界 | 原始 `primary` `(az°, el°)` | 原始 `secondary` `(az°, el°)` | `spread / room` | 原版 `R-L` | V3 全频 `R-L` | **V3 高频 `2.2–10kHz R-L`** |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `showcase` | `97.50` | `paperclip_mountain` | `(+7.8°, -5.9°)` | `cyan_laser_blade (+1.0°, +34.4°)` | `60 / 0.80` | `+0.61 dB` | `+0.37 dB` | `-0.09 dB` |
| `showcase` | `98.00` | `paperclip_mountain` | `(+2.2°, -4.3°)` | `cyan_laser_blade (+1.2°, +17.2°)` | `60 / 0.80` | `-0.24 dB` | `+0.44 dB` | `+0.77 dB` |
| `showcase` | `98.80` | `paperclip_mountain` | `(-5.6°, +1.9°)` | `cyan_laser_blade (-9.3°, -17.4°)` | `60 / 0.80` | `-0.03 dB` | `-0.16 dB` | `+0.20 dB` |
| `showcase` | `99.50` | `control_room_pto` | **`(+17.1°, -6.9°)` 右** | — | `32 / 0.72` | `+0.05 dB` | **`+2.39 dB`** | **`+2.70 dB` 右** |
| `showcase` | `100.50` | `control_room_pto` | **`(-19.7°, -6.7°)` 左** | — | `32 / 0.72` | `-0.09 dB` | `-0.01 dB` | **`-2.30 dB` 左（横摇 `5.00 dB`）** |
| `showcase` | `103.50` | `spiral_fuse` | `(0.0°, 0.0°)` | — | `34 / 0.72` | `+0.10 dB` | `+0.60 dB` | `+0.72 dB` |
| `showcase` | `105.50` | `spiral_fuse` | **`(-11.5°, -8.6°)` 左** | — | `34 / 0.72` | `-0.70 dB` | **`-0.75 dB`** | **`-0.59 dB` 左** |
| `climax` | `110.23` | `proton_gate_x4` (`JUST#1` 左) | `(0.0°, 0.0°)` | — | `48 / 0.86` | `+0.36 dB` | `-0.40 dB` | **`-3.98 dB` 左** |
| `climax` | `110.77` | `proton_gate_x4` (`JUST#2` 右) | `(0.0°, 0.0°)` | — | `48 / 0.86` | `+1.61 dB` | **`+2.70 dB`** | **`+1.19 dB` 右** |
| `climax` | `111.47` | `proton_gate_x4` (`JUST#4` 右后) | `(0.0°, 0.0°)` | — | `48 / 0.86` | `+0.64 dB` | `+0.08 dB` | **`+2.70 dB` 右后** |
| `climax` | `122.50` | `proton_gate_x4` (`O-6` 近场) | `(0.0°, 0.0°)` | — | `18 / 0.25` | `-2.33 dB` | `-1.88 dB` | `+0.40 dB` |
| `climax` | `127.30` | `bloom_flower` | `(0.0°, 0.0°)` | — | `54 / 0.90` | `-0.94 dB` | `-0.28 dB` | `+0.35 dB` |
| `climax` | `134.00` | `gemini_crown` (冰青星在右) | `star_cyan (+9.8°, -3.3°)` | `star_gold (-9.4°, +0.2°)` | `46 / 0.90` | `-0.26 dB` | `+0.45 dB` | **`+4.63 dB` 右** |
| `climax` | `137.00` | `gemini_crown` (冰青星在左) | `star_cyan (-11.3°, -0.1°)` | `star_gold (+11.7°, -3.4°)` | `46 / 0.90` | `-1.04 dB` | `-0.13 dB` | **`-0.71 dB` 左（互绕 `5.34 dB`）** |

- **`paperclip_mountain` 垂直激光频响核验（实测如实披露）**：`t=97.50s (el=+34.4°) → 98.80s (el=-17.4°)` 区间相对原版的 `Δ(E[4–12kHz]/E[200–700Hz])` 分别为 `+4.70 / +5.31 / +5.50 / +6.54 dB`，整体全段显著去闷清亮；因该镜为全宽水平刀锋**上下**清扫而非左右扫，水平 `R-L` 自然保持接近居中（`+0.37 → -0.16 dB`）。

---

## 5. 响度、相位安全与频谱平衡核验

| 片段 | 响度 `I` | 真峰值 `TP` | 动态 `LRA` | 相位相关度 `corr` (`min / p05`) | `60–200 Hz` | `200–1k Hz` | `1–4 kHz` | `4–12 kHz` | `12–18 kHz` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`climax` 原版** | `-14.0 LUFS` | `-1.6 dBTP` | `1.5 LU` | `0.715` | `-42.59 dB` | `-50.89 dB` | `-62.45 dB` | `-70.76 dB` | `-81.54 dB` |
| **`climax` V3** | **`-14.0 LUFS`** | **`-1.2 dBTP`** | **`2.1 LU`** | **`0.8043`** (`0.3844 / 0.6345`) | `+1.33 dB` | `-3.21 dB` | `+0.62 dB` | **`+1.01 dB`** | **`+2.13 dB`** |
| **`showcase` 原版** | `-14.0 LUFS` | `-1.2 dBTP` | `0.9 LU` | `0.8538` | `-45.11 dB` | `-48.95 dB` | `-60.27 dB` | `-69.00 dB` | `-78.55 dB` |
| **`showcase` V3** | **`-14.0 LUFS`** | **`-1.2 dBTP`** | **`1.7 LU`** | **`0.8984`** (`0.6543 / 0.7518`) | `+1.92 dB` | `-2.97 dB` | `+1.18 dB` | **`+1.61 dB`** | **`+2.57 dB`** |

**视频封装核验（`ffprobe` + `ebur128`）**：
- `v3_tracked_climax_1080p.mp4`：`1920x1080 30fps h264 bt709 | aac 48000Hz 320.3kbps | 37.500s | 67.68 MB | I=-14.0 LUFS | TP=-1.2 dBTP | LRA=2.1 LU`
- `v3_tracked_showcase_1080p.mp4`：`1920x1080 30fps h264 bt709 | aac 48000Hz 320.0kbps | 21.300s | 37.04 MB | I=-14.0 LUFS | TP=-1.2 dBTP | LRA=1.7 LU`

**主观实听复核（`read_file` 全程听检）**：
1. **`v3_tracked_showcase.mp3`**：`"Hydro, please don't let me go"` 丝滑亲密，进入 `"no paperclips in this room, Doomsayers on PTO"` 后**彻底褪去闷感、字字通透温厚无刺耳**；`control_room_pto` 区间右→左流动自然顺滑。
2. **`v3_tracked_climax.mp3`**：`JUST×4` 四方位出拳利落干净，`O-6` 近场呼吸丝滑过渡至 `P(bloom)!` 穹顶全开，`gemini_crown` 期间高频星芒随双星顺畅穿梭左右，`show-oh-oh` 头顶 360° 飞掠收尾自然无爆音无反相感。

---

## 6. 后续可选进阶方向（已于终版 V3 全曲管线落地）

> **落地状态同步**：以下两项进阶方向均已在终版脚本中正式实装——`scripts/audio/build_hrir_5el_cache.py` 扩展了 `el = [-40°, -20°, 0°, +20°, +45°]` 共 `36×5=180` 组 48 kHz 真实 HRIR 缓存；`scripts/audio/build_final_v3_spatial.py` 已完成全曲 `0.0 → 156.680s`（`4,701` 帧平滑解卷绕追踪）空间母带导出（`corr = 0.8026`, `min_0.5s = +0.3048`），并由 `scripts/audio/mux_final_v5.py` 与 `scripts/video/build_dv_p84_bilibili.py` 封装为终版成片。

- 若用户认可 V3 听感，可将 [build_spatial_v3_tracked.py](../scripts/audio/build_spatial_v3_tracked.py) 扩展至全曲 `0.0 → 156.68s`（可直接利用 `chinese_room ±169°`、`shoggoth_mask ±22°`、`periodic_monolith -24.7°`、`tpu_moon_launch`、`cleanroom_bench` 等已导出的全量追踪点），并重封装 4K V4.2 声随画动母版。
- 可选为 `kemar_hrir_cache.npz` 补充 `el = -20° / -40°` 真实负仰角 HRIR（`MIT KEMAR` 原 `.sofa` 包含负仰角测量），让 `paperclip_mountain` 激光刀锋下扫的垂直听感再提升一档。
