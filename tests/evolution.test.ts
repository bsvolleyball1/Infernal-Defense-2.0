import { describe, expect, it } from 'vitest';
import {
  dragonFormRecipes,
  dragonForms,
  formsForColors,
  colorForDragon,
  dragonTypeForColor,
} from '../src/content/dragon-forms';
import { battlefields, getMap, challengeAllowsDragon } from '../src/content/maps';
import { isTowerGridCellBlocked, towerGridCellAt, towerGridCellSize } from '../src/content/tower-grid';
import { nodeIndex } from '../src/content/upgrades';
import { createDefenseState, levelCap, nextBattle, rankTotal } from '../src/game/defense-state';
import { GameEngine, createInitialState } from '../src/game/engine';
import { createEnemy } from '../src/game/enemy-factory';
import { createEvolutionTower } from '../src/game/evolution';
import { canPlaceTower, entityPosition, isClearTowerPosition } from '../src/game/geometry';
import { defenseRange, tickDefenseTowers, tickDefenseProjectiles } from '../src/game/defense-combat';
import { formInterval } from '../src/game/evolution-combat';
import { applyDamage, dragonDamageMultiplier } from '../src/game/damage';
import { tickEnemyAbilities } from '../src/game/enemy-abilities';
import { castSpell, tickSpells } from '../src/game/spells';
import { moveEnemy, dropEgg } from '../src/game/eggs';
import { defeatEnemy } from '../src/game/rewards';
import { dragonPlacementCost, towerSaleRefund, towerUpgradeCost } from '../src/game/rules';
import { towerBonus } from '../src/game/tower-bonuses';
import { SaveRepository } from '../src/services/storage';
import { presentBattle, presentPlacement } from '../src/ui/battle-view-model';
import { presentDirectUpgradeChoices, presentEvolutionChoices } from '../src/ui/evolution-view-model';
import type { DefenseBattle, DragonColor, DragonForm, Level } from '../src/game/types';

// Expected color paths are the intended gameplay catalog, independent of the resolver.
const paths: [DragonColor[], DragonForm[]][] = [
  [['red'], ['red']],
  [['blue'], ['blue']],
  [['yellow'], ['yellow']],
  [['red', 'red'], ['red2']],
  [['red', 'blue'], ['purple']],
  [['red', 'yellow'], ['orange']],
  [['blue', 'blue'], ['blue2']],
  [['blue', 'yellow'], ['green']],
  [['yellow', 'yellow'], ['yellow2']],
  [['red', 'red', 'red'], ['red3']],
  [['red', 'red', 'blue'], ['bloodRed']],
  [['red', 'red', 'yellow'], ['pink']],
  [['blue', 'blue', 'blue'], ['blue3']],
  [['blue', 'blue', 'red'], ['black']],
  [['blue', 'blue', 'yellow'], ['gray']],
  [['yellow', 'yellow', 'yellow'], ['yellow3']],
  [['red', 'yellow', 'yellow'], ['sun']],
  [['blue', 'yellow', 'yellow'], ['turquoise']],
  [['red', 'blue', 'yellow'], ['white']],
];
const forms = [...new Set(paths.flatMap(([, values]) => values))];
function permutations<T>(items: T[]): T[][] {
  return items.length <= 1
    ? [items]
    : items.flatMap((item, i) => permutations(items.filter((_, j) => j !== i)).map((rest) => [item, ...rest]));
}
function storage() {
  const values = new Map<string, string>();
  const repo = new SaveRepository({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  });
  return { repo, values };
}
function fresh(level: Level = 'level1', sandbox = false) {
  return createDefenseState(level, undefined, sandbox, 'defense-2');
}
function battle(form: DragonForm = 'red'): DefenseBattle {
  const state = fresh();
  const colors = paths.find(([, names]) => names.includes(form))![0];
  const tower = createEvolutionTower(dragonTypeForColor[colors[0]], { x: 75, y: 225 });
  tower.evolution = { colors: [...colors], form };
  tower.level = colors.length;
  state.towers[0] = tower;
  state.selected = 0;
  state.phase = 'battle';
  state.wave = 1;
  state.enemies = [1, 1.03, 1.06].map((progress) => createEnemy(state, 'demon', 10000, 0.01, progress));
  state.enemiesSummoned = state.enemies.length;
  return state;
}

