import type { DragonAttackVariant, DragonForm, DragonType, MonsterKind, SpellKind } from '../game/types';

export interface SfxTone {
  waveform: OscillatorType;
  startHz: number;
  endHz: number;
  durationSec: number;
  gain: number;
  delaySec?: number;
  filter?: { type: BiquadFilterType; startHz: number; endHz?: number; q?: number };
}

export interface SfxNoise {
  filterType: BiquadFilterType;
  freqHz: number;
  q?: number;
  durationSec: number;
  gain: number;
  delaySec?: number;
}

export interface SfxRecipe {
  minIntervalSec: number;
  tones: readonly SfxTone[];
  noise?: SfxNoise;
  echoes?: { count: number; gapSec: number; pitchRatio: number; gainDecay: number };
}

export type BaseAttackSoundKey = 'fire' | 'fireBeam' | 'fireWave' | 'ice' | 'poison';
export type DragonAttackSoundKey = BaseAttackSoundKey | DragonForm;

export const baseDragonAttackRecipes: Record<BaseAttackSoundKey, SfxRecipe> = {
  fire: {
    minIntervalSec: 0.08,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 460,
        endHz: 690,
        durationSec: 0.09,
        gain: 0.036,
        filter: { type: 'bandpass', startHz: 1100, q: 1.5 },
      },
      { waveform: 'triangle', startHz: 240, endHz: 350, durationSec: 0.08, gain: 0.025 },
    ],
    noise: { filterType: 'bandpass', freqHz: 1650, q: 1.1, durationSec: 0.08, gain: 0.024 },
  },
  fireBeam: {
    minIntervalSec: 0.22,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 310,
        endHz: 390,
        durationSec: 0.14,
        gain: 0.028,
        filter: { type: 'lowpass', startHz: 1350 },
      },
      { waveform: 'triangle', startHz: 620, endHz: 540, durationSec: 0.11, gain: 0.016 },
    ],
    noise: { filterType: 'bandpass', freqHz: 1900, q: 1.8, durationSec: 0.12, gain: 0.02 },
  },
  fireWave: {
    minIntervalSec: 0.18,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 195,
        endHz: 78,
        durationSec: 0.24,
        gain: 0.048,
        filter: { type: 'lowpass', startHz: 920, endHz: 260 },
      },
      { waveform: 'triangle', startHz: 390, endHz: 160, durationSec: 0.19, gain: 0.028 },
    ],
    noise: { filterType: 'lowpass', freqHz: 860, durationSec: 0.22, gain: 0.04 },
  },
  ice: {
    minIntervalSec: 0.09,
    tones: [
      { waveform: 'sine', startHz: 780, endHz: 1220, durationSec: 0.11, gain: 0.036 },
      { waveform: 'sine', startHz: 1560, endHz: 2040, durationSec: 0.09, gain: 0.018, delaySec: 0.02 },
    ],
  },
  poison: {
    minIntervalSec: 0.07,
    tones: [{ waveform: 'triangle', startHz: 300, endHz: 185, durationSec: 0.08, gain: 0.032 }],
    noise: { filterType: 'bandpass', freqHz: 2100, q: 3.2, durationSec: 0.06, gain: 0.018 },
  },
};

