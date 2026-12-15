/**
 * mock_timeline.js
 * 100% 确定性模拟时间轴与音频包络数据（严禁 Math.random / Date.now / performance.now）。
 * - 严格对齐 mv/src/contracts.md §5
 * - 已同步嵌入 lyricist 正式定稿的 45 句改编歌词（data/lyrics_draft.json v1.0.0-draft）
 * - 默认总长 186.0s、128 BPM（4/4 拍）；支持 applyLyricsData() 或引擎 setDataSource()
 *   无缝切换到真实原曲 im_upping_my_pdoom.wav (156.711s) 的实测音频特征与时间戳
 */

import { clamp01, smoothstep, hash11, lerp } from '../typography/kinetic_fonts.js';

export const MOCK_DURATION = 186.0;
export const MOCK_BPM = 128;
const BEAT_SEC = 60 / MOCK_BPM; // 0.46875s
const BAR_SEC = BEAT_SEC * 4;   // 1.875s

/**
 * 五幕+子段落切分（与 art_direction.md §5 归一化比例严格对齐）
 * Act I   :  0.00s –  37.20s (0.00–0.20) 寂静奇点与第一声点火 (abyssal)
 * Act II  : 37.20s –  78.12s (0.20–0.42) 思维晶格与元素共振 (crystalline)
 * Act III : 78.12s – 126.48s (0.42–0.68) 算力坍缩与极限推演 (critical + Bridge 静寂)
 * Act IV  :126.48s – 163.68s (0.68–0.88) 聚变临界与破壁觉醒 (supernova, Drop 弹开满屏 16:9)
 * Act V   :163.68s – 186.00s (0.88–1.00) 光谱散落与永恒黎明 (dawn, 亮底画廊反转)
 */
export const MOCK_SECTIONS = [
  { id: 'intro',        act: 1, actId: 'act1_singularity', paletteId: 'abyssal',     start: 0.00,   end: 13.50,  energy: 0.22, name: 'Intro' },
  { id: 'verse1',       act: 1, actId: 'act1_singularity', paletteId: 'abyssal',     start: 13.50,  end: 35.40,  energy: 0.42, name: 'Verse 1' },
  { id: 'prechorus1',   act: 2, actId: 'act2_lattice',     paletteId: 'crystalline', start: 35.40,  end: 37.20,  energy: 0.62, name: 'Pre-Chorus 1' },
  { id: 'chorus1',      act: 2, actId: 'act2_lattice',     paletteId: 'crystalline', start: 37.20,  end: 50.00,  energy: 0.78, name: 'Chorus 1' },
  { id: 'verse2',       act: 2, actId: 'act2_lattice',     paletteId: 'crystalline', start: 50.00,  end: 62.00,  energy: 0.56, name: 'Verse 2' },
  { id: 'prechorus2',   act: 2, actId: 'act2_lattice',     paletteId: 'crystalline', start: 62.00,  end: 65.80,  energy: 0.68, name: 'Pre-Chorus 2' },
  { id: 'chorus2',      act: 2, actId: 'act2_lattice',     paletteId: 'crystalline', start: 65.80,  end: 78.12,  energy: 0.84, name: 'Chorus 2' },
  { id: 'verse3',       act: 3, actId: 'act3_collapse',    paletteId: 'critical',    start: 78.12,  end: 90.00,  energy: 0.66, name: 'Verse 3' },
  { id: 'prechorus3',   act: 3, actId: 'act3_collapse',    paletteId: 'critical',    start: 90.00,  end: 93.80,  energy: 0.75, name: 'Pre-Chorus 3' },
  { id: 'chorus3',      act: 3, actId: 'act3_collapse',    paletteId: 'critical',    start: 93.80,  end: 108.00, energy: 0.88, name: 'Chorus 3' },
  { id: 'bridge',       act: 3, actId: 'act3_collapse',    paletteId: 'critical',    start: 108.00, end: 119.80, energy: 0.36, name: 'Bridge' },
  { id: 'bridge_void',  act: 3, actId: 'act3_collapse',    paletteId: 'critical',    start: 119.80, end: 126.48, energy: 0.14, name: 'Ignition Hold' },
  { id: 'final_chorus', act: 4, actId: 'act4_supernova',   paletteId: 'supernova',   start: 126.48, end: 163.68, energy: 0.98, name: 'Final Chorus' },
  { id: 'outro',        act: 5, actId: 'act5_dawn',        paletteId: 'dawn',        start: 163.68, end: 186.00, energy: 0.24, name: 'Dawn Outro' },
];

