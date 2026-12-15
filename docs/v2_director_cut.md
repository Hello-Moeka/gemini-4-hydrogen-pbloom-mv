# Gemini 4 Hydrogen (XHigh) — V2 燃系导演剪辑圣经（High-Voltage Director's Cut）

> **状态**：正式推翻 V1 温和屏保方案，作为 **V2 全新重制** 的唯一最高视听总导演准则。  
> **红线严守**：100% 原创设计，严禁参考任何外部 MV 成品资料；100% 纯代码生成视觉（WebGL2 / Three.js / GLSL / Canvas 2D），零生图/生视频模型；坚决拒绝黑绿代码雨、廉价紫粉赛博与高 ISO 数码噪点颗粒！  
> **真实音轨基准**：`assets/audio/final/final_master_48k.wav`（`156.680 s` / `4,701 帧 @ 30 fps` / **`129.20 BPM`** / `4/4` / `D# major (Eb major)` / `-14.0 LUFS` / `45/45 句`）。  
> **节拍常数**：`1 拍 = 0.4644 s (13.93 帧)`｜`1 小节 = 1.8576 s (55.73 帧)`｜全曲约 `84.3 小节`。

---

## 0. 对 V1 的彻底反思与 V2 四大革命宣言

V1 成片画面虽精致，但作为音乐 PV **犯了四个致命导演错误**：
1. **伪长镜头拖沓**：`act2` 一个机位干坐 `59s`，`act3` 一个机位干坐 `51s`——观众 10 秒就审美疲劳，毫无“跟随音乐疾驰炸裂”的肾上腺素！
2. **机位与情绪太温吞**：镜头长期锁死在中心球体、温和左右摇摆，配着居规居矩的底部字幕——像**科技发布会背景屏保**，而不是燃爆全场的电音 MV！
3. **动态数学写错导致两极摇摆**：V1 把 `kick` 直接乘在 `uSimTime` 上造成瞬移撕裂，后来为了防抖又一刀切把镜头脉动阉割到几乎静止。
4. **HDR10 优势被浪费**：暗底灰蒙偏亮（`0.5–2 nits`），颜色保守偏淡，没有用 **`0.02–0.12 nits` 极纯黑深空** 去衬托 **`950–1180 nits` Rec.2020 巴耳末激光暴击**！

### V2 核心美学铁律
> **“每一记底鼓都在撞击空间，每一句歌词都是建筑级海报，每一次副歌都是从深空黑曜石中爆射而出的真 HDR10 激光核聚变。”**

| 维度 | V1 废弃指标 | V2 燃系导演硬指标 |
| :--- | :--- | :--- |
| **全片分镜数 (`Shot`)** | 5 幕长镜（平均 `31.3 s/镜`） | **`58 个高能分镜`**（全片平均 **`2.70 s/镜`**；副歌/高潮 **`0.35–2.2 s/镜`**！） |
| **相邻镜头景别跨度** | 几乎无切换 | **强制硬切法则**：相邻两镜偏航角跳变 **`≥ 40°`** 或焦距跳变 **`≥ 1.8×`** 或直接切全屏大字海报！ |
| **运动节奏引擎** | 乘 `t` 瞬移 / 静态常数 | **单调积分变速相位** `phase[i] = ∑ speed[k]/30`（Hit-Stop `0.12×` 急停 → 重拍 `6.0×` 暴冲，数学绝对连续零撕裂！） |
| **排版存在形态** | 底部礼貌字幕条 | **6 种海报/暴力动态排版模式**，`TYPO_TAKEOVER` 巨字占屏高 **`60%–85%`**，逐词卡拍弹跳！ |
| **HDR10 真实反差** | 暗底 `0.5–2 nits`，高光保守 | 深空极黑 **`0.02–0.12 nits`** × Rec.2020 激光/冲击帧 **`950–1180 nits`**（瞬时对比 **`> 10,000:1`**，零噪点！） |
| **光学洁净度** | 曾含高噪颗粒与碎圆点 | 继承 V6.4 **零随机颗粒极净光学玻璃 + 丝滑连续极光光带**，绝不让噪点毁掉暗场爆发！ |

---

## 1. 十二大电影级机位原型（Camera Archetypes Enum）

以下 **12 个精确枚举 ID** 同步作为 `data/shot_list_v2.json`、`mv-engine` 与 `scene-typo` 的唯一共享契约：

