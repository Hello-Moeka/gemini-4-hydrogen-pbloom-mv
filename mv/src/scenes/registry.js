/**
 * registry.js — V3 叙事奇观总装配表
 * - 统一静态挂载 3 卷原创纯代码 3D 奇观世界（零竞态、零外部贴图、零 Math.random）：
 *   * world_opening_c1.js (world-a)：10 座奇观 (S01–S15)
 *   * world_cosmos_c2.js  (world-b)： 9 座奇观 (S16–S28)
 *   * world_collapse_bloom.js (world-c)：15 座奇观 (S29–S55)
 *   * act5_dawn.js 洁净室钛白光学实验台 (S56–S58 cleanroom_bench)
 * - 每个世界严格仅在负责幕的独立 actGroup 下 init 一次（除跨幕 S52–S55 的 gemini_crown），
 *   切换时自动执行 leave() / enter() 并隐藏旧默认装饰与中央 Raymarching 棱镜，
 *   让 34 座真实科幻/哲思物理空间占领 ≥75% 绝对主角视觉面积！
 */

import { createAct1Singularity } from './act1_singularity.js';
import { createAct2Lattice } from './act2_lattice.js';
import { createAct3Collapse } from './act3_collapse.js';
import { createAct4Supernova } from './act4_supernova.js';
import { createAct5Dawn } from './act5_dawn.js';

import { createWorldOpeningC1 } from '../worlds/world_opening_c1.js';
import { createWorldCosmosC2 } from '../worlds/world_cosmos_c2.js';
import { createWorldCollapseBloom } from '../worlds/world_collapse_bloom.js';
import { resolveV2Shot } from '../typography/kinetic_fonts.js';

function initWorldPack(pack, worldRoot, ctx, allowedIds) {
  const activeWorlds = {};
  if (!pack || !pack.worlds) return activeWorlds;
  for (const [wid, w] of Object.entries(pack.worlds)) {
    if (allowedIds && !allowedIds.has(wid)) continue;
    if (w && typeof w.init === 'function') {
      const subGroup = new ctx.THREE.Group();
      subGroup.name = `world_${wid}`;
      subGroup.visible = false;
      worldRoot.add(subGroup);
      w.init(subGroup, ctx);
      activeWorlds[wid] = { world: w, group: subGroup };
    }
  }
  return activeWorlds;
}

