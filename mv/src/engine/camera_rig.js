/**
 * V2 燃系确定性虚拟摄像机控制器（CameraRig）
 * - 12 大电影级机位原型（由 ShotDirector 传入 cameraPreset）
 * - 事件驱动临界阻尼打击弹簧（Kick Δfov +1.8°~4.2° / Δz +0.15~0.52 / Snare Dutch Whip ±3°~6.5°）
 * - 严禁 30fps 下 >12 rad/s 高频正弦震动，确保拳拳到肉且零混叠抽搐！
 */

import * as THREE from 'three';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.camRight = new THREE.Vector3(1, 0, 0);
    this.camUp = new THREE.Vector3(0, 1, 0);
    this.camForward = new THREE.Vector3(0, 0, -1);
    this.camRotMat = new THREE.Matrix3();
    this._target = new THREE.Vector3();
    this._pos = new THREE.Vector3();
    this._mat4 = new THREE.Matrix4();
  }

  apply(opts, t, audio, shotState = null) {
    const cam = this.camera;
    const kick = audio?.kick || 0;
    const snare = audio?.snare || 0;
    const forceActCam = Boolean(opts?.useActCamera || opts?.overrideShotCamera);
    const useShot = !forceActCam && shotState?.overrideCamera && shotState?.cameraPreset;
    const preset = useShot ? shotState.cameraPreset : null;

    let px = 0;
    let py = 0;
    let pz = 7.2;
    let tx = 0;
    let ty = 0;
    let tz = 0;
    let baseFov = 42;
    let rollDeg = 0;
    let kickFovAmp = 2.6;
    let kickZPush = 0.28;
    let kickPulse = shotState?.kickStrike ?? kick;
    let snarePulse = shotState?.snareStrike ?? snare;
    let snareDir = shotState?.snareDir ?? 1;

    if (preset) {
      px = preset.pos[0];
      py = preset.pos[1];
      pz = preset.pos[2];
      tx = preset.target[0];
      ty = preset.target[1];
      tz = preset.target[2];
      baseFov = preset.fov;
      rollDeg = preset.roll || 0;
      kickFovAmp = preset.kickFovAmp ?? 2.8;
      kickZPush = preset.kickZPush ?? 0.30;
    } else {
      if (opts.pos && opts.pos.length === 3) {
        px = opts.pos[0];
        py = opts.pos[1];
        pz = opts.pos[2];
      } else if (opts.orbitRadius !== undefined) {
        const ang = opts.orbitAngle || 0;
        const rad = opts.orbitRadius;
        px = Math.sin(ang) * rad;
        py = opts.orbitHeight || 0;
        pz = Math.cos(ang) * rad;
      }
      tx = opts.target ? opts.target[0] : 0;
      ty = opts.target ? opts.target[1] : 0;
      tz = opts.target ? opts.target[2] : 0;
      baseFov = opts.fov ?? 42;
      rollDeg = (opts.roll || 0) + (opts.dutchAngle || 0);
      kickFovAmp = shotState?.archetype === 'GALLERY_FINALE' ? 0.0 : (opts.fovPunch ?? (2.4 + (shotState?.energy ?? 0.5) * 2.6));
      kickZPush = shotState?.archetype === 'GALLERY_FINALE' ? 0.0 : (opts.beatPunch ?? (0.22 + (shotState?.energy ?? 0.5) * 0.28));
    }

    // 极克制低频云台呼吸（< 1.0 Hz，非 GALLERY_FINALE 时保留生命张力）
    const breatheAmp = shotState?.archetype === 'GALLERY_FINALE' ? 0.025 : Math.min(opts.breathe ?? 0.085, 0.14);
    const bx = (Math.sin(t * 0.62) * 0.65 + Math.sin(t * 0.94 + 1.3) * 0.35) * breatheAmp;
    const by = (Math.cos(t * 0.51) * 0.65 + Math.sin(t * 0.83 + 0.7) * 0.35) * breatheAmp * 0.75;

    // 临界阻尼鼓点横向微顿挫（严格 <= 6.2 rad/s，零高频混叠撕裂！）
    const hitInertia = shotState?.archetype === 'GALLERY_FINALE' ? 0.0 : snarePulse * 0.12;
    const sx = snareDir * hitInertia;
    const sy = Math.cos(t * 4.8) * kickPulse * 0.065;

    this._pos.set(px + bx + sx, py + by + sy, pz);
    this._target.set(tx, ty, tz);

    const viewDir = new THREE.Vector3().subVectors(this._target, this._pos).normalize();
    const punch = kickZPush * Math.min(kickPulse, 1.35);
    this._pos.addScaledVector(viewDir, punch);

    cam.position.copy(this._pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(this._target);

    // Dutch Tilt / Whip Roll（最高允许 ±36° 极具电影压迫感！）
    const finalRoll = THREE.MathUtils.clamp(rollDeg + Math.sin(t * 0.41) * breatheAmp * 3.0, -36, 36);
    if (Math.abs(finalRoll) > 1e-4) {
      cam.rotateZ(THREE.MathUtils.degToRad(finalRoll));
    }

    // Kick 径向 FOV 冲拳（高能段 2.5°–5.2°，2 帧暴开、8–12 帧干脆归位！）
    const fovPunch = Math.min(kickPulse, 1.35) * Math.min(kickFovAmp, 5.5);
    cam.fov = THREE.MathUtils.clamp(baseFov + fovPunch, 14, 92);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);

    // 提取世界正交基矢供 Raymarching 与 Nebula 着色器
    const e = cam.matrixWorld.elements;
    this.camRight.set(e[0], e[1], e[2]).normalize();
    this.camUp.set(e[4], e[5], e[6]).normalize();
    this.camForward.set(-e[8], -e[9], -e[10]).normalize();

    this._mat4.extractRotation(cam.matrixWorld);
    this.camRotMat.setFromMatrix4(this._mat4);

    return {
      position: [cam.position.x, cam.position.y, cam.position.z],
      target: [tx, ty, tz],
      fov: cam.fov,
      roll: finalRoll,
    };
  }
}
