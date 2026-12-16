# `mv` 模块接口契约（`mv-engine` ⇄ `scene-typo`）

> 版本：`1.1.0`｜目标母版：`3840 × 2160 @ 30fps`（HDR10 `10-bit hevc_nvenc` `BT.2020/PQ` + SDR `h264_nvenc` `BT.709` 双母版，后续封装 DV P8.1 / P8.4 HLG）  
> 铁律：**100% 纯代码原创渲染**；严禁 `Date.now()`、`performance.now()`、`Math.random()`、外部图片/视频/生成素材。所有随机性必须使用 `ctx.createSeededRandom(seed)` 或确定性 GLSL hash。

---

## 1. 模块导出契约（`mv-engine` 自动 import）

| 文件 | 必须导出的函数 | 返回结构 |
| :--- | :--- | :--- |
| `mv/src/scenes/registry.js` | `export function createActs()` | `ActModule[]`（按时间顺序排列的 5 幕数组，经 `wrapActWithWorlds()` 挂载 35 座程序化 3D 世界，覆盖 `S01–S58` 共 59 镜） |
| `mv/src/typography/lyric_layer.js` | `export function createLyricLayer(opts)` | `{ drawPlaneB(ctx2d, state), drawPlaneF(ctx2d, state), drawPlaneFBehind?(ctx2d, state), dispose?() }` |
| `mv/src/typography/hud_telemetry.js` | `export function createHudLayer(opts)` | `{ draw(ctx2d, state), dispose?() }` |
| `mv/src/data/mock_timeline.js` | `export function getMockData()` | `{ duration, bpm, beats, sections, lyrics, formulas?, getAudioFrame(t) }` |

> 若任一可选方法（如 `drawPlaneFBehind`、`dispose`）未提供，引擎安全跳过。

---

## 2. `ActModule` 生命周期与字段

```js
{
  id: 'act1_singularity',          // 唯一标识（与 palette / 场景匹配）
  name: 'ACT I · SINGULARITY',     // 展示名
  startRatio: 0.00,                // 归一化起点 [0, 1)
  endRatio: 0.20,                  // 归一化终点 (startRatio, 1]
  paletteId: 'abyssal',            // 'abyssal' | 'crystalline' | 'critical' | 'supernova' | 'dawn'
  transitionOut: 'aperture_ring',  // 可选: 'aperture_ring' | 'prism_dive' | 'balmer_slit' | 'fusion_pinch' | 'luminance_veil'
  transitionDuration: 0.65,        // 可选: 秒
  init(scene, ctx) {},             // 引擎创建独立 THREE.Group 传入 `scene`；仅调用一次
  update(state) {},                // 每帧确定性更新（切换入幕时可见，转场期间前后两幕均可被调用）
  dispose() {}                     // 可选: 清理额外 GPU 资源
}
```

- 引擎会把每一幕挂载到独立的 `actGroup = new THREE.Group()` 下传入 `init(actGroup, ctx)`，并自动控制显隐；不要改动其他幕或全局 `rootScene`。
- 引擎自带**全局英雄资产**（氢星棱镜单体 + 百万级 Curl-Noise 粒子场 + 体积星云/黑体星空 + 10 阶 HDR 后处理），每一幕通过 `state.hero` / `state.particles` / `state.nebula` / `state.post` / `state.cameraRig` 指令控制它们，**同时**在自己的 `actGroup` 中构建每幕独一无二的建筑级 3D 几何装置（晶格拱门、非欧几何环阵、吸积盘引力线、破壁棱镜碎片阵、黎明水镜地平线等）。

---

## 3. `init(scene, ctx)` 上下文 `ctx`

