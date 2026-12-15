/**
 * 四套递进式情绪色板 + Act V 雪花石膏暖白画廊反转
 * 严格遵循 docs/art_direction.md §2.2 精确 Hex 与分幕曝光/调色包络
 */

import * as THREE from 'three';
import { clamp, lerp } from './math_easing.js';

export const PALETTES = {
  abyssal: {
    id: 'abyssal',
    name: 'Abyssal Singularity',
    bg: '#020408',
    shadow: '#060B15',
    primary: '#DCE7F5',
    secondary: '#3658FF',
    accent: '#00F6FF',
    highlight: '#F6FAFF',
    counterCold: '#00F6FF',
    text: '#F6F9FF',
    mutedText: '#8EA4BD',
    isLight: false,
    dawnFactor: 0.0,
    colorTempK: 10500,
    exposure: 1.02,
    bloomStrength: 0.34,
    bloomThreshold: 1.15,
    anamorphicStrength: 0.34,
    anamorphicColor: '#7BE8FF',
    lift: [-0.002, 0.0, 0.004],
    gamma: [0.0, 0.0, 0.0],
    gain: [0.0, 0.0, 0.015],
  },
  crystalline: {
    id: 'crystalline',
    name: 'Crystalline Ignition',
    bg: '#02060B',
    shadow: '#071B2A',
    primary: '#00F6FF',
    secondary: '#3D5BFF',
    accent: '#FFC400',
    highlight: '#A8FBFF',
    counterCold: '#00F6FF',
    text: '#F6FAFF',
    mutedText: '#96B8CE',
    isLight: false,
    dawnFactor: 0.0,
    colorTempK: 8200,
    exposure: 1.12,
    bloomStrength: 0.42,
    bloomThreshold: 1.12,
    anamorphicStrength: 0.48,
    anamorphicColor: '#00F6FF',
    lift: [-0.002, 0.001, 0.004],
    gamma: [0.0, 0.0, 0.0],
    gain: [-0.008, 0.015, 0.025],
  },
  critical: {
    id: 'critical',
    name: 'Critical Compression',
    bg: '#060204',
    shadow: '#1E040B',
    primary: '#FF0838',
    secondary: '#FFC400',
    accent: '#FF3838',
    highlight: '#FFC400',
    counterCold: '#00F6FF',
    text: '#FFF4E0',
    mutedText: '#AE8E90',
    isLight: false,
    dawnFactor: 0.0,
    colorTempK: 3100,
    exposure: 1.18,
    bloomStrength: 0.46,
    bloomThreshold: 1.10,
    anamorphicStrength: 0.54,
    anamorphicColor: '#FF2D55',
    lift: [0.006, -0.002, -0.001],
    gamma: [0.0, 0.0, 0.0],
    gain: [0.032, 0.008, -0.018],
  },
  supernova: {
    id: 'supernova',
    name: 'Supernova Dawn · Peak',
    bg: '#02040A',
    shadow: '#060D1E',
    primary: '#FFC400',
    secondary: '#00F6FF',
    accent: '#FF0838',
    highlight: '#FFF6CF',
    counterCold: '#00F6FF',
    text: '#FFFBF2',
    mutedText: '#D2DCEB',
    isLight: false,
    dawnFactor: 0.0,
    colorTempK: 5800,
    exposure: 1.16,
    bloomStrength: 0.42,
    bloomThreshold: 1.24,
    anamorphicStrength: 0.52,
    anamorphicColor: '#FFD65C',
    lift: [0.0, 0.0, 0.003],
    gamma: [0.0, 0.0, 0.0],
    gain: [0.022, 0.012, 0.004],
  },
  dawn: {
    id: 'dawn',
    name: 'Daylight Horizon Invert',
    bg: '#EDEFF2',
    shadow: '#D5DCE6',
    primary: '#11151E',
    secondary: '#00C8E0',
    accent: '#E02A4B',
    highlight: '#11151E',
    counterCold: '#3D5BFF',
    text: '#11151E',
    mutedText: '#3A4352',
    isLight: true,
    dawnFactor: 1.0,
    colorTempK: 5600,
    exposure: 1.00,
    bloomStrength: 0.14,
    bloomThreshold: 1.42,
    anamorphicStrength: 0.08,
    anamorphicColor: '#FFF5E1',
    lift: [0.0, 0.0, 0.0],
    gamma: [0.008, 0.005, -0.004],
    gain: [0.0, 0.0, 0.0],
  },
};