describe('evolution catalog and transactions', () => {
  it('documents every dragon form and keeps 19 unique forms', () => {
    expect(Object.keys(dragonForms)).toHaveLength(19);
    expect(Object.keys(dragonFormRecipes)).toHaveLength(19);
    expect(dragonFormRecipes.white).toEqual([['blue', 'red', 'yellow']]);
  });
  it('contains exactly the 19 intended forms', () => {
    expect(forms).toHaveLength(19);
    expect(Object.keys(dragonForms).sort()).toEqual([...forms].sort());
  });
  it.each(paths.filter(([colors]) => colors.length > 1))('resolves every ordering of %j', (colors, expected) => {
    for (const order of permutations(colors)) expect(formsForColors(order)).toEqual(expected);
  });
  it.each(paths.filter(([colors]) => colors.length > 1))('purchases the legal paths for %j', (colors, expected) => {
    for (const form of expected) {
      // Tier-three evolutions are not possible on the three base maps.
      if (colors.length === 3) continue;
      const engine = new GameEngine(fresh('level1', true));
      engine.dispatch({ type: 'choose', dragon: dragonTypeForColor[colors[0]] });
      engine.dispatch({ type: 'place', point: { x: 75, y: 225 } });
      const second = formsForColors(colors.slice(0, 2))[0];
      engine.dispatch({ type: 'evolve', color: colors[1], form: second });
      if (colors.length === 3) engine.dispatch({ type: 'evolve', color: colors[2], form });
      expect(engine.state.towers[0]).toMatchObject({
        level: colors.length,
        evolution: { colors: [...colors].sort(), form },
      });
      expect(engine.state.gold).toBe(120);
    }
  });
  it('shows every tier 3 catalog choice for Purple by mix color', () => {
    for (const [color, level, expected] of [
      ['red', 'fireTrial', ['bloodRed']],
      ['blue', 'noPoisonTrial', ['black']],
      ['yellow', 'noFireTrial', ['white']],
    ] as const) {
      const state = battle('purple');
      state.activeLevel = level;
      state.gold = 1000;
      const choices = presentEvolutionChoices(state).find((choice) => choice.color === color);
      expect(choices?.forms.map((form) => form.form).sort()).toEqual([...expected].sort());
    }
    const blightless = battle('purple');
    blightless.activeLevel = 'noPoisonTrial';
    blightless.gold = 1000;
    expect(
      presentDirectUpgradeChoices(blightless)
        .map((choice) => choice.form)
        .sort(),
    ).toEqual(['black', 'bloodRed'].sort());
  });
  it('invalid or unaffordable choices change neither currency nor state', () => {
    const engine = new GameEngine(battle('red'));
    const before = engine.snapshot();
    expect(engine.dispatch({ type: 'evolve', color: 'blue', form: 'white' })).toEqual([]);
    expect(engine.state).toEqual(before);
    engine.state.gold = 0;
    expect(engine.dispatch({ type: 'evolve', color: 'blue', form: 'purple' })).toEqual([]);
    expect(engine.state.towers[0]?.level).toBe(1);
    expect(engine.dispatch({ type: 'upgrade' })).toEqual([]);
  });
  it('preserves historical upgrade commands and changes rules only at a new battle', () => {
    const old = createDefenseState();
    old.towers[0] = { type: 'fire', level: 2, cooldown: 123, position: { x: 90, y: 202 } };
    old.defense.ranks.fire[1] = 3;
    old.gold = 500;
    old.bankedGold = 123;
    const engine = new GameEngine(old);
    engine.state.selected = 0;
    engine.dispatch({ type: 'upgrade' });
    expect(engine.state.towers[0]?.level).toBe(3);
    const next = nextBattle(engine.state, 'meadow');
    expect(next.defense.ruleset).toBe('defense-2');
    expect(next.bankedGold).toBe(123);
    expect(next.defense.ranks).toEqual(old.defense.ranks);
    expect(next.towers.every((tower) => tower === null)).toBe(true);
    const { repo } = storage();
    expect(repo.saveSlot(0, engine.state)).toEqual({ ok: true });
    const read = repo.readSlot(0);
    expect(read.status === 'valid' && read.data.state).toEqual(engine.state);
  });
  it('purchases all five nodes on Red, Blue, and Yellow trees using 30 + rank * 20', () => {
    const state = fresh();
    state.bankedGold = 1000;
    const engine = new GameEngine(state);
    for (const dragon of ['fire', 'ice', 'poison'] as const) {
      for (let node = 0; node < 5; node++) engine.dispatch({ type: 'buyPermanent', dragon, node });
    }
    expect(engine.state.bankedGold).toBe(1000 - 15 * 30);
    expect(engine.state.defense!.ranks).toEqual({
      fire: [1, 1, 1, 1, 1],
      ice: [1, 1, 1, 1, 1],
      poison: [1, 1, 1, 1, 1],
    });
    expect(rankTotal(engine.state, 'fire')).toBe(5);
    expect(rankTotal(engine.state, 'ice')).toBe(5);
    expect(rankTotal(engine.state, 'poison')).toBe(5);
  });
});

describe('grid placement and historical geometry', () => {
  it('keeps buildable space near every Endless gate and uses only damage, range, and mana bonuses', () => {
    const layout = {
      version: 1 as const,
      width: 800,
      height: 600,
      insets: { left: 50, right: 50, top: 50, bottom: 50 },
    };
    for (const level of Object.keys(battlefields) as Level[]) {
      expect(
        getMap(level, 'defense-2', layout).bonusAreas.map(({ kind }) => kind),
        `Mobile ${level} bonus kinds`,
      ).toEqual(getMap(level, 'defense-2').bonusAreas.map(({ kind }) => kind));
    }

    const maps = [getMap('endless', 'defense-2'), getMap('endless', 'defense-2', layout)];
    for (const map of maps)
      expect(map.bonusAreas.map(({ kind }) => kind).sort()).toEqual(['damage', 'damage', 'mana', 'range', 'range']);

    const map = maps[1];
    if (!map) throw new Error('Expected the mobile Endless map.');
    const bounds = map.placementBounds;
    if (!bounds) throw new Error('Expected mobile Endless placement bounds.');
    const cells = [];
    for (let y = towerGridCellSize / 2; y < map.height; y += towerGridCellSize)
      for (let x = towerGridCellSize / 2; x < map.width; x += towerGridCellSize) {
        const cell = towerGridCellAt(map, { x, y });
        if (
          cell &&
          cell.width === towerGridCellSize &&
          cell.height === towerGridCellSize &&
          !isTowerGridCellBlocked(map, cell)
        )
          cells.push({ x, y });
      }

    expect(cells.length).toBeGreaterThan(50);
    for (const [routeIndex, route] of [map.path, ...map.forks].entries()) {
      const entry = route.find(
        ([x, y]) => x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom,
      );
      if (!entry) throw new Error(`Route ${routeIndex} has no entrance inside the placement bounds.`);
      expect(
        cells.some(({ x, y }) => Math.hypot(x - entry[0], y - entry[1]) <= 100),
        `Route ${routeIndex} at ${entry}; ${cells.length} available cells`,
      ).toBe(true);
    }
  });

  it.each(Object.keys(battlefields) as Level[])('saves every allowed cell and all bonuses on %s', (level) => {
    const engine = new GameEngine(fresh(level, true)),
      map = getMap(level, 'defense-2');
    const type = (['fire', 'ice', 'poison'] as const).find((value) => challengeAllowsDragon(map, value))!;
    for (let y = 25; y < map.height; y += 50)
      for (let x = 25; x < map.width; x += 50) {
        const point = { x, y };
        if (!canPlaceTower(engine.state, point)) continue;
        engine.dispatch({ type: 'choose', dragon: type });
        engine.dispatch({ type: 'place', point: { x: x + 3, y: y + 2 } });
        expect(engine.state.towers[engine.state.selected!]?.position).toEqual(point);
        expect(canPlaceTower(engine.state, point)).toBe(false);
      }
    expect(engine.state.towers.filter(Boolean).length).toBeGreaterThan(30);
    for (const area of map.bonusAreas) {
      const index = engine.state.towers.findIndex(
        (tower) => tower?.position?.x === area.x && tower.position.y === area.y,
      );
      expect(index, `${level} ${area.kind}`).toBeGreaterThanOrEqual(0);
      expect(towerBonus(engine.state, index)?.kind).toBe(area.kind);
    }
    const { repo } = storage();
    expect(repo.saveSlot(0, engine.state)).toEqual({ ok: true });
    expect(repo.readSlot(0).status).toBe('valid');
  });
  it('accepts new cell centers near roads while retaining old position validation', () => {
    const point = { x: 125, y: 225 };
    expect(isClearTowerPosition(point, getMap('level1'))).toBe(false);
    const engine = new GameEngine(fresh());
    engine.dispatch({ type: 'choose', dragon: 'ice' });
    engine.dispatch({ type: 'place', point });
    expect(engine.state.towers[0]?.position).toEqual(point);
    expect(storage().repo.saveSlot(0, engine.state)).toEqual({ ok: true });
    expect(getMap('level1').bonusAreas[0]).toMatchObject({ x: 240, y: 245 });
    expect(getMap('level1', 'defense-2').bonusAreas[0]).toMatchObject({ x: 225, y: 25 });
  });
  it('rejects partial rows, non-finite points, blocked roads and perch bypasses', () => {
    const engine = new GameEngine(fresh());
    engine.dispatch({ type: 'choose', dragon: 'fire' });
    for (const point of [
      { x: 25, y: 415 },
      { x: NaN, y: 25 },
      { x: 25, y: Infinity },
      { x: 350, y: 315 },
      { x: -1, y: 25 },
    ]) {
      engine.dispatch({ type: 'place', point });
      expect(engine.state.towers.every((tower) => tower === null)).toBe(true);
    }
    expect(towerGridCellAt(getMap('level1'), { x: NaN, y: 0 })).toBeNull();
    expect(engine.dispatch({ type: 'perch', index: 0 })).toEqual([]);
    expect(engine.state.gold).toBe(120);
  });
  it('uses exactly the same snapped preview and placement', () => {
    const state = fresh();
    state.chosen = 'fire';
    expect(presentPlacement(state, { x: 73, y: 222 })).toMatchObject({ x: 75, y: 225, valid: true });
  });
  it('rejects overlapping grid towers in saves', () => {
    const state = fresh();
    state.towers[0] = createEvolutionTower('fire', { x: 75, y: 225 });
    state.towers[1] = createEvolutionTower('ice', { x: 75, y: 225 });
    expect(storage().repo.saveSlot(0, state).ok).toBe(false);
  });
});