```js
ctx = {
  THREE,                           // 统一 Three.js 命名空间
  renderer,                        // THREE.WebGLRenderer (WebGL2, LinearSRGB)
  rootScene,                       // 主 3D 场景（仅供读取，勿擅自增删全局节点）
  camera,                          // THREE.PerspectiveCamera
  width, height,                   // 当前渲染尺寸（如 3840, 2160）
  balmer: {                        // 真实巴耳末可见光谱线 sRGB Hex 与波长
    H_ALPHA: { nm: 656.28, hex: '#E02A4B' },
    H_BETA:  { nm: 486.13, hex: '#2CD4E8' },
    H_GAMMA: { nm: 434.05, hex: '#4B63F0' },
    H_DELTA: { nm: 410.17, hex: '#8A7BFF' },
  },
  palettes,                        // 四套+黎明反转色板定义对象（见 §6）
  createSeededRandom(seed),        // mulberry32 确定性 PRNG，返回 () => [0, 1)
  hash11(n), hash21(x, y),         // 确定性哈希
  easing: {
    clamp, lerp, smoothstep, smootherstep,
    ignitionSnap(x),               // cubic-bezier(0.16, 1.0, 0.3, 1.0)
    massInertia(x),                // cubic-bezier(0.22, 1.0, 0.36, 1.0)
    collapsePinch(x),              // cubic-bezier(0.70, 0.0, 0.84, 0.0)
    harmonicSpring(t, zeta=0.78, freq=10.0), // 阻尼脉冲 [0 -> overshoot -> 0]
  },
  registerDisposable(resource),    // 自动追踪 dispose
  getBackTexture(),                // 返回 RT_Back 纹理（含星云+星空+Plane B 巨构后景字），供自定义折射材质采样
  heroShaderChunks: {              // 常用 GLSL 代码片段字符串（可供自定义 RawShaderMaterial 复用）
    commonNoise,
    balmerSpectrum,
  },
  // 全局共享资产直控句柄（也同步挂载在每帧 state 上，推荐每帧用 state.controls 修改）
  heroPrism,                       // HydrogenPrism 控制器
  particleField,                   // ParticleField 控制器
  nebula,                          // NebulaVolumetric 控制器
  paletteManager,                  // PaletteManager
  cameraRig,                       // CameraRig
}
```

---

## 4. 每帧传入 `state` 对象（确定性只读快照 + 控制通道）

传给 `act.update(state)`、`lyricLayer.drawPlaneB(ctx2d, state)`、`lyricLayer.drawPlaneFBehind(ctx2d, state)`、`lyricLayer.drawPlaneF(ctx2d, state)`、`hudLayer.draw(ctx2d, state)` 的统一 `state`：