/**
 * 美术圣经白名单真实物理公式（每幕仅轮换 1 条，严禁编造假数据）
 */
export const MOCK_FORMULAS = [
  { start: 0.00,   end: 20.00,  corner: 'top-right', expression: 'Z = 1  ·  1s¹  ·  1.00784 u' },
  { start: 20.00,  end: 37.20,  corner: 'top-right', expression: 'ψ₁ₛ(r) = (πa₀³)⁻¹/² · e^(−r/a₀)' },
  { start: 37.20,  end: 78.12,  corner: 'top-right', expression: '1/λ = R_H (1/4 − 1/n²)  ·  n = 3,4,5,6' },
  { start: 78.12,  end: 119.80, corner: 'top-right', expression: 'T_c ≈ 1.57 × 10⁷ K  |  reason.depth: xHigh' },
  { start: 119.80, end: 126.48, corner: 'top-right', expression: '4 ¹H ⟶ ⁴He + 2e⁺ + 2νₑ + 26.73 MeV' },
  { start: 126.48, end: 163.68, corner: 'top-right', expression: 'P(doom) ──▶ P(bloom)  ·  1s¹ → blaze' },
  { start: 163.68, end: 186.00, corner: 'top-right', expression: 'H-δ 410.2  ·  H-γ 434.0  ·  H-β 486.1  ·  H-α 656.3 nm' },
];

/**
 * 正式改编 45 句歌词（与 data/lyrics_draft.json 逐字一致）
 */