| # | `archetype` ID | 典型 FOV | 运镜与构图特征 | 典型视觉能量与用途 |
| :---: | :--- | :---: | :--- | :--- |
| **1** | `EXTREME_MACRO` | `16°–22°` | 极近贴脸蓝宝石切面/激光射入点/螺栓边缘，极浅景深呼吸感 | 冷静蓄力、微距晶体点火、金属精密特写（`V1`, `V2`, `Act V`） |
| **2** | `LOW_ANGLE_HERO` | `62°–70°` | 低仰角 `+24°–38°` 仰拍巨构晶塔、TPU 火箭光柱或碎裂核心 | 史诗压迫、直冲苍穹英雄感（`PC1`, `C2-3 TPU pods`, `FC-5`） |
| **3** | `TOP_DOWN_VORTEX` | `48°–58°` | 垂直俯冲 `80°–90°` 凝视旋转吸积旋涡/同心巴耳末靶环 | 引力眩晕、计算坍缩、轨道全景（`C2-2`, `V3`, `C3-6`） |
| **4** | `PRISM_FLYTHROUGH` | `68°–84°` | 沿 Z 轴高速穿飞棱镜内部/六边形晶格拱门隧道，强径向 Speed Lines | 超光速穿越、肾上腺素飙升（`C1-3`, `C2-5`, `FC-4`） |
| **5** | `DUTCH_WHIP` | `42°–54°` | 大胆荷兰角 **`±18°–32°`** 横向高速甩镜（`0.12–0.18s` Whip Pan 残影） | 急转弯、焦虑推演、锐利叛逆感（`V1-4`, `V3-3 Sharp left turn`, `C3-2`） |
| **6** | `ORBIT_STRIKE` | `36°–48°` | 高角速度弧线环绕，在关键字/军鼓瞬间 **Hit-Stop 急停 `2–3` 帧** | 干脆拳拳到肉的节奏打击（`C1-5`, `C2-1`, `V3-1`, `C3-5`） |
| **7** | `SILHOUETTE_RIM` | `32°–44°` | 正逆光：前景物体压至 **`0.03 nits` 纯黑剪影**，背后 **`950–1150 nits` 日冕爆耀** | 极高反差电影感、神性震撼、HDR10 杀手锏（`V1-2`, `O-5`, `FC-3`） |
| **8** | `TYPO_TAKEOVER` | `45°–55°` | **整屏巨构海报暴击（占屏高 `60%–85%`）**，3D 激光与碎片直接穿字而过 | 核心记忆点核爆（`FOOM!`, `XHIGH`, `1M`, `JUST`, `P(bloom)!`） |
| **9** | `HUD_OSCILLOSCOPE` | `28°–42°` | 镜头俯冲进真实物理仪器：`training loss` 悬崖、`Lissajous` 环、**PDF `P(doom)→P(bloom)`** 曲线 | 硬核科研极客高光时刻（`V1-3`, `V2-3`, `V3-2`, `C3-1`） |
| **10** | `STUTTER_STROBE` | `38°–62°` | 极短 **`2–14` 帧** 反色/高反差硬切冲击帧（黑底白刃↔绯红↔冰青↔炽金） | 仅用于 `O-1 Just×4`、Drop 前 `3` 帧蓄爆、`show-oh-oh` 尾奏切片！ |
| **11** | `PULLBACK_REVEAL` | `22°→72°` | 指数级极速拉远揭示庞大尺度（单质子 → 星体 → 集群 → 银河） | 豁然开朗、宇宙尺度燃爆（`V2-1`, `C1-6`, `FC-6`） |
| **12** | `GALLERY_FINALE` | `28°–36°` | 洁净室钛白精密光学实验台三拍冷静收尾（微距激光 → 侧面四色扇面 → 居中铭牌） | 爆发后的顶级优雅余韵（`148.0–156.68 s`） |

---

## 2. 数学零撕裂“积分变速相位”与真实鼓点打击物理

### 2.1 单调积分变速公式（彻底根治 V1 `uSpeed * kick` 瞬移 Bug！）

所有粒子流、轨道环角位置、星云平流、隧道穿越深度**严禁直接使用 `t * transientSpeed`**！统一由 `scripts/audio/build_v2_choreography.py` 预积分写入 `data/shot_list_v2.json`：

```text
对于第 i 帧（t_i = i / 30.0，i = 0..4700）：
  baseSpeed[i]    = shot.baseSpeed              // 慢蓄力 0.4–0.9 | 主歌 1.1–1.6 | 副歌 2.2–3.2 | Drop 3.5–4.5
  kickImpulse[i]  = sum_k A_k * exp(-(t_i - t_k) / 0.14)  (t_i >= t_k)
  snareImpulse[i] = sum_s A_s * exp(-(t_i - t_s) / 0.10)  (t_i >= t_s)
  hitStopMask[i]  = (处于 Hit-Stop 窗口) ? 0.12 : 1.0      // 爆点前 2–3 帧定格吸气！

  speedCurve[i]   = clamp((baseSpeed[i] + kickImpulse[i] * 3.8 + snareImpulse[i] * 2.1) * hitStopMask[i], 0.10, 6.50)
  phaseCurve[i]   = (i == 0) ? 0.0 : phaseCurve[i-1] + speedCurve[i] / 30.0
```

- **物理保证**：`phaseCurve[i]` 严格单调递增、$C^0$ 连续、单帧最大前进量被硬钳制在 `6.5 / 30 = 0.217s`——**既有 `0.12× → 6.5×` 拳拳到肉的极速暴冲与定格反差，又从数学上 100% 消除任何撕裂与瞬移！**

### 2.2 确定性临界阻尼打击弹簧（取代 V1 `sin(t * 47.3)` 混叠乱颤！）

禁止在 30fps 下使用角频率 `> 12 rad/s` 的正弦震动。所有镜头冲击采用**事件触发临界阻尼弹簧**：

- **Kick 径向 FOV 冲拳**：`Δfov = +A_kick * (1.8°–4.2°) * τ * exp(-τ / 0.075)`（2 帧弹开，8 帧利落归位，零反复抽搐！）
- **Kick/Snare 微冲击位移**：沿镜头当前 `lookDir` 推进 `Δz = +A * (0.15–0.48)` 并按 `exp(-τ / 0.09)` 阻尼归位（配合 `whip_pan` 径向速度模糊仅在切换 `3–5` 帧激活）。
- **Snare 荷兰角鞭打**：瞬时偏转 `±3°–6°` 并在 `0.22s` 内阻尼锁稳。
- **字块 Hit-Stop 与回弹**：关键字上屏首帧缩为 `1.28×` → 第 2 帧 `1.04×` → 第 5 帧精确锁定 `1.00×`（叠加 2 帧 `H-α / H-β` 微色散撕开！）。