```js
state = {
  // —— 时间与节拍 ——
  t: 42.5,                         // 当前绝对秒数（严格 = frameIndex / fps 或指定 t）
  frameIndex: 1275,                // 当前帧序号
  fps: 30,                         // 目标帧率
  duration: 156.68,                // 总时长（秒；mock_timeline 默认 186.0，实曲母版为 156.68）
  tNorm: 0.2713,                   // 全局归一化进度 [0, 1]
  simTime: 42.5,                   // 经过 Speed Ramp 积分后的物理模拟时间（等于 shot.energyPhase）
  energyPhase: 42.5,               // 单调预积分变速相位（来自 shot_list_v2.json phaseCurve）
  energySpeed: 1.0,                // 当前帧速度倍率（speedMult 别名）
  speedMult: 1.0,                  // 当前帧速度倍率
  hdrMode: 'hdr10',                // 'hdr10' (BT.2020 ST 2084 PQ) | 'sdr' (BT.709 ACES)

  // —— 幕信息 ——
  actId: 'act2_lattice',
  actIndex: 1,                     // 0..4
  actLocalTime: 5.3,               // 幕内已过秒数
  actLocalNorm: 0.129,             // 幕内归一化进度 [0, 1]
  actProgress: 0.129,              // actLocalNorm 别名
  actStartSec: 37.2,
  actEndSec: 78.12,

  // —— 节拍网格 ——
  bpm: 129.2,                      // mock_timeline 默认 128，实曲母版为 129.2
  beatDuration: 0.4644,
  beatIndex: 90,
  beatPhase: 0.667,                // 当前拍内相位 [0, 1)
  barIndex: 22,
  barPhase: 0.667,                 // 当前 4/4 小节内相位 [0, 1)
  isDownbeat: false,
  beatPulse: 0.18,                 // 阻尼拍点脉冲 [0, 1]
  kickStrike: 0.0,                 // V2 临界阻尼底鼓冲击脉冲（kickPulse 别名）
  snareStrike: 0.0,                // V2 临界阻尼军鼓冲击脉冲（snarePulse 别名）
  keywordStrike: 0.0,              // 关键词重拍冲击脉冲
  keywordHits: [],                 // shot_list_v2.json 关键词击拍表
  outroVocalChops: { main: [], sub: [] }, // Act V show-oh-oh 人声切片节拍点

  // —— 音频特征（已 Attack/Release 平滑且 clamp 至 [0, 1]） ——
  audio: {
    kick: 0.0..1.0,
    snare: 0.0..1.0,
    hihat: 0.0..1.0,
    vocalRms: 0.0..1.0,
    bass: 0.0..1.0,
    mid: 0.0..1.0,
    high: 0.0..1.0,
    spectralCentroid: 0.0..1.0,
    tension: 0.0..1.0,
    energy: 0.0..1.0,
    beatPulse: 0.0..1.0,
  },

  // —— 色板状态（支持幕间平滑插值） ——
  paletteId: 'crystalline',
  palette: {
    id, name,
    bg, shadow, primary, secondary, accent,
    highlight, counterCold,
    text, mutedText,
    isLight: false,                // Act V 亮底反转时逐渐为 true
    dawnFactor: 0.0,               // 0 = 暗底，1 = 完整雪花石膏暖白画廊
    colorTempK: 8000,
    exposure: 1.08,
    lift: [-0.004, 0, 0.01],
    gamma: [0, 0, 0],
    gain: [0, 0, 0],
  },

  // —— 画布尺寸与 4K 基准缩放 ——
  width: 3840,
  height: 2160,
  refWidth: 3840,
  refHeight: 2160,
  scale: 1.0,                      // height / 2160；排版按 3840×2160 坐标乘 scale 或 ctx2d.scale(scale, scale)

  // —— 动态宽银幕遮幅（单位：ref 3840×2160 像素，方便排版直接避让） ——
  letterbox: {
    aspect: 2.10,                  // 2.55 -> 2.39 -> 2.10 -> 1.777 (16:9 满屏)
    barHeightRef: 165.5,           // 上下各遮幅高度（@3840×2160）
    barHeightPx: 165.5,            // 当前像素高度
    openAmount: 0.46,              // 0 = 2.39:1 宽银幕，1 = 16:9 满屏
    actionSafe: { left: 192, right: 3648, top: 108, bottom: 2052 },
    titleSafe:  { left: 307, right: 3533, top: 173, bottom: 1987 },
    visibleTop: 165.5,             // 当前非遮幅可视区上边界（@3840×2160）
    visibleBottom: 1994.5,         // 当前非遮幅可视区下边界（@3840×2160）
  },

  // —— 歌词与叙事进度 ——
  lyrics: {
    current: null,                 // 当前激活歌词对象（见 §5）
    prev: null,
    next: null,
    active: [],                    // 当前时段可能叠现的歌词列表（含渐出/渐入交接）
    lineProgress: 0.0,             // 当前句内进度 [0, 1]
    lineTime: 0.0,                 // 当前句已过秒数
    pDoomValue: 0.42,              // 0..1，Act III 飙升至 ~0.99，Act IV 归零并反转
    bloomMorph: 0.0,               // 0 = P(doom)，1 = P(bloom)（Act IV Drop 相变）
  },

  // —— 分镜与转场信息 ——
  shot: {},                        // 当前 ShotDirector 解析的分镜对象
  archetype: 'ORBIT_STRIKE',       // 当前镜头机位原型
  typoMode: 'left_kinetic',        // 当前排版模式
  impactMode: null,
  impactAmt: 0.0,
  impact: null,
  worldId: '',                     // 由 registry/act 通过 controls.setWorld 写入
  transition: {
    active: false,
    type: 'none',
    progress: 0.0,
    fromActId: null,
    toActId: null,
  },

  // —— 时间轴原始数据引用 ——
  data: { duration, bpm, beats, sections, lyrics, formulas? },

  // —— 控制回调（仅在主活跃幕调用时生效；引擎每帧先 reset 默认，再由 act.update 覆盖） ——
  controls: {
    setCamera(opts),               // { pos:[x,y,z], target:[x,y,z], fov, roll, shake, beatPunch, orbitAngle, orbitRadius, orbitHeight, dutchAngle, useActCamera }
    setHero(opts),                 // { visible, pos:[x,y,z], rot:[x,y,z], scale, orbital1s, orbital2p, orbital3d, shellFold, shellOpacity, refractionStrength, dispersion, energy, ringSpeed, ringTilt, ringScale, ringVisible, accretionMode, dropletMode, fragmentBurst, coreColor, ringColor, causticsIntensity, raymarchSteps }
    setParticles(opts),            // { visible, mode, countRatio, spread, swirl, attractorStrength, orbitalMix, shockwave, speed, size, opacity, colorMode, paletteMix, burstOrigin:[x,y,z], dawnLift }
    setNebula(opts),               // { intensity, density, warp, hueShift, coreGlow, starIntensity, starWarp, godRays, godRayAngle, dawnFactor, horizonY, dustAmount, tunnelAmount, rimBacklight }
    setPost(opts),                 // { exposure, bloomStrength, bloomThreshold, anamorphicStrength, anamorphicColor, chromaticAberration, radialBlur, speedLines, vignette, grainStrength, filmTint, whiteFlash, vacuumDim, speedRamp, depthMaskOpacity, planeFBlend, planeBBlur }
    setWorld(opts),                // { worldId, showPlaneB, hideDefaultPrism, defaultPrismScale }
    setLetterbox(aspect, opts?),   // 手动指定目标画幅比（例如 2.39, 2.10, 2.55, 2.76, 16/9）与可选 frameStrokeAlpha
    setPaletteOverride(opts?),     // { dawnFactor, isLight, primary, secondary, accent, bg, exposure }
    setNarrative(opts?),           // { pDoomValue, bloomMorph }
  }
}
```

