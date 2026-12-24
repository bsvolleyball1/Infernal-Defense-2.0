import { expect, it } from 'vitest';
import { challengeAllowsDragon, challengeAllowsSpell, getMap, routesFor } from '../src/content/maps';
import { waveCountForLevel } from '../src/content/enemies';
import { colorForDragon, formsForColors } from '../src/content/dragon-forms';
import { positionAt } from '../src/content/path';
import { createDefenseState } from '../src/game/defense-state';
import { GameEngine } from '../src/game/engine';
import { canPlaceTower, entityPosition } from '../src/game/geometry';
import { SaveRepository } from '../src/services/storage';
import { recordJourneyResult } from '../src/game/journey';
import { towerUpgradeCost } from '../src/game/rules';
import type { DefenseBattle, DragonType, Level, Point } from '../src/game/types';

function playBattle(engine: GameEngine, level: Level): void {
  const map = getMap(level, 'defense-2');
  const types = (['fire', 'ice', 'poison'] as const).filter((type) => challengeAllowsDragon(map, type));
  const candidates: { point: Point; coverage: number }[] = [];
  for (let y = 25; y < map.height; y += 50)
    for (let x = 25; x < map.width; x += 50) {
      if (!canPlaceTower(engine.state, { x, y })) continue;
      let coverage = 0;
      for (const route of routesFor(map))
        for (let progress = 0; progress <= route.length - 1; progress += 0.25) {
          const [px, py] = positionAt(progress, { path: route });
          if (Math.hypot(px - x, py - y) < 132) coverage += 1 - progress / (route.length * 2);
        }
      candidates.push({ point: { x, y }, coverage });
    }
  candidates.sort((a, b) => b.coverage - a.coverage || a.point.y - b.point.y || a.point.x - b.point.x);
  let purchased = 0;
  const improve = () => {
    const placedCount = engine.state.towers.filter(Boolean).length;
    if (placedCount >= 3 || !candidates.some(({ point }) => canPlaceTower(engine.state, point))) {
      for (const [index, tower] of engine.state.towers.entries()) {
        if (!tower?.evolution || tower.level >= 3 || engine.state.gold < towerUpgradeCost(engine.state, tower))
          continue;
        engine.dispatch({ type: 'perch', index });
        const color = colorForDragon[tower.type];
        const form = formsForColors([...tower.evolution.colors, color])[0];
        engine.dispatch({ type: 'evolve', color, form });
      }
    }
    const type: DragonType = types[purchased % types.length];
    const candidate = candidates.find(({ point }) => canPlaceTower(engine.state, point));
    if (candidate) {
      const before = engine.state.towers.filter(Boolean).length;
      engine.dispatch({ type: 'choose', dragon: type });
      engine.dispatch({ type: 'place', point: candidate.point });
      if (engine.state.towers.filter(Boolean).length > before) purchased++;
    }
  };
  improve();
  improve();
  for (let step = 0; step < 120_000 && engine.state.phase !== 'won' && engine.state.phase !== 'lost'; step++) {
    if (step % 60 === 0) improve();
    if (engine.state.phase === 'ready') engine.dispatch({ type: 'startWave' });
    const carrier = engine.state.enemies.find((enemy) => enemy.carryingEgg !== null);
    if (engine.state.defense && engine.state.defense.mana >= 150 && (carrier || engine.state.enemies.length > 3)) {
      const preferred = carrier ? (['ice', 'fire', 'poison'] as const) : (['fire', 'ice', 'poison'] as const);
      const spell = preferred.find((value) => challengeAllowsSpell(map, value));
      if (spell) {
        const target = carrier ?? [...engine.state.enemies].sort((a, b) => b.progress - a.progress)[0];
        const [x, y] = entityPosition(engine.state, target);
        engine.dispatch({ type: 'spell', spell, point: { x, y } });
      }
    }
    engine.step(1000 / 60);
  }
  expect(
    engine.state.phase,
    `${level}: ended ${engine.state.phase} in wave ${engine.state.wave} with ` +
      `${engine.state.eggs.filter((egg) => egg.status !== 'escaped').length} eggs left`,
  ).toBe('won');
  expect(engine.state.wave).toBe(waveCountForLevel(level));
  expect(engine.state.bankedGold).toBeGreaterThan(0);
  const values = new Map<string, string>();
  const repository = new SaveRepository({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  });
  const journey = recordJourneyResult({ activeBattle: true, completedLevels: [] }, engine.state);
  expect(repository.saveSlot(0, engine.snapshot(), journey)).toEqual({ ok: true });
  expect(repository.readSlot(0).status).toBe('valid');
}