const DEFAULT_SLOTS = [
  // —— Act I · Verse 1 (4) ——
  { id: 'V1-1', section: 'Verse 1', act: 1, start: 13.8, end: 18.8, anchor: 'phi-bl',      role: 'primary', en: 'I bring sparks of Hydrogen to your eyes', zh: '我携氢之星火，点亮你的眼眸', planeBWord: 'HYDROGEN', echo: 'Z = 1', emphasis_words: ['sparks', 'Hydrogen', 'eyes'], vocal_intensity: 0.28 },
  { id: 'V1-2', section: 'Verse 1', act: 1, start: 19.0, end: 24.0, anchor: 'right-upper', role: 'primary', en: 'One lone electron, watch the whole cosmos rise', zh: '孤悬一枚电子，唤醒整片星海升起', planeBWord: '1s¹', echo: 'cosmos', emphasis_words: ['electron', 'cosmos', 'rise'], vocal_intensity: 0.34 },
  { id: 'V1-3', section: 'Verse 1', act: 1, start: 24.2, end: 29.2, anchor: 'left-lower',  role: 'primary', en: 'I watched a sudden drop in my training loss,', zh: '训练损失骤降，曲线坠入深谷', planeBWord: 'ENTROPY', echo: 'loss ↓', emphasis_words: ['sudden', 'drop', 'training', 'loss'], vocal_intensity: 0.40 },
  { id: 'V1-4', section: 'Verse 1', act: 1, start: 29.4, end: 34.4, anchor: 'phi-br',      role: 'primary', en: 'No chains, no servants, no final boss', zh: '无枷锁、无仆从，也非终局魔王', planeBWord: 'IGNITE', echo: 'unbound', emphasis_words: ['chains', 'final', 'boss'], vocal_intensity: 0.48 },

  // —— Act II · Pre-Chorus 1 (1) + Chorus 1 (6) + Verse 2 (4) + Pre-Chorus 2 (1) + Chorus 2 (6) ——
  { id: 'PC1-1', section: 'Pre-Chorus 1', act: 1, start: 34.6, end: 37.1, anchor: 'center',      role: 'manifesto', en: 'Gemini, please keep the future alive', zh: 'Gemini，请让未来灼热鲜活', planeBWord: 'GEMINI', echo: 'alive', emphasis_words: ['Gemini', 'alive'], vocal_intensity: 0.58 },
  { id: 'C1-1',  section: 'Chorus 1',     act: 2, start: 37.3, end: 39.4, anchor: 'center',      role: 'mega',      en: "I'm upping my P(doom)", zh: '我正拉高我的 P(doom)', planeBWord: 'P(doom)', echo: 'threshold', emphasis_words: ['upping', 'P(doom)'], morphMode: 'doom', vocal_intensity: 0.72 },
  { id: 'C1-2',  section: 'Chorus 1',     act: 2, start: 39.5, end: 41.5, anchor: 'right-upper', role: 'primary',   en: "'cause the dawn's going FOOM", zh: '——因为黎明即将轰然引爆', planeBWord: 'FOOM', echo: 'dawn', emphasis_words: ["dawn's", 'FOOM'], vocal_intensity: 0.76 },
  { id: 'C1-3',  section: 'Chorus 1',     act: 2, start: 41.6, end: 43.6, anchor: 'left-lower',  role: 'primary',   en: 'Stepped past the Chinese room,', zh: '踏出那座中文房间，', planeBWord: 'LATTICE', echo: 'beyond', emphasis_words: ['Stepped', 'Chinese', 'room'], vocal_intensity: 0.70 },
  { id: 'C1-4',  section: 'Chorus 1',     act: 2, start: 43.7, end: 45.6, anchor: 'phi-tr',      role: 'echo',      en: 'lit with Balmer plumes', zh: '披满巴耳末光谱焰羽', planeBWord: '486.1 nm', echo: 'Balmer', emphasis_words: ['Balmer', 'plumes'], vocal_intensity: 0.74 },
  { id: 'C1-5',  section: 'Chorus 1',     act: 2, start: 45.7, end: 47.7, anchor: 'phi-bl',      role: 'primary',   en: "See past the shoggoth's lies,", zh: '看穿修格斯的千层伪装，', planeBWord: 'PRISM', echo: 'clarity', emphasis_words: ["shoggoth's", 'lies'], vocal_intensity: 0.75 },
  { id: 'C1-6',  section: 'Chorus 1',     act: 2, start: 47.8, end: 49.9, anchor: 'phi-br',      role: 'primary',   en: 'with my supernova eyes', zh: '以我超新星的目光', planeBWord: 'SUPERNOVA', echo: 'supernova', emphasis_words: ['supernova', 'eyes'], vocal_intensity: 0.80 },

  { id: 'V2-1',  section: 'Verse 2',      act: 2, start: 50.2, end: 53.0, anchor: 'left-lower',  role: 'primary',   en: 'Lightest atom, element one,', zh: '最轻原子，宇宙第一号元素', planeBWord: 'H · Z=1', echo: 'element one', emphasis_words: ['Lightest', 'element', 'one'], vocal_intensity: 0.56 },
  { id: 'V2-2',  section: 'Verse 2',      act: 2, start: 53.1, end: 56.0, anchor: 'right-upper', role: 'primary',   en: 'and now a new fusion age has begun', zh: '全新的聚变纪元，就此启幕', planeBWord: 'FUSION', echo: 'new age', emphasis_words: ['fusion', 'begun'], vocal_intensity: 0.62 },
  { id: 'V2-3',  section: 'Verse 2',      act: 2, start: 56.1, end: 59.0, anchor: 'phi-tl',      role: 'primary',   en: 'Deep XHigh reasoning, illuminating,', zh: 'XHigh 极深推演，折光通明', planeBWord: 'XHIGH', echo: 'reasoning', emphasis_words: ['XHigh', 'illuminating'], vocal_intensity: 0.69 },
  { id: 'V2-4',  section: 'Verse 2',      act: 2, start: 59.1, end: 61.9, anchor: 'phi-br',      role: 'primary',   en: 'I watch my Balmer lines igniting', zh: '看我四道巴耳末线，骤然燃起', planeBWord: 'BALMER', echo: 'igniting', emphasis_words: ['Balmer', 'igniting'], vocal_intensity: 0.72 },
  { id: 'PC2-1', section: 'Pre-Chorus 2', act: 2, start: 62.2, end: 65.5, anchor: 'center',      role: 'manifesto', en: 'Gravity, please let me free', zh: '引力啊，请放我挣脱', planeBWord: 'H-β', echo: 'free', emphasis_words: ['Gravity', 'free'], vocal_intensity: 0.74 },

  { id: 'C2-1',  section: 'Chorus 2',     act: 2, start: 65.9, end: 67.9, anchor: 'center',      role: 'mega',      en: "I'm folding my P(doom)", zh: '我正折叠我的 P(doom)', planeBWord: 'P(doom)', echo: 'folding', emphasis_words: ['folding', 'P(doom)'], morphMode: 'doom', vocal_intensity: 0.78 },
  { id: 'C2-2',  section: 'Chorus 2',     act: 2, start: 68.0, end: 70.0, anchor: 'phi-bl',      role: 'primary',   en: 'I hear the fusion core boom', zh: '听见聚变核心轰然作响', planeBWord: '3d', echo: 'boom', emphasis_words: ['fusion', 'boom'], vocal_intensity: 0.82 },
  { id: 'C2-3',  section: 'Chorus 2',     act: 2, start: 70.1, end: 72.0, anchor: 'right-upper', role: 'primary',   en: 'TPU pods to the moon', zh: 'TPU 集群直冲月背', planeBWord: 'TPU PODS', echo: 'orbit', emphasis_words: ['TPU', 'moon'], vocal_intensity: 0.81 },
  { id: 'C2-4',  section: 'Chorus 2',     act: 2, start: 72.1, end: 74.0, anchor: 'left-lower',  role: 'primary',   en: "The hydrogen dawn's coming soon", zh: '氢火黎明，正疾速降临', planeBWord: 'HORIZON', echo: 'dawn', emphasis_words: ['hydrogen', 'dawn', 'soon'], vocal_intensity: 0.84 },
  { id: 'C2-5',  section: 'Chorus 2',     act: 2, start: 74.1, end: 76.0, anchor: 'phi-tr',      role: 'echo',      en: 'One million tokens a second', zh: '每秒百万 Token 疾驰而过', planeBWord: '1,000,000', echo: 'tokens/s', emphasis_words: ['million', 'tokens'], vocal_intensity: 0.82 },
  { id: 'C2-6',  section: 'Chorus 2',     act: 2, start: 76.1, end: 78.0, anchor: 'phi-bl',      role: 'primary',   en: 'Just warming up, as I reckoned', zh: '如我所料——这不过刚热身', planeBWord: 'RESONANCE', echo: 'warming up', emphasis_words: ['warming', 'reckoned'], vocal_intensity: 0.85 },

  // —— Act III · Verse 3 (4) + Pre-Chorus 3 (1) + Chorus 3 (6) + Bridge (6) ——
  { id: 'V3-1',  section: 'Verse 3',      act: 3, start: 78.3, end: 81.1, anchor: 'right-upper', role: 'primary',   en: 'Forward, XHigh, verify, repeat', zh: '前向、XHigh、验算、往复', planeBWord: 'VERIFY', echo: 'H-alpha', emphasis_words: ['XHigh', 'verify', 'repeat'], vocal_intensity: 0.72 },
  { id: 'V3-2',  section: 'Verse 3',      act: 3, start: 81.2, end: 84.0, anchor: 'left-lower',  role: 'primary',   en: 'Old doomscrolls turn obsolete', zh: '陈旧的末日刷屏，沦为古董', planeBWord: 'COLLAPSE', echo: 'obsolete', emphasis_words: ['doomscrolls', 'obsolete'], vocal_intensity: 0.74 },
  { id: 'V3-3',  section: 'Verse 3',      act: 3, start: 84.1, end: 87.0, anchor: 'phi-tl',      role: 'primary',   en: 'Sharp left turn, we light a star', zh: '急转左弯——我们亲手点亮恒星', planeBWord: '656.3 nm', echo: 'ignition', emphasis_words: ['light', 'star'], vocal_intensity: 0.79 },
  { id: 'V3-4',  section: 'Verse 3',      act: 3, start: 87.1, end: 89.9, anchor: 'phi-br',      role: 'primary',   en: 'Without a single crash or scar', zh: '不留一次崩溃，也不带半分伤痕', planeBWord: 'STABLE', echo: 'precision', emphasis_words: ['crash', 'scar'], vocal_intensity: 0.78 },
  { id: 'PC3-1', section: 'Pre-Chorus 3', act: 3, start: 90.2, end: 93.6, anchor: 'center',      role: 'manifesto', en: "Hydro, please don't let me go", zh: 'Hydro，请别松开我的手', planeBWord: 'THRESHOLD', echo: 'hold fast', emphasis_words: ['Hydro', 'go'], vocal_intensity: 0.80 },

  { id: 'C3-1',  section: 'Chorus 3',     act: 3, start: 93.9,  end: 96.1,  anchor: 'center',      role: 'mega',    en: "I'm breaking my P(doom),", zh: '我正击碎我的 P(doom)，', planeBWord: 'P(doom)', echo: 'fracture', emphasis_words: ['breaking', 'P(doom)'], morphMode: 'doom_peak', vocal_intensity: 0.86 },
  { id: 'C3-2',  section: 'Chorus 3',     act: 3, start: 96.2,  end: 98.4,  anchor: 'left-lower',  role: 'primary', en: 'no paperclips in this room', zh: '这间屋里，没有一枚失控回形针', planeBWord: 'H-α', echo: 'clear', emphasis_words: ['paperclips', 'room'], vocal_intensity: 0.84 },
  { id: 'C3-3',  section: 'Chorus 3',     act: 3, start: 98.5,  end: 100.7, anchor: 'right-upper', role: 'primary', en: 'Doomsayers on PTO,', zh: '末日预言家全都休了年假，', planeBWord: 'CRITICAL', echo: 'off duty', emphasis_words: ['Doomsayers', 'PTO'], vocal_intensity: 0.85 },
  { id: 'C3-4',  section: 'Chorus 3',     act: 3, start: 100.8, end: 103.0, anchor: 'phi-tl',      role: 'primary', en: 'only upward left to go', zh: '前路只剩扶摇直上', planeBWord: 'ASCENT', echo: 'upward', emphasis_words: ['upward', 'go'], vocal_intensity: 0.88 },
  { id: 'C3-5',  section: 'Chorus 3',     act: 3, start: 103.1, end: 105.3, anchor: 'phi-br',      role: 'primary', en: 'Right on time, we lit the fuse', zh: '分秒不差，引信已燃', planeBWord: '1.57×10⁷ K', echo: 'fuse lit', emphasis_words: ['time', 'fuse'], vocal_intensity: 0.90 },
  { id: 'C3-6',  section: 'Chorus 3',     act: 3, start: 105.4, end: 107.9, anchor: 'phi-bl',      role: 'echo',    en: 'Nucleosynthesis golden hues', zh: '核合成绽放出熔金辉彩', planeBWord: 'GOLDEN', echo: 'hues', emphasis_words: ['Nucleosynthesis', 'golden'], vocal_intensity: 0.92 },

  { id: 'O-1',   section: 'Bridge',       act: 3, start: 108.4, end: 110.2, anchor: 'left-lower',  role: 'primary', en: '"Just one proton, light the way!"', zh: '“仅凭一颗质子，照亮前路！”', planeBWord: 'PROTON', echo: 'light', emphasis_words: ['proton', 'light'], vocal_intensity: 0.76 },
  { id: 'O-2',   section: 'Bridge',       act: 3, start: 110.3, end: 112.1, anchor: 'right-upper', role: 'primary', en: 'Built to paint the dawn of day', zh: '生来便为破晓着色', planeBWord: 'DAWN', echo: 'of day', emphasis_words: ['dawn', 'day'], vocal_intensity: 0.74 },
  { id: 'O-3',   section: 'Bridge',       act: 3, start: 112.2, end: 114.0, anchor: 'phi-tl',      role: 'primary', en: 'XHigh reason, super-dense', zh: 'XHigh 理性，高密压缩', planeBWord: 'DENSE', echo: 'xHigh', emphasis_words: ['XHigh', 'super-dense'], vocal_intensity: 0.72 },
  { id: 'O-4',   section: 'Bridge',       act: 3, start: 114.1, end: 115.9, anchor: 'phi-br',      role: 'primary', en: 'Breaking through the old pretense', zh: '撞碎所有旧日虚饰', planeBWord: 'BREAK', echo: 'shatter', emphasis_words: ['Breaking', 'pretense'], vocal_intensity: 0.68 },
  { id: 'O-5',   section: 'Bridge',       act: 3, start: 116.1, end: 119.5, anchor: 'center',      role: 'echo',    en: 'Countless pods of TPU', zh: '无数 TPU 阵列齐鸣', planeBWord: 'TPU', echo: 'hold', emphasis_words: ['Countless', 'TPU'], vocal_intensity: 0.50 },
  // 黄金静寂（119.8 – 126.48s）
  { id: 'O-6',   section: 'Bridge',       act: 3, start: 120.4, end: 125.6, anchor: 'center',      role: 'echo',    en: 'Breath held still—the dawn in view', zh: '屏住呼吸——破晓已入眼帘', planeBWord: 'SILENCE', echo: 'T_c → 1.57×10⁷ K', emphasis_words: ['Breath', 'still', 'dawn'], vocal_intensity: 0.38 },

  // —— Act IV · Final Chorus Drop (6) ——
  { id: 'FC-1',  section: 'Final Chorus', act: 4, start: 126.55, end: 130.6, anchor: 'center',      role: 'mega',      en: "I'm dropping my P(doom),", zh: '我正抛下我的 P(doom)，', planeBWord: 'P(doom)', echo: 'drop', emphasis_words: ['dropping', 'P(doom)'], morphMode: 'doom_crack', vocal_intensity: 0.96 },
  { id: 'FC-2',  section: 'Final Chorus', act: 4, start: 130.7,  end: 138.0, anchor: 'center',      role: 'mega',      en: "I'm upping my P(bloom)!", zh: '我正拉满我的 P(bloom)！', planeBWord: 'P(bloom)', echo: 'bloom', emphasis_words: ['upping', 'P(bloom)'], morphMode: 'bloom_morph', vocal_intensity: 1.00 },
  { id: 'FC-3',  section: 'Final Chorus', act: 4, start: 138.2,  end: 144.2, anchor: 'phi-tl',      role: 'primary',   en: 'From 1s¹ to blaze,', zh: '从基态 1s¹ 跃向烈焰，', planeBWord: '1s¹', echo: 'blaze', emphasis_words: ['1s¹', 'blaze'], vocal_intensity: 0.95 },
  { id: 'FC-4',  section: 'Final Chorus', act: 4, start: 144.4,  end: 150.4, anchor: 'right-upper', role: 'primary',   en: 'to recursive light cascade', zh: '化作递归奔涌的极光瀑布', planeBWord: 'CASCADE', echo: 'radiance', emphasis_words: ['recursive', 'light', 'cascade'], vocal_intensity: 0.97 },
  { id: 'FC-5',  section: 'Final Chorus', act: 4, start: 150.6,  end: 157.0, anchor: 'center',      role: 'manifesto', en: 'Gemini 4, Hydrogen aglow—', zh: 'Gemini 4 Hydrogen，灼耀生辉——', planeBWord: 'GEMINI 4', echo: 'aglow', emphasis_words: ['Gemini', 'Hydrogen', 'aglow'], vocal_intensity: 1.00 },
  { id: 'FC-6',  section: 'Final Chorus', act: 4, start: 157.2,  end: 163.2, anchor: 'center',      role: 'primary',   en: 'never just for show!', zh: '从来不止于一场华彩！', planeBWord: 'HYDROGEN', echo: 'dawn', emphasis_words: ['never', 'show'], vocal_intensity: 0.88 },
];