describe('evolved combat and exact persistence', () => {
  it('balances Tier 1 and beam sustained DPS while giving beams a discrete 100 ms fire rate', () => {
    const sustainedDps = (form: DragonForm) => (dragonForms[form].damage * 1000) / dragonForms[form].interval;
    expect([sustainedDps('red'), sustainedDps('blue'), sustainedDps('yellow')]).toEqual([8, 15, 10]);
    expect([sustainedDps('red2'), sustainedDps('red3'), sustainedDps('bloodRed'), sustainedDps('white')]).toEqual([
      15, 18, 35, 20,
    ]);
    for (const form of ['red', 'red2', 'red3', 'bloodRed', 'white'] as const) {
      expect(dragonForms[form].interval).toBe(100);
    }
  });

  it('scales Red damage, Yellow rate of fire, and Blue range per component', () => {
    const state = fresh();
    state.defense.ranks.fire = [4, 3, 2, 1, 0]; // 10 Red ranks (+10% per Red component)
    state.defense.ranks.poison = [5, 2, 1, 2, 0]; // 10 Yellow ranks (+10% per Yellow component)
    state.defense.ranks.ice = [6, 2, 1, 1, 0]; // 10 Blue ranks (+10% per Blue component)

    const makeTower = (form: DragonForm, colors: DragonColor[], starter: 'fire' | 'ice' | 'poison') => {
      const tower = createEvolutionTower(starter, { x: 75, y: 225 });
      tower.evolution = { colors, form };
      tower.level = colors.length;
      return tower;
    };

    // Turquoise = 2 Yellow + 1 Blue -> +20% rate of fire, +10% range, +0% Red damage
    const turquoise = makeTower('turquoise', ['blue', 'yellow', 'yellow'], 'ice');
    expect(dragonDamageMultiplier(state, turquoise)).toBeCloseTo(1);
    expect(formInterval(state, turquoise)).toBeCloseTo(1500 / 1.2);
    state.towers[0] = turquoise;
    expect(defenseRange(state, turquoise, 0)).toBeCloseTo(150 * 1.1);

    // Red 3 = 3 Red -> +30% Red damage; White = 1 Red + 1 Yellow + 1 Blue -> +10% each
    const red3 = makeTower('red3', ['red', 'red', 'red'], 'fire');
    expect(dragonDamageMultiplier(state, red3)).toBeCloseTo(1.3);
    expect(formInterval(state, red3)).toBe(100);

    const whiteFromRed = makeTower('white', ['red', 'blue', 'yellow'], 'fire');
    const whiteFromYellow = makeTower('white', ['red', 'blue', 'yellow'], 'poison');
    expect(dragonDamageMultiplier(state, whiteFromRed)).toBeCloseTo(1.1);
    expect(dragonDamageMultiplier(state, whiteFromYellow)).toBeCloseTo(1.1);
    expect(formInterval(state, whiteFromRed)).toBeCloseTo(100 / 1.1);
    expect(formInterval(state, whiteFromYellow)).toBeCloseTo(100 / 1.1);
    state.towers[0] = whiteFromRed;
    expect(defenseRange(state, whiteFromRed, 0)).toBeCloseTo(150 * 1.1);
  });

  it.each([
    ['purple', 11, 1100],
    ['orange', 15, 1500],
  ] as const)('applies the balanced %s damage at its attack interval', (form, damage, interval) => {
    const state = battle(form);
    const target = state.enemies.reduce((furthest, enemy) => (enemy.progress > furthest.progress ? enemy : furthest));
    const hp = target.hp;
    tickDefenseTowers(state, 16, []);
    expect(target.hp).toBe(hp - damage);
    tickDefenseTowers(state, interval - 1, []);
    expect(target.hp).toBe(hp - damage);
    tickDefenseTowers(state, 1, []);
    expect(target.hp).toBe(hp - damage * 2);
  });

  it('fires Yellow 2 for eight damage every 330 ms', () => {
    const state = battle('yellow2');
    tickDefenseTowers(state, 16, []);
    expect(state.projectiles[0]?.damage).toBe(8);
    expect(state.towers[0]?.cooldown).toBe(330);
  });

  it('uses the reduced Orange radius for its explosion effect', () => {
    const state = battle('orange');
    tickDefenseTowers(state, 16, []);
    expect(state.defense.visuals[0]?.radius).toBe(44);
  });

  it('allows every evolution tier in Test Mode, including the tutorial map', () => {
    const state = createDefenseState('tutorial', undefined, true, 'defense-2');
    state.towers[0] = createEvolutionTower('fire', { x: 75, y: 225 });
    state.towers[0].evolution = { colors: ['red', 'blue'], form: 'purple' };
    state.towers[0].level = 2;
    state.selected = 0;
    expect(levelCap(state)).toBe(3);
    expect(presentDirectUpgradeChoices(state).length).toBeGreaterThanOrEqual(3);
  });
  it('limits tutorial to tier 1, the three base maps to tier 2, and later maps to tier 3', () => {
    const tutorial = battle('red');
    tutorial.activeLevel = 'tutorial';
    expect(levelCap(tutorial)).toBe(1);
    expect(presentEvolutionChoices(tutorial)).toEqual([]);

    for (const level of ['level1', 'meadow', 'volcanic'] as Level[]) {
      const state = battle('red');
      state.activeLevel = level;
      expect(levelCap(state)).toBe(2);
      state.towers[0] = createEvolutionTower('fire', { x: 75, y: 225 });
      state.towers[0].evolution = { colors: ['red', 'red'], form: 'red2' };
      state.towers[0].level = 2;
      expect(presentEvolutionChoices(state)).toEqual([]);
    }
    const later = battle('red');
    later.activeLevel = 'fireTrial';
    later.towers[0] = createEvolutionTower('fire', { x: 75, y: 225 });
    later.towers[0].evolution = { colors: ['red', 'red'], form: 'red2' };
    later.towers[0].level = 2;
    expect(levelCap(later)).toBe(3);
  });
  it.each(forms)('%s attacks using its form and survives exact resume', (form) => {
    const state = battle(form);
    tickDefenseTowers(state, 100, []);
    tickDefenseProjectiles(state, 10000, []);
    if (form !== 'sun') expect(state.enemies.some((enemy) => enemy.hp < enemy.max)).toBe(true);
    const engine = new GameEngine(battle(form));
    for (let i = 0; i < 17; i++) engine.step(1000 / 60);
    const { repo } = storage();
    expect(repo.saveSlot(0, engine.snapshot())).toEqual({ ok: true });
    const read = repo.readSlot(0);
    if (read.status !== 'valid') throw Error(JSON.stringify(read));
    const restored = new GameEngine(read.data.state);
    for (let i = 0; i < 90; i++) {
      engine.step(1000 / 60);
      restored.step(1000 / 60);
    }
    expect(restored.snapshot()).toEqual(engine.snapshot());
  });
  it('snapshots do not share evolution, beam, effect or retarget collections', () => {
    const engine = new GameEngine(battle('blue'));
    tickDefenseTowers(engine.state as DefenseBattle, 16, []);
    const copy = engine.snapshot();
    copy.towers[0]!.evolution!.colors[0] = 'red';
    copy.projectiles[0].retarget!.origin.x = 600;
    copy.projectiles[0].effect = { kind: 'freeze', chance: 1 };
    expect(engine.state.towers[0]!.evolution!.colors).toEqual(['blue']);
    expect(engine.state.projectiles[0].retarget!.origin.x).toBe(75);
    expect(engine.state.projectiles[0].effect).toEqual({ kind: 'none' });
  });
  it('fires stored Blue 2 charges one after another at the nearest target and retargets mid-burst', () => {
    const state = battle('blue2');
    state.towers[0]!.charges = 2;
    state.towers[0]!.chargeTimer = 1000;
    const towerPosition = state.towers[0]!.position!;
    const nearest = state.enemies.reduce((closest, enemy) => {
      const [x, y] = entityPosition(state, enemy);
      const [cx, cy] = entityPosition(state, closest);
      return Math.hypot(x - towerPosition.x, y - towerPosition.y) <
        Math.hypot(cx - towerPosition.x, cy - towerPosition.y)
        ? enemy
        : closest;
    });

    tickDefenseTowers(state, 16, []);
    expect(state.projectiles).toHaveLength(1);
    expect(state.projectiles[0].targetId).toBe(nearest.id);
    expect(state.projectiles[0].damage).toBe(20);
    expect(state.towers[0]!.charges).toBe(1);

    nearest.hp = 0;
    nearest.rewarded = true;
    const nextNearest = state.enemies
      .filter((enemy) => enemy.hp > 0)
      .reduce((closest, enemy) => {
        const [x, y] = entityPosition(state, enemy);
        const [cx, cy] = entityPosition(state, closest);
        return Math.hypot(x - towerPosition.x, y - towerPosition.y) <
          Math.hypot(cx - towerPosition.x, cy - towerPosition.y)
          ? enemy
          : closest;
      });
    tickDefenseTowers(state, 150, []);
    expect(state.projectiles).toHaveLength(2);
    expect(state.projectiles[1].targetId).toBe(nextNearest.id);
    expect(state.towers[0]!.charges).toBe(0);

    tickDefenseProjectiles(state, 1, []);
    expect(state.projectiles.map((projectile) => projectile.targetId)).toEqual([nextNearest.id, nextNearest.id]);

    state.enemies.forEach((enemy) => {
      enemy.hp = 0;
      enemy.rewarded = true;
    });
    tickDefenseProjectiles(state, 1, []);
    expect(state.projectiles).toEqual([]);
  });
  it('applies revamped Red, Blue, and Yellow upgrade node effects cleanly', () => {
    const base = fresh();
    base.defense.ranks.fire[nodeIndex('fire', 'poisonSpell')] = 2; // +10% poison spell dmg & slow
    base.defense.ranks.fire[nodeIndex('fire', 'iceDuration')] = 4; // +20% ice freeze from 1000ms
    base.defense.ranks.ice[nodeIndex('ice', 'startingFood')] = 2; // +30 food
    base.defense.ranks.ice[nodeIndex('ice', 'foodFromKills')] = 10; // +10% kill food
    base.defense.ranks.ice[nodeIndex('ice', 'startingMana')] = 3; // +15 mana
    base.defense.ranks.ice[nodeIndex('ice', 'waveDelay')] = 1; // -5% countdown speed
    base.defense.ranks.poison[nodeIndex('poison', 'dragonCost')] = 10; // ~0.99^10 cost
    base.defense.ranks.poison[nodeIndex('poison', 'enemySpeed')] = 5; // 0.99^5 speed
    base.defense.ranks.poison[nodeIndex('poison', 'slowAndStunDuration')] = 10; // +10% slow/stun
    base.defense.ranks.poison[nodeIndex('poison', 'earlyWaveMana')] = 4; // +20% early mana
    base.defense.ranks.poison[nodeIndex('poison', 'eggReturn')] = 0; // 60000ms base

    const seeded = createDefenseState('level1', base, false, 'defense-2');
    expect(seeded.gold).toBe(150);
    expect(seeded.defense.mana).toBe(15);

    // Discounted costs and proportional sale refunds
    const placeCost = dragonPlacementCost(seeded, 'fire');
    expect(placeCost).toBe(Math.floor(50 * Math.pow(0.99, 10)));
    const tower = createEvolutionTower('fire', { x: 75, y: 225 });
    expect(towerUpgradeCost(seeded, tower)).toBe(Math.floor(55 * Math.pow(0.99, 10)));
    expect(towerSaleRefund(seeded, tower)).toBe(placeCost * 0.5);

    // Kill food +10%
    seeded.phase = 'battle';
    const imp = createEnemy(seeded, 'imp', 10, 1, 1);
    const goldBefore = seeded.gold;
    defeatEnemy(seeded, imp, []);
    expect(seeded.gold).toBeCloseTo(goldBefore + 6.6);

    // Spells: Ice starts at 1000ms * 1.2 (Red) * 1.1 (Yellow) = 1320ms; Poison Gas gets +10% dmg & slow
    seeded.defense.mana = 300;
    const demon = createEnemy(seeded, 'demon', 1000, 1, 2);
    seeded.enemies = [demon];
    const [dx, dy] = entityPosition(seeded, demon);
    castSpell(seeded, 'ice', { x: dx, y: dy });
    expect(demon.frozen).toBeCloseTo(1320);
    castSpell(seeded, 'poison', { x: dx, y: dy });
    expect(demon.poisonDamage).toBeCloseTo(1000 * 0.05 * 1.1);
    expect(demon.slow).toBeCloseTo(3000 * 1.1 * 1.1);

    // Enemy speed reduction
    const control = fresh();
    control.phase = 'battle';
    const cEnemy = createEnemy(control, 'demon', 100, 1, 1);
    const sEnemy = createEnemy(seeded, 'demon', 100, 1, 1);
    sEnemy.frozen = 0;
    sEnemy.slow = 0;
    moveEnemy(control, cEnemy, 100);
    moveEnemy(seeded, sEnemy, 100);
    expect(sEnemy.progress - 1).toBeCloseTo((cEnemy.progress - 1) * Math.pow(0.99, 5));

    // Wave wheel speed (-5%) and early wave mana bonus (+20%)
    seeded.phase = 'ready';
    seeded.defense.countdown = 5000;
    const engine = new GameEngine(seeded);
    engine.step(1000);
    expect(engine.state.defense!.countdown).toBeCloseTo(5000 - 950);
    const manaBeforeStart = engine.state.defense!.mana;
    engine.dispatch({ type: 'startWave' });
    expect(engine.state.defense!.mana - manaBeforeStart).toBeCloseTo(50 * 1.2);

    // Egg return starts at 60s
    const dropper = createEnemy(engine.state, 'imp', 10, 1, 16);
    moveEnemy(engine.state, dropper, 1);
    dropEgg(engine.state, dropper);
    expect(engine.state.eggs[0].returnTimer).toBe(60000);
    tickSpells(engine.state as DefenseBattle, 60000, []);
    expect(engine.state.eggs[0].status).toBe('nest');
  });

  it('lets Blue 2 hold two charges and Blue 3 hold three charges fired sequentially', () => {
    const state = battle('blue2');
    state.enemies = state.enemies.slice(0, 1);
    tickDefenseTowers(state, 16, []);
    expect(state.projectiles).toHaveLength(1);
    expect(state.towers[0]!.charges).toBe(1);
    tickDefenseTowers(state, 150, []);
    expect(state.projectiles).toHaveLength(2);
    expect(state.towers[0]!.charges).toBe(0);
    state.enemies = [];
    tickDefenseTowers(state, 2000, []);
    expect(state.towers[0]!.charges).toBe(2);

    const blue3 = battle('blue3');
    const savedEnemies = blue3.enemies.slice(0, 1);
    blue3.enemies = [];
    tickDefenseTowers(blue3, 16, []);
    expect(blue3.towers[0]!.charges).toBe(3);

    blue3.enemies = savedEnemies;
    tickDefenseTowers(blue3, 16, []);
    expect(blue3.projectiles).toHaveLength(1);
    expect(blue3.towers[0]!.charges).toBe(2);

    // Hold remaining charges when no monster is around, then resume sequential firing when one returns.
    blue3.enemies = [];
    tickDefenseTowers(blue3, 150, []);
    expect(blue3.projectiles).toHaveLength(1);
    expect(blue3.towers[0]!.charges).toBe(2);

    blue3.enemies = savedEnemies;
    tickDefenseTowers(blue3, 16, []);
    expect(blue3.projectiles).toHaveLength(2);
    expect(blue3.towers[0]!.charges).toBe(1);
    tickDefenseTowers(blue3, 150, []);
    expect(blue3.projectiles).toHaveLength(3);
    expect(blue3.towers[0]!.charges).toBe(0);
  });
  it('keeps partial recharge timers saveable at floating-point boundaries', () => {
    const state = battle('blue3');
    state.towers[0]!.charges = 0;
    state.towers[0]!.chargeTimer = 1000 / 60 + 1e-10;
    tickDefenseTowers(state, 1000 / 60, []);
    expect(state.towers[0]!.chargeTimer).toBe(1000);
    expect(storage().repo.saveSlot(0, state)).toEqual({ ok: true });
  });
  it('captures acid damage and retarget range before ranks or towers change', () => {
    const state = battle('green');
    tickDefenseTowers(state, 16, []);
    const payload = state.projectiles[0].effect;
    expect(payload?.kind).toBe('poison');
    expect(payload?.kind === 'poison' && payload.slow).toBeGreaterThan(0);
    state.defense.ranks.fire[0] = 100;
    state.towers[0] = null;
    tickDefenseProjectiles(state, 10000, []);
    const target = state.enemies.find((enemy) => enemy.poison > 0)!;
    expect(payload?.kind === 'poison' && target.poisonDamage).toBe(payload?.kind === 'poison' && payload.tickDamage);
  });
  it('keeps Green poison ticking during repeated hits and slows its target', () => {
    const state = battle('green');
    const target = state.enemies.reduce((furthest, enemy) => (enemy.progress > furthest.progress ? enemy : furthest));
    tickDefenseTowers(state, 16, []);
    tickDefenseProjectiles(state, 10000, []);
    expect(target.poisonDamage).toBe(target.max * 0.01);
    expect(target.slow).toBeGreaterThan(0);

    tickEnemyAbilities(state, target, 250, []);
    const remainingTick = target.poisonD;
    tickDefenseTowers(state, 250, []);
    tickDefenseProjectiles(state, 10000, []);
    expect(target.poisonD).toBe(remainingTick);

    const hpBeforePoisonTick = target.hp;
    tickEnemyAbilities(state, target, remainingTick, []);
    expect(target.hp).toBe(hpBeforePoisonTick - target.max * 0.01);
  });
  it('chains Turquoise lightning to nearby unhit enemies with decaying damage', () => {
    const state = battle('turquoise');
    tickDefenseTowers(state, 16, []);
    expect(state.projectiles[0]?.effect).toEqual({ kind: 'chain', radius: 35, decay: 0.8 });
    tickDefenseProjectiles(state, 10000, []);
    const hit = state.enemies.filter((enemy) => enemy.hp < enemy.max).sort((a, b) => a.hp - b.hp);
    expect(hit.length).toBeGreaterThan(2);
    expect(state.defense.visuals.at(-1)?.points?.length).toBe(hit.length + 1);
    expect(state.defense.visuals.at(-1)?.remaining).toBe(420);
    const [first, second, third] = hit;
    if (!first || !second || !third) throw new Error('Expected three chained targets.');
    expect(second.max - second.hp).toBeCloseTo((first.max - first.hp) * 0.8);
    expect(third.max - third.hp).toBeCloseTo((second.max - second.hp) * 0.8);
  });
  it('expires nullification and restores resistance', () => {
    const state = battle('pink'),
      enemy = state.enemies[0];
    enemy.kind = 'skeleton';
    enemy.nullified = 500;
    applyDamage(state, enemy, 10, 'fire', []);
    expect(enemy.hp).toBe(9990);
    tickEnemyAbilities(state, enemy, 500, []);
    expect(enemy.nullified).toBe(0);
    applyDamage(state, enemy, 10, 'fire', []);
    expect(enemy.hp).toBe(9985);
  });
  it.each(['untargetable', 'invulnerable', 'deathDelay'] as const)('area attacks respect %s', (status) => {
    for (const form of ['orange', 'black', 'gray', 'pink', 'white'] as const) {
      const state = battle(form),
        protectedEnemy = state.enemies[0];
      protectedEnemy[status] = 1000;
      tickDefenseTowers(state, 16, []);
      expect(protectedEnemy.hp).toBe(protectedEnemy.max);
      expect(protectedEnemy.slow).toBe(0);
      expect(protectedEnemy.frozen).toBe(0);
      expect(protectedEnemy.nullified).toBeUndefined();
    }
  });
  it('keeps targeting Gargoyle during its 2-second lethal delay while keeping it invulnerable', () => {
    const beamState = battle('red');
    const gargoyle = createEnemy(beamState, 'gargoyle', 60, 0.4, 2);
    gargoyle.hp = 0.01;
    gargoyle.deathDelay = 2000;
    beamState.enemies = [gargoyle];
    tickDefenseTowers(beamState, 16, []);
    expect(beamState.towers[0]?.beamIds).toEqual([gargoyle.id]);
    expect(gargoyle.hp).toBe(0.01);
    expect(gargoyle.deathDelay).toBe(2000);

    const shotState = battle('yellow');
    const shotGargoyle = createEnemy(shotState, 'gargoyle', 60, 0.4, 2);
    shotGargoyle.hp = 0.01;
    shotGargoyle.deathDelay = 2000;
    shotState.enemies = [shotGargoyle];
    tickDefenseTowers(shotState, 16, []);
    expect(shotState.projectiles).toHaveLength(1);
    expect(shotState.projectiles[0]?.targetId).toBe(shotGargoyle.id);
    tickDefenseProjectiles(shotState, 10000, []);
    expect(shotGargoyle.hp).toBe(0.01);
  });
  it('Sun damages every enemy around the tower instead of following a target', () => {
    const state = battle('sun');
    state.activeLevel = 'volcanic';
    state.towers[0]!.position = { x: 195, y: 215 };
    const near = createEnemy(state, 'demon', 1000, 0.01, 3);
    const sameRadius = createEnemy(state, 'demon', 1000, 0.01, 3);
    const far = createEnemy(state, 'demon', 1000, 0.01, 12);
    state.enemies = [near, sameRadius, far];
    tickDefenseTowers(state, 16, []);
    expect(near.hp).toBeLessThan(near.max);
    expect(sameRadius.hp).toBeLessThan(sameRadius.max);
    expect(far.hp).toBe(far.max);
  });
  it('Sun does not pulse or reset its cooldown when no enemy is inside its radius', () => {
    const state = battle('sun');
    state.activeLevel = 'volcanic';
    state.towers[0]!.position = { x: 275, y: 215 };
    state.enemies = [];
    tickDefenseTowers(state, 16, []);
    expect(state.defense.visuals).toHaveLength(0);
    expect(state.towers[0]!.cooldown).toBe(0);
  });
  it('area distance uses actual fork positions instead of equal progress', () => {
    const state = battle('gray');
    state.activeLevel = 'volcanic';
    state.towers[0]!.position = { x: 275, y: 175 };
    state.enemies = [0, 1].map((route) => createEnemy(state, 'demon', 100, 0.01, 4, route));
    tickDefenseTowers(state, 16, []);
    expect(state.enemies[0].hp).toBeLessThan(100);
    expect(state.enemies[1].hp).toBe(100);
  });
  it('Purple damage remains a forward cone and does not pulse in a circle', () => {
    const state = battle('purple');
    state.activeLevel = 'volcanic';
    state.towers[0]!.position = { x: 75, y: 215 };
    const target = createEnemy(state, 'demon', 1000, 0.01, 2);
    const inCone = createEnemy(state, 'demon', 1000, 0.01, 3);
    const outside = createEnemy(state, 'demon', 1000, 0.01, 5, 1);
    state.enemies = [target, inCone, outside];
    tickDefenseTowers(state, 16, []);
    expect(target.hp).toBeLessThan(target.max);
    expect(inCone.hp).toBeLessThan(inCone.max);
    expect(outside.hp).toBe(outside.max);
    expect(state.defense.visuals.some((effect) => effect.shape === 'cone')).toBe(true);
    expect(state.defense.visuals.find((effect) => effect.shape === 'cone')?.length).toBeGreaterThan(45);
  });
  it('white map beams start only in range but damage enemies crossed beyond range', () => {
    const state = battle('white');
    state.activeLevel = 'volcanic';
    state.towers[0]!.position = { x: 75, y: 215 };
    const target = createEnemy(state, 'demon', 10000, 0.01, 2);
    const crossed = createEnemy(state, 'demon', 10000, 0.01, 12);
    const offRay = createEnemy(state, 'demon', 10000, 0.01, 10, 1);
    state.enemies = [target, crossed, offRay];
    tickDefenseTowers(state, 16, []);
    expect(target.hp).toBeLessThan(target.max);
    expect(crossed.hp).toBeLessThan(crossed.max);
    expect(offRay.hp).toBe(offRay.max);
    expect(state.towers[0]!.beamIds![0]).toBe(target.id);
  });
  it('area deaths award each reward once', () => {
    const state = battle('orange');
    for (const enemy of state.enemies) {
      enemy.kind = 'imp';
      enemy.hp = 1;
      enemy.max = 1;
    }
    tickDefenseTowers(state, 16, []);
    tickDefenseTowers(state, 2000, []);
    expect(state.enemiesKilled).toBe(3);
  });
  it.each([1, 2] as const)('effects use simulation time and pause at speed %s', (speed) => {
    const state = battle('red');
    state.speed = speed;
    state.enemies[0].nullified = 2000;
    const engine = new GameEngine(state);
    engine.step(100);
    expect(engine.state.enemies[0].nullified).toBe(2000 - speed * 100);
    engine.dispatch({ type: 'pause' });
    const before = engine.snapshot();
    engine.step(100);
    expect(engine.state).toEqual(before);
  });
  it.each([4, 5, 10] as const)('scales simulation time at endless speed %sx', (speed) => {
    const state = createDefenseState('endless', undefined, false, 'defense-2');
    state.defense.countdown = 5000;
    const engine = new GameEngine(state);
    engine.dispatch({ type: 'speed', speed });
    expect(engine.state.speed).toBe(speed);
    engine.step(100);
    expect(engine.state.simulationTime).toBe(speed * 100);
    expect(engine.state.defense!.countdown).toBe(5000 - speed * 100);
  });
});