### `setParticles({ mode })` 支持的力场模式
- `'singularity'`：孤独球形星尘微云 + 缓慢径向呼吸（Act I）
- `'orbital'`：`2p_z` / `3d_{z^2}` 量子概率云 + 晶格吸引轨道（Act II）
- `'accretion'`：黑洞吸积盘漩涡 + 高速引力切向拖尾（Act III）
- `'supernova'`：三条巴耳末光谱螺旋磁场星河 + 爆裂冲击波（Act IV，最高 1.2M–1.6M GPU 粒子）
- `'dawn'`：稀疏温润朝露金色/冰青微烬缓慢升空（Act V）

---

## 5. `mock_timeline.js` 与 `setDataSource(json)` 数据格式

```js
{
  duration: 186.0,                 // 秒
  bpm: 128,
  beats: [0.0, 0.46875, ...],      // 拍点时间戳（秒）
  downbeats: [0.0, 1.875, ...],    // 可选：小节强拍（秒）
  sections: [
    { id: 'act1', name: 'Intro / Verse 1', start: 0, end: 37.2, paletteId: 'abyssal' },
    ...
  ],
  lyrics: [
    {
      id: 1,
      start: 4.0, end: 8.0,        // 秒（若导入 lyrics_draft.json 缺 start/end，引擎自动按权重估算分配）
      section: 'Verse 1',
      act: 1,                      // 1..5
      en: '...',                   // 主英文字幕
      zh: '...',                   // 诗意中文副字幕
      planeBWord: 'HYDROGEN',      // 可选：Plane B 后景折射巨字
      role: 'primary',             // 'primary' | 'mega' | 'echo' | 'manifesto'
      anchor: 'left-lower',        // 'left-lower' | 'right-upper' | 'center' | 'phi-tl' | 'phi-br' | 'bottom-left'
      emphasis_words: ['Hydrogen'],
      visual_cue: '...',
      vocal_intensity: 0.7,
    },
    ...
  ],
  formulas: [                      // 可选：白名单真实物理公式
    { start: 0, end: 37.2, corner: 'top-right', expression: 'Z = 1  ·  1s¹  ·  1.00784 u' }
  ],
  getAudioFrame(t) {               // 确定性音频特征采样 -> { kick, snare, hihat, vocalRms, bass, mid, high, spectralCentroid, tension, energy }
    ...
  }
}
```