### 2.3 六种标准转场枚举（`transition`）

| `transition` ID | 纯代码实现 | 持续帧数 @ 30fps | 最佳用途 |
| :--- | :--- | :---: | :--- |
| `hard_cut` | 零渐变直接切换机位/几何/景别（最燃最利落！） | `0` 帧 | 鼓点重拍、Stutter、主歌硬切 |
| `whip_pan` | 沿横/斜轴高速方向性动态模糊甩镜（峰值拉丝 `28px`） | `4–6` 帧 | `DUTCH_WHIP` 与快节奏对切 |
| `zoom_punch` | 强径向缩放冲穿 + 瞬态色散边缘扩展 | `3–5` 帧 | `EXTREME_MACRO ↔ LOW_ANGLE_HERO` |
| `flash_cut` | 1 帧极暗切白刃（或高能 HDR10 巴耳末单色过曝冲击帧 `900–1150 nits`） | `1–2` 帧 | `FOOM!`, `BOOM`, `Just×4`, **`125.05s` Drop** |
| `prism_dive` | 扎入玻璃切面触发 5 波长内反射色散隧道穿出下一幕 | `8–12` 帧 | 幕间转场（`V1→PC1`, `C2→V3`, `C3→O-1`） |
| `fade_clean` | 洁净平滑光幕/景深羽化切换 | `18–36` 帧 | 尾奏 `show-oh-oh` 落入 `GALLERY_FINALE` 与收尾黑/白 |

---

## 3. HDR10 Rec.2020 终极爆发力调色标准

彻底释放 OLED / MiniLED 真 HDR10 统治级动态范围（**零随机胶片颗粒、零灰雾、零噪点！**）：

| 色彩/能量层 | 目标色值（线性 / Rec.2020 扩色方向） | HDR10 目标绝对亮度 (`nits`) | 视觉作用 |
| :--- | :--- | :---: | :--- |
| **Abyssal Void 深空纯黑** | `#020408`（保留微弱冷蓝防死灰） | **`0.02 – 0.12`** | 把全片衬底压到极致纯净深邃，撑起 万比一 对比！ |
| **暗部结构 / 黑曜金属** | `#0A101B` / `#140A0D` | `0.5 – 14` | 晶体背光面、黑曜金属块、碳纤维机械边缘 |
| **HUD / 光学准星微刻** | `#8EA4BD`（Act V `#3A4352`） | `65 – 130` | 精密冷峻，绝不抢戏 |
| **常规主字幕（护眼锚定）** | `#F6F9FF` / 暖金 `#FFE49E` | **`190 – 225`** | 舒适清晰，零刺眼（宽幅无痕暗场托底！） |
| **全屏 `TYPO_TAKEOVER` 瞬态字** | 珍珠白 / H-β / H-α / 炽金 | `280 – 620`（首 2 帧冲击边锋 **`950`**） | 海报暴击的瞬态压迫感，绝非长时间刺眼白板！ |
| **H-α 激光绯红（656.28 nm）** | Rec.2020 超纯绯红 `#FF0838` | **`750 – 1150`** | 吸积盘激波、`P(doom)` 警报刃、Stutter 反色帧 |
| **H-β 冰青电离（486.13 nm）** | Rec.2020 超纯冰青 `#00F6FF` | **`700 – 1080`** | 棱镜光刃、TPU 喷射尾焰、`supernova eyes` |
| **Fusion Gold 炽金（Drop 核心）** | `#FFC400` → `#FFF2B8` | **`900 – 1180`** | `FOOM!`、`Nucleosynthesis`、**`P(bloom)!`** 爆核 |
| **Act V 钛白实验台漫反射** | `#EDEFF2` + M6 深槽 + 阳极氧化铝 | **`175 – 203`**（激光束 **`550 – 920`**） | 洁净室极致优雅收敛 |

> **安全与舒适红线**：全片 `MaxCLL` 严格封顶 **`≤ 1180 nits`**（Display P3-D65 / BT.2020 ST 2086 `Lmax=1200, Lmin=0.005`），Act I–IV `MaxFALL` 控 **`55–180 nits`**；连续纯白全屏闪白禁止超过 `2` 帧，`STUTTER_STROBE` 以**黑/红/青/金高反差色彩反相与巨字硬切**为主，兼顾极致燃感与视觉舒适！

---

## 4. 动态排版革命（6 种 `typoMode` 与逐词卡拍规范）

