import { describe, it, expect } from 'vitest';
import { GameEngine, createInitialState } from '../src/game/engine';
import { createDefenseState, nextBattle } from '../src/game/defense-state';
import { enemyRoster, playableMonsters, movementSpeed } from '../src/content/enemies';
import { createEnemy, summonEnemy } from '../src/game/enemy-factory';
import { applyDamage } from '../src/game/damage';
import { tickEnemyAbilities } from '../src/game/enemy-abilities';
import { tickDefenseTowers, tickDefenseProjectiles, defenseRange } from '../src/game/defense-combat';
import { castSpell, tickSpells } from '../src/game/spells';
import { moveEnemy, dropEgg } from '../src/game/eggs';
import { entityPosition, nearestPathLocation } from '../src/game/geometry';
import { getMap, routesFor } from '../src/content/catalog';
import { finishBattle } from '../src/game/rewards';
import { defenseRules, upgradedEggCount } from '../src/content/defense-rules';
import { nodeIndex } from '../src/content/upgrades';
import { SaveRepository } from '../src/services/storage';
import { createJourney, recordJourneyResult } from '../src/game/journey';
import { presentBattle, presentSummon } from '../src/ui/battle-view-model';
import type { DefenseBattle, MonsterKind } from '../src/game/types';

function battle(kind: MonsterKind = 'demon'): DefenseBattle {
  const state = createDefenseState();
  state.phase = 'battle';
  state.wave = 1;
  state.enemies = [createEnemy(state, kind, 100, 1, 3)];
  state.enemiesSummoned = 1;
  return state;
}
function storage() {
  const data = new Map<string, string>();
  return {
    data,
    repo: new SaveRepository({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        data.set(k, v);
      },
    }),
  };
}

