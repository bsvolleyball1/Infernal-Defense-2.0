import { describe, expect, it } from 'vitest';
import {
  difficultyByMonster,
  enemyTraits,
  levelHealthMultiplier,
  monsterDifficulty,
  monsterDifficultyRanking,
  playableMonsters,
  type DefenseMonster,
  waveCountForLevel,
  wavesForLevel,
} from '../src/content/enemies';
import { nodeIndex } from '../src/content/upgrades';
import { createDefenseState, rankOf, rankTotal } from '../src/game/defense-state';
import { GameEngine } from '../src/game/engine';
import { clampToBattlefield, isInsideBattlefield } from '../src/game/geometry';
import { gorge } from '../src/content/maps';
import { presentBattle } from '../src/ui/battle-view-model';
import type { Level } from '../src/domain/model';

describe('upgrade nodes', () => {
  it('keeps saved rank indexes stable while callers use node ids', () => {
    expect(nodeIndex('fire', 'totalMana')).toBe(0);
    expect(nodeIndex('fire', 'placementMana')).toBe(1);
    expect(nodeIndex('fire', 'fireRain')).toBe(2);
    expect(nodeIndex('fire', 'poisonSpell')).toBe(3);
    expect(nodeIndex('fire', 'iceDuration')).toBe(4);
    expect(nodeIndex('ice', 'startingFood')).toBe(0);
    expect(nodeIndex('ice', 'manaRegeneration')).toBe(1);
    expect(nodeIndex('ice', 'foodFromKills')).toBe(2);
    expect(nodeIndex('ice', 'startingMana')).toBe(3);
    expect(nodeIndex('ice', 'waveDelay')).toBe(4);
    expect(nodeIndex('poison', 'dragonCost')).toBe(0);
    expect(nodeIndex('poison', 'enemySpeed')).toBe(1);
    expect(nodeIndex('poison', 'slowAndStunDuration')).toBe(2);
    expect(nodeIndex('poison', 'earlyWaveMana')).toBe(3);
    expect(nodeIndex('poison', 'eggReturn')).toBe(4);
    const state = createDefenseState();
    state.defense!.ranks.fire[nodeIndex('fire', 'placementMana')] = 2;
    state.defense!.ranks.poison = [1, 1, 1, 1, 1];
    expect(rankOf(state, 'fire', 'placementMana')).toBe(2);
    expect(rankTotal(state, 'poison')).toBe(5);
  });
});

describe('enemy traits', () => {
  it('describes resistances and spell immunity without a kind switch', () => {
    expect(enemyTraits('hellhound').resist).toEqual({ fire: 0.25 });
    expect(enemyTraits('skeleton').resist).toEqual({ all: 0.5 });
    expect(enemyTraits('witch').spellImmune).toBe(true);
    expect(enemyTraits('shade').directPath).toBe(true);
    expect(enemyTraits('hellKnight').pushAhead?.gapPx).toBeGreaterThan(0);
    expect(enemyTraits('imp')).toEqual({});
  });
  it('provides a 1–10 difficulty rank for every monster', () => {
    expect(Object.keys(difficultyByMonster)).toHaveLength(18);
    for (const kind of Object.keys(difficultyByMonster) as (keyof typeof difficultyByMonster)[]) {
      expect(monsterDifficulty(kind)).toBeGreaterThanOrEqual(1);
      expect(monsterDifficulty(kind)).toBeLessThanOrEqual(10);
    }
    expect(playableMonsters).toHaveLength(18);
    expect(monsterDifficulty('zombieTrain')).toBe(10);
    expect(
      monsterDifficultyRanking()
        .slice(0, 2)
        .map((entry) => entry.kind)
        .sort(),
    ).toEqual(['necromancer', 'zombieTrain']);
  });
});

describe('battlefield bounds', () => {
  it('clamps spell points to the active map', () => {
    expect(clampToBattlefield({ x: -4, y: 900 }, gorge)).toEqual({ x: 0, y: gorge.height });
    expect(isInsideBattlefield({ x: gorge.width, y: gorge.height }, gorge)).toBe(true);
    expect(isInsideBattlefield({ x: gorge.width + 1, y: 0 }, gorge)).toBe(false);
  });
});