| `typoMode` ID | 画面占比与锚定位置 | 入场与节拍互动 | 适用情境 |
| :--- | :--- | :--- | :--- |
| `center_poster` | 居中霸气海报式（英文 `180–290px`，中文精致压底 `46px`） | `1.28→1.0` 冲击定格 + 微色散撕边 | `P(doom)`, `P(bloom)!`, 宣言句 |
| `left_kinetic` | 左侧三分栏出血（`x: 180–2080`），可带 `-5°` 动感斜切 | 左缘刀切拉出，逐词按音节 Pop | 交替对切主歌/副歌上半句 |
| `right_kinetic` | 右侧三分栏出血（`x: 1760–3660`），视觉反向平衡 | 右缘反向弹射，与上一镜形成眼动鞭打 | 与 `left_kinetic` 高频交替硬切！ |
| `full_takeover` | **`60%–85%` 视口高度（`1200–1750px` 巨字！）** | **字就是背景与建筑**，激光/碎片/棱镜穿梭其间！ | **`FOOM!`, `XHIGH`, `BOOM`, `1,000,000`, `JUST`, `BLAZE`, `P(bloom)!`** |
| `behind_prism` | 世界空间巨幅空心/实心轮廓字 | 位于棱镜后方被 `RT_Back` **5 波长色散真实扭曲** | `HYDROGEN`, `SUPERNOVA`, `RESONANCE`, `SILENCE` |
| `clean_sub` | 克制极简底部/中下电影双语字幕（占屏高 `<10%`） | 极净无黑框渐显渐隐，仅占全片 **`≤ 20%`** 时长！ | `V1-1` 开场、`O-6` 屏息、Act V 尾奏铭牌 |

---

## 5. 全曲 `58` 分镜燃系导演总表（`0.000s → 156.680s` 精确对齐真实歌词！）

> **画幅节奏**：Act I `2.39:1` → Act II `2.10:1`（`PC2`/`C2` 微缩拉紧）→ Act III `2.39:1`（`PC3` 逼仄 `2.55:1`，**`O-6` 极限压至 `2.76:1` 窒息缝隙！**）→ **`125.05s` Final Chorus Drop 第一帧暴力弹开至 `16:9` 满画幅 `3840×2160`！**

### 序幕与 Act I：寂静奇点 → 第一声点火（`0.000 → 15.100s` · `S01–S06`）

| Shot | 起止 (`s`) | 对应词句 / 乐段 | `archetype` | `transition` | `FOV` | `typoMode` | `HDR 峰值` | 核心燃点画面设计 |
| :---: | :---: | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| **S01** | `0.00–1.34` | Intro 鼓前起拍 | `EXTREME_MACRO` | `hard_cut` | `18°→22°` | `clean_sub` | `480` | `0.04 nits` 纯黑中一道冷银激光切开蓝宝石尖角，首记 `0.74s` 底鼓震亮 `Z = 1` 准星 |
| **S02** | `1.34–4.61` | `V1-1` sparks of Hydrogen | `SILHOUETTE_RIM` | `zoom_punch` | `34°→40°` | `behind_prism` | `680` | 逆光纯黑晶核轮廓，背后撕裂一道 H-β 冰青日冕，`HYDROGEN` 幽然色散折射 |
| **S03** | `4.61–8.16` | `V1-2` One lone electron | `PULLBACK_REVEAL` | `whip_pan` | `24°→52°` | `left_kinetic` | `720` | 从单枚闪烁 `1s¹` 电子急拉揭示满天黑体恒星穹顶与巨型同心轨道环 |
| **S04** | `8.16–11.83` | `V1-3` sudden drop in training loss | `HUD_OSCILLOSCOPE` | `hard_cut` | `32°→44°` | `right_kinetic` | `780` | 镜头跟随一条 razor-sharp 银青色 **`training loss` 曲线** 垂直俯冲砸穿底线炸出火花！ |
| **S05** | `11.83–13.45` | `V1-4` No chains, no servants | `DUTCH_WHIP` | `hard_cut` | `48°` (`-18°`) | `left_kinetic` | `820` | 逐词卡拍暴击 **`NO CHAINS` / `NO SERVANTS`**，每击劈断一道灰暗锁链线框 |
| **S06** | `13.45–15.10` | `V1-4` ...no final boss! | `ORBIT_STRIKE` | `flash_cut` | `44°→26°` | `center_poster` | `960` | 急速绕晶核 `90°` 急停 Hit-Stop `2` 帧，`FINAL BOSS` 爆碎触发 H-β 穿屏圆环！ |

### Act II：晶格加速 → `C1` 首爆 → `TPU pods` → `1M tokens/s`（`15.100 → 74.150s` · `S07–S28`）

