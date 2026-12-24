import { describe, expect, it } from 'vitest';
import { battlefields, getMap, multiplayerBattlefields, routesFor } from '../src/content/maps';
import { isTowerGridCellBlocked, towerGridCellAt, towerGridCellSize } from '../src/content/tower-grid';
import { createDefenseState } from '../src/game/defense-state';
import { dropEgg, moveEnemy } from '../src/game/eggs';
import { createEnemy } from '../src/game/enemy-factory';
import { GameEngine } from '../src/game/engine';
import { entityPosition, isValidTowerGridPosition } from '../src/game/geometry';
import { validateState } from '../src/services/save-schema';
import { mobileBattlefieldArtwork } from '../src/ui/mobile-battlefield';
import { deviceMapLayout, portraitMapLayout } from '../src/ui/mobile-map-layout';
import { themedBattlefield } from '../src/ui/themed-battlefield';
import type { MobileMapLayout, Level } from '../src/game/types';

describe('authored mobile battlefields', () => {
  it('uses the same coordinate frame for newly started battles on every device', () => {
    expect(deviceMapLayout()).toEqual({
      version: 1,
      width: 888,
      height: 500,
      insets: { top: 100, right: 50, bottom: 100, left: 50 },
    });
  });

  for (const [vw, vh] of [
    [375, 667],
    [390, 844],
    [412, 915],
    [768, 1024],
  ]) {
    it(`expands portrait maps across the full screen without side dead zones at ${vw}x${vh}`, () => {
      const layout = portraitMapLayout(vw, vh);
      expect(layout.insets).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(layout.width % 50).toBe(0);
      expect(layout.height % 50).toBe(0);

      for (const level of [...Object.keys(battlefields), ...Object.keys(multiplayerBattlefields)] as Level[]) {
        const map = getMap(level, 'defense-2', layout);
        if (level === 'calderaOrbit') {
          expect(map.width).toBe(layout.width + 100);
          expect(map.height).toBe(layout.height + 100);
        }
        expect(map.placementBounds).toEqual({ left: 0, right: map.width, top: 0, bottom: map.height });
        for (const area of map.bonusAreas) expect(isValidTowerGridPosition(area, map)).toBe(true);
        expect(new Set(map.bonusAreas.map(({ x, y }) => `${x}:${y}`)).size).toBe(5);
        if (level === 'shatteredCauseway') {
          const mana = map.bonusAreas.find((area) => area.kind === 'mana')!;
          const damage = map.bonusAreas.find((area) => area.kind === 'damage')!;
          const range = map.bonusAreas.find((area) => area.kind === 'range')!;
          const food = map.bonusAreas.find((area) => area.kind === 'food')!;
          expect(mana.x).toBe(damage.x);
          expect(range.x).toBe(food.x);
          expect(mana.y).toBe(range.y);
          expect(damage.y).toBe(food.y);
          expect(range.x).toBeGreaterThan(mana.x);
          expect(map.forks).toHaveLength(0);
          const ys = map.path.map(([, py]) => py);
          const midY = map.path[0][1];
          expect(Math.max(...ys)).toBeGreaterThan(midY);
          expect(Math.min(...ys)).toBeLessThan(midY);
          const end = map.path.at(-1)!;
          expect(end[1]).toBeCloseTo(midY);
          expect(end[0]).toBeGreaterThan(map.width * 0.85);
        }
        const ys = routesFor(map)
          .flat()
          .map(([, y]) => y);
        const ySpan = Math.max(...ys) - Math.min(...ys);
        const minFactor = level === 'twinCinder' ? 0.25 : map.mobileRouteScale ? 0.43 : 0.6;
        expect(ySpan, level).toBeGreaterThan(map.height * minFactor);
      }

      const state = createDefenseState('level1', undefined, false, 'defense-2', layout);
      expect(() => validateState(state)).not.toThrow();

      const endless = getMap('endless', 'defense-2', layout);
      const cells: { x: number; y: number }[] = [];
      for (let y = towerGridCellSize / 2; y < endless.height; y += towerGridCellSize)
        for (let x = towerGridCellSize / 2; x < endless.width; x += towerGridCellSize) {
          const cell = towerGridCellAt(endless, { x, y });
          if (cell && cell.width === 50 && cell.height === 50 && !isTowerGridCellBlocked(endless, cell))
            cells.push({ x, y });
        }
      expect(cells.length).toBeGreaterThan(60);
    });
  }

  for (const aspect of [568 / 320, 844 / 390, 1024 / 768]) {
    const height = Math.max(500, 800 / aspect);
    const layout: MobileMapLayout = {
      version: 1,
      width: height * aspect,
      height,
      insets: { top: 100, bottom: 100, left: 50, right: 50 },
    };
    for (const level of ['level1', 'meadow', 'volcanic', 'fireTrial'] as Level[]) {
      it(`composes ${level} across a ${aspect.toFixed(2)} device frame with clear bonus cells`, () => {
        const map = getMap(level, 'defense-2', layout);
        expect(map.width / map.height).toBeCloseTo(aspect);
        expect(map.path.at(-1)![0]).toBeGreaterThan(map.width * 0.8);
        expect(map.path[1][0]).toBeLessThan(map.width * 0.2);
        expect(map.path).toHaveLength(17);
        expect(map.forks).toHaveLength(level === 'level1' || level === 'meadow' ? 0 : 1);
        for (const area of map.bonusAreas) expect(isValidTowerGridPosition(area, map)).toBe(true);
        expect(new Set(map.bonusAreas.map(({ x, y }) => `${x}:${y}`)).size).toBe(5);
      });
    }
  }

  it('round-trips device dimensions, towers and spell positions beyond the old 700-unit limit', () => {
    const layout: MobileMapLayout = {
      version: 1,
      width: 1100,
      height: 500,
      insets: { top: 100, bottom: 100, left: 50, right: 50 },
    };
    const state = createDefenseState('level1', undefined, false, 'defense-2', layout);
    const map = getMap('level1', 'defense-2', layout);
    const engine = new GameEngine(state);
    const point = map.bonusAreas.find(({ x }) => x > 700)!;
    engine.dispatch({ type: 'choose', dragon: 'fire' });
    engine.dispatch({ type: 'place', point });
    expect(engine.state.towers.filter(Boolean)).toHaveLength(1);
    engine.dispatch({ type: 'spellTarget', spell: 'fire' });
    engine.dispatch({ type: 'previewSpell', point: { x: 1000, y: 200 } });
    expect(engine.state.defense!.preview).toEqual({ x: 1000, y: 200 });
    const saved = JSON.parse(JSON.stringify(engine.snapshot()));
    expect(() => validateState(saved)).not.toThrow();
    expect(saved.defense.mobileLayout).toEqual(layout);
    expect(saved.towers.find(Boolean).position.x).toBeGreaterThan(700);
    saved.defense.mobileLayout.insets.top = 499;
    expect(() => validateState(saved)).toThrow();
  });

  it('keeps historical battles on their original geometry', () => {
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    expect(state.defense.mobileLayout).toBeUndefined();
    expect(getMap('level1', 'defense-2').width).toBe(700);
    expect(getMap('level1', 'defense-2').height).toBe(430);
    expect(() => validateState(state)).not.toThrow();
  });

  it('sends Forked Crown raiders out on the two crossing forks and back on the purple center return path', () => {
    const layout = portraitMapLayout(390, 844);
    const desktopMap = getMap('forkedCrown', 'defense-2');
    const mobileMap = getMap('forkedCrown', 'defense-2', layout);

    expect(routesFor(desktopMap)).toHaveLength(2);
    expect(desktopMap.width).toBe(1000);
    expect(desktopMap.height).toBe(550);
    expect(desktopMap.returnPath).toEqual([
      [-30, 275],
      [950, 275],
    ]);
    expect(mobileMap.width).toBe(layout.width + 150);
    expect(mobileMap.height).toBe(layout.height + 50);
    expect(mobileMap.returnPath).toHaveLength(2);
    expect(mobileMap.returnPath![0][0]).toBe(-30);
    expect(mobileMap.returnPath![1][0]).toBeGreaterThan(mobileMap.width * 0.9);
    expect(mobileMap.returnPath![0][1]).toBeCloseTo(mobileMap.returnPath![1][1]);
    expect(themedBattlefield(desktopMap, '', true)).toContain('id="battle-return-route"');
    expect(mobileBattlefieldArtwork(mobileMap, false)).toContain('id="battle-return-route"');

    const state = createDefenseState('forkedCrown', undefined, false, 'defense-2');
    state.phase = 'battle';
    state.wave = 1;
    const forkRoute = routesFor(desktopMap)[1];
    const enemy = createEnemy(state, 'imp', 100, 1.5, forkRoute.length - 1.05, 1, 1);
    state.enemies.push(enemy);
    state.enemiesSummoned = 1;

    // Advance across the nest to trigger egg pickup and switch onto the return path.
    moveEnemy(state, enemy, 500);
    expect(enemy.returning).toBe(true);
    expect(enemy.onReturnPath).toBe(true);
    expect(enemy.carryingEgg).toBe(1);
    expect(enemy.progress).toBe(desktopMap.returnPath!.length - 1);
    const egg = state.eggs.find((item) => item.id === 1)!;
    expect(egg.status).toBe('carried');
    expect(egg.onReturnPath).toBe(true);
    expect(() => validateState(state)).not.toThrow();

    // Move back along the center return path and verify the monster stays dead-center at y=275.
    moveEnemy(state, enemy, 400);
    const [x, y] = entityPosition(state, enemy);
    expect(x).toBeGreaterThan(-30);
    expect(x).toBeLessThan(950);
    expect(y).toBeCloseTo(275);
    expect(() => validateState(state)).not.toThrow();

    // Dropping the egg on the return path keeps it valid and centered.
    dropEgg(state, enemy);
    expect(egg.status).toBe('dropped');
    expect(egg.onReturnPath).toBe(true);
    expect(egg.progress).toBe(enemy.progress);
    expect(
      entityPosition(state, { progress: egg.progress!, routeId: egg.routeId, onReturnPath: egg.onReturnPath })[1],
    ).toBeCloseTo(275);
    expect(() => validateState(state)).not.toThrow();

    // Escape along the center return path marks the egg escaped and keeps return-path speed reasonable.
    for (let step = 0; step < 120 && !enemy.escaped; step++) {
      moveEnemy(state, enemy, 200);
    }
    expect(enemy.escaped).toBe(true);
    expect(enemy.progress).toBe(0);
  });
});
