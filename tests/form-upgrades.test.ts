import { describe, expect, it } from 'vitest';
import { dragonFormRecipes, dragonForms } from '../src/content/dragon-forms';
import type { DragonForm } from '../src/domain/model';
import { formUpgradeCost, formUpgrades, type FormUpgradeId } from '../src/content/upgrades';
import { TrophyStore } from '../src/app/trophy-store';
import { regularCampaignLevels } from '../src/content/trophies';
import { getMap, routesFor } from '../src/content/catalog';
import { advancePathProgress } from '../src/content/path';
import { createDefenseState, highestUpgradeTree } from '../src/game/defense-state';
import { defenseRange, tickDefenseTowers, towerSummary } from '../src/game/defense-combat';
import { GameEngine } from '../src/game/engine';
import { createEnemy } from '../src/game/enemy-factory';
import { formInterval, traceCurvedMapBeam } from '../src/game/evolution-combat';
import { entityPosition } from '../src/game/geometry';
import { createJourney } from '../src/game/journey';
import type { DefenseBattle, EvolutionTower } from '../src/game/types';
import { SaveRepository } from '../src/services/storage';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    raw: data,
  };
}

function evolvedTower(form: DragonForm, x = 250, y = 250): EvolutionTower {
  const colors = dragonFormRecipes[form][0];
  const type = colors[0] === 'red' ? 'fire' : colors[0] === 'blue' ? 'ice' : 'poison';
  return {
    type,
    level: colors.length,
    cooldown: 0,
    position: { x, y },
    evolution: { colors: [...colors], form },
  };
}

function battleWith(form: DragonForm, upgrades: FormUpgradeId[] = []): DefenseBattle {
  const state = createDefenseState('emberGauntlet', undefined, false, 'defense-2');
  state.phase = 'battle';
  state.towers = [evolvedTower(form)];
  if (upgrades.length) state.defense.formUpgrades = [...upgrades];
  return state;
}