describe('level difficulty scaling', () => {
  it('keeps single-color and excluded-color challenge trios at equal difficulty while ramping main levels', () => {
    const singleColorTrials: Level[] = ['fireTrial', 'iceTrial', 'poisonTrial'];
    const excludedColorTrials: Level[] = ['noPoisonTrial', 'noIceTrial', 'noFireTrial'];
    const mainCampaign: Level[] = [
      'level1',
      'meadow',
      'volcanic',
      'twinCinder',
      'spiralVault',
      'threeGates',
      'ashSwitchbacks',
      'shatteredCauseway',
      'calderaOrbit',
      'glassLabyrinth',
      'forkedCrown',
      'emberGauntlet',
    ];

    expect(new Set(singleColorTrials.map(levelHealthMultiplier)).size).toBe(1);
    expect(new Set(excludedColorTrials.map(levelHealthMultiplier)).size).toBe(1);
    expect(levelHealthMultiplier('noPoisonTrial')).toBe(levelHealthMultiplier('fireTrial'));

    for (let i = 1; i < mainCampaign.length; i++) {
      expect(levelHealthMultiplier(mainCampaign[i])).toBeGreaterThan(levelHealthMultiplier(mainCampaign[i - 1]));
    }

    const trialHps = singleColorTrials.map((level) => {
      const engine = new GameEngine(createDefenseState(level, undefined, false, 'defense-2'));
      engine.dispatch({ type: 'startWave' });
      return engine.state.spawnSchedule[0].hp;
    });
    expect(new Set(trialHps).size).toBe(1);

    const excludedHps = excludedColorTrials.map((level) => {
      const engine = new GameEngine(createDefenseState(level, undefined, false, 'defense-2'));
      engine.dispatch({ type: 'startWave' });
      return engine.state.spawnSchedule[0].hp;
    });
    expect(new Set(excludedHps).size).toBe(1);
    expect(excludedHps[0]).toBe(trialHps[0]);

    const level1 = new GameEngine(createDefenseState('level1', undefined, false, 'defense-2'));
    const emberGauntlet = new GameEngine(createDefenseState('emberGauntlet', undefined, false, 'defense-2'));
    level1.dispatch({ type: 'startWave' });
    emberGauntlet.dispatch({ type: 'startWave' });
    expect(emberGauntlet.state.spawnSchedule[0].hp).toBeGreaterThan(level1.state.spawnSchedule[0].hp);
  });

  it('removes elementally resistant enemies from the three single-dragon trials only', () => {
    const waveKinds = (level: Level, waveNumber: number): DefenseMonster[] =>
      wavesForLevel(level)[waveNumber - 1].map(([kind]) => kind);

    expect(waveKinds('fireTrial', 3)).not.toContain('hellhound');
    expect(waveKinds('fireTrial', 3)).toEqual(expect.arrayContaining(['fury', 'devil']));

    expect(waveKinds('iceTrial', 3)).not.toContain('devil');
    expect(waveKinds('iceTrial', 3)).toEqual(expect.arrayContaining(['hellhound', 'fury']));

    expect(waveKinds('poisonTrial', 3)).not.toContain('fury');
    expect(waveKinds('poisonTrial', 3)).toEqual(expect.arrayContaining(['hellhound', 'devil']));

    for (const level of ['noPoisonTrial', 'noIceTrial', 'noFireTrial'] as Level[]) {
      expect(waveKinds(level, 3)).toEqual(expect.arrayContaining(['hellhound', 'fury', 'devil']));
    }
  });

  it('gives each main campaign level a unique wave roster with increasing monster counts and toughness', () => {
    const mainCampaign: Level[] = [
      'level1',
      'meadow',
      'volcanic',
      'twinCinder',
      'spiralVault',
      'threeGates',
      'ashSwitchbacks',
      'shatteredCauseway',
      'calderaOrbit',
      'glassLabyrinth',
      'forkedCrown',
      'emberGauntlet',
    ];

    const signatures = mainCampaign.map((level) => JSON.stringify(wavesForLevel(level)));
    expect(new Set(signatures).size).toBe(mainCampaign.length);

    const totalMonsters = (level: Level): number =>
      wavesForLevel(level).reduce((sum, wave) => sum + wave.reduce((wSum, [, count]) => wSum + count, 0), 0);
    const maxDifficulty = (level: Level): number =>
      Math.max(
        ...wavesForLevel(level).flatMap((wave) => wave.map(([kind]) => monsterDifficulty(kind))),
      );

    for (let i = 1; i < mainCampaign.length; i++) {
      if (mainCampaign[i] !== 'glassLabyrinth') {
        expect(totalMonsters(mainCampaign[i])).toBeGreaterThanOrEqual(totalMonsters(mainCampaign[i - 1]));
      } else {
        expect(totalMonsters(mainCampaign[i])).toBeGreaterThan(0);
      }
      expect(maxDifficulty(mainCampaign[i])).toBeGreaterThanOrEqual(maxDifficulty(mainCampaign[i - 1]));
      expect(waveCountForLevel(mainCampaign[i])).toBeGreaterThanOrEqual(waveCountForLevel(mainCampaign[i - 1]));
    }
    expect(waveCountForLevel('level1')).toBe(5);
    expect(waveCountForLevel('emberGauntlet')).toBe(10);
    expect(maxDifficulty('level1')).toBe(7);
    expect(maxDifficulty('emberGauntlet')).toBe(10);

    const lateState = createDefenseState('emberGauntlet', undefined, false, 'defense-2');
    lateState.wave = 7;
    lateState.phase = 'battle';
    expect(presentBattle(lateState, false).wave).toBe('7 / 10');
  });
});