export const evolvedDragonAttackRecipes: Record<DragonForm, SfxRecipe> = {
  red: {
    minIntervalSec: 0.2,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 480,
        endHz: 630,
        durationSec: 0.11,
        gain: 0.03,
        filter: { type: 'bandpass', startHz: 1400, q: 1.4 },
      },
    ],
    noise: { filterType: 'highpass', freqHz: 2400, durationSec: 0.08, gain: 0.015 },
  },
  red2: {
    minIntervalSec: 0.2,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 520,
        endHz: 710,
        durationSec: 0.12,
        gain: 0.028,
        filter: { type: 'bandpass', startHz: 1600, q: 1.5 },
      },
      { waveform: 'triangle', startHz: 780, endHz: 1020, durationSec: 0.09, gain: 0.018, delaySec: 0.025 },
    ],
  },
  red3: {
    minIntervalSec: 0.22,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 440,
        endHz: 660,
        durationSec: 0.13,
        gain: 0.03,
        filter: { type: 'lowpass', startHz: 1800 },
      },
      {
        waveform: 'sawtooth',
        startHz: 660,
        endHz: 990,
        durationSec: 0.1,
        gain: 0.018,
        delaySec: 0.018,
        filter: { type: 'lowpass', startHz: 2200 },
      },
    ],
    echoes: { count: 1, gapSec: 0.04, pitchRatio: 1.25, gainDecay: 0.65 },
  },
  bloodRed: {
    minIntervalSec: 0.22,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 185,
        endHz: 315,
        durationSec: 0.16,
        gain: 0.036,
        filter: { type: 'bandpass', startHz: 680, endHz: 1300, q: 2.8 },
      },
      { waveform: 'sine', startHz: 910, endHz: 1180, durationSec: 0.13, gain: 0.016 },
    ],
  },
  purple: {
    minIntervalSec: 0.12,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 270,
        endHz: 590,
        durationSec: 0.18,
        gain: 0.034,
        filter: { type: 'bandpass', startHz: 950, endHz: 1850, q: 2.2 },
      },
      { waveform: 'sine', startHz: 540, endHz: 420, durationSec: 0.15, gain: 0.02, delaySec: 0.02 },
    ],
    noise: { filterType: 'bandpass', freqHz: 1350, q: 1.4, durationSec: 0.16, gain: 0.026 },
  },
  orange: {
    minIntervalSec: 0.14,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 175,
        endHz: 58,
        durationSec: 0.2,
        gain: 0.048,
        filter: { type: 'lowpass', startHz: 780, endHz: 190 },
      },
      { waveform: 'triangle', startHz: 350, endHz: 110, durationSec: 0.14, gain: 0.026 },
    ],
    noise: { filterType: 'lowpass', freqHz: 950, durationSec: 0.19, gain: 0.038 },
  },
  blue: {
    minIntervalSec: 0.1,
    tones: [
      { waveform: 'sine', startHz: 840, endHz: 1290, durationSec: 0.11, gain: 0.034 },
      { waveform: 'triangle', startHz: 1680, endHz: 2120, durationSec: 0.08, gain: 0.014, delaySec: 0.015 },
    ],
  },
  blue2: {
    minIntervalSec: 0.12,
    tones: [{ waveform: 'sine', startHz: 760, endHz: 1180, durationSec: 0.1, gain: 0.032 }],
    echoes: { count: 1, gapSec: 0.045, pitchRatio: 1.26, gainDecay: 0.8 },
  },
  blue3: {
    minIntervalSec: 0.14,
    tones: [{ waveform: 'sine', startHz: 690, endHz: 1050, durationSec: 0.095, gain: 0.03 }],
    echoes: { count: 2, gapSec: 0.04, pitchRatio: 1.22, gainDecay: 0.82 },
  },
  green: {
    minIntervalSec: 0.09,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 410,
        endHz: 225,
        durationSec: 0.11,
        gain: 0.026,
        filter: { type: 'bandpass', startHz: 1250, q: 2.5 },
      },
    ],
    noise: { filterType: 'highpass', freqHz: 2700, durationSec: 0.1, gain: 0.022 },
  },
  yellow: {
    minIntervalSec: 0.07,
    tones: [{ waveform: 'triangle', startHz: 590, endHz: 405, durationSec: 0.065, gain: 0.028 }],
  },
  yellow2: {
    minIntervalSec: 0.08,
    tones: [
      { waveform: 'triangle', startHz: 670, endHz: 460, durationSec: 0.065, gain: 0.028 },
      { waveform: 'sine', startHz: 1005, endHz: 790, durationSec: 0.06, gain: 0.016, delaySec: 0.018 },
    ],
  },
  yellow3: {
    minIntervalSec: 0.09,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 750,
        endHz: 530,
        durationSec: 0.06,
        gain: 0.024,
        filter: { type: 'lowpass', startHz: 2200 },
      },
    ],
    echoes: { count: 2, gapSec: 0.032, pitchRatio: 1.12, gainDecay: 0.72 },
  },
  pink: {
    minIntervalSec: 0.14,
    tones: [
      { waveform: 'sine', startHz: 940, endHz: 370, durationSec: 0.15, gain: 0.034 },
      { waveform: 'triangle', startHz: 1410, endHz: 620, durationSec: 0.12, gain: 0.018, delaySec: 0.02 },
    ],
  },
  black: {
    minIntervalSec: 0.14,
    tones: [
      { waveform: 'triangle', startHz: 148, endHz: 68, durationSec: 0.15, gain: 0.042 },
      { waveform: 'sine', startHz: 220, endHz: 115, durationSec: 0.11, gain: 0.022 },
    ],
    noise: { filterType: 'bandpass', freqHz: 440, q: 2.6, durationSec: 0.14, gain: 0.032 },
  },
  gray: {
    minIntervalSec: 0.2,
    tones: [
      { waveform: 'triangle', startHz: 96, endHz: 38, durationSec: 0.24, gain: 0.058 },
      {
        waveform: 'sawtooth',
        startHz: 132,
        endHz: 52,
        durationSec: 0.18,
        gain: 0.03,
        filter: { type: 'lowpass', startHz: 280 },
      },
    ],
    noise: { filterType: 'lowpass', freqHz: 320, durationSec: 0.24, gain: 0.042 },
    echoes: { count: 1, gapSec: 0.075, pitchRatio: 0.82, gainDecay: 0.65 },
  },
  sun: {
    minIntervalSec: 0.16,
    tones: [
      { waveform: 'triangle', startHz: 265, endHz: 530, durationSec: 0.19, gain: 0.036 },
      { waveform: 'sine', startHz: 795, endHz: 1120, durationSec: 0.16, gain: 0.022, delaySec: 0.015 },
    ],
    noise: { filterType: 'bandpass', freqHz: 1850, q: 1.3, durationSec: 0.14, gain: 0.018 },
  },
  turquoise: {
    minIntervalSec: 0.14,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 1280,
        endHz: 520,
        durationSec: 0.08,
        gain: 0.028,
        filter: { type: 'bandpass', startHz: 2300, q: 2 },
      },
    ],
    noise: { filterType: 'highpass', freqHz: 3400, durationSec: 0.09, gain: 0.022 },
    echoes: { count: 2, gapSec: 0.038, pitchRatio: 0.86, gainDecay: 0.78 },
  },
  white: {
    minIntervalSec: 0.24,
    tones: [
      { waveform: 'sine', startHz: 587, endHz: 1175, durationSec: 0.17, gain: 0.028 },
      { waveform: 'triangle', startHz: 880, endHz: 1760, durationSec: 0.15, gain: 0.016, delaySec: 0.015 },
    ],
    noise: { filterType: 'highpass', freqHz: 3100, durationSec: 0.14, gain: 0.014 },
  },
};

