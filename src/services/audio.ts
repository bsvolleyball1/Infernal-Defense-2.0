import type { DragonAttackVariant, DragonForm, DragonType, MonsterKind, SpellKind } from '../game/types';
import {
  dragonAttackRecipes,
  monsterDeathRecipes,
  resolveDragonAttackKey,
  spellRecipes,
  type SfxNoise,
  type SfxRecipe,
  type SfxTone,
} from './sfx-presets';

export interface AudioSettings {
  music: number;
  sound: number;
  quiet: boolean;
}

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

const maximumActiveVoices = 18;

/** One lazily unlocked Web Audio context dedicated to synthesized battle SFX. */
export class AudioService {
  private context: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayed = new Map<string, number>();
  private activeVoices = 0;
  private settings: AudioSettings = { music: 24, sound: 55, quiet: false };
  private paused = false;

  async unlock(): Promise<void> {
    if (typeof window === 'undefined' || document.hidden) return;
    const Constructor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Constructor) return;
    this.paused = false;
    try {
      if (!this.context) this.context = new Constructor();
      if (!this.paused && !document.hidden && this.context.state === 'suspended') await this.context.resume();
    } catch {
      // Unsupported or policy-blocked audio must not interrupt gameplay.
    }
  }

  setSettings(settings: AudioSettings): void {
    const volume = (value: number) => (Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0);
    this.settings = { music: volume(settings.music), sound: volume(settings.sound), quiet: settings.quiet };
  }

  play(dragon: DragonType, form?: DragonForm, attack?: DragonAttackVariant): void {
    const key = resolveDragonAttackKey(dragon, form, attack);
    this.triggerRecipe(`dragon:${key}`, dragonAttackRecipes[key]);
  }

  playMonsterDeath(monster: MonsterKind): void {
    this.triggerRecipe(`death:${monster}`, monsterDeathRecipes[monster]);
  }

  playSpell(spell: SpellKind): void {
    this.triggerRecipe(`spell:${spell}`, spellRecipes[spell]);
  }

  async suspend(): Promise<void> {
    this.paused = true;
    try {
      await this.context?.suspend();
    } catch {
      /* Browser audio policy. */
    }
  }

  async resume(): Promise<void> {
    if (typeof document !== 'undefined' && document.hidden) return;
    this.paused = false;
    // Resume never creates a context; first creation requires a user gesture.
    try {
      await this.context?.resume();
    } catch {
      /* Await next gesture. */
    }
  }

  private canPlay(cooldownKey: string, minIntervalSec: number): AudioContext | null {
    const context = this.context;
    if (!context || context.state !== 'running' || document.hidden || this.paused) return null;
    if (this.settings.quiet || this.settings.sound === 0 || this.activeVoices >= maximumActiveVoices) return null;
    const now = context.currentTime;
    const previous = this.lastPlayed.get(cooldownKey) ?? Number.NEGATIVE_INFINITY;
    if (now - previous < minIntervalSec) return null;
    this.lastPlayed.set(cooldownKey, now);
    return context;
  }

  private triggerRecipe(cooldownKey: string, recipe: SfxRecipe): void {
    const context = this.canPlay(cooldownKey, recipe.minIntervalSec);
    if (!context) return;
    const now = context.currentTime;
    const volumeScale = this.settings.sound / 100;
    try {
      for (const tone of recipe.tones) this.scheduleTone(context, now, tone, volumeScale, 1, 1);
      if (recipe.noise) this.scheduleNoise(context, now, recipe.noise, volumeScale);
      if (recipe.echoes && recipe.tones.length) this.scheduleEchoes(context, now, recipe, volumeScale);
    } catch {
      // A browser closing/suspending audio is harmless to the simulation.
    }
  }

  private scheduleEchoes(context: AudioContext, now: number, recipe: SfxRecipe, volumeScale: number): void {
    if (!recipe.echoes || !recipe.tones.length) return;
    const lead = recipe.tones[0];
    for (let step = 1; step <= recipe.echoes.count; step++) {
      this.scheduleTone(
        context,
        now + step * recipe.echoes.gapSec,
        lead,
        volumeScale,
        Math.pow(recipe.echoes.pitchRatio, step),
        Math.pow(recipe.echoes.gainDecay, step),
      );
    }
  }

  private scheduleTone(
    context: AudioContext,
    baseTime: number,
    tone: SfxTone,
    volumeScale: number,
    pitchScale: number,
    gainScale: number,
  ): void {
    const startAt = baseTime + (tone.delaySec ?? 0);
    const stopAt = startAt + tone.durationSec;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = tone.waveform;
    oscillator.frequency.setValueAtTime(Math.max(20, tone.startHz * pitchScale), startAt);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, tone.endHz * pitchScale), stopAt);
    gain.gain.setValueAtTime(Math.max(0.0005, tone.gain * gainScale * volumeScale), startAt);
    gain.gain.exponentialRampToValueAtTime(0.0005, stopAt);

    const filter = tone.filter ? this.createFilter(context, startAt, stopAt, tone.filter) : null;
    if (filter) {
      oscillator.connect(filter);
      filter.connect(gain);
    } else {
      oscillator.connect(gain);
    }
    gain.connect(context.destination);
    this.trackVoice(oscillator, filter ? [oscillator, filter, gain] : [oscillator, gain]);
    oscillator.start(startAt);
    oscillator.stop(stopAt + 0.01);
  }

  private scheduleNoise(context: AudioContext, baseTime: number, noise: SfxNoise, volumeScale: number): void {
    const buffer = this.ensureNoiseBuffer(context);
    const startAt = baseTime + (noise.delaySec ?? 0);
    const stopAt = startAt + noise.durationSec;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = noise.filterType;
    filter.frequency.setValueAtTime(noise.freqHz, startAt);
    if (noise.q !== undefined) filter.Q.setValueAtTime(noise.q, startAt);
    const gain = context.createGain();
    gain.gain.setValueAtTime(Math.max(0.0005, noise.gain * volumeScale), startAt);
    gain.gain.exponentialRampToValueAtTime(0.0005, stopAt);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    this.trackVoice(source, [source, filter, gain]);
    source.start(startAt);
    source.stop(stopAt + 0.01);
  }

  private createFilter(
    context: AudioContext,
    startAt: number,
    stopAt: number,
    spec: NonNullable<SfxTone['filter']>,
  ): BiquadFilterNode {
    const filter = context.createBiquadFilter();
    filter.type = spec.type;
    filter.frequency.setValueAtTime(spec.startHz, startAt);
    if (spec.endHz !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, spec.endHz), stopAt);
    if (spec.q !== undefined) filter.Q.setValueAtTime(spec.q, startAt);
    return filter;
  }

  private ensureNoiseBuffer(context: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.max(1, Math.floor(context.sampleRate * 0.4));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) channel[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return buffer;
  }

  private trackVoice(node: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    this.activeVoices++;
    node.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (const part of nodes) part.disconnect();
    };
  }
}