describe('Tier 3 Mastery permanent upgrades', () => {
  it('defines all 10 upgrades costing 5,000 gold each', () => {
    expect(formUpgrades).toHaveLength(10);
    expect(formUpgradeCost).toBe(5000);
    expect(new Set(formUpgrades.map((item) => item.form)).size).toBe(10);
  });

  it('resets only the single color tree with the most ranks and deducts 5,000 gold', () => {
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.bankedGold = 15000;
    state.defense.ranks.fire = [2, 1, 0, 0, 0]; // 3
    state.defense.ranks.ice = [3, 2, 1, 0, 0]; // 6 (highest)
    state.defense.ranks.poison = [1, 1, 1, 1, 0]; // 4
    expect(highestUpgradeTree(state)).toEqual({ dragon: 'ice', total: 6 });

    const engine = new GameEngine(state);
    const events = engine.dispatch({ type: 'buyFormUpgrade', form: 'turquoise' });
    expect(events.some((e) => e.type === 'save')).toBe(true);
    expect(engine.state.bankedGold).toBe(10000);
    expect(engine.state.defense?.formUpgrades).toEqual(['turquoise']);
    expect(engine.state.defense?.ranks.ice).toEqual([0, 0, 0, 0, 0]);
    expect(engine.state.defense?.ranks.fire).toEqual([2, 1, 0, 0, 0]);
    expect(engine.state.defense?.ranks.poison).toEqual([1, 1, 1, 1, 0]);

    // Next highest is now Yellow (4)
    expect(engine.dispatch({ type: 'buyFormUpgrade', form: 'pink' }).length).toBeGreaterThan(0);
    expect(engine.state.defense?.ranks.poison).toEqual([0, 0, 0, 0, 0]);
    expect(engine.state.defense?.ranks.fire).toEqual([2, 1, 0, 0, 0]);
    expect(engine.state.bankedGold).toBe(5000);

    // Duplicate purchase is ignored
    expect(engine.dispatch({ type: 'buyFormUpgrade', form: 'pink' })).toEqual([]);
    expect(engine.state.bankedGold).toBe(5000);
    expect(engine.state.defense?.ranks.fire).toEqual([2, 1, 0, 0, 0]);

    // Insufficient gold is ignored
    engine.state.bankedGold = 4999;
    expect(engine.dispatch({ type: 'buyFormUpgrade', form: 'sun' })).toEqual([]);
    expect(engine.state.defense?.formUpgrades).toEqual(['turquoise', 'pink']);
  });

  it('rejects mastery purchases during battle or sandbox', () => {
    const battle = createDefenseState('level1', undefined, false, 'defense-2');
    battle.bankedGold = 10000;
    battle.phase = 'battle';
    expect(new GameEngine(battle).dispatch({ type: 'buyFormUpgrade', form: 'sun' })).toEqual([]);

    const sandbox = createDefenseState('level1', undefined, true, 'defense-2');
    sandbox.bankedGold = 10000;
    expect(new GameEngine(sandbox).dispatch({ type: 'buyFormUpgrade', form: 'sun' })).toEqual([]);
  });

  it('persists formUpgrades through SaveRepository and validates invalid entries', () => {
    const storage = memoryStorage();
    const repo = new SaveRepository(storage);
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.defense.formUpgrades = ['white', 'yellow3'];
    expect(repo.saveSlot(0, state, createJourney())).toEqual({ ok: true });
    const loaded = repo.readSlot(0);
    expect(loaded.status).toBe('valid');
    if (loaded.status === 'valid') expect(loaded.data.state.defense?.formUpgrades).toEqual(['white', 'yellow3']);

    // Corrupt entry is rejected
    const raw = JSON.parse(storage.raw.get('infernalDefense.save.0')!);
    raw.state.defense.formUpgrades = ['unknownForm'];
    storage.raw.set('infernalDefense.save.0', JSON.stringify(raw));
    expect(repo.readSlot(0).status).toBe('error');
  });

  it('preserves unlocked formUpgrades during map-mismatch save recovery', () => {
    const storage = memoryStorage();
    const repo = new SaveRepository(storage);
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.defense.formUpgrades = ['bloodRed', 'red3'];
    repo.saveSlot(0, state, createJourney());
    const raw = JSON.parse(storage.raw.get('infernalDefense.save.0')!);
    // Place a grid-snapped tower directly on the road to trigger map mismatch recovery
    raw.state.towers[0] = {
      type: 'fire',
      level: 1,
      cooldown: 0,
      position: { x: 25, y: 275 },
      evolution: { colors: ['red'], form: 'red' },
    };
    storage.raw.set('infernalDefense.save.0', JSON.stringify(raw));
    expect(repo.readSlot(0).status).toBe('error');
    const recovered = repo.recoverSlot(0);
    expect(recovered.ok).toBe(true);
    if (recovered.ok) expect(recovered.data.state.defense?.formUpgrades).toEqual(['bloodRed', 'red3']);
  });

  it('applies triple range for Turquoise and Blue 3', () => {
    const tBase = battleWith('turquoise');
    const tUp = battleWith('turquoise', ['turquoise']);
    expect(defenseRange(tUp, tUp.towers[0]!)).toBeCloseTo(defenseRange(tBase, tBase.towers[0]!) * 3);

    const bBase = battleWith('blue3');
    const bUp = battleWith('blue3', ['blue3']);
    expect(defenseRange(bUp, bUp.towers[0]!)).toBeCloseTo(defenseRange(bBase, bBase.towers[0]!) * 3);
  });

  it('triples Pink ability duration from 4s to 12s', () => {
    const state = battleWith('pink', ['pink']);
    const tower = state.towers[0] as EvolutionTower;
    const enemy = createEnemy(state, 'imp', 500, 1, 0);
    const [ex, ey] = entityPosition(state, enemy);
    tower.position = { x: ex, y: ey };
    state.enemies = [enemy];
    tickDefenseTowers(state, 16, []);
    expect(enemy.abilityDisabled).toBe(12000);
    expect(enemy.nullified).toBe(12000);
  });

  it('lets Blood Red shoot 2 beams and Red 3 shoot 6 beams', () => {
    const blood = battleWith('bloodRed', ['bloodRed']);
    const bt = blood.towers[0] as EvolutionTower;
    blood.enemies = [0, 0.2, 0.4].map((p) => createEnemy(blood, 'imp', 500, 1, p));
    const [bx, by] = entityPosition(blood, blood.enemies[0]);
    bt.position = { x: bx, y: by };
    tickDefenseTowers(blood, 16, []);
    expect(bt.beamIds).toHaveLength(2);

    const red3 = battleWith('red3', ['red3']);
    const rt = red3.towers[0] as EvolutionTower;
    red3.enemies = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((p) => createEnemy(red3, 'imp', 500, 1, p));
    const [rx, ry] = entityPosition(red3, red3.enemies[0]);
    rt.position = { x: rx, y: ry };
    tickDefenseTowers(red3, 16, []);
    expect(rt.beamIds).toHaveLength(6);
  });

  it('keeps White at normal thickness and curves up to 5 degrees per enemy toward the nearest target', () => {
    const bounds = { width: 800, height: 600 };
    // Normal thickness: a bystander 40px off-axis is NOT hit on a straight shot
    const straight = traceCurvedMapBeam(
      { x: 0, y: 300 },
      { x: 100, y: 300 },
      [
        { id: 1, point: { x: 100, y: 300 } },
        { id: 2, point: { x: 250, y: 340 } },
      ],
      bounds,
    );
    expect(straight.hitIds).toEqual([1]);

    // Gentle 4° per-step bend: beam curves smoothly through each enemy in turn
    const a = (4 * Math.PI) / 180;
    const p1 = { x: 100, y: 300 };
    const p2 = { x: p1.x + Math.cos(a) * 100, y: p1.y + Math.sin(a) * 100 };
    const p3 = { x: p2.x + Math.cos(a * 2) * 100, y: p2.y + Math.sin(a * 2) * 100 };
    const curved = traceCurvedMapBeam(
      { x: 0, y: 300 },
      p1,
      [
        { id: 1, point: p1 },
        { id: 2, point: p2 },
        { id: 3, point: p3 },
      ],
      bounds,
    );
    expect(curved.hitIds).toEqual([1, 2, 3]);
    expect(curved.points.length).toBe(5); // origin, p1, p2, p3, map edge

    // Sharp 20° offset far ahead: capped at 5°, so it bends toward enemy 2 without snapping 20° to hit it
    const sharp = { x: 100 + Math.cos((20 * Math.PI) / 180) * 300, y: 300 + Math.sin((20 * Math.PI) / 180) * 300 };
    const clamped = traceCurvedMapBeam(
      { x: 0, y: 300 },
      p1,
      [
        { id: 1, point: p1 },
        { id: 2, point: sharp },
      ],
      bounds,
    );
    expect(clamped.hitIds).toEqual([1]);
    const end = clamped.points[clamped.points.length - 1];
    const finalAngleDeg = (Math.atan2(end.y - p1.y, end.x - p1.x) * 180) / Math.PI;
    expect(finalAngleDeg).toBeCloseTo(5, 3);

    // Total bend cap: an arc turning 5° per enemy stops curving once total bend reaches 90°
    const arcStep = (5 * Math.PI) / 180;
    const arcCandidates = [];
    let ax = 80;
    let ay = 80;
    let ang = 0;
    for (let i = 0; i < 24; i++) {
      arcCandidates.push({ id: i + 1, point: { x: ax, y: ay } });
      ang += arcStep;
      ax += Math.cos(ang) * 45;
      ay += Math.sin(ang) * 45;
    }
    const capped = traceCurvedMapBeam({ x: 0, y: 80 }, { x: 80, y: 80 }, arcCandidates, { width: 1200, height: 1200 });
    const prev = capped.points[capped.points.length - 2];
    const last = capped.points[capped.points.length - 1];
    const cappedAngleDeg = (Math.atan2(last.y - prev.y, last.x - prev.x) * 180) / Math.PI;
    expect(cappedAngleDeg).toBeCloseTo(90, 2);

    // Summary reflects both caps
    const state = battleWith('white', ['white']);
    const tower = state.towers[0] as EvolutionTower;
    expect(towerSummary(state, tower)).toContain('90° max');

    // Confirm combat applies damage to the targeted enemy along the curved ray in battle
    const battle = battleWith('white', ['white']);
    const bt = battle.towers[0] as EvolutionTower;
    const route = routesFor(getMap(battle.activeLevel, battle.defense.ruleset))[0];
    const e1 = createEnemy(battle, 'imp', 500, 1, advancePathProgress(route, 0, 100));
    const e2 = createEnemy(battle, 'imp', 500, 1, advancePathProgress(route, e1.progress, 40));
    const [e2x, e2y] = entityPosition(battle, e2);
    bt.position = { x: e2x + 100, y: e2y };
    battle.enemies = [e1, e2];
    tickDefenseTowers(battle, 16, []);
    expect(e2.hp).toBeLessThan(500);
  });

  it('adds a 25% slow to Sun without overriding stronger slows', () => {
    const state = battleWith('sun', ['sun']);
    const tower = state.towers[0] as EvolutionTower;
    const enemy = createEnemy(state, 'imp', 500, 1, 0);
    const strong = createEnemy(state, 'imp', 500, 1, 0.1);
    strong.slow = 2000;
    strong.slowMultiplier = 0.25;
    const [ex, ey] = entityPosition(state, enemy);
    tower.position = { x: ex, y: ey };
    state.enemies = [enemy, strong];
    tickDefenseTowers(state, 16, []);
    expect(enemy.slow).toBeGreaterThan(0);
    expect(enemy.slowMultiplier).toBe(0.75);
    expect(strong.slowMultiplier).toBe(0.25);
  });

  it('doubles Gray Tar damage and radius', () => {
    const base = battleWith('gray');
    const upgraded = battleWith('gray', ['gray']);
    const baseEnemy = createEnemy(base, 'imp', 500, 1, 0);
    const upEnemy = createEnemy(upgraded, 'imp', 500, 1, 0);
    const [x, y] = entityPosition(base, baseEnemy);
    base.towers[0]!.position = { x, y };
    upgraded.towers[0]!.position = { x, y };
    base.enemies = [baseEnemy];
    upgraded.enemies = [upEnemy];
    tickDefenseTowers(base, 16, []);
    tickDefenseTowers(upgraded, 16, []);
    expect(500 - upEnemy.hp).toBeCloseTo((500 - baseEnemy.hp) * 2);
    expect(base.defense.visuals[0].shape).toBe('tar');
    expect(upgraded.defense.visuals[0].radius).toBe((dragonForms.gray.radius ?? 0) * 2);
    expect(baseEnemy.slow).toBeGreaterThan(0);
    expect(baseEnemy.slowMultiplier).toBe(0.25);
  });

  it('gives Black a continuous Shade-hunting beam (190 range, 1/10 non-Shade damage, 2 beams on mastery)', () => {
    const base = battleWith('black');
    const baseTower = base.towers[0] as EvolutionTower;
    expect(defenseRange(base, baseTower)).toBeCloseTo(190);
    expect(dragonForms.black.interval).toBe(100);
    expect(dragonForms.black.damage * 10).toBe(45);

    const imp = createEnemy(base, 'imp', 500, 1, 0.5);
    const shade = createEnemy(base, 'shade', 500, 1, 0.1);
    const [sx, sy] = entityPosition(base, shade);
    baseTower.position = { x: sx, y: sy };
    base.enemies = [imp, shade];
    tickDefenseTowers(base, 16, []);
    expect(baseTower.beamIds).toEqual([shade.id]);
    const shadeDamage = 500 - shade.hp;
    expect(shadeDamage).toBeGreaterThan(0);
    expect(imp.hp).toBe(500);

    // Non-Shade takes 1/10 damage when targeted
    const nonShade = battleWith('black');
    const nonShadeTower = nonShade.towers[0] as EvolutionTower;
    const onlyImp = createEnemy(nonShade, 'imp', 500, 1, 0.2);
    const [ix, iy] = entityPosition(nonShade, onlyImp);
    nonShadeTower.position = { x: ix, y: iy };
    nonShade.enemies = [onlyImp];
    tickDefenseTowers(nonShade, 16, []);
    expect(500 - onlyImp.hp).toBeCloseTo(shadeDamage * 0.1, 4);

    // Mastery upgrade shoots 2 separate beams and still reduces non-Shade damage by 90%
    const upgraded = battleWith('black', ['black']);
    const upTower = upgraded.towers[0] as EvolutionTower;
    const upShade = createEnemy(upgraded, 'shade', 500, 1, 0.1);
    const upImp = createEnemy(upgraded, 'imp', 500, 1, 0.1);
    const [ux, uy] = entityPosition(upgraded, upShade);
    upTower.position = { x: ux, y: uy };
    upgraded.enemies = [upImp, upShade];
    tickDefenseTowers(upgraded, 16, []);
    expect(upTower.beamIds).toEqual([upShade.id, upImp.id]);
    expect(500 - upShade.hp).toBeCloseTo(shadeDamage, 4);
    expect(500 - upImp.hp).toBeCloseTo(shadeDamage * 0.1, 4);
    expect(towerSummary(upgraded, upTower)).toContain('Two black beams');
  });

  it('doubles Yellow 3 attack speed', () => {
    const base = battleWith('yellow3');
    const upgraded = battleWith('yellow3', ['yellow3']);
    expect(formInterval(upgraded, upgraded.towers[0] as EvolutionTower)).toBeCloseTo(
      formInterval(base, base.towers[0] as EvolutionTower) / 2,
    );
  });

  it('counts mastery upgrades against the noUpgradesCampaign trophy', () => {
    const store = new TrophyStore();
    const state = createDefenseState(regularCampaignLevels[11], undefined, false, 'defense-2');
    state.phase = 'won';
    state.defense.formUpgrades = ['sun'];
    const journey = { ...createJourney(), completedLevels: regularCampaignLevels.slice(0, 11) };
    expect(store.checkState(state, journey).map((t) => t.id)).not.toContain('noUpgradesCampaign');
  });
});