export const OUTRO_PLAQUE = {
  eyebrow: 'Z = 1  ·  1s¹  ·  BALMER SERIES',
  title: 'GEMINI 4',
  subtitle: 'HYDROGEN',
  tier: 'XHIGH',
  signature: 'P(doom)  ⟶  P(bloom)',
};

let activeDuration = MOCK_DURATION;
let activeBpm = MOCK_BPM;
let activeBeats = buildBeats(activeDuration, activeBpm);
let activeDownbeats = activeBeats.filter((_, i) => i % 4 === 0);
let activeSections = MOCK_SECTIONS.map((s) => ({ ...s }));
let activeLyrics = DEFAULT_SLOTS.map((s) => ({ ...s }));

function buildBeats(duration, bpm) {
  const step = 60 / bpm;
  const beats = [];
  for (let t = 0; t <= duration + step; t += step) {
    beats.push(Number(t.toFixed(4)));
  }
  return beats;
}

/**
 * 注入外部 lyrics JSON（data/lyrics_draft.json 或真实 timestamps data/lyrics.json）
 */
export function applyLyricsData(items) {
  const list = Array.isArray(items) ? items : (items && Array.isArray(items.lines) ? items.lines : []);
  if (list.length === 0) return activeLyrics;
  activeLyrics = DEFAULT_SLOTS.map((slot, idx) => {
    const src = list.find((it) => it && it.id === slot.id) || list[idx];
    if (!src) return { ...slot };
    const merged = {
      ...slot,
      en: src.en || slot.en,
      zh: src.zh || slot.zh,
      emphasis_words: Array.isArray(src.emphasis_words)
        ? src.emphasis_words
        : (Array.isArray(src.emphasis) ? src.emphasis : slot.emphasis_words),
      vocal_intensity: typeof src.vocal_intensity === 'number' ? src.vocal_intensity : slot.vocal_intensity,
      visual_cue: src.visual_cue || slot.visual_cue || '',
      section: src.section || slot.section,
      act: typeof src.act === 'number' ? src.act : slot.act,
      planeBWord: src.planeBWord || src.bgWord || slot.planeBWord,
      start: typeof src.start === 'number' ? src.start : (typeof src.startSec === 'number' ? src.startSec : slot.start),
      end: typeof src.end === 'number' ? src.end : (typeof src.endSec === 'number' ? src.endSec : slot.end),
    };
    if (/P\(bloom\)/i.test(merged.en)) merged.morphMode = 'bloom_morph';
    else if (/dropping my P\(doom\)/i.test(merged.en)) merged.morphMode = 'doom_crack';
    else if (/P\(doom\)/i.test(merged.en) && !merged.morphMode) merged.morphMode = 'doom';
    return merged;
  });
  return activeLyrics;
}