const baselineLevels: Level[] = ['tutorial', 'fireTrial', 'noPoisonTrial', 'noFireTrial', 'level1'];

/** Baseline levels (tutorial, easier trials, and level 1) clear all five waves with zero permanent ranks. */
it.each(baselineLevels)(
  'finishes all five %s waves without permanent ranks under the new rules',
  (level) => {
    playBattle(new GameEngine(createDefenseState(level, undefined, false, 'defense-2')), level);
  },
  20_000,
);

it('finishes all five poisonTrial waves once starter permanent ranks are unlocked', () => {
  const state = createDefenseState('poisonTrial', undefined, false, 'defense-2');
  state.defense.ranks.ice = [8, 8, 8, 0, 8];
  state.defense.ranks.poison = [8, 8, 8, 0, 0];
  state.defense.ranks.fire = [0, 0, 0, 8, 0];
  playBattle(new GameEngine(state), 'poisonTrial');
}, 20_000);

it('finishes all five iceTrial waves once starter permanent ranks are unlocked', () => {
  const state = createDefenseState('iceTrial', undefined, false, 'defense-2');
  state.defense.ranks.ice = [3, 3, 3, 0, 3];
  playBattle(new GameEngine(state), 'iceTrial');
}, 20_000);

it('finishes all five noIceTrial waves once starter permanent ranks are unlocked', () => {
  const state = createDefenseState('noIceTrial', undefined, false, 'defense-2');
  state.defense.ranks.fire = [3, 3, 3, 0, 3];
  state.defense.ranks.poison = [3, 3, 3, 0, 3];
  playBattle(new GameEngine(state), 'noIceTrial');
}, 20_000);

/** Campaign progression gradually ramps difficulty; replaying and spending earned gold clears through Ember Gauntlet. */
it('finishes the gradually scaling main campaign using banked progression gold', () => {
  const campaignLevels: Level[] = [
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
  let bankedGold = 0;
  let ranks: DefenseBattle['defense']['ranks'] = {
    fire: [0, 0, 0, 0, 0],
    ice: [0, 0, 0, 0, 0],
    poison: [0, 0, 0, 0, 0],
  };

  for (const level of campaignLevels) {
    const initial = createDefenseState(level, undefined, false, 'defense-2');
    initial.bankedGold = bankedGold;
    initial.defense.ranks = structuredClone(ranks);
    const upgrader = new GameEngine(initial);
    for (let pass = 0; pass < 12; pass++) {
      for (const [dragon, node] of [
        ['ice', 0],
        ['poison', 0],
        ['poison', 1],
        ['ice', 4],
        ['fire', 2],
        ['ice', 1],
        ['poison', 2],
        ['fire', 1],
        ['fire', 4],
        ['ice', 2],
      ] as const) {
        upgrader.dispatch({ type: 'buyPermanent', dragon, node });
      }
    }
    const battleState = createDefenseState(level, upgrader.state, false, 'defense-2');
    battleState.knownMonsters = [];
    const engine = new GameEngine(battleState);
    playBattle(engine, level);
    bankedGold = engine.state.bankedGold * 5;
    ranks = structuredClone(engine.state.defense!.ranks);
  }
}, 25_000);

it('continues beyond wave five in endless mode', () => {
  const engine = new GameEngine(createDefenseState('endless', undefined, false, 'defense-2'));
  engine.state.wave = 5;
  engine.state.phase = 'battle';
  engine.step(1000 / 60);
  expect(engine.state.phase).toBe('ready');
  engine.dispatch({ type: 'startWave' });
  expect(engine.state).toMatchObject({ activeLevel: 'endless', phase: 'battle', wave: 6 });
  expect(engine.state.spawnSchedule.length).toBeGreaterThan(0);
});