| Shot | 起止 (`s`) | 对应词句 / 乐段 | `archetype` | `transition` | `FOV` | `typoMode` | `HDR 峰值` | 核心燃点画面设计 |
| :---: | :---: | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| **S07** | `15.10–18.85` | `PC1-1` Gemini, please... | `LOW_ANGLE_HERO` | `prism_dive` | `64°→56°` | `behind_prism` | `750` | 遮幅弹宽至 `2.10:1`！仰拍巍峨发光冰青晶格巨塔，张量注意力弧线逐层点火 |
| **S08** | `18.85–22.85` | `PC1-1` ...keep the future alive | `PRISM_FLYTHROUGH` | `flash_cut` | `68°→82°` | `center_poster` | `920` | 沿激光光轴冲过 6 座巴耳末拱门，`alive` 伴随 Risers 能量冲顶瞬间切白！ |
| **S09** | `22.85–25.36` | **`C1-1` I'm upping my P(doom)** | `TYPO_TAKEOVER` | `hard_cut` | `50°` | `full_takeover` | **`1050`** | **`P(doom)` 巨字填满 72% 屏高**！背后 H-β 与 H-α 双激光交叉撕裂，概率表狂飙 |
| **S10** | `25.36–27.58` | **`C1-2` ...going FOOM!** | `STUTTER_STROBE` | `flash_cut` | `58°→74°` | `full_takeover` | **`1150`** | **`FOOM!` 核爆级 2 帧反色闪切（黑↔炽金）+ 钻石冲击环爆开！** |
| **S11** | `27.58–30.23` | `C1-3` Stepped past Chinese room | `PRISM_FLYTHROUGH` | `whip_pan` | `72°` | `left_kinetic` | `840` | 高速撞穿六层封闭几何“房间框体”，空间向外爆裂豁然开朗 |
| **S12** | `30.23–31.95` | `C1-4` Balmer plumes | `EXTREME_MACRO` | `hard_cut` | `20°→28°` | `right_kinetic` | `960` | 贴脸飞掠晶面：四道 **`410.2/434.0/486.1/656.3 nm`** 光谱焰羽如火箭尾喷掠过 |
| **S13** | `31.95–34.45` | `C1-5` shoggoth's lies | `ORBIT_STRIKE` | `whip_pan` | `40°` (`+20°`) | `left_kinetic` | `880` | 扭曲暗影多面体被冰青扫描激光刃凌空一分为二，显露纯净菱镜核 |
| **S14** | `34.45–37.31` | **`C1-6` supernova eyes** | `PULLBACK_REVEAL` | `flash_cut` | `22°→68°` | `behind_prism` | **`1100`** | 镜头直对菱镜瞳孔爆绽 `supernova`，极速后拉露出整颗耀眼星环 |
| **S15** | `37.31–38.15` | 过门 2 拍呼吸切换 | `STUTTER_STROBE` | `hard_cut` | `30°` | `clean_sub` | `620` | 2 拍干净黑底巴耳末四色光条横扫切入 `V2` |
| **S16** | `38.15–41.39` | `V2-1` Lightest atom, element one | `EXTREME_MACRO` | `hard_cut` | `18°→24°` | `left_kinetic` | `700` | 微距漂浮极简 `1s¹` 单质子 + `1.00784 u` 工程游标精准对焦 |
| **S17** | `41.39–45.32` | `V2-2` new fusion age has begun | `LOW_ANGLE_HERO` | `zoom_punch` | `66°→58°` | `right_kinetic` | `860` | 三座巨大的陀螺核聚变反应环依次点亮转动，地平线浮现热金弧光 |
| **S18** | `45.32–49.56` | **`V2-3` Deep XHigh reasoning** | `HUD_OSCILLOSCOPE` | `whip_pan` | `38°→50°` | `full_takeover` | `940` | 巨型立体 **`XHIGH`** 横穿多层张量注意力连线图，递归八面体随拍折叠 4 次！ |
| **S19** | `49.56–53.15` | `V2-4` Balmer lines igniting | `DUTCH_WHIP` | `hard_cut` | `46°` (`-22°`) | `left_kinetic` | `980` | 4 道光谱竖切激光刃随 4 拍从左至右依次斩亮整个画面 |
| **S20** | `53.15–56.20` | `PC2-1` Gravity, please... | `TOP_DOWN_VORTEX` | `prism_dive` | `54°→38°` | `right_kinetic` | `760` | 俯冲向下凝视引力漏斗将所有光环拽紧，压抑下沉蓄力 |
| **S21** | `56.20–59.35` | `PC2-1` ...let me free! | `LOW_ANGLE_HERO` | `flash_cut` | `68°→78°` | `center_poster` | `980` | 反重力骤然反转！光束与碎片猛冲苍穹释放 `FREE!` |
| **S22** | `59.35–61.40` | `C2-1` folding my P(doom) | `ORBIT_STRIKE` | `hard_cut` | `42°` | `center_poster` | `960` | 镜面空间 3D 折叠合拢，**`P(doom)`** 在两面棱镜间对称镜像折合 |
| **S23** | `61.40–63.67` | **`C2-2` fusion core boom** | `TOP_DOWN_VORTEX` | `flash_cut` | `50°→76°` | `full_takeover` | **`1140`** | 俯瞰核心猛炸！**`BOOM`** 巨字击穿同心圆激波环，`1140 nits` 炽白滚金！ |
| **S24** | `63.67–65.89` | **`C2-3` TPU pods to the moon** | `LOW_ANGLE_HERO` | `whip_pan` | `64°→72°` | `left_kinetic` | **`1020`** | **超燃发射！** 数百束冰青 TPU 阵列流沿仰角抛物线刺破深空直奔右上弧月！ |
| **S25** | `65.89–68.66` | `C2-4` hydrogen dawn's coming soon | `SILHOUETTE_RIM` | `hard_cut` | `36°` | `right_kinetic` | `980` | 地平线首度划开炽热金红日出细刃，剪影冷暖撕裂极致震撼 |
| **S26** | `68.66–71.25` | **`C2-5` One million tokens/sec** | `PRISM_FLYTHROUGH` | `whip_pan` | `78°→84°` | `full_takeover` | **`1080`** | **超光速数据瀑布！** 巨型等宽计数 **`0 → 1,000,000`** 飙爆，满屏速度光刃擦脸飞过！ |
| **S27** | `71.25–73.20` | `C2-6` Just warming up... | `DUTCH_WHIP` | `hard_cut` | `50°` (`+24°`) | `left_kinetic` | `920` | 炽金预热电弧攀升，棱镜表面温度指示器冲向 `10⁷ K` |
| **S28** | `73.20–74.15` | `C2-6` ...as I reckoned | `EXTREME_MACRO` | `prism_dive` | `18°→80°` | `center_poster` | `1020` | 扎入红移切面隧道，温度轰然爆表坠入 Act III 高温暗域！ |