function wrapActWithWorlds(baseAct, packSpecs) {
  let rootScene = null;
  let baseGroup = null;
  let worldRoot = null;
  let ctxRef = null;
  let packs = [];
  let mountedWorlds = {};
  let currentWorldId = null;

  const findWorldForShot = (shot) => {
    if (!shot) return null;
    for (let i = 0; i < packs.length; i++) {
      const p = packs[i];
      if (p.shotFilter && !p.shotFilter(shot)) continue;
      if (typeof p.instance.getShotWorldId === 'function') {
        const wid = p.instance.getShotWorldId(shot);
        if (wid && mountedWorlds[wid]) return wid;
      }
    }
    return null;
  };

  return {
    id: baseAct.id,
    name: baseAct.name,
    startRatio: baseAct.startRatio,
    endRatio: baseAct.endRatio,
    paletteId: baseAct.paletteId,
    transitionOut: baseAct.transitionOut,
    transitionDuration: baseAct.transitionDuration,

    init(scene, ctx) {
      rootScene = scene;
      ctxRef = ctx;

      baseGroup = new ctx.THREE.Group();
      baseGroup.name = `base_${baseAct.id}`;
      rootScene.add(baseGroup);
      if (typeof baseAct.init === 'function') baseAct.init(baseGroup, ctx);

      worldRoot = new ctx.THREE.Group();
      worldRoot.name = `worlds_${baseAct.id}`;
      rootScene.add(worldRoot);

      packs = [];
      mountedWorlds = {};
      for (const spec of packSpecs) {
        const instance = spec.factory(ctx);
        packs.push({ instance, allowedIds: spec.allowedIds, shotFilter: spec.shotFilter || null });
        const added = initWorldPack(instance, worldRoot, ctx, spec.allowedIds);
        Object.assign(mountedWorlds, added);
      }
    },

    update(state) {
      if (!rootScene) return;
      const v2 = resolveV2Shot(state);
      const shot = v2.shot || { id: v2.id, start: v2.start, end: v2.end, archetype: v2.archetype, aspect: v2.aspect, energy: v2.energy };
      const targetWid = findWorldForShot(shot);

      // 切换奇观世界生命周期
      if (targetWid !== currentWorldId) {
        if (currentWorldId && mountedWorlds[currentWorldId]) {
          const prev = mountedWorlds[currentWorldId];
          prev.group.visible = false;
          if (typeof prev.world.leave === 'function') prev.world.leave(prev.group, ctxRef);
        }
        currentWorldId = targetWid;
        if (currentWorldId && mountedWorlds[currentWorldId]) {
          const next = mountedWorlds[currentWorldId];
          next.group.visible = true;
          if (typeof next.world.enter === 'function') next.world.enter(next.group, ctxRef);
        }
      }

      // 若本镜由 3D 奇观世界接管（S01–S55），彻底隐藏旧默认幕装饰避免重影穿模！
      if (targetWid && mountedWorlds[targetWid]) {
        baseGroup.visible = false;
        worldRoot.visible = true;

        // 兜底设置纯净深空、动态画幅与零噪点光学管线
        const isO6 = v2.id === 'S47';
        const isBloomPoster = v2.id === 'S48' || v2.id === 'S49';
        const isAct3 = baseAct.id === 'act3_collapse';
        const isAct4 = baseAct.id === 'act4_supernova';
        const isAct5Chop = v2.id === 'S54' || v2.id === 'S55';

        const bgHex = isO6 ? '#010204' : (isAct3 ? '#050103' : (isAct4 || isAct5Chop ? '#02040A' : '#020408'));
        state.controls.setPaletteOverride({ bg: bgHex, isLight: false, dawnFactor: 0.0 });
        state.controls.setLetterbox(v2.aspect || (isAct4 || isAct5Chop ? 16 / 9 : 2.39), { frameStrokeAlpha: 0.0 });
        const fc2Obj = (state.data && Array.isArray(state.data.lyrics)) ? state.data.lyrics.find((l) => l && l.id === 'FC-2') : null;
        const fc2S = fc2Obj && Number.isFinite(fc2Obj.start) ? fc2Obj.start : 126.48;
        const pBloomS = state.data?.realAudioAnchors?.pBloomWordSec ?? 127.26;
        const fc2Span = Math.max(0.28, pBloomS - fc2S);
        state.controls.setNarrative({
          pDoomValue: isAct4 || isAct5Chop ? (v2.id === 'S48' ? 0.994 : Math.max(0.008, 1 - Math.min(1, Math.max(0, (state.t - fc2S) / fc2Span)))) : (isO6 ? 0.994 : Math.min(0.98, 0.1 + state.tNorm * 1.1)),
          bloomMorph: isAct5Chop ? 1.0 : (isAct4 ? Math.min(1, Math.max(0, (state.t - fc2S) / fc2Span)) : 0.0),
        });

        // 柔化全局星云/粒子以免抢戏或形成花蕊灰雾（S48-S49 / S47 彻底保持 0.04 nits 纯黑！）
        // V3 #112/#113：非超光速奇观镜（月球/中文房间/周期表/水晶花等）关掉径向漫画放射线，并给周期表/月球洒纯净微星！
        const warpSpeedWorlds = new Set(['fiber_canyon', 'tokamak_tunnel', 'fractal_cascade', 'star_turn', 'dawn_brush']);
        const isWarpWorld = warpSpeedWorlds.has(targetWid);
        const starLevel = isO6
          ? 0.08
          : (targetWid === 'periodic_monolith' ? 0.85
            : (targetWid === 'tpu_moon_launch' || targetWid === 'chinese_room' ? 0.78 : 0.55));
        state.controls.setNebula({
          intensity: isO6 ? 0.02 : (isBloomPoster ? 0.10 : 0.22),
          density: 0.36,
          warp: 0.30,
          hueShift: isAct3 ? 0.16 : 0.0,
          coreGlow: isO6 || isBloomPoster ? 0.0 : 0.12,
          starIntensity: starLevel,
          starWarp: isWarpWorld ? (targetWid === 'fiber_canyon' ? 0.18 : 0.12) : 0.0,
          godRays: 0.0,
          dawnFactor: 0.0,
          dustAmount: 0.04,
          tunnelAmount: 0.0,
          rimBacklight: 0.0,
        });
        state.controls.setParticles({
          visible: !isO6 && !isBloomPoster && v2.id !== 'S10' && v2.id !== 'S41' && v2.id !== 'S42' && v2.id !== 'S43',
          mode: isAct4 ? 'supernova' : (isAct3 ? 'accretion' : 'singularity'),
          countRatio: isAct4 ? 0.32 : 0.18,
          spread: 1.45,
          swirl: 0.65,
          opacity: 0.42,
          size: 0.85,
          dawnLift: 0.0,
        });

        const info = {
          shot,
          shotId: v2.id,
          worldId: targetWid,
          localT: v2.localT,
          localTime: v2.localT,
          progress: v2.progress,
          localNorm: v2.progress,
          duration: v2.duration,
          actId: baseAct.id,
          phase: v2.phase,
          speed: v2.speed,
          kickPulse: v2.kickPulse,
          snarePulse: v2.snarePulse,
          impact: v2.impact,
        };

        const res = mountedWorlds[targetWid].world.update(state, info) || {};
        const hidePrism = res.hideDefaultPrism !== false;
        if (res.trackPoints) {
          mountedWorlds[targetWid].group.userData.audioTrackPoints = res.trackPoints;
        } else if (mountedWorlds[targetWid].group.userData.audioTrackPoints) {
          delete mountedWorlds[targetWid].group.userData.audioTrackPoints;
        }

        if (typeof state.controls.setWorld === 'function') {
          state.controls.setWorld({
            worldId: targetWid,
            hideDefaultPrism: hidePrism,
            defaultPrismScale: res.defaultPrismScale ?? (hidePrism ? 0.0 : 1.0),
          });
        }
        state.controls.setHero({
          visible: !hidePrism,
          ringVisible: !hidePrism,
          scale: res.defaultPrismScale ?? (hidePrism ? 0.0 : 1.0),
          energy: hidePrism ? 0.0 : 0.9,
        });

        if (res.cam) {
          state.controls.setCamera({
            ...res.cam,
            useActCamera: true,
            beatPunch: res.cam.beatPunch ?? (isO6 ? 0.0 : v2.kickPulse * 0.10),
            shake: 0.0,
          });
        }

        // 零随机噪点光学后处理 + 合并奇观世界提供的 postHint
        const hint = res.postHint || {};
        const defaultSpeedLines = isWarpWorld ? (targetWid === 'fiber_canyon' ? 0.15 : 0.10) : 0.0;
        state.controls.setPost({
          exposure: hint.exposure ?? 1.02,
          bloomStrength: Math.min(0.32, hint.bloomStrength ?? 0.22),
          bloomThreshold: hint.bloomThreshold ?? 1.24,
          anamorphicStrength: hint.anamorphicStrength ?? (0.28 + v2.snarePulse * 0.18),
          chromaticAberration: Math.min(0.0022, hint.chromaticAberration ?? (0.0006 + (v2.impact ? 0.0012 : 0))),
          radialBlur: hint.radialBlur ?? 0.0,
          speedLines: hint.speedLines !== undefined ? hint.speedLines : defaultSpeedLines,
          vignette: hint.vignette ?? 0.44,
          grainStrength: 0.0,
          whiteFlash: hint.whiteFlash ?? (v2.impact && v2.impact.style !== 'pure_black' ? 0.34 : 0.0),
          vacuumDim: hint.vacuumDim ?? (isO6 && v2.progress > 0.97 ? 0.98 : 0.0),
          planeBBlur: 0.0,
        });
      } else {
        // S56–S58 cleanroom_bench 或无 world 匹配时：交还 baseAct（act5_dawn.js 洁净室钛白实验台！）
        baseGroup.visible = true;
        worldRoot.visible = false;
        if (typeof state.controls.setWorld === 'function') {
          state.controls.setWorld({ worldId: baseAct.id === 'act5_dawn' ? 'cleanroom_bench' : baseAct.id, hideDefaultPrism: false, defaultPrismScale: 1.0 });
        }
        baseAct.update(state);
      }
    },

    dispose() {
      for (const p of packs) {
        if (p.instance && typeof p.instance.dispose === 'function') p.instance.dispose();
      }
      if (typeof baseAct.dispose === 'function') baseAct.dispose();
      packs = [];
      mountedWorlds = {};
      currentWorldId = null;
      baseGroup = null;
      worldRoot = null;
      rootScene = null;
      ctxRef = null;
    },
  };
}