describe('expanded lifecycle and boundary regressions', () => {
  it('starts with three eggs, caps actual capacity at six, and saves a fresh player', () => {
    expect([0, 1, 3, 10].map(upgradedEggCount)).toEqual([3, 4, 6, 6]);
    const state = createDefenseState(),
      { repo } = storage();
    expect(state.nextEntityId).toBe(4);
    expect(repo.saveSlot(0, state, createJourney())).toEqual({ ok: true });
    expect(repo.readSlot(0).status).toBe('valid');
  });
  it('placement grants five mana per rank and stores the initial ice charge', () => {
    const state = createDefenseState();
    state.defense!.ranks.fire[1] = 2;
    const engine = new GameEngine(state);
    engine.dispatch({ type: 'choose', dragon: 'ice' });
    engine.dispatch({ type: 'perch', index: 0 });
    expect(engine.state.defense!.mana).toBe(10);
    expect(engine.state.towers[0]).toMatchObject({ charges: 1, chargeTimer: 1000 });
  });
  it('keeps fully recharged ice timers valid for terminal reward saves', () => {
    const state = battle();
    state.enemies = [];
    state.towers[0] = { type: 'ice', level: 1, cooldown: 0, charges: 0, chargeTimer: 50 };
    tickDefenseTowers(state, 1200, []);
    expect(state.towers[0]).toMatchObject({ charges: 1, chargeTimer: 1000 });

    state.wave = 5;
    finishBattle(state, true, []);
    const { repo } = storage();
    expect(repo.saveSlot(0, state, recordJourneyResult({ ...createJourney(), activeBattle: true }, state))).toEqual({
      ok: true,
    });
  });
  it('keeps starting egg count at three and allows high passive ranks', () => {
    const state = createDefenseState();
    state.bankedGold = 10000;
    state.defense!.ranks.poison[2] = 3;
    const engine = new GameEngine(state);
    engine.dispatch({ type: 'buyPermanent', dragon: 'poison', node: 2 });
    expect(engine.state.defense!.ranks.poison[2]).toBe(4);
    expect(nextBattle(engine.state, 'level1').eggs).toHaveLength(3);
  });
  it('pauses a wave countdown and grants the remaining early-wave mana', () => {
    const state = createDefenseState();
    state.wave = 1;
    state.defense!.countdown = 2500;
    const engine = new GameEngine(state);
    engine.dispatch({ type: 'pause' });
    const paused = engine.snapshot();
    engine.step(1000);
    expect(engine.snapshot()).toEqual(paused);
    engine.dispatch({ type: 'resume' });
    engine.dispatch({ type: 'startWave' });
    expect(engine.state.phase).toBe('battle');
    expect(engine.state.wave).toBe(2);
    expect(engine.state.defense!.mana).toBe(30);
    expect(engine.state.defense!.countdown).toBeNull();
  });
  it.each([1, 2] as const)('scales countdown, spells, and regeneration together at %s', (speed) => {
    const state = createDefenseState();
    state.speed = speed;
    state.defense!.countdown = 5000;
    state.defense!.spellCooldowns.fire = 5000;
    const engine = new GameEngine(state);
    for (let i = 0; i < 300 / speed; i++) engine.step(1000 / 60);
    expect(engine.state.simulationTime).toBeCloseTo(5000);
    expect(engine.state.phase).toBe('battle');
    expect(engine.state.wave).toBe(1);
    expect(engine.state.defense!.mana).toBeCloseTo(25);
    expect(engine.state.defense!.spellCooldowns.fire).toBeCloseTo(0);
  });
  it('clears beam references when saving a won battle and never pays twice', () => {
    const state = battle();
    state.wave = 5;
    state.towers[0] = { type: 'fire', level: 1, cooldown: 0, beamIds: [state.enemies[0].id] };
    finishBattle(state, true, []);
    const { repo } = storage();
    expect(state.towers[0]?.beamIds).toEqual([]);
    expect(repo.saveSlot(0, state, recordJourneyResult({ ...createJourney(), activeBattle: true }, state))).toEqual({
      ok: true,
    });
    const read = repo.readSlot(0);
    expect(read.status).toBe('valid');
    if (read.status === 'valid') {
      const bank = read.data.state.bankedGold;
      const engine = new GameEngine(read.data.state);
      engine.step(1000);
      expect(engine.state.bankedGold).toBe(bank);
    }
  });
  it('escaping with all three eggs produces a durable defeat', () => {
    const state = createDefenseState();
    state.phase = 'battle';
    state.wave = 1;
    for (const egg of state.eggs) {
      const enemy = createEnemy(state, 'imp', 10, 1, 0.001);
      enemy.returning = true;
      enemy.carryingEgg = egg.id;
      egg.status = 'carried';
      egg.carrier = enemy.id;
      egg.direct = false;
      state.enemies.push(enemy);
    }
    state.enemiesSummoned = 3;
    const engine = new GameEngine(state);
    engine.step(1000 / 60);
    expect(engine.state.phase).toBe('lost');
    expect(engine.state.eggs.every((e) => e.status === 'escaped')).toBe(true);
    const { repo } = storage();
    expect(
      repo.saveSlot(
        0,
        engine.snapshot(),
        recordJourneyResult({ ...createJourney(), activeBattle: true }, engine.state),
      ),
    ).toEqual({ ok: true });
  });
  it('an unlimited sandbox wave completes without discovery, banked rewards or stolen eggs', () => {
    const engine = new GameEngine(createDefenseState('tutorial', undefined, true));
    engine.dispatch({ type: 'testWave', counts: { imp: 1 } });
    engine.dispatch({ type: 'startWave' });
    for (let i = 0; i < 4000 && engine.state.phase === 'battle'; i++) engine.step(1000 / 60);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.bankedGold).toBe(0);
    expect(engine.state.knownMonsters).toEqual([]);
    expect(engine.state.eggs.every((e) => e.status === 'nest')).toBe(true);
  });
  it('snapshot copies and preview commands do not share nested caller data', () => {
    const engine = new GameEngine(createDefenseState());
    engine.dispatch({ type: 'spellTarget', spell: 'fire' });
    const point = { x: 50, y: 50 };
    engine.dispatch({ type: 'previewSpell', point });
    point.x = 500;
    const copy = engine.snapshot();
    copy.defense!.ranks.fire[0] = 99;
    copy.defense!.preview!.y = 300;
    expect(engine.state.defense!.ranks.fire[0]).toBe(0);
    expect(engine.state.defense!.preview).toEqual({ x: 50, y: 50 });
  });
  it.each(['charges', 'beam', 'cooldown', 'impact', 'mana', 'rank'] as const)(
    'preserves unreadable %s state instead of replacing it',
    (field) => {
      const state = createDefenseState();
      state.towers[0] = { type: 'ice', level: 1, cooldown: 0 };
      if (field === 'charges') state.towers[0].charges = 100;
      // Deliberately corrupt: beams belong to fire dragons, and enemy 999 does not exist.
      if (field === 'beam') (state.towers[0] as { beamIds?: number[] }).beamIds = [999];
      if (field === 'cooldown') state.defense!.spellCooldowns.fire = -1;
      if (field === 'impact') state.defense!.impacts = [{ id: 999, x: 701, y: 0, remaining: 500, damage: 25 }];
      if (field === 'mana') state.defense!.mana = 201;
      if (field === 'rank') state.defense!.ranks.fire[0] = -1;
      const { data, repo } = storage(),
        raw = JSON.stringify({ version: 2, savedAt: 0, state });
      data.set('infernalDefense.save.0', raw);
      expect(repo.readSlot(0).status).toBe('error');
      expect(data.get('infernalDefense.save.0')).toBe(raw);
    },
  );
});
describe('expanded content and compatibility', () => {
  it('retains the legacy default and starts expanded journeys explicitly', () => {
    expect(createInitialState().defense).toBeUndefined();
    expect(createDefenseState().defense?.ruleset).toBe('defense-1');
    expect(playableMonsters).toHaveLength(18);
    expect(movementSpeed(5)).toBe(0.3125);
  });
  it('selects tutorial waves and revised campaign waves without changing maps', () => {
    const tutorial = new GameEngine(createDefenseState('tutorial'));
    tutorial.dispatch({ type: 'startWave' });
    expect(tutorial.state.spawnSchedule).toHaveLength(6);
    expect(tutorial.state.spawnSchedule.every((s) => s.kind === 'imp')).toBe(true);
    const normal = new GameEngine(createDefenseState('volcanic'));
    normal.dispatch({ type: 'startWave' });
    expect(normal.state.spawnSchedule.map((s) => s.routeId)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]);
  });
  it('carries ranks, discoveries and banked gold between maps, not battle entities', () => {
    const s = battle();
    s.bankedGold = 112;
    s.knownMonsters = ['imp'];
    s.defense!.ranks.ice[0] = 2;
    s.defense!.ranks.poison[2] = 2;
    const next = nextBattle(s, 'meadow');
    expect(next.gold).toBe(150);
    expect(next.eggs).toHaveLength(3);
    expect(next.towers).toHaveLength(5);
    expect(next.bankedGold).toBe(112);
    expect(next.knownMonsters).toEqual(['imp']);
    expect(next.enemies).toEqual([]);
  });
});
describe('dragon strategies', () => {
  it.each([1, 2, 3, 4, 5, 6])('fire level %i has the specified target count and damage', (level) => {
    const s = battle();
    s.enemies = Array.from({ length: 4 }, () => createEnemy(s, 'demon', 100, 1, 3));
    s.enemiesSummoned = 4;
    // Perch 1 is close to path progress 3 in the gorge; find the closest path position.
    s.towers[0] = { type: 'fire', level, cooldown: 0 };
    for (const e of s.enemies) e.progress = 1;
    const before = s.enemies.map((e) => e.hp);
    tickDefenseTowers(s, 1000, []);
    const damaged = s.enemies.filter((e, i) => e.hp < before[i]);
    expect(damaged).toHaveLength(level >= 5 ? 4 : level >= 4 ? 3 : level >= 3 ? 2 : 1);
    expect(damaged[0].hp).toBe(100 - (level >= 6 ? 20 : level >= 2 ? 15 : 6));
  });
  it('ice fires stored charges one after another and restores one per simulation second', () => {
    const s = battle();
    s.enemies[0].progress = 1;
    s.towers[0] = { type: 'ice', level: 3, cooldown: 0 };
    tickDefenseTowers(s, 16, []);
    expect(s.projectiles).toHaveLength(1);
    expect(s.towers[0]?.charges).toBe(2);
    tickDefenseTowers(s, 150, []);
    expect(s.projectiles).toHaveLength(2);
    expect(s.towers[0]?.charges).toBe(1);
    tickDefenseTowers(s, 150, []);
    expect(s.projectiles).toHaveLength(3);
    expect(s.towers[0]?.charges).toBe(0);
    tickDefenseTowers(s, 400, []);
    expect(s.projectiles).toHaveLength(3);
    tickDefenseTowers(s, 300, []);
    expect(s.projectiles).toHaveLength(4);
  });
  it('poison fires four shots per second and captures its effect payload', () => {
    const s = battle();
    s.enemies[0].progress = 1;
    s.towers[0] = { type: 'poison', level: 4, cooldown: 0 };
    for (let i = 0; i < 4; i++) tickDefenseTowers(s, 250, []);
    expect(s.projectiles).toHaveLength(4);
    expect(s.projectiles[0]).toMatchObject({
      damage: 4,
      effect: { kind: 'poison', duration: 5000, slow: 1000 },
    });
  });
  it('poison has five inclusive one-second ticks after the last hit', () => {
    const s = battle(),
      e = s.enemies[0];
    e.poison = 5000;
    e.poisonD = 1000;
    e.poisonDamage = 1;
    e.poisonSource = 'poison';
    for (let i = 0; i < 300; i++) tickEnemyAbilities(s, e, 1000 / 60, []);
    expect(e.hp).toBe(95);
  });
  it('ice retargets a surviving enemy without changing the shot payload', () => {
    const s = battle();
    s.enemies[0].progress = 1;
    s.towers[0] = { type: 'ice', level: 4, cooldown: 0 };
    tickDefenseTowers(s, 16, []);
    const payload = s.projectiles[0].damage;
    s.enemies[0].hp = 0;
    const second = createEnemy(s, 'demon', 100, 1, 1);
    s.enemies.push(second);
    s.enemiesSummoned++;
    tickDefenseProjectiles(s, 1, []);
    expect(s.projectiles[0].targetId).toBe(second.id);
    expect(s.projectiles[0].damage).toBe(payload);
  });
});
describe('enemy abilities and eggs', () => {
  it('uses the revised Shade health and speed rating', () => {
    expect(enemyRoster.shade).toMatchObject({ hp: 75, rating: 2 });
    const state = createDefenseState();
    const shade = createEnemy(state, 'shade', enemyRoster.shade.hp, movementSpeed(enemyRoster.shade.rating));
    expect(shade).toMatchObject({ hp: 75, max: 75, spd: movementSpeed(2) });
  });
  it.each([
    ['hellhound', 'fire', 2.5],
    ['fury', 'poison', 2.5],
    ['devil', 'ice', 2.5],
    ['skeleton', 'fire', 5],
  ] as const)('%s resists %s', (kind, source, damage) => {
    const s = battle(kind);
    applyDamage(s, s.enemies[0], 10, source, []);
    expect(s.enemies[0].hp).toBe(100 - damage);
  });
  it('witch ignores spells but not dragons', () => {
    const s = battle('witch');
    applyDamage(s, s.enemies[0], 10, 'spell', []);
    expect(s.enemies[0].hp).toBe(100);
    applyDamage(s, s.enemies[0], 10, 'fire', []);
    expect(s.enemies[0].hp).toBe(90);
  });
  it('ghost is untargetable once after a nonlethal dragon hit', () => {
    const s = battle('ghost'),
      e = s.enemies[0];
    applyDamage(s, e, 1, 'fire', []);
    expect(e.untargetable).toBe(3000);
    tickEnemyAbilities(s, e, 3000, []);
    applyDamage(s, e, 1, 'fire', []);
    expect(e.untargetable).toBe(0);
  });
  it('gargoyle delays its death and rewards exactly once', () => {
    const s = battle('gargoyle'),
      e = s.enemies[0];
    applyDamage(s, e, 200, 'fire', []);
    expect(e.deathDelay).toBe(2000);
    expect(s.enemiesKilled).toBe(0);
    applyDamage(s, e, 200, 'fire', []);
    tickEnemyAbilities(s, e, 2000, []);
    expect(s.enemiesKilled).toBe(1);
    applyDamage(s, e, 200, 'fire', []);
    expect(s.enemiesKilled).toBe(1);
  });
  it('phantom invulnerability expires using simulation time', () => {
    const s = battle();
    s.enemies[0] = createEnemy(s, 'phantom', 80, 1, 0);
    const e = s.enemies[0];
    applyDamage(s, e, 10, 'fire', []);
    expect(e.hp).toBe(80);
    tickEnemyAbilities(s, e, 3000, []);
    applyDamage(s, e, 10, 'fire', []);
    expect(e.hp).toBe(70);
  });
  it('hag heals nearby allies, troll heals only after its quiet interval', () => {
    const s = battle('hag'),
      e = s.enemies[0],
      other = createEnemy(s, 'troll', 100, 1, 3);
    other.hp = 50;
    s.enemies.push(other);
    tickEnemyAbilities(s, e, 1000, []);
    expect(other.hp).toBe(53);
    tickEnemyAbilities(s, other, 1000, []);
    expect(other.hp).toBe(57);
    applyDamage(s, other, 1, 'fire', []);
    tickEnemyAbilities(s, other, 500, []);
    expect(other.hp).toBe(56);
  });
  it('necromancer pauses then summons a discovered monster', () => {
    const s = battle('necromancer'),
      e = s.enemies[0];
    s.knownMonsters = ['imp'];
    expect(tickEnemyAbilities(s, e, 5000, [])).toBe(false);
    expect(e.summonPause).toBe(1000);
    tickEnemyAbilities(s, e, 1000, []);
    expect(s.enemies[1].kind).toBe('imp');
    expect(s.enemiesSummoned).toBe(2);
  });
  it('saves the summon clock left by a completed travel and still rejects a corrupt clock', () => {
    const state = battle('necromancer');
    const enemy = state.enemies[0];
    for (let frame = 0; frame < 300; frame++) tickEnemyAbilities(state, enemy, 1000 / 60, []);
    expect(enemy.summonPause).toBe(1000);
    expect(enemy.summonClock).toBeLessThan(0);
    const { repo } = storage();
    expect(repo.saveSlot(0, state)).toEqual({ ok: true });
    enemy.summonClock = -1;
    expect(repo.saveSlot(0, state).ok).toBe(false);
  });
  it('zombie train releases 5–10 valid children on death', () => {
    const s = battle('zombieTrain');
    applyDamage(s, s.enemies[0], 200, 'fire', []);
    expect(s.enemies.length - 1).toBeGreaterThanOrEqual(5);
    expect(s.enemies.length - 1).toBeLessThanOrEqual(10);
    expect(s.enemies.slice(1).every((e) => ['imp', 'demon', 'seaSerpent'].includes(e.kind))).toBe(true);
  });
  it('lich pickup, death, dropped egg and recovery retain stable IDs', () => {
    const s = battle('lich'),
      e = s.enemies[0];
    e.progress = 15.99;
    moveEnemy(s, e, 100);
    expect(e.max).toBe(250);
    expect(e.empowered).toBe(true);
    const egg = s.eggs[0];
    dropEgg(s, e);
    expect(egg.status).toBe('dropped');
    const imp = createEnemy(s, 'imp', 10, 1, 15.9);
    s.enemies.push(imp);
    moveEnemy(s, imp, 100);
    expect(egg.carrier).toBe(imp.id);
  });
  it('shade uses a straight route and test mode reverses without stealing eggs', () => {
    const s = battle('shade'),
      e = s.enemies[0];
    expect(entityPosition(s, e)).not.toEqual(entityPosition({ ...s, defense: undefined }, e));
    const test = createDefenseState('tutorial', undefined, true),
      imp = createEnemy(test, 'imp', 10, 1, 16);
    test.enemies.push(imp);
    moveEnemy(test, imp, 1);
    expect(imp.returning).toBe(true);
    expect(test.eggs.every((e) => e.status === 'nest')).toBe(true);
  });
  it('shade drops eggs onto the nearest road point so ground enemies can pick them up', () => {
    const s = battle('shade');
    const shade = s.enemies[0];
    const route = routesFor(getMap(s.activeLevel, s.defense!.ruleset))[0];
    shade.progress = route.length - 1;
    moveEnemy(s, shade, 1);
    expect(shade.carryingEgg).not.toBeNull();
    shade.progress = (route.length - 1) * 0.5;
    const [sx, sy] = entityPosition(s, shade);
    const eggId = shade.carryingEgg!;
    dropEgg(s, shade);
    const egg = s.eggs.find((item) => item.id === eggId)!;
    expect(egg.status).toBe('dropped');
    expect(egg.direct).toBeUndefined();
    expect(egg.progress).not.toBeNull();
    const [ex, ey] = entityPosition(s, { progress: egg.progress!, routeId: egg.routeId });
    const expected = nearestPathLocation(s, { x: sx, y: sy });
    expect(egg.routeId).toBe(expected.routeId);
    expect(egg.progress).toBeCloseTo(expected.progress, 5);
    expect(Math.hypot(ex - sx, ey - sy)).toBeCloseTo(expected.distance, 5);

    // Normal road enemy can pick up the snapped egg
    const imp = createEnemy(s, 'imp', 10, 1, Math.max(0, egg.progress! - 0.1));
    s.enemies.push(imp);
    moveEnemy(s, imp, 5000);
    expect(egg.carrier).toBe(imp.id);
  });
  it('shade seeks the nearest egg when reaching an empty nest and saves cleanly', () => {
    const s = battle('shade');
    const route = routesFor(getMap(s.activeLevel, s.defense!.ruleset))[0];
    const nearEgg = s.eggs[0];
    const farEgg = s.eggs[1];
    nearEgg.status = 'dropped';
    nearEgg.progress = route.length - 3;
    nearEgg.routeId = 0;
    nearEgg.returnTimer = 50000;
    farEgg.status = 'dropped';
    farEgg.progress = 1;
    farEgg.routeId = 0;
    farEgg.returnTimer = 50000;
    s.eggs[2].status = 'escaped';

    const shade = s.enemies[0];
    shade.progress = route.length - 1;
    moveEnemy(s, shade, 1);
    expect(shade.seekingEggs).toBe(true);
    expect(shade.returning).toBe(false);

    const [nestX, nestY] = route[route.length - 1];
    const [nearX, nearY] = entityPosition(s, { progress: nearEgg.progress, routeId: 0 });
    const [farX, farY] = entityPosition(s, { progress: farEgg.progress, routeId: 0 });
    moveEnemy(s, shade, 100);
    const [sx, sy] = entityPosition(s, shade);
    expect(Math.hypot(sx - nearX, sy - nearY)).toBeLessThan(Math.hypot(nestX - nearX, nestY - nearY));
    expect(Math.hypot(sx - nearX, sy - nearY)).toBeLessThan(Math.hypot(sx - farX, sy - farY));

    const { repo } = storage();
    expect(repo.saveSlot(0, s)).toEqual({ ok: true });

    // Eventually reaches and picks up the nearest dropped egg, then returns toward spawn
    for (let i = 0; i < 400 && shade.carryingEgg === null; i++) moveEnemy(s, shade, 100);
    expect(shade.carryingEgg).toBe(nearEgg.id);
    expect(shade.returning).toBe(true);

    // If it drops that egg mid-return, the egg snaps back to the nearest road point without direct flag
    dropEgg(s, shade);
    expect(nearEgg.status).toBe('dropped');
    expect(nearEgg.direct).toBeUndefined();
  });
  it('an upgraded dropped egg returns on a simulation timer', () => {
    const s = battle();
    s.defense!.ranks.poison[4] = 1;
    s.enemies[0].progress = 16;
    moveEnemy(s, s.enemies[0], 1);
    dropEgg(s, s.enemies[0]);
    expect(s.eggs[0].returnTimer).toBe(59400);
    tickSpells(s, 59400, []);
    expect(s.eggs[0]).toMatchObject({ status: 'nest', progress: null, carrier: null });
  });
});
describe('spells, upgrades, sandbox and exact persistence', () => {
  it.each(['fire', 'ice', 'poison'] as const)('%s spends mana and sets a saved cooldown', (spell) => {
    const s = battle();
    s.defense!.mana = 200;
    const [x, y] = entityPosition(s, s.enemies[0]);
    castSpell(s, spell, { x, y });
    expect(s.defense!.mana).toBe(50);
    expect(s.defense!.spellCooldowns[spell]).toBe(5000);
    expect(castSpell(s, spell, { x, y })).toEqual([]);
  });
  it('Fire Rain lands after 500 simulation ms and never damages a witch', () => {
    const s = battle('witch');
    s.defense!.mana = 200;
    const [x, y] = entityPosition(s, s.enemies[0]);
    castSpell(s, 'fire', { x, y });
    tickSpells(s, 500, []);
    expect(s.enemies[0].hp).toBe(100);
    expect(s.defense!.impacts).toEqual([]);
  });
  it('permanent purchases deduct exact gold, cap levels and add range', () => {
    const s = createDefenseState();
    s.bankedGold = 1000;
    const engine = new GameEngine(s);
    engine.dispatch({ type: 'buyPermanent', dragon: 'ice', node: 1 });
    expect(engine.state.bankedGold).toBe(970);
    expect(engine.state.defense!.ranks.ice[1]).toBe(1);
    expect(defenseRange(engine.state, { type: 'ice', level: 1, cooldown: 0 })).toBeCloseTo(151 * 1.01);
  });
  it('sandbox resources stay finite in data and are unlimited by policy', () => {
    const s = createDefenseState('tutorial', undefined, true);
    s.gold = 0;
    const engine = new GameEngine(s);
    engine.dispatch({ type: 'choose', dragon: 'ice' });
    engine.dispatch({ type: 'perch', index: 0 });
    for (let i = 0; i < 8; i++) engine.dispatch({ type: 'upgrade' });
    expect(engine.state.towers[0]?.level).toBe(6);
    expect(engine.state.gold).toBe(0);
    engine.dispatch({ type: 'testWave', counts: { imp: 2, demon: 1 } });
    engine.dispatch({ type: 'startWave' });
    expect(engine.state.spawnSchedule).toHaveLength(3);
    expect(JSON.stringify(engine.snapshot())).not.toContain('null,"maxMana"');
  });
  it.each([1, 2] as const)('snapshot and restore produce identical continuation at speed %s', (speed) => {
    const s = battle('lich');
    s.speed = speed;
    s.defense!.mana = 200;
    s.defense!.ranks.fire[4] = 1;
    s.towers[0] = { type: 'ice', level: 6, cooldown: 0 };
    s.towers[1] = { type: 'poison', level: 4, cooldown: 120 };
    const carrier = s.enemies[0];
    carrier.progress = 16;
    moveEnemy(s, carrier, 1);
    const dropped = s.eggs[1];
    dropped.status = 'dropped';
    dropped.progress = 2;
    dropped.returnTimer = 12000;
    dropped.direct = false;
    s.spawnSchedule = [{ kind: 'phantom', hp: 80, spd: movementSpeed(2), at: 1200 }];
    s.enemies.push(createEnemy(s, 'ghost', 100, 1, 1));
    s.enemiesSummoned++;
    s.enemies[1].poison = 5000;
    s.enemies[1].poisonD = 1000;
    s.enemies[1].poisonDamage = 1;
    tickDefenseTowers(s, 16, []);
    castSpell(s, 'fire', { x: 90, y: 300 });
    const original = new GameEngine(s),
      { repo } = storage();
    expect(repo.saveSlot(0, original.snapshot(), { ...createJourney(), activeBattle: true })).toEqual({
      ok: true,
    });
    const read = repo.readSlot(0);
    expect(read.status).toBe('valid');
    if (read.status !== 'valid') return;
    const restored = new GameEngine(read.data.state);
    for (let i = 0; i < 400; i++) expect(restored.step(1000 / 60)).toEqual(original.step(1000 / 60));
    expect(restored.snapshot()).toEqual(original.snapshot());
  });
  it('retains completed rewards and rejects malformed RNG without replacing storage', () => {
    const s = battle();
    s.wave = 5;
    finishBattle(s, true, []);
    const { repo, data } = storage(),
      journey = recordJourneyResult({ ...createJourney(), activeBattle: true }, s);
    expect(repo.saveSlot(0, s, journey)).toEqual({ ok: true });
    const bank = s.bankedGold;
    finishBattle(s, true, []);
    expect(s.bankedGold).toBe(bank);
    s.defense!.rng = 0;
    const raw = JSON.stringify({ version: 2, savedAt: 0, state: s });
    data.set('infernalDefense.save.1', raw);
    expect(repo.readSlot(1).status).toBe('error');
    expect(data.get('infernalDefense.save.1')).toBe(raw);
  });
  it('imports the upstream v1 checkpoint with mana, upgrades and discovered enemies', () => {
    const { repo, data } = storage();
    data.set(
      'infernalDefense.save.0',
      JSON.stringify({
        version: 1,
        gold: 120,
        lives: 5,
        wave: 2,
        bankedGold: 80,
        mana: 150,
        maxMana: 225,
        permanentUpgrades: { fire: 1, green: 2, blue: 3 },
        permanentRanks: { fire: [1, 0, 0, 0, 0], green: [0, 0, 0, 0, 0], blue: [0, 0, 0, 0, 0] },
        knownMonsters: ['imp', 'witch'],
      }),
    );
    const result = repo.readSlot(0);
    expect(result.status).toBe('valid');
    if (result.status === 'valid') {
      expect(result.data.state.defense).toMatchObject({ mana: 150, maxMana: 225 });
      expect(result.data.state.defense?.ranks.poison[5]).toBe(2);
      expect(result.data.state.wave).toBe(2);
    }
  });
});