> **向后兼容与分镜注入**：`window.__MV__.setDataSource(json)` 亦接受 `scripts/audio/analyze_track.py` 产出的 `audio_features.json` / `audio_features_final.json`（含 `kick[]`, `snare[]`, `hihat[]`, `vocalRms[]`, `spectralCentroid[]`, `tension[]`, `sampleRateHz` 等字段），引擎自动线性/三次插值并保持 100% 确定性；`window.__MV__.setShotList(json)` 注入 `data/shot_list_v2.json`（含 59 镜 `shots[]` 及预积分 `phaseCurve[]` / `speedCurve[]`）。

---

## 6. Plane B / Plane M / Plane F / HUD 四层合成顺序（10 阶管线）

1. **Plane B（后景离屏 Canvas2D → `RT_Back`）**：`lyricLayer.drawPlaneB(ctxB, state)` 绘制巨幅空心描边字 / 低透明实心巨构词（如 `HYDROGEN`、`XHIGH`、`DOOM → BLOOM`）。引擎先将体积星云 + 黑体星空绘制到 `RT_Back (RGBA16F)`，再将 `Plane B` 叠合进 `RT_Back`（Act V 亮底时自动改为温润画廊底色+柔和巨构水印）。
2. **Plane M（3D 空间 + 氢星棱镜折射 → `RT_Scene HDR RGBA16F`）**：渲染各幕独有 3D 场景、百万级粒子场、体积神光、以及**真实采样 `RT_Back` 并执行 5 波长物理色散折射**的氢星棱镜单体；同步输出 `RT_HeroMask`（主体剪影 Alpha / 深度权重）。
3. **Pass 3–6（HDR 光学后处理）**：快门径向动态模糊 → Panavision Anamorphic 水平拉丝光学眩光（仅高能 HDR > 3.2）→ 6 级 Dual-Kawase 能量守恒 Bloom（软膝阈值 ≥ 1.15，克制不糊屏）。
4. **Plane F Behind（可选）**：若 `lyricLayer.drawPlaneFBehind` 存在，先受 `(1 - RT_HeroMask)` 遮挡（实现文字从陀螺环/晶体**后方穿出**）。
5. **Plane F（前景电影级双语字幕）**：`lyricLayer.drawPlaneF(ctxF, state)` 绘制锐利无框中英双语字幕，经微弱 Bloom 光融（~6%），避免“硬贴字幕感”。
6. **Pass 8–10（镜头、双母版色彩分支与胶片终段）**：动态宽银幕遮幅 Matte（Drop 瞬间弹性弹开至 `16:9`）→ 建筑级 `hudLayer.draw(ctxH, state)`（可绘制极细巴耳末刻度进遮幅黑边）→ 径向轻微色差 CA + 克制暗角 → 依 `hdrMode` 分支：`hdr10` 走 `BT.2020 + SMPTE ST 2084 PQ` 软肩部输出并支持 GPU 直出 `P010LE`，`sdr` 走 `ACES Filmic` + `BT.709` 分幕 Lift/Gamma/Gain 调色与 `NV12` 蓝噪声微抖动直出。