export const dragonAttackRecipes: Record<DragonAttackSoundKey, SfxRecipe> = {
  ...baseDragonAttackRecipes,
  ...evolvedDragonAttackRecipes,
};

export const monsterDeathRecipes: Record<MonsterKind, SfxRecipe> = {
  imp: {
    minIntervalSec: 0.06,
    tones: [{ waveform: 'triangle', startHz: 620, endHz: 230, durationSec: 0.09, gain: 0.034 }],
  },
  seaSerpent: {
    minIntervalSec: 0.07,
    tones: [{ waveform: 'sine', startHz: 540, endHz: 190, durationSec: 0.12, gain: 0.034 }],
    noise: { filterType: 'bandpass', freqHz: 1550, q: 1.8, durationSec: 0.1, gain: 0.026 },
  },
  demon: {
    minIntervalSec: 0.1,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 135,
        endHz: 48,
        durationSec: 0.22,
        gain: 0.044,
        filter: { type: 'lowpass', startHz: 460, endHz: 150 },
      },
      { waveform: 'triangle', startHz: 95, endHz: 42, durationSec: 0.18, gain: 0.032 },
    ],
  },
  hellhound: {
    minIntervalSec: 0.08,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 470,
        endHz: 155,
        durationSec: 0.14,
        gain: 0.036,
        filter: { type: 'bandpass', startHz: 1100, q: 1.6 },
      },
    ],
    noise: { filterType: 'bandpass', freqHz: 1850, q: 1.5, durationSec: 0.11, gain: 0.024 },
  },
  fury: {
    minIntervalSec: 0.08,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 980,
        endHz: 340,
        durationSec: 0.14,
        gain: 0.03,
        filter: { type: 'bandpass', startHz: 1900, q: 2 },
      },
      { waveform: 'sine', startHz: 1440, endHz: 520, durationSec: 0.12, gain: 0.018 },
    ],
  },
  devil: {
    minIntervalSec: 0.11,
    tones: [
      {
        waveform: 'square',
        startHz: 112,
        endHz: 44,
        durationSec: 0.23,
        gain: 0.032,
        filter: { type: 'lowpass', startHz: 360 },
      },
      { waveform: 'triangle', startHz: 168, endHz: 66, durationSec: 0.2, gain: 0.03 },
    ],
  },
  ghost: {
    minIntervalSec: 0.09,
    tones: [
      { waveform: 'sine', startHz: 640, endHz: 910, durationSec: 0.09, gain: 0.028 },
      { waveform: 'sine', startHz: 910, endHz: 350, durationSec: 0.14, gain: 0.026, delaySec: 0.07 },
    ],
    noise: { filterType: 'bandpass', freqHz: 2250, q: 2.5, durationSec: 0.16, gain: 0.016 },
  },
  gargoyle: {
    minIntervalSec: 0.1,
    tones: [{ waveform: 'triangle', startHz: 195, endHz: 72, durationSec: 0.14, gain: 0.044 }],
    noise: { filterType: 'bandpass', freqHz: 1150, q: 1.4, durationSec: 0.12, gain: 0.034 },
    echoes: { count: 2, gapSec: 0.042, pitchRatio: 0.78, gainDecay: 0.72 },
  },
  witch: {
    minIntervalSec: 0.1,
    tones: [{ waveform: 'triangle', startHz: 720, endHz: 295, durationSec: 0.09, gain: 0.03 }],
    echoes: { count: 2, gapSec: 0.048, pitchRatio: 0.78, gainDecay: 0.76 },
  },
  hag: {
    minIntervalSec: 0.1,
    tones: [
      { waveform: 'sine', startHz: 230, endHz: 410, durationSec: 0.11, gain: 0.034 },
      { waveform: 'sine', startHz: 310, endHz: 520, durationSec: 0.09, gain: 0.024, delaySec: 0.045 },
    ],
    noise: { filterType: 'bandpass', freqHz: 620, q: 3, durationSec: 0.11, gain: 0.018 },
  },
  troll: {
    minIntervalSec: 0.1,
    tones: [
      { waveform: 'triangle', startHz: 162, endHz: 56, durationSec: 0.21, gain: 0.048 },
      { waveform: 'sine', startHz: 81, endHz: 38, durationSec: 0.22, gain: 0.036 },
    ],
  },
  necromancer: {
    minIntervalSec: 0.11,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 310,
        endHz: 115,
        durationSec: 0.19,
        gain: 0.032,
        filter: { type: 'lowpass', startHz: 750 },
      },
      { waveform: 'sine', startHz: 930, endHz: 440, durationSec: 0.18, gain: 0.02, delaySec: 0.03 },
    ],
    echoes: { count: 1, gapSec: 0.065, pitchRatio: 0.72, gainDecay: 0.65 },
  },
  zombieTrain: {
    minIntervalSec: 0.14,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 125,
        endHz: 46,
        durationSec: 0.19,
        gain: 0.042,
        filter: { type: 'lowpass', startHz: 520 },
      },
    ],
    noise: { filterType: 'bandpass', freqHz: 980, q: 1.3, durationSec: 0.16, gain: 0.03 },
    echoes: { count: 3, gapSec: 0.04, pitchRatio: 1.18, gainDecay: 0.74 },
  },
  lich: {
    minIntervalSec: 0.11,
    tones: [
      { waveform: 'sine', startHz: 1320, endHz: 610, durationSec: 0.16, gain: 0.03 },
      { waveform: 'triangle', startHz: 1880, endHz: 880, durationSec: 0.13, gain: 0.018, delaySec: 0.018 },
    ],
    noise: { filterType: 'highpass', freqHz: 3200, durationSec: 0.12, gain: 0.024 },
  },
  skeleton: {
    minIntervalSec: 0.07,
    tones: [{ waveform: 'triangle', startHz: 880, endHz: 510, durationSec: 0.045, gain: 0.034 }],
    echoes: { count: 2, gapSec: 0.034, pitchRatio: 0.85, gainDecay: 0.75 },
  },
  phantom: {
    minIntervalSec: 0.1,
    tones: [
      { waveform: 'sine', startHz: 520, endHz: 1120, durationSec: 0.17, gain: 0.03 },
      { waveform: 'sine', startHz: 780, endHz: 1560, durationSec: 0.14, gain: 0.016, delaySec: 0.025 },
    ],
    noise: { filterType: 'highpass', freqHz: 2850, durationSec: 0.15, gain: 0.018 },
  },
  shade: {
    minIntervalSec: 0.09,
    tones: [{ waveform: 'sine', startHz: 260, endHz: 92, durationSec: 0.17, gain: 0.03 }],
    noise: { filterType: 'lowpass', freqHz: 620, durationSec: 0.16, gain: 0.026 },
  },
  hellKnight: {
    minIntervalSec: 0.11,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 175,
        endHz: 55,
        durationSec: 0.22,
        gain: 0.042,
        filter: { type: 'lowpass', startHz: 900 },
      },
      { waveform: 'triangle', startHz: 645, endHz: 280, durationSec: 0.16, gain: 0.028 },
    ],
    noise: { filterType: 'bandpass', freqHz: 2050, q: 1.6, durationSec: 0.14, gain: 0.024 },
  },
};

