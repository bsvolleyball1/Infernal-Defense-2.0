import { describe, expect, it } from 'vitest';
import { dragonForms } from '../src/content/dragon-forms';
import { playableMonsters } from '../src/content/enemies';
import { applyDamage } from '../src/game/damage';
import { tickDefenseTowers } from '../src/game/defense-combat';
import { createDefenseState } from '../src/game/defense-state';
import { createEnemy } from '../src/game/enemy-factory';
import { tickEnemyAbilities } from '../src/game/enemy-abilities';
import { createEvolutionTower } from '../src/game/evolution';
import { castSpell } from '../src/game/spells';
import type { DragonForm, GameEvent } from '../src/game/types';
import { applyEngineEvents } from '../src/app/engine-events';
import { AudioService } from '../src/services/audio';
import {
  dragonAttackRecipes,
  monsterDeathRecipes,
  resolveDragonAttackKey,
  spellRecipes,
} from '../src/services/sfx-presets';

describe('unique SFX presets and simulation events', () => {
  it('defines a distinct recipe for every dragon attack and every monster death', () => {
    const dragonSignatures = Object.values(dragonAttackRecipes).map((recipe) =>
      JSON.stringify({
        tones: recipe.tones,
        noise: recipe.noise ?? null,
        echoes: recipe.echoes ?? null,
      }),
    );
    expect(Object.keys(dragonAttackRecipes)).toHaveLength(5 + Object.keys(dragonForms).length);
    expect(new Set(dragonSignatures).size).toBe(Object.keys(dragonAttackRecipes).length);

    for (const form of Object.keys(dragonForms) as DragonForm[]) {
      expect(resolveDragonAttackKey('fire', form)).toBe(form);
    }
    expect(resolveDragonAttackKey('fire', undefined, 'beam')).toBe('fireBeam');
    expect(resolveDragonAttackKey('fire', undefined, 'wave')).toBe('fireWave');
    expect(resolveDragonAttackKey('ice')).toBe('ice');

    const monsterSignatures = playableMonsters.map((kind) => JSON.stringify(monsterDeathRecipes[kind]));
    expect(new Set(monsterSignatures).size).toBe(playableMonsters.length);
  });

  it('emits unique attack sounds across evolved dragon forms and defense fire beams/waves', () => {
    const state = createDefenseState('level1', undefined, false, 'defense-1');
    state.phase = 'battle';
    state.enemies = [createEnemy(state, 'demon', 500, 0.01, 1)];
    state.towers[0] = { type: 'fire', level: 1, cooldown: 0 };

    const beamEvents: GameEvent[] = [];
    tickDefenseTowers(state, 16, beamEvents);
    expect(beamEvents).toContainEqual({ type: 'sound', dragon: 'fire', attack: 'beam' });

    state.towers[0] = { type: 'fire', level: 5, cooldown: 0 };
    const waveEvents: GameEvent[] = [];
    tickDefenseTowers(state, 16, waveEvents);
    expect(waveEvents).toContainEqual({ type: 'sound', dragon: 'fire', attack: 'wave' });

    const evolved = createDefenseState('level1', undefined, false, 'defense-2');
    evolved.phase = 'battle';
    evolved.enemies = [createEnemy(evolved, 'demon', 500, 0.01, 1)];
    const spot = { x: 90, y: 202 };

    for (const [form, dragon] of [
      ['red', 'fire'],
      ['white', 'fire'],
      ['blue2', 'ice'],
      ['sun', 'fire'],
      ['turquoise', 'poison'],
    ] as const) {
      const tower = createEvolutionTower(dragon, spot);
      tower.evolution = {
        colors: form === 'red' ? ['red'] : form === 'blue2' ? ['blue', 'blue'] : ['red', 'blue', 'yellow'],
        form,
      };
      evolved.towers[0] = tower;
      const formEvents: GameEvent[] = [];
      tickDefenseTowers(evolved, 16, formEvents);
      expect(formEvents).toContainEqual({ type: 'sound', dragon, form });
    }

    const blue3 = createEvolutionTower('ice', spot);
    blue3.evolution = { colors: ['blue', 'blue', 'blue'], form: 'blue3' };
    evolved.towers[0] = blue3;
    const burstEvents: GameEvent[] = [];
    tickDefenseTowers(evolved, 16, burstEvents);
    tickDefenseTowers(evolved, 150, burstEvents);
    tickDefenseTowers(evolved, 150, burstEvents);
    expect(burstEvents.filter((e) => e.type === 'sound' && e.form === 'blue3')).toHaveLength(3);
  });

  it('emits deathSound only when monsters actually die and routes events cleanly', () => {
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.phase = 'battle';
    const gargoyle = createEnemy(state, 'gargoyle', 50, 0.2, 1);
    const hellKnight = createEnemy(state, 'hellKnight', 100, 0.4, 2);
    state.enemies = [gargoyle, hellKnight];

    const earlyEvents: GameEvent[] = [];
    applyDamage(state, gargoyle, 200, 'fire', earlyEvents);
    expect(earlyEvents.some((e) => e.type === 'deathSound')).toBe(false);

    tickEnemyAbilities(state, gargoyle, 2100, earlyEvents);
    expect(earlyEvents).toContainEqual({ type: 'deathSound', monster: 'gargoyle' });

    const knightEvents: GameEvent[] = [];
    applyDamage(state, hellKnight, 150, 'fire', knightEvents);
    expect(knightEvents).toContainEqual({ type: 'deathSound', monster: 'hellKnight' });

    const playedAttacks: string[] = [];
    const playedSpells: string[] = [];
    const playedDeaths: string[] = [];
    applyEngineEvents(
      [
        { type: 'sound', dragon: 'fire', form: 'purple' },
        { type: 'spellSound', spell: 'ice' },
        { type: 'deathSound', monster: 'hellKnight' },
      ],
      {
        bestiary: { record: () => false },
        notify: () => {},
        playSound: (dragon, form, attack) => playedAttacks.push(`${dragon}:${form ?? attack ?? 'base'}`),
        playSpellSound: (spell) => playedSpells.push(spell),
        playMonsterDeath: (monster) => playedDeaths.push(monster),
        onResult: () => {},
      },
    );
    expect(playedAttacks).toEqual(['fire:purple']);
    expect(playedSpells).toEqual(['ice']);
    expect(playedDeaths).toEqual(['hellKnight']);
  });

  it('defines distinct SFX recipes and emits spellSound for fire rain, freeze, and poison spells', () => {
    const spellSignatures = (['fire', 'ice', 'poison'] as const).map((spell) =>
      JSON.stringify({
        tones: spellRecipes[spell].tones,
        noise: spellRecipes[spell].noise ?? null,
        echoes: spellRecipes[spell].echoes ?? null,
      }),
    );
    expect(new Set(spellSignatures).size).toBe(3);

    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.phase = 'battle';
    state.defense.mana = 500;
    expect(castSpell(state, 'ice', undefined)).toEqual([{ type: 'message', text: 'No monsters on the map' }]);

    state.enemies = [createEnemy(state, 'imp', 100, 0.2, 1)];
    const iceEvents = castSpell(state, 'ice', undefined);
    const fireEvents = castSpell(state, 'fire', { x: 200, y: 200 });
    const poisonEvents = castSpell(state, 'poison', { x: 220, y: 200 });

    expect(iceEvents).toContainEqual({ type: 'spellSound', spell: 'ice' });
    expect(fireEvents).toContainEqual({ type: 'spellSound', spell: 'fire' });
    expect(poisonEvents).toContainEqual({ type: 'spellSound', spell: 'poison' });
    expect(castSpell(state, 'fire', { x: 200, y: 200 })).toEqual([]);
  });

  it('unlocks AudioService without starting continuous background music oscillators', async () => {
    let oscillatorCount = 0;
    const makeParam = () => ({
      value: 0,
      setValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      setTargetAtTime: () => {},
    });
    const fakeContext = {
      state: 'running',
      currentTime: 10,
      sampleRate: 44100,
      destination: {},
      resume: async () => {},
      suspend: async () => {},
      createGain: () => ({ gain: makeParam(), connect: () => {}, disconnect: () => {} }),
      createBiquadFilter: () => ({
        type: 'lowpass',
        frequency: makeParam(),
        Q: makeParam(),
        connect: () => {},
        disconnect: () => {},
      }),
      createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
      createBufferSource: () => ({
        buffer: null,
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
        onended: null,
      }),
      createOscillator: () => {
        oscillatorCount++;
        return {
          type: 'sine',
          frequency: makeParam(),
          connect: () => {},
          disconnect: () => {},
          start: () => {},
          stop: () => {},
          onended: null,
        };
      },
    };
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;
    Object.assign(globalThis, {
      window: {
        AudioContext: class {
          constructor() {
            return fakeContext;
          }
        },
      },
      document: { hidden: false },
    });
    try {
      const audio = new AudioService();
      await audio.unlock();
      expect(oscillatorCount).toBe(0);
      audio.play('fire', 'purple');
      const afterDragon = oscillatorCount;
      expect(afterDragon).toBeGreaterThan(0);
      audio.playSpell('fire');
      audio.playSpell('ice');
      audio.playSpell('poison');
      expect(oscillatorCount).toBeGreaterThan(afterDragon);
    } finally {
      Object.assign(globalThis, { window: originalWindow, document: originalDocument });
    }
  });
});