describe('challenges and save validation', () => {
  it.each(['fireTrial', 'iceTrial', 'poisonTrial', 'noPoisonTrial', 'noIceTrial', 'noFireTrial'] as Level[])(
    '%s shares placement, evolution, HUD and save restrictions',
    (level) => {
      const state = fresh(level, true),
        map = getMap(level);
      const allowed = (['fire', 'ice', 'poison'] as const).filter((type) => challengeAllowsDragon(map, type));
      expect(
        presentBattle(state, false)
          .placement.filter((button) => !button.hidden)
          .map((button) => button.type),
      ).toEqual(allowed);
      const engine = new GameEngine(state);
      engine.dispatch({ type: 'choose', dragon: allowed[0] });
      engine.dispatch({ type: 'place', point: { x: 25, y: 25 } });
      const choices = presentEvolutionChoices(engine.state);
      expect(choices.map((choice) => choice.color).sort()).toEqual(allowed.map((type) => colorForDragon[type]).sort());
      expect(storage().repo.saveSlot(0, engine.state).ok).toBe(true);
      const forbidden = (['fire', 'ice', 'poison'] as const).find((type) => !allowed.includes(type))!;
      engine.state.chosen = forbidden;
      expect(storage().repo.saveSlot(0, engine.state).ok).toBe(false);
      engine.state.chosen = null;
      expect(engine.dispatch({ type: 'evolve', color: colorForDragon[forbidden], form: 'white' })).toEqual([]);
    },
  );
  it('imports complete source-branch evolution saves without moving towers', () => {
    const original = battle('purple'),
      raw = JSON.parse(JSON.stringify(original));
    raw.defense.ruleset = 'defense-1';
    for (const tower of raw.towers)
      if (tower) {
        Object.assign(tower, tower.evolution);
        delete tower.evolution;
      }
    const { repo, values } = storage(),
      serialized = JSON.stringify({ version: 2, savedAt: 1, state: raw });
    values.set('infernalDefense.save.0', serialized);
    const result = repo.readSlot(0);
    expect(result.status === 'valid' && result.migrated).toBe(true);
    expect(result.status === 'valid' && result.data.state).toEqual(original);
    expect(values.get('infernalDefense.save.0')).toBe(serialized);
  });
  it.each(['unknown-profile', 'bad-form', 'bad-colors', 'bad-tier', 'bad-payload'] as const)(
    'preserves unreadable %s saves',
    (fault) => {
      const state = JSON.parse(JSON.stringify(battle('green')));
      if (fault === 'unknown-profile') state.defense.ruleset = 'future-rules';
      if (fault === 'bad-form') state.towers[0].evolution.form = 'white';
      if (fault === 'bad-colors') state.towers[0].evolution.colors = ['purple', 'blue'];
      if (fault === 'bad-tier') state.towers[0].level = 4;
      if (fault === 'bad-payload') {
        tickDefenseTowers(state, 16, []);
        state.projectiles[0].effect.tickDamage = -1;
      }
      const { repo, values } = storage();
      const raw = JSON.stringify({ version: 2, savedAt: 1, state });
      values.set('infernalDefense.save.0', raw);
      expect(repo.readSlot(0).status).toBe('error');
      expect(values.get('infernalDefense.save.0')).toBe(raw);
    },
  );
  it('does not reinterpret an empty historical snapshot as evolution', () => {
    const { repo } = storage();
    const state = createInitialState();
    expect(repo.saveSlot(0, state)).toEqual({ ok: true });
    const read = repo.readSlot(0);
    expect(read.status === 'valid' && read.data.state).toEqual(state);
  });
  it('tags evolved area attacks with their animation shapes and passes save validation', () => {
    const expected = [
      ['orange', 'explosion'],
      ['gray', 'tar'],
      ['sun', 'radius'],
      ['pink', 'disable'],
    ] as const;
    const { repo } = storage();
    for (const [form, shape] of expected) {
      const state = battle(form);
      tickDefenseTowers(state, 16, []);
      const visual = state.defense.visuals.at(-1);
      expect(visual?.shape).toBe(shape);
      if (shape === 'disable') expect(visual?.points).toHaveLength(2);
      expect(repo.saveSlot(0, state)).toEqual({ ok: true });
      expect(repo.readSlot(0).status).toBe('valid');
    }
  });
  it('clamps chain lightning visual coordinates when hitting enemies entering off-map', () => {
    const state = battle('turquoise');
    state.enemies[0].progress = 0;
    const { repo } = storage();
    tickDefenseTowers(state, 16, []);
    for (let step = 0; step < 30 && state.projectiles.length > 0; step++) tickDefenseProjectiles(state, 16, []);
    const chain = state.defense.visuals.find((visual) => visual.shape === 'chain');
    expect(chain).toBeDefined();
    expect(chain?.points?.every((point) => point.x >= 0 && point.y >= 0)).toBe(true);
    expect(repo.saveSlot(0, state)).toEqual({ ok: true });
    expect(repo.readSlot(0).status).toBe('valid');
  });
  it('splits elemental resistance proportionally across dragon colors regardless of starting color', () => {
    const damageTo = (
      kind: 'hellhound' | 'devil' | 'fury' | 'skeleton',
      source: 'fire' | 'ice' | 'poison',
      colors: DragonColor[],
    ) => {
      const state = battle('red');
      const enemy = createEnemy(state, kind, 1000, 0.01, 2);
      applyDamage(state, enemy, 100, source, [], colors);
      return 1000 - enemy.hp;
    };

    // Pure Red keeps full 75% reduction vs Hellhound
    expect(damageTo('hellhound', 'fire', ['red'])).toBeCloseTo(25);
    expect(damageTo('hellhound', 'fire', ['red', 'red', 'red'])).toBeCloseTo(25);

    // Green (Blue + Yellow): 37.5% (75/2) reduction vs Devil and Fury, 0% vs Hellhound, regardless of starter
    for (const starter of ['ice', 'poison'] as const) {
      expect(damageTo('hellhound', starter, ['blue', 'yellow'])).toBeCloseTo(100);
      expect(damageTo('devil', starter, ['blue', 'yellow'])).toBeCloseTo(62.5);
      expect(damageTo('fury', starter, ['blue', 'yellow'])).toBeCloseTo(62.5);
      expect(damageTo('skeleton', starter, ['blue', 'yellow'])).toBeCloseTo(50);
    }

    // Orange (Red + Yellow) and Purple (Red + Blue) split 75/2 identically regardless of starter
    expect(damageTo('hellhound', 'fire', ['red', 'yellow'])).toBeCloseTo(62.5);
    expect(damageTo('hellhound', 'poison', ['red', 'yellow'])).toBeCloseTo(62.5);
    expect(damageTo('fury', 'fire', ['red', 'yellow'])).toBeCloseTo(62.5);
    expect(damageTo('devil', 'fire', ['red', 'yellow'])).toBeCloseTo(100);

    expect(damageTo('hellhound', 'ice', ['blue', 'red'])).toBeCloseTo(62.5);
    expect(damageTo('devil', 'fire', ['blue', 'red'])).toBeCloseTo(62.5);
    expect(damageTo('fury', 'fire', ['blue', 'red'])).toBeCloseTo(100);

    // Tier 3 hybrids split in thirds
    expect(damageTo('hellhound', 'fire', ['blue', 'red', 'red'])).toBeCloseTo(50);
    expect(damageTo('devil', 'fire', ['blue', 'red', 'red'])).toBeCloseTo(75);
    expect(damageTo('hellhound', 'poison', ['blue', 'red', 'yellow'])).toBeCloseTo(75);
    expect(damageTo('devil', 'fire', ['blue', 'red', 'yellow'])).toBeCloseTo(75);
    expect(damageTo('fury', 'ice', ['blue', 'red', 'yellow'])).toBeCloseTo(75);
  });
  it('propagates Green hybrid color composition into projectiles, poison DoT, and saves', () => {
    const state = battle('green');
    state.towers[0]!.type = 'ice'; // Started as Blue, evolved with Yellow -> Green
    const devil = createEnemy(state, 'devil', 1000, 0.01, 2);
    state.enemies = [devil];
    const { repo } = storage();

    tickDefenseTowers(state, 16, []);
    expect(state.projectiles[0]?.colors).toEqual(['blue', 'yellow']);
    expect(repo.saveSlot(0, state)).toEqual({ ok: true });

    tickDefenseProjectiles(state, 10000, []);
    expect(devil.poisonColors).toEqual(['blue', 'yellow']);
    expect(repo.saveSlot(0, state)).toEqual({ ok: true });

    const hpAfterHit = devil.hp;
    // Direct hit damage is 4 * 0.625 = 2.5 (not 4 * 0.25 = 1)
    expect(1000 - hpAfterHit).toBeCloseTo(2.5);
    tickEnemyAbilities(state, devil, devil.poisonD, []);
    // Acid DoT tick is 10 * 0.625 = 6.25 (not 10 * 0.25 = 2.5)
    expect(hpAfterHit - devil.hp).toBeCloseTo(6.25);

    // Spell poison clears dragon poisonColors and ignores elemental resistance
    const state2 = battle('green');
    state2.defense.mana = 200;
    const devil2 = createEnemy(state2, 'devil', 1000, 0.01, 2);
    devil2.poisonColors = ['blue', 'yellow'];
    state2.enemies = [devil2];
    const [x, y] = entityPosition(state2, devil2);
    castSpell(state2, 'poison', { x, y });
    expect(devil2.poisonSource).toBe('spell');
    expect(devil2.poisonColors).toBeUndefined();
  });
});