export const spellRecipes: Record<SpellKind, SfxRecipe> = {
  fire: {
    minIntervalSec: 0.15,
    tones: [
      {
        waveform: 'sawtooth',
        startHz: 980,
        endHz: 150,
        durationSec: 0.24,
        gain: 0.034,
        filter: { type: 'bandpass', startHz: 1800, endHz: 420, q: 1.6 },
      },
      {
        waveform: 'sawtooth',
        startHz: 180,
        endHz: 48,
        durationSec: 0.32,
        gain: 0.056,
        delaySec: 0.14,
        filter: { type: 'lowpass', startHz: 850, endHz: 190 },
      },
      {
        waveform: 'triangle',
        startHz: 540,
        endHz: 92,
        durationSec: 0.24,
        gain: 0.034,
        delaySec: 0.24,
      },
    ],
    noise: { filterType: 'lowpass', freqHz: 980, durationSec: 0.36, gain: 0.044, delaySec: 0.1 },
  },
  ice: {
    minIntervalSec: 0.15,
    tones: [
      { waveform: 'sine', startHz: 1320, endHz: 2640, durationSec: 0.26, gain: 0.036 },
      { waveform: 'triangle', startHz: 2240, endHz: 960, durationSec: 0.24, gain: 0.022, delaySec: 0.03 },
      { waveform: 'sine', startHz: 260, endHz: 85, durationSec: 0.3, gain: 0.038, delaySec: 0.04 },
    ],
    noise: { filterType: 'highpass', freqHz: 3600, durationSec: 0.28, gain: 0.026 },
    echoes: { count: 2, gapSec: 0.07, pitchRatio: 1.32, gainDecay: 0.65 },
  },
  poison: {
    minIntervalSec: 0.15,
    tones: [
      {
        waveform: 'triangle',
        startHz: 380,
        endHz: 140,
        durationSec: 0.28,
        gain: 0.036,
        filter: { type: 'lowpass', startHz: 1200, endHz: 420 },
      },
      { waveform: 'sine', startHz: 210, endHz: 115, durationSec: 0.32, gain: 0.028, delaySec: 0.06 },
    ],
    noise: { filterType: 'bandpass', freqHz: 2400, q: 2.0, durationSec: 0.34, gain: 0.036 },
    echoes: { count: 3, gapSec: 0.075, pitchRatio: 0.84, gainDecay: 0.72 },
  },
};

export function resolveDragonAttackKey(
  dragon: DragonType,
  form?: DragonForm,
  attack?: DragonAttackVariant,
): DragonAttackSoundKey {
  if (form) return form;
  if (dragon === 'fire' && attack === 'beam') return 'fireBeam';
  if (dragon === 'fire' && attack === 'wave') return 'fireWave';
  return dragon;
}