describe('overlapping waves and post-spawn countdown', () => {
  it('starts the 5-second countdown wheel 5 seconds after the last enemy spawns, even while enemies remain', () => {
    const engine = new GameEngine(createDefenseState('level1', undefined, false, 'defense-2'));
    engine.dispatch({ type: 'startWave' });
    expect(engine.state.wave).toBe(1);
    expect(engine.state.defense?.nextWaveDelay ?? null).toBeNull();
    // Leave only the last spawn at simulationTime = 0 and hold it in battle by zeroing tower damage.
    engine.state.spawnSchedule = [{ kind: 'demon', hp: 5000, spd: 0.01, at: 0, wave: 1 }];
    engine.step(100);
    expect(engine.state.spawnSchedule).toHaveLength(0);
    expect(engine.state.enemies).toHaveLength(1);
    expect(engine.state.defense?.nextWaveDelay).toBe(defenseRules.postSpawnWaveDelayMs);
    expect(engine.state.defense?.countdown).toBeNull();
    expect(engine.dispatch({ type: 'startWave' })).toEqual([]);
    expect(presentBattle(engine.state, false).startDisabled).toBe(true);
    expect(presentSummon(engine.state).visible).toBe(false);

    engine.step(4000);
    expect(engine.state.defense?.nextWaveDelay).toBeCloseTo(1000);
    expect(engine.state.defense?.countdown).toBeNull();

    engine.step(1000);
    expect(engine.state.phase).toBe('battle');
    expect(engine.state.defense?.nextWaveDelay).toBeNull();
    expect(engine.state.defense?.countdown).toBe(defenseRules.waveCountdownMs);
    expect(presentBattle(engine.state, false).startDisabled).toBe(false);
    expect(presentSummon(engine.state).visible).toBe(true);
  });

  it('skips any remaining post-spawn delay and pays wave gold immediately if all enemies are defeated early', () => {
    const engine = new GameEngine(createDefenseState('level1', undefined, false, 'defense-2'));
    engine.dispatch({ type: 'startWave' });
    engine.state.spawnSchedule = [{ kind: 'imp', hp: 10, spd: 0.01, at: 0, wave: 1 }];
    engine.step(100);
    expect(engine.state.defense?.nextWaveDelay).toBe(defenseRules.postSpawnWaveDelayMs);
    const goldBefore = engine.state.gold;
    applyDamage(engine.state, engine.state.enemies[0], 50, 'fire', []);
    engine.step(100);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.defense?.nextWaveDelay).toBeNull();
    expect(engine.state.defense?.countdown).toBe(defenseRules.waveCountdownMs);
    expect(engine.state.gold).toBe(goldBefore + 35 + 6);
  });

  it('supports overlapping waves and awards end-of-wave gold only when a wave is fully defeated', () => {
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.defense.ranks.poison[nodeIndex('poison', 'earlyWaveMana')] = 2; // +10% early mana
    const engine = new GameEngine(state);
    engine.dispatch({ type: 'startWave' });
    engine.state.spawnSchedule = [];
    engine.state.enemies = [createEnemy(engine.state, 'necromancer', 500, 0.01, 0, undefined, 1)];
    summonEnemy(engine.state, 'skeleton', engine.state.enemies[0]);
    expect(engine.state.enemies[1].wave).toBe(1);
    engine.state.defense!.countdown = 3000;

    // Early summon mid-battle grants early mana and overlaps wave 2 onto wave 1.
    const events = engine.dispatch({ type: 'startWave' });
    expect(events.some((e) => e.type === 'save')).toBe(true);
    expect(engine.state.wave).toBe(2);
    expect(engine.state.defense?.activeWaves).toEqual([1, 2]);
    expect(engine.state.defense?.mana).toBeCloseTo(33);
    expect(engine.state.enemies.some((e) => e.wave === 1)).toBe(true);
    expect(engine.state.spawnSchedule.every((s) => s.wave === 2)).toBe(true);

    // Spawn wave 2 as a single controllable enemy.
    engine.state.spawnSchedule = [{ kind: 'demon', hp: 500, spd: 0.01, at: engine.state.simulationTime, wave: 2 }];
    engine.step(100);
    expect(engine.state.enemies.filter((e) => e.wave === 1)).toHaveLength(2);
    expect(engine.state.enemies.filter((e) => e.wave === 2)).toHaveLength(1);

    // Defeating only the parent necromancer does NOT pay wave 1 bonus yet because its skeleton is alive.
    const goldAfterKill1 = engine.state.gold;
    applyDamage(engine.state, engine.state.enemies[0], 1000, 'fire', []);
    engine.step(100);
    expect(engine.state.gold).toBe(goldAfterKill1 + 6);
    expect(engine.state.defense?.activeWaves).toEqual([1, 2]);

    // Defeating the wave 1 skeleton pays wave 1 bonus (35) while wave 2 stays in battle.
    const goldBeforeSkeleton = engine.state.gold;
    const skeleton = engine.state.enemies.find((e) => e.wave === 1)!;
    applyDamage(engine.state, skeleton, 1000, 'fire', []);
    const wave1Events = engine.step(100);
    expect(engine.state.phase).toBe('battle');
    expect(engine.state.defense?.activeWaves).toEqual([2]);
    expect(engine.state.gold).toBe(goldBeforeSkeleton + 6 + 35);
    expect(wave1Events.some((e) => e.type === 'message' && e.text.includes('Wave 1 repelled'))).toBe(true);

    // Defeating wave 2 pays wave 2 bonus (45) and returns to ready.
    const goldBeforeWave2 = engine.state.gold;
    applyDamage(engine.state, engine.state.enemies[0], 1000, 'fire', []);
    engine.step(100);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.defense?.activeWaves).toEqual([]);
    expect(engine.state.gold).toBe(goldBeforeWave2 + 6 + 45);
  });

  it('auto-starts the next wave when the mid-battle countdown expires and never delays past the final wave', () => {
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.defense.ranks.ice[nodeIndex('ice', 'waveDelay')] = 1; // 0.95x countdown wheel speed
    const engine = new GameEngine(state);
    engine.dispatch({ type: 'startWave' });
    engine.state.spawnSchedule = [];
    engine.state.enemies = [createEnemy(engine.state, 'demon', 500, 0.01, 0, undefined, 1)];
    engine.state.defense!.countdown = 950;
    engine.step(1000);
    expect(engine.state.wave).toBe(2);
    expect(engine.state.defense?.countdown).toBeNull();

    // Jump to wave 5 with an overlapping wave 4 enemy still alive.
    engine.state.wave = 5;
    engine.state.enemies = [createEnemy(engine.state, 'demon', 500, 0.01, 0, undefined, 4)];
    engine.state.defense!.activeWaves = [4, 5];
    engine.state.spawnSchedule = [{ kind: 'imp', hp: 20, spd: 0.01, at: engine.state.simulationTime, wave: 5 }];
    engine.step(100);
    expect(engine.state.defense?.nextWaveDelay).toBeUndefined();
    expect(engine.state.defense?.countdown).toBeNull();

    // Defeating wave 5 while wave 4 survives does NOT win yet.
    const wave5Enemy = engine.state.enemies.find((e) => e.wave === 5)!;
    applyDamage(engine.state, wave5Enemy, 100, 'fire', []);
    engine.step(100);
    expect(engine.state.phase).toBe('battle');
    expect(engine.state.defense?.activeWaves).toEqual([4]);

    // Defeating the leftover wave 4 enemy finishes the battle as won.
    applyDamage(engine.state, engine.state.enemies[0], 1000, 'fire', []);
    engine.step(100);
    expect(engine.state.phase).toBe('won');
  });

  it('saves, restores, and validates overlapping wave metadata cleanly', () => {
    const engine = new GameEngine(createDefenseState('level1', undefined, false, 'defense-2'));
    engine.dispatch({ type: 'startWave' });
    engine.state.spawnSchedule = [{ kind: 'imp', hp: 20, spd: 0.01, at: 0, wave: 1 }];
    engine.step(100);
    const { data, repo } = storage();
    expect(repo.saveSlot(0, engine.snapshot(), { ...createJourney(), activeBattle: true })).toEqual({ ok: true });
    expect(repo.readSlot(0).status).toBe('valid');

    const bad = engine.snapshot();
    bad.defense!.nextWaveDelay = 99999;
    data.set('infernalDefense.save.1', JSON.stringify({ version: 2, savedAt: 0, state: bad }));
    expect(repo.readSlot(1).status).toBe('error');
  });

  it('emits valid visuals for Ice spell and level 5 Fire wave', () => {
    const s = battle('demon');
    s.defense!.mana = 200;
    s.towers[0] = { type: 'fire', level: 5, cooldown: 0 };
    castSpell(s, 'ice', undefined);
    tickDefenseTowers(s, 16, []);
    expect(s.defense!.visuals.some((v) => v.kind === 'ice')).toBe(true);
    expect(s.defense!.visuals.some((v) => v.kind === 'fire' && v.shape === 'wave')).toBe(true);

    const { repo } = storage();
    expect(repo.saveSlot(0, new GameEngine(s).snapshot(), { ...createJourney(), activeBattle: true })).toEqual({
      ok: true,
    });
    expect(repo.readSlot(0).status).toBe('valid');
  });

  it('interleaves endless waves, spaces slow spawns, and staggers summoned monsters along the trail', () => {
    const endless = new GameEngine(createDefenseState('endless', undefined, false, 'defense-2'));
    endless.state.wave = 2;
    endless.dispatch({ type: 'startWave' });
    const firstKinds = endless.state.spawnSchedule.slice(0, 4).map((s) => s.kind);
    expect(new Set(firstKinds).size).toBeGreaterThan(1);

    const singleRoute = new GameEngine(createDefenseState('level1', undefined, false, 'defense-2'));
    singleRoute.state.wave = 1;
    singleRoute.dispatch({ type: 'startWave' });
    const demons = singleRoute.state.spawnSchedule.filter((s) => s.kind === 'demon');
    expect(demons).toHaveLength(2);
    expect(demons[1].at - demons[0].at).toBeGreaterThan(602);

    const necroBattle = battle('necromancer');
    necroBattle.enemies[0].progress = 6;
    necroBattle.knownMonsters = ['imp'];
    tickEnemyAbilities(necroBattle, necroBattle.enemies[0], 5000, []);
    tickEnemyAbilities(necroBattle, necroBattle.enemies[0], 1000, []);
    expect(necroBattle.enemies).toHaveLength(2);
    expect(necroBattle.enemies[1].progress).toBeLessThan(necroBattle.enemies[0].progress);

    const trainBattle = battle('zombieTrain');
    trainBattle.enemies[0].progress = 6;
    applyDamage(trainBattle, trainBattle.enemies[0], 300, 'fire', []);
    const spawnedProgresses = trainBattle.enemies.slice(1).map((e) => e.progress);
    expect(new Set(spawnedProgresses).size).toBe(spawnedProgresses.length);
  });

  it('gives Hell Knight HP 100, speed 7, and pushes slower monsters without blocking normal pass-through', () => {
    expect(enemyRoster.hellKnight.hp).toBe(100);
    expect(enemyRoster.hellKnight.rating).toBe(7);

    const pushBattle = battle('demon');
    const demon = pushBattle.enemies[0];
    demon.progress = 1.05;
    const knight = createEnemy(pushBattle, 'hellKnight', 100, movementSpeed(7), 1.0);
    pushBattle.enemies.push(knight);
    moveEnemy(pushBattle, knight, 1000);
    expect(knight.progress).toBeGreaterThan(1.05);
    expect(demon.progress).toBeGreaterThan(knight.progress);

    const returningBattle = battle('demon');
    const returningDemon = returningBattle.enemies[0];
    returningDemon.progress = 5.0;
    returningDemon.returning = true;
    const returningKnight = createEnemy(returningBattle, 'hellKnight', 100, movementSpeed(7), 5.05);
    returningKnight.returning = true;
    returningBattle.enemies.push(returningKnight);
    moveEnemy(returningBattle, returningKnight, 1000);
    expect(returningKnight.progress).toBeLessThan(5.0);
    expect(returningDemon.progress).toBeLessThan(returningKnight.progress);

    const passBattle = battle('demon');
    const slowDemon = passBattle.enemies[0];
    slowDemon.progress = 1.05;
    const serpent = createEnemy(passBattle, 'seaSerpent', 15, movementSpeed(9), 1.0);
    passBattle.enemies.push(serpent);
    moveEnemy(passBattle, serpent, 1000);
    expect(serpent.progress).toBeGreaterThan(slowDemon.progress);
    expect(slowDemon.progress).toBe(1.05);
  });
});