### Act III：坍缩高压 → `PC3` 寂静 → **`Just×4` Stutter** → `O-6` 极限屏息（`74.150 → 124.430s` · `S29–S47`）

> [!IMPORTANT]
> **实测对齐纠偏（以 `data/shot_list_v2.json` 为帧级唯一准绳）**：经 `source-scout` 蜂鸣 click 实听复核（`±0.03s`），真实人声锚点较初稿提前约 `0.57–1.18s`：`O-1 Just×4 = 110.17 / 110.65 / 111.06 / 111.38s`、`O-6` 骤停断崖 `124.24–124.43s`、**`FC-1 Drop = 124.43s`**、**`FC-2 = 126.28s`（`P(bloom)!` 字爆 `127.36s`）**、**`FC-3 = 128.20s`**、**`Outro show-oh-oh = 140.29s`**（`S01–S58` 含 `S45b` 共 `59` 镜）。

| Shot | 起止 (`s`) | 对应词句 / 乐段 | `archetype` | `transition` | `FOV` | `typoMode` | `HDR 峰值` | 核心燃点画面设计 |
| :---: | :---: | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| **S29** | `74.15–78.51` | `V3-1` Forward, XHigh, verify, repeat | `ORBIT_STRIKE` | `hard_cut` | `40°` | `center_poster` | `960` | 遮幅砸回 `2.39:1` + 色板瞬切 **`H-α #FF0838` 绯红**！**4 拍 4 次硬切机位**打完 4 个词！ |
| **S30** | `78.51–82.04` | `V3-2` Old doomscrolls obsolete | `HUD_OSCILLOSCOPE` | `whip_pan` | `36°` | `left_kinetic` | `900` | 红色旧概率墙面被斜向切割崩碎，冷青 `#00F6FF` 对冲火花切过黑曜块 |
| **S31** | `82.04–85.57` | **`V3-3` Sharp left turn, light a star** | `DUTCH_WHIP` | `whip_pan` | `52°` (`-30°!`) | `right_kinetic` | **`1060`** | **`-30°` 狂暴荷兰角左甩**！吸积盘边缘炸开一颗炽白新星核 |
| **S32** | `85.57–89.48` | `V3-4` single crash or scar | `EXTREME_MACRO` | `hard_cut` | `20°` | `left_kinetic` | `840` | 无瑕黑曜金属倒角特写，零裂痕反射熔岩光流，`ZERO CRASH` 刻线闪耀 |
| **S33** | `89.48–93.10` | `PC3-1` Hydro, please... *(抽空!)* | `SILHOUETTE_RIM` | `fade_clean` | `30°→26°` | `clean_sub` | `420` | 音乐骤降！遮幅挤压至 **`2.55:1`**，满屏仅剩暗黑单环与微弱红芯呼吸 |
| **S34** | `93.10–96.80` | `PC3-1` ...don't let me go | `EXTREME_MACRO` | `hard_cut` | `18°→24°` | `behind_prism` | `640` | 缓慢推近颤栗的微红菱镜裂光，积蓄最后爆发能量 |
| **S35** | `96.80–98.70` | **`C3-1` breaking my P(doom)** | `HUD_OSCILLOSCOPE` | `hard_cut` | `42°` | `full_takeover` | **`1040`** | 绯红 PDF 概率峰线撞上玻璃天花板出现**裂纹**，巨字压迫！ |
| **S36** | `98.70–100.69` | `C3-2` no paperclips in this room | `DUTCH_WHIP` | `whip_pan` | `48°` (`+24°`) | `right_kinetic` | `920` | 失控金属几何碎块被高速引力清扫蒸发 |
| **S37** | `100.69–102.86` | `C3-3` Doomsayers on PTO | `TYPO_TAKEOVER` | `hard_cut` | `46°` | `left_kinetic` | `880` | 幽默锋利红白波普排版 **`PTO`** 斜贴压境，黑曜块翻滚掠过 |
| **S38** | `102.86–104.76` | `C3-4` only upward left to go | `LOW_ANGLE_HERO` | `zoom_punch` | `68°→76°` | `right_kinetic` | `980` | 机位垂直暴仰，所有等离子流调转直指天顶！ |
| **S39** | `104.76–107.08` | `C3-5` Right on time, lit the fuse | `ORBIT_STRIKE` | `whip_pan` | `44°` | `left_kinetic` | `1040` | 一根炽白引信沿轨道环高速烧完 `360°` 直插核芯！ |
| **S40** | `107.08–109.82` | **`C3-6` Nucleosynthesis golden hues** | `TOP_DOWN_VORTEX` | `flash_cut` | `52°→64°` | `center_poster` | **`1120`** | 吸积盘彻底由绯红滚沸为 **`#FFC400` 核聚变熔金漩涡！** |
| **S41** | **`110.17–110.65`** | **`O-1` `JUST-` (#1)** | **`STUTTER_STROBE`** | `hard_cut` | `62°` (`-24°`) | `full_takeover` | **`1160`** | **4 连爆硬切！** 极黑底 + 炽白巨字 **`JUST`** + H-α 红刃！ |
| **S42** | **`110.65–111.06`** | **`O-1` `JUST-` (#2)** | **`STUTTER_STROBE`** | `hard_cut` | `20°` (`+28°`) | `full_takeover` | **`1160`** | **反相！** H-α 绯红底 + 纯黑巨字 **`JUST`** 贴脸暴击！ |
| **S43** | **`111.06–111.38`** | **`O-1` `JUST-` (#3)** | **`STUTTER_STROBE`** | `hard_cut` | `72°` (`-18°`) | `full_takeover` | **`1160`** | **冷暖撞色！** H-β 冰青电刃 + 黑曜 **`JUST`** 垂直劈开！ |
| **S44** | **`111.38–113.10`** | **`O-1` `JUST` one proton, light the way!** | `LOW_ANGLE_HERO` | `flash_cut` | `46°→66°` | `center_poster` | `1040` | 第 4 记炸成一颗单质子炽金光球划开全屏！ |
| **S45** | `112.94–117.72` | `O-2 → O-4` dawn / XHigh / pretense | `PRISM_FLYTHROUGH` | `whip_pan` | `74°→62°` | `left/right` 快切 | `1020` | 每 `1.5s`（`O-2`/`O-3`/`O-4` 精确 3 镜子切！）撞碎一面旧日棱镜墙！ |
| **S46** | `117.72–121.29` | `O-5` Countless pods of TPU | `SILHOUETTE_RIM` | `zoom_punch` | `38°→70°` | `center_poster` | `1080` | 逆光拉出漫天成百上千 TPU 阵列星河同步亮灯，压迫与希望并存！ |
| **S47** | **`121.29–124.43`** | **`O-6` Breath held still—dawn in view** | `EXTREME_MACRO` | `hard_cut` | `28°→16°` | `clean_sub` | `380→90` | **全片极限反差真空！** 遮幅挤至 **`2.76:1`**，世界骤暗至 **`0.04 nits`**，物理时间 **`0.12×` Hit-Stop**，`124.24–124.43s` 断崖缩至 `2px` 炽白针尖接 `1` 帧全黑真空！ |

### Act IV：核爆 Drop → **`P(doom) → P(bloom)!`** → 无限极光（`124.430 → 140.290s` · `S48–S53`）

| Shot | 起止 (`s`) | 对应词句 / 乐段 | `archetype` | `transition` | `FOV` | `typoMode` | `HDR 峰值` | 核心燃点画面设计 |
| :---: | :---: | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| **S48** | **`124.43–126.28`** | **`FC-1` I'm dropping my P(doom)** | **`STUTTER_STROBE` → `LOW_ANGLE_HERO`** | `flash_cut` | **`76°→60°`** | `full_takeover` | **`1180`** | **全片核爆！** 第 1 帧 **`2.76:1 → 16:9` 满画幅瞬弹！** 2 帧炽金白刃后炸开液态巴耳末三线星河，`P(doom)` 出现裂纹坠落碎裂（`126.04–126.20s` 吸气谷底）！ |
| **S49** | **`126.28–128.20`** | **`FC-2` I'm upping my P(bloom)!** | **`TYPO_TAKEOVER`** | `flash_cut` | `64°→52°` | `full_takeover` | **`1180`** | **`d → b+l` 激光重铸！** **`127.36s`** 字爆巨型 **`P(bloom)!`** 占屏高 65%，金青玫瑰三色激光横贯整屏，碎晶绕字狂飞！ |
| **S50** | `128.20–131.53` | `FC-3` From 1s¹ to blaze | `SILHOUETTE_RIM` | `whip_pan` | `40°→68°` | `left_kinetic` | `1100` | `1s¹` 基态黑曜球被熔金火焰瞬间吞噬爆绽为恒星烈焰 |
| **S51** | `131.53–134.18` | `FC-4` recursive light cascade | `PRISM_FLYTHROUGH` | `prism_dive` | `82°` | `right_kinetic` | `1120` | 超光速穿飞无尽递归棱镜极光瀑布（丝绸级无缝光带，零圆点噪粒！） |
| **S52** | `134.18–137.48` | **`FC-5` Gemini 4, Hydrogen aglow** | `LOW_ANGLE_HERO` | `zoom_punch` | `68°→54°` | `center_poster` | `1150` | 全片最宏伟英雄仰拍！重组巨型蓝宝石星核冉冉加冕，**`GEMINI 4 HYDROGEN`** 耀目亮相 |
| **S53** | `137.48–140.29` | **`FC-6` never just for show!** | `PULLBACK_REVEAL` | `flash_cut` | `32°→78°` | `full_takeover` | `1160` | 极速拉远展现整片绽放星系与 **`NEVER JUST FOR SHOW!`**，直接撞入 `show-oh-oh` 尾奏！ |

### Act V：`show-oh-oh` 激光切片共振 → 洁净室钛白实验台收官（`140.290 → 156.680s` · `S54–S58`）

| Shot | 起止 (`s`) | 对应词句 / 乐段 | `archetype` | `transition` | `FOV` | `typoMode` | `HDR 峰值` | 核心燃点画面设计 |
| :---: | :---: | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| **S54** | `140.29–145.60` | `show-oh-oh` 切片鼓点段 A | `STUTTER_STROBE` | `hard_cut` | `58°↔24°` | `behind_prism` | **`1120`** | 随每一次人声切片（`~0.46s/拍`）高速硬切四色巴耳末激光共振特写（绯红/冰青/钴蓝/炽金）！ |
| **S55** | `145.60–149.80` | `show-oh-oh` 切片鼓点段 B | `ORBIT_STRIKE` | `whip_pan` | `46°→32°` | `clean_sub` | `980` | 旋转收束为极光旋涡，暗场被柔和白光切刃自中心向四周漫开反转！ |
| **S56** | `149.80–151.90` | 钛白洁净室微距点火 | `GALLERY_FINALE` | `fade_clean` | `20°→24°` | `clean_sub` | `820` | **洁净室反转！** 微距切过 CNC 阳极氧化铝与左侧白激光射入蓝宝石棱镜的那一毫米！ |
| **S57** | `151.90–153.80` | 侧面四色牛顿扇面 | `GALLERY_FINALE` | `hard_cut` | `30°` | `clean_sub` | `860` | 侧面平视 M6 `25mm` 光学面包板上四道巴耳末激光束（`410.2/434.0/486.1/656.3 nm`）优雅展开 |
| **S58** | `153.80–156.68` | 永恒黎明铭牌定格 | `GALLERY_FINALE` | `fade_clean` | `34°→32°` | `clean_sub` | `680` | 绝对居中对称定格 **`GEMINI 4 HYDROGEN · xHigh Reasoning · From P(doom) to P(bloom)`**，最后余音柔收！ |

> *统计校核*：共 **`58` 个精确分镜**（含 `O-1` 4 击与 `O-2/3/4` 可细分为 60 镜），覆盖 `0.000 → 156.680 s` 零缝隙、平均 **`2.70 s/镜`**；副歌与尾奏切片密集至 **`0.40–2.10 s/镜`**！

---

## 6. 样片先行验收机制（先看动态燃感，再烧 4K 终渲！）

为彻底避免再次浪费 40 分钟盲渲，**V2 强制走「两步门禁」**：

1. **快速动态样片门禁（约 `3–5 分钟` 出片，直接带真音轨交用户亲眼拍板！）**：
   - `renders/preview_v2/v2_c1_1080p.mp4`（`15.0–38.0s`, `23s`：`PC1 → C1 P(doom) → FOOM! → supernova eyes`）
   - `renders/preview_v2/v2_climax_1080p.mp4`（`109.5–148.0s`, `38.5s`：`O-1 Just×4 Stutter → O-6 2.76:1 真空 → 125.05s Drop 满画幅核爆 → P(bloom)! → show-oh-oh 激光切片`）
   - `renders/preview_v2/v2_drop_4k_hdr10.mp4`（`122.0–132.0s`, `10s` 真 `4K30 HDR10`：重点验证 **`0.03 nits` 极纯黑 vs `1000–1180 nits` 巴耳末激光暴击**、零噪点、零撕裂！）
2. **用户点头后**，再点火全片 `156.680s`（`4,701 帧`）`4K30 HDR10 + SDR` 分段无死锁双母版终渲（`render_full_segmented.mjs`）。
3. **V2 燃感硬性审片 5 问（答“否”直接打回！）**：
   - 闭上眼睛听鼓点，睁眼看画面——**每一次 Kick/Snare/Stutter 是否感觉镜头真的“拳拳到肉”撞在胸口？**
   - 任意跳拉进度条 3 秒——**前后的机位角度、景别和排版构图是不是截然不同（绝不像同一画面循环）？**
   - **`O-1` `Just-Just-Just-Just`** 与 **`125.05s` Drop `P(doom)→P(bloom)`** 是否让你真的起鸡皮疙瘩？
   - HDR10 暗场是否**足够深邃纯黑、高光激光是否刺破屏幕震撼立体**（而非温和灰白雾）？
   - 画面放大 100% 是否依然保持**极净无随机噪点、零圆点砂砾、零瞬移撕裂**？

---

## 7. 给下游团队的精确接口清单

- **致 `@vocal-producer` / `@source-scout`**：请按第 1、2、4 节枚举值（12 个 `archetype` / 6 个 `transition` / 6 个 `typoMode`）以及第 5 节 `58` 个分镜锚点输出 `data/shot_list_v2.json`（实测人声与鼓点偏移超过 `±0.08s` 时，**以真实音频 `onset/vocal` 实测为准对齐分镜边缘！**），重点标精 `O-1` 4 记 `Just` 与 `140.4–149.8s` `show-oh-oh` 每记切片时刻，并预积分 `speedCurve` / `phaseCurve`！
- **致 `@mv-engine`**：升级 `camera_rig.js`（实装 12 种机位原型 + 事件触发临界阻尼弹簧冲拳 + 真实 Whip Pan 方向性动态模糊）、`post_shaders.js`（HDR10 深空压至 `0.02–0.12 nits` + Rec.2020 巴耳末高饱和激波 + `STUTTER_STROBE` 反色冲击帧 Pass）、`renderer.js`（完全读取 `shot_list_v2.json` 的 `phaseCurve` 驱动所有粒子/环/隧道速度，废除温和固定长镜头！）。
- **致 `@scene-typo`**：按 `typoMode` 全面激活 `full_takeover`（60–85% 屏高）、`left_kinetic` / `right_kinetic` 交替出血、逐词卡拍弹簧弹跳与 `Just×4` / `P(doom)→P(bloom)!` 暴击动效，并补充 `HUD_OSCILLOSCOPE`（`training loss` 悬崖 / 绯红 PDF 概率峰线崩裂）与 `PRISM_FLYTHROUGH` 隧道拱门高速度拉伸反馈！