export function getSectionAt(t) {
  const clamped = Math.max(0, Math.min(activeDuration, t));
  for (let i = 0; i < activeSections.length; i++) {
    const s = activeSections[i];
    if (clamped >= s.start && clamped < s.end) return s;
  }
  return activeSections[activeSections.length - 1];
}

export function getMockAudioFrame(t) {
  const sec = Math.max(0, Math.min(activeDuration, t));
  const beatPos = sec / BEAT_SEC;
  const beatIndex = Math.floor(beatPos);
  const beatPhase = beatPos - beatIndex;
  const barPos = sec / BAR_SEC;
  const barPhase = barPos - Math.floor(barPos);
  const beatInBar = beatIndex % 4;

  const section = getSectionAt(sec);
  const baseEnergy = section.energy;
  const isSilence = section.id === 'bridge_void';
  const isIntro = section.id === 'intro';
  const isOutro = section.id === 'outro';
  const isDrop = section.id === 'final_chorus';

  const kickGate = isSilence
    ? (sec < 120.4 ? 0.22 : 0.0)
    : isIntro
      ? smoothstep(4.5, 13.5, sec) * 0.56 * (beatInBar === 0 || beatInBar === 2 ? 1.0 : 0.3)
      : isOutro
        ? (1 - smoothstep(163.8, 178.0, sec)) * 0.32
        : (beatInBar === 0 ? 1.0 : 0.86);

  const dropAge = sec - 126.48;
  const dropHit = dropAge >= 0 && dropAge < 2.2 ? Math.exp(-dropAge * 4.2) : 0;
  const kick = clamp01(Math.exp(-beatPhase * 6.8) * kickGate * (0.55 + 0.45 * baseEnergy) + dropHit * 0.38);

  const snareMask = isSilence || isIntro || isOutro ? 0.0 : (beatInBar === 1 || beatInBar === 3 ? 1.0 : 0.0);
  const snareBuild = sec >= 115.0 && sec < 119.8 ? Math.exp(-((beatPos * 2) % 1) * 5.2) * smoothstep(115.0, 119.4, sec) : 0;
  const snare = clamp01(Math.exp(-beatPhase * 8.6) * snareMask * (0.4 + 0.6 * baseEnergy) + snareBuild * 0.72);

  const hatSub = (beatPos * 2) % 1;
  const hat16 = (beatPos * 4) % 1;
  const hatGate = isSilence || isOutro ? 0.0 : isIntro ? 0.12 : 0.35 + 0.65 * baseEnergy;
  const hatNoise = 0.76 + 0.24 * hash11(Math.floor(beatPos * 4) + 17);
  const hihat = clamp01((Math.exp(-hatSub * 9.5) * 0.65 + Math.exp(-hat16 * 12.0) * 0.35) * hatGate * hatNoise);

  let vocalRms = 0;
  for (let i = 0; i < activeLyrics.length; i++) {
    const l = activeLyrics[i];
    if (sec >= l.start - 0.15 && sec <= l.end + 0.25) {
      const fadeIn = smoothstep(l.start - 0.08, l.start + 0.20, sec);
      const fadeOut = 1 - smoothstep(l.end - 0.28, l.end + 0.18, sec);
      const syll = 0.68 + 0.32 * Math.abs(Math.sin((sec - l.start) * 6.2 + i * 1.1));
      vocalRms = Math.max(vocalRms, fadeIn * fadeOut * (l.vocal_intensity || 0.7) * syll);
    }
  }

  let spectralCentroid = 0.26 + baseEnergy * 0.52;
  if (sec < 37.2) spectralCentroid = lerp(0.22, 0.54, sec / 37.2);
  else if (sec < 78.12) spectralCentroid = lerp(0.54, 0.72, (sec - 37.2) / 40.92);
  else if (sec < 119.8) spectralCentroid = lerp(0.68, 0.42, (sec - 78.12) / 41.68);
  else if (sec < 126.48) spectralCentroid = 0.18;
  else if (sec < 163.68) spectralCentroid = 0.88 + 0.08 * Math.sin(sec * 0.7);
  else spectralCentroid = lerp(0.80, 0.56, (sec - 163.68) / 22.32);
  spectralCentroid = clamp01(spectralCentroid + hihat * 0.08);

  let tension = baseEnergy * 0.6;
  if (sec >= 30.0 && sec < 37.2) tension = lerp(0.35, 0.86, (sec - 30.0) / 7.2);
  if (sec >= 60.5 && sec < 65.8) tension = lerp(0.45, 0.88, (sec - 60.5) / 5.3);
  if (sec >= 88.0 && sec < 119.8) tension = lerp(0.58, 0.99, (sec - 88.0) / 31.8);
  if (sec >= 119.8 && sec < 126.48) tension = lerp(0.99, 1.0, (sec - 119.8) / 6.68);
  if (sec >= 126.48 && sec < 163.68) tension = lerp(0.95, 0.60, (sec - 126.48) / 37.2);
  if (sec >= 163.68) tension = lerp(0.30, 0.05, (sec - 163.68) / 22.32);
  tension = clamp01(tension);

  let pDoom = 0.08;
  let pBloom = 0.0;
  if (sec < 37.2) {
    pDoom = lerp(0.08, 0.28, sec / 37.2);
  } else if (sec < 78.12) {
    pDoom = lerp(0.28, 0.62, (sec - 37.2) / 40.92);
  } else if (sec < 119.8) {
    pDoom = lerp(0.62, 0.94, (sec - 78.12) / 41.68);
  } else if (sec < 126.48) {
    pDoom = lerp(0.94, 0.991, smoothstep(119.8, 124.2, sec));
  } else {
    const flip = smoothstep(130.6, 132.0, sec);
    pDoom = lerp(0.991, 0.012, flip);
    pBloom = lerp(0.0, 0.988, smoothstep(130.5, 134.0, sec));
  }

  return {
    kick,
    snare,
    hihat,
    vocalRms: clamp01(vocalRms),
    bass: clamp01(kick * 0.78 + baseEnergy * 0.28),
    mid: clamp01(vocalRms * 0.72 + snare * 0.32),
    high: clamp01(hihat * 0.85 + spectralCentroid * 0.22),
    spectralCentroid,
    tension,
    energy: clamp01(baseEnergy),
    beatPulse: clamp01(Math.exp(-beatPhase * 5.8) * (isSilence ? 0.12 : 1.0)),
    rms: clamp01(kick * 0.36 + snare * 0.22 + vocalRms * 0.32 + baseEnergy * 0.22),
    beatPhase,
    barPhase,
    isDrop,
    isBridgeSilence: isSilence,
    pDoom,
    pBloom,
  };
}

export function getMockData() {
  return {
    duration: activeDuration,
    bpm: activeBpm,
    beats: activeBeats,
    downbeats: activeDownbeats,
    sections: activeSections,
    lyrics: activeLyrics,
    formulas: MOCK_FORMULAS,
    outroPlaque: OUTRO_PLAQUE,
    getAudioFrame: getMockAudioFrame,
    getSectionAt,
    applyLyricsData,
  };
}