export function createActs() {
  return [
    wrapActWithWorlds(createAct1Singularity(), [
      {
        factory: createWorldOpeningC1,
        allowedIds: new Set(['eye_iris', 'galaxy_birth', 'loss_canyon', 'chains_obelisk']),
      },
    ]),
    wrapActWithWorlds(createAct2Lattice(), [
      {
        // world-b 严格优先接管 S16–S28，对齐新 CTC act2 (16.61–74.08s) 与 S16 (38.87s)！
        factory: createWorldCosmosC2,
        allowedIds: new Set(['periodic_monolith', 'tokamak_tunnel', 'reasoning_tree', 'spectrograph_hall', 'gravity_well', 'fusion_core_layers', 'tpu_moon_launch', 'orbital_sunrise', 'fiber_canyon']),
        shotFilter: (s) => (s.start ?? 0) >= 38.5 && (s.start ?? 0) < 74.08,
      },
      {
        factory: createWorldOpeningC1,
        allowedIds: new Set(['gemini_twin', 'foom_blast', 'chinese_room', 'balmer_plumes', 'shoggoth_mask', 'supernova_eye']),
        shotFilter: (s) => (s.start ?? 0) >= 16.5 && (s.start ?? 0) < 38.5,
      },
    ]),
    wrapActWithWorlds(createAct3Collapse(), [
      {
        factory: createWorldCollapseBloom,
        allowedIds: new Set(['neural_layers', 'doomscroll_towers', 'star_turn', 'mirror_heal', 'hydro_bubbles', 'paperclip_mountain', 'control_room_pto', 'spiral_fuse', 'nucleosynthesis', 'proton_gate_x4', 'dawn_brush', 'dyson_tpu_sea']),
      },
    ]),
    wrapActWithWorlds(createAct4Supernova(), [
      {
        factory: createWorldCollapseBloom,
        allowedIds: new Set(['bloom_flower', 'fractal_cascade', 'gemini_crown']),
      },
    ]),
    wrapActWithWorlds(createAct5Dawn(), [
      {
        factory: createWorldCollapseBloom,
        allowedIds: new Set(['gemini_crown']),
      },
    ]),
  ];
}