---

## 7. `window.__MV__` 确定性控制 API

| 属性 / 方法 | 说明 |
| :--- | :--- |
| `window.__MV__.ready` | `boolean`，字体 `document.fonts.ready` + 着色器预编译 + 首帧 warm-up 完成后为 `true` |
| `window.__MV__.setSize(w, h)` | 调整渲染与全部离屏 Canvas/FBO 尺寸（如 `3840, 2160` 或 `1920, 1080`） |
| `window.__MV__.renderFrame(t, frameIndex)` | 确定性渲染指定时间 `t`（秒）与帧号 `frameIndex` 的完整一帧 |
| `window.__MV__.getStats()` | 返回 `{ width, height, frameIndex, t, actId, actName, paletteId, drawCalls, triangles, particles, shaderErrors, consoleErrors, loadedFonts, renderMs, gpuInfo }` |
| `window.__MV__.setDataSource(json)` | 注入真实歌词/音频特征 JSON（支持完整 timeline 或单独替换 lyrics/audio_features） |
| `window.__MV__.setShotList(json)` | 注入 `data/shot_list_v2.json`（59 镜分镜表、鼓点脉冲与单调 `phaseCurve`） |
| `window.__MV__.setHdrMode(mode)` | 切换 `'hdr10'`（BT.2020 PQ）或 `'sdr'`（BT.709 ACES）输出分支 |
| `window.__MV__.setFastPackMode(mode)` | 开关 V4 GPU 直出打包模式（`P010LE` / `NV12`） |
| `window.__MV__.readHdr10Packed(buf)` / `readHdr10P010(buf)` / `readSdrNv12(buf)` | 由 GPU 直读打包后的 HDR10 / P010 / NV12 像素流供 `ffmpeg` 编码 |
| `window.__MV__.exportAudioTracking(totalFrames, fps)` | 无头纯数学导出全片 4,701 帧 3D 主体摄像机局部追踪坐标（`data/audio_tracking_3d.json`） |
| `window.__MV__.setDebugOverlay(bool)` | 开关极简工程调试角标（默认 `false`，正式出片必须 `false`） |
| `window.__MV__.getFramePNGDataUrl()` | 可选辅助：返回当前主画布 PNG data URL（用于脚本验证） |
| `window.__MV__.captureMeta()` | 返回当前帧自检元信息（遮幅比、曝光值、Bloom 强度、当前歌词等） |

---

## 8. 字体坐标系与字栈建议

引擎 `index.html` 通过 `@font-face` 直接加载本机豪华字体并在 `document.fonts.ready` 后置 `ready = true`，可直接安全使用的 CSS `font-family` 名：

- `'Clash Display'`（英文 Hero Display）
- `'Space Grotesk'`（英文几何无衬线）
- `'Inter'`（英文主歌词 / 正文）
- `'Cormorant Garamond'`（英文诗意斜体衬线，如 *bloom*、*silence*）
- `'JetBrains Mono'`（数学公式、时间码、巴耳末刻度，配合 `fontVariantNumeric: 'tabular-nums'`）
- `'Satoshi'`（英文现代几何辅助无衬线）
- `'HarmonyOS Sans SC'`（中文主力黑体，多字重）
- `'MiSans'`（中文现代几何黑体）
- `'Noto Sans SC'`（中文高稳定回退）
- `'Noto Serif SC'`（中文诗意衬线）

> **Canvas2D 绘图坐标系提示**：`ctx2d` 传入前引擎已 `clearRect` 并 `save()`；`state.width`/`state.height` 为真实像素，`state.scale = height / 2160`。推荐在 `drawPlaneB`/`drawPlaneF`/`hud.draw` 开头执行 `ctx2d.scale(state.scale, state.scale)`，随后全部按 **`3840 × 2160`** 精确网格与字阶排布，自动无损适配 4K / 1080p / 720p！