function hexToLinearVec3(hex, out) {
  const c = new THREE.Color(hex);
  // Three.js Color constructor 在 ColorManagement 开启时默认将 hex 转 linear
  if (out) return out.set(c.r, c.g, c.b);
  return new THREE.Vector3(c.r, c.g, c.b);
}

function lerpHex(hexA, hexB, t) {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  a.lerp(b, clamp(t, 0, 1));
  return '#' + a.getHexString();
}

export class PaletteManager {
  constructor() {
    this.palettes = PALETTES;
    this._tmpA = new THREE.Color();
    this._tmpB = new THREE.Color();
  }

  get(id) {
    return this.palettes[id] || this.palettes.abyssal;
  }

  blend(idA, idB, t, override = null) {
    const a = this.get(idA);
    const b = this.get(idB);
    const k = clamp(t, 0, 1);

    const out = {
      id: k < 0.5 ? a.id : b.id,
      name: k < 0.5 ? a.name : b.name,
      bg: lerpHex(a.bg, b.bg, k),
      shadow: lerpHex(a.shadow, b.shadow, k),
      primary: lerpHex(a.primary, b.primary, k),
      secondary: lerpHex(a.secondary, b.secondary, k),
      accent: lerpHex(a.accent, b.accent, k),
      highlight: lerpHex(a.highlight, b.highlight, k),
      counterCold: lerpHex(a.counterCold, b.counterCold, k),
      text: lerpHex(a.text, b.text, k),
      mutedText: lerpHex(a.mutedText, b.mutedText, k),
      isLight: k < 0.5 ? a.isLight : b.isLight,
      dawnFactor: lerp(a.dawnFactor, b.dawnFactor, k),
      colorTempK: lerp(a.colorTempK, b.colorTempK, k),
      exposure: lerp(a.exposure, b.exposure, k),
      bloomStrength: lerp(a.bloomStrength, b.bloomStrength, k),
      bloomThreshold: lerp(a.bloomThreshold, b.bloomThreshold, k),
      anamorphicStrength: lerp(a.anamorphicStrength, b.anamorphicStrength, k),
      anamorphicColor: lerpHex(a.anamorphicColor, b.anamorphicColor, k),
      lift: [
        lerp(a.lift[0], b.lift[0], k),
        lerp(a.lift[1], b.lift[1], k),
        lerp(a.lift[2], b.lift[2], k),
      ],
      gamma: [
        lerp(a.gamma[0], b.gamma[0], k),
        lerp(a.gamma[1], b.gamma[1], k),
        lerp(a.gamma[2], b.gamma[2], k),
      ],
      gain: [
        lerp(a.gain[0], b.gain[0], k),
        lerp(a.gain[1], b.gain[1], k),
        lerp(a.gain[2], b.gain[2], k),
      ],
    };

    if (override) {
      if (override.dawnFactor !== undefined) out.dawnFactor = clamp(override.dawnFactor, 0, 1);
      if (override.isLight !== undefined) out.isLight = Boolean(override.isLight);
      else if (out.dawnFactor > 0.55) out.isLight = true;
      for (const key of ['bg', 'shadow', 'primary', 'secondary', 'accent', 'highlight', 'text', 'mutedText', 'anamorphicColor']) {
        if (override[key]) out[key] = override[key];
      }
      if (override.exposure !== undefined) out.exposure = override.exposure;
    }

    return out;
  }

  toLinearVec3(hex, target) {
    return hexToLinearVec3(hex, target);
  }
}
