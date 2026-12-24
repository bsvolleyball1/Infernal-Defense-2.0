import type { MobileMapLayout } from '../domain/model';
import type { Battlefield, Point } from './maps';
import { isTowerGridCellBlocked, towerGridCellAt } from './tower-grid';

const cache = new Map<string, Battlefield>();
const mobileBonusTargets = [
  [0.35, 0.48],
  [0.72, 0.6],
  [0.08, 0.08],
  [0.87, 0.87],
  [0.1, 0.92],
] as const;

function mobileBonusAreas(
  base: Battlefield,
  nearest: (x: number, y: number) => { x: number; y: number },
): Battlefield['bonusAreas'] {
  if (base.bonusAreas.length !== mobileBonusTargets.length)
    throw new Error(`Expected ${mobileBonusTargets.length} mobile bonus targets for ${base.name}.`);
  return mobileBonusTargets.map((target, index) => {
    const bonus = base.bonusAreas[index];
    if (!bonus) throw new Error(`Missing mobile bonus ${index + 1} for ${base.name}.`);
    return { kind: bonus.kind, ...nearest(target[0], target[1]), radius: 24 };
  });
}

function placeShatteredCausewayBonuses(
  bonusAreas: Battlefield['bonusAreas'],
  cells: { x: number; y: number }[],
  height: number,
  portrait: boolean,
): void {
  const byKind = (kind: string) => bonusAreas.findIndex((area) => area.kind === kind);
  const rangeIdx = byKind('range');
  const foodIdx = byKind('food');
  const damageIdx = byKind('damage');
  const manaIdx = byKind('mana');
  if (rangeIdx < 0 || foodIdx < 0 || damageIdx < 0 || manaIdx < 0) return;

  const hasCell = (x: number, y: number) => cells.some((c) => c.x === x && c.y === y);
  if (!portrait) {
    const range = bonusAreas[rangeIdx];
    const target = { x: range.x + 150, y: range.y };
    if (
      hasCell(target.x, target.y) &&
      !bonusAreas.some((area, index) => index !== foodIdx && area.x === target.x && area.y === target.y)
    ) {
      bonusAreas[foodIdx] = { ...bonusAreas[foodIdx], ...target };
    }
    return;
  }

  // On portrait (rotated 90° CW), screen-left is higher world Y and screen-right is lower world Y.
  const centerY = height / 2;
  const maxX = Math.max(...cells.map((c) => c.x));
  const midX = Math.floor(maxX / 2 / 50) * 50 + 25;
  const openYs = [...new Set(cells.filter((c) => c.x === midX).map((c) => c.y))];
  const leftY = openYs.filter((cy) => cy > centerY).sort((a, b) => a - b)[0];
  const rightY = openYs.filter((cy) => cy < centerY).sort((a, b) => b - a)[0];
  if (leftY === undefined || rightY === undefined) return;

  const commonXs = [...new Set(cells.filter((c) => c.y === leftY).map((c) => c.x))]
    .filter((cx) => hasCell(cx, rightY) && cx > 150 && cx < maxX * 0.8)
    .sort((a, b) => a - b);
  if (commonXs.length < 2) return;
  const nearestMid = commonXs.reduce(
    (best, cx) => (Math.abs(cx - midX) < Math.abs(best - midX) ? cx : best),
    commonXs[0],
  );
  const loopXs = commonXs.filter((cx) => {
    const start = Math.min(cx, nearestMid);
    const end = Math.max(cx, nearestMid);
    for (let px = start; px <= end; px += 50) {
      if (!hasCell(px, leftY) || !hasCell(px, rightY)) return false;
    }
    return true;
  });
  if (loopXs.length < 2) return;
  const topX = loopXs[0];
  const bottomX = loopXs.length >= 5 ? loopXs[loopXs.length - 2] : loopXs[loopXs.length - 1];

  bonusAreas[manaIdx] = { ...bonusAreas[manaIdx], x: topX, y: leftY };
  bonusAreas[damageIdx] = { ...bonusAreas[damageIdx], x: topX, y: rightY };
  bonusAreas[rangeIdx] = { ...bonusAreas[rangeIdx], x: bottomX, y: leftY };
  bonusAreas[foodIdx] = { ...bonusAreas[foodIdx], x: bottomX, y: rightY };
}

function emberGauntletPath(bounds: { left: number; right: number; top: number; bottom: number }): Point[] {
  const firstColX = bounds.left + 75;
  const lastColX = bounds.right - 125;
  const count = Math.max(4, Math.floor((lastColX - firstColX) / 100) + 1);
  const topY = bounds.top + 75;
  const bottomY = bounds.bottom - 75;
  const midY = Math.floor((bounds.top + bounds.bottom) / 2 / 50) * 50 + 25;
  const path: Point[] = [[-30, bottomY]];
  for (let i = 0; i < count; i++) {
    const cx = firstColX + i * 100;
    const goUp = i % 2 === 0;
    if (i === count - 1) {
      path.push([cx, goUp ? bottomY : topY], [cx, midY]);
    } else {
      path.push([cx, goUp ? bottomY : topY], [cx, goUp ? topY : bottomY]);
    }
  }
  path.push([bounds.right - 50, midY]);
  return path;
}

/** Three intentionally wide route designs, composed into the saved device frame. */
export function mobileBattlefield(base: Battlefield, layout: MobileMapLayout): Battlefield {
  const key = `${base.name}:${JSON.stringify(layout)}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const isCalderaOrbit = base.name === 'Caldera Orbit';
  const isForkedCrown = base.name === 'Forked Crown';
  const isEmberGauntlet = base.name === 'Ember Gauntlet';
  const portrait = layout.insets.top === 0 && layout.insets.left === 0;
  const width = isCalderaOrbit
    ? layout.width + 100
    : isForkedCrown
      ? layout.width + 150
      : isEmberGauntlet
        ? layout.width + 200
        : layout.width;
  const height = isCalderaOrbit
    ? layout.height + 100
    : isForkedCrown
      ? layout.height + 50
      : isEmberGauntlet
        ? layout.height + 150
        : layout.height;
  const insets =
    isCalderaOrbit || isForkedCrown || isEmberGauntlet ? { left: 0, right: 0, top: 0, bottom: 0 } : layout.insets;
  const bounds = { left: insets.left, right: width - insets.right, top: insets.top, bottom: height - insets.bottom };
  const x = (fraction: number) => bounds.left + fraction * (bounds.right - bounds.left);
  const y = (fraction: number) => bounds.top + 25 + fraction * (bounds.bottom - bounds.top - 50);
  const route = (points: Point[]): Point[] => points.map(([a, b]) => [x(a), y(b)]);
  let path: Point[];
  let forks: Point[][] = [];
  let returnPath: Point[] | undefined;
  let nest: { x: number; y: number } = { ...base.nest };
  if (isEmberGauntlet) {
    path = emberGauntletPath(bounds);
    const end = path[path.length - 1];
    nest = { x: end[0], y: end[1] - 21 };
  } else if (base.mobileRouteScale) {
    const authoredX = (value: number) => bounds.left + (value / base.width) * (bounds.right - bounds.left);
    const authoredY = (value: number) => bounds.top + 25 + (value / base.height) * (bounds.bottom - bounds.top - 50);
    const scaleRoute = (points: Point[]): Point[] =>
      points.map(([px, py], index) => {
        if (index === 0 && px < 0) return [-30, authoredY(py)];
        if (index === 0 && px > base.width) return [width + 30, authoredY(py)];
        if (index === 0 && py < 0) return [authoredX(px), -30];
        if (index === 0 && py > base.height) return [authoredX(px), height + 30];
        return [authoredX(px), authoredY(py)];
      });
    path = scaleRoute(base.path);
    forks = base.forks.map(scaleRoute);
    if (base.returnPath) returnPath = scaleRoute(base.returnPath);
    if (isCalderaOrbit) {
      const end = path[path.length - 1];
      if (portrait) {
        end[0] = bounds.left + 0.56 * (bounds.right - bounds.left);
        end[1] = bounds.top + 0.5 * (bounds.bottom - bounds.top);
      }
      nest = { x: end[0], y: end[1] - 21 };
    } else {
      nest = { x: authoredX(base.nest.x), y: authoredY(base.nest.y) };
    }
  } else if (base.theme === 'gorge') {
    path = route([
      [0, 0.78],
      [0.06, 0.78],
      [0.15, 0.78],
      [0.19, 0.5],
      [0.17, 0.18],
      [0.24, 0.08],
      [0.34, 0.08],
      [0.42, 0.3],
      [0.4, 0.65],
      [0.47, 0.9],
      [0.57, 0.9],
      [0.64, 0.72],
      [0.67, 0.4],
      [0.65, 0.12],
      [0.76, 0.08],
      [0.87, 0.26],
      [0.96, 0.26],
    ]);
  } else if (base.theme === 'meadow') {
    path = route([
      [0, 0.82],
      [0.07, 0.82],
      [0.17, 0.82],
      [0.27, 0.82],
      [0.35, 0.8],
      [0.42, 0.65],
      [0.43, 0.42],
      [0.46, 0.18],
      [0.54, 0.11],
      [0.62, 0.11],
      [0.69, 0.11],
      [0.76, 0.11],
      [0.83, 0.16],
      [0.89, 0.32],
      [0.93, 0.52],
      [0.96, 0.68],
      [0.96, 0.76],
    ]);
  } else {
    const fork = (lower: boolean) =>
      route([
        [0, 0.5],
        [0.07, 0.5],
        [0.15, 0.5],
        [0.25, 0.5],
        [0.3, lower ? 0.74 : 0.26],
        [0.36, lower ? 0.88 : 0.12],
        [0.44, lower ? 0.88 : 0.12],
        [0.52, lower ? 0.88 : 0.12],
        [0.6, lower ? 0.88 : 0.12],
        [0.66, lower ? 0.76 : 0.24],
        [0.7, lower ? 0.63 : 0.37],
        [0.74, lower ? 0.55 : 0.45],
        [0.78, 0.5],
        [0.83, 0.5],
        [0.88, 0.5],
        [0.92, 0.5],
        [0.96, 0.5],
      ]);
    path = fork(false);
    forks = [fork(true)];
  }
  if (!base.mobileRouteScale) {
    const end = path[path.length - 1];
    nest = { x: end[0], y: end[1] - 21 };
  }
  // Standard mobile templates enter from the west. Authored experimental maps keep their own entry sides.
  if (!base.mobileRouteScale) {
    path[0] = [-30, path[0][1]];
    for (const fork of forks) fork[0] = [-30, fork[0][1]];
  }
  const map: Battlefield = {
    ...base,
    mobile: true,
    width,
    height,
    path,
    forks,
    ...(returnPath ? { returnPath } : {}),
    placementBounds: bounds,
    nest,
    perches: [],
    bonusAreas: [],
  };
  const cells: { x: number; y: number }[] = [];
  for (let cy = bounds.top + 25; cy < bounds.bottom; cy += 50)
    for (let cx = bounds.left + 25; cx < bounds.right; cx += 50) {
      const cell = towerGridCellAt(map, { x: cx, y: cy });
      if (cell && cell.width === 50 && cell.height === 50 && !isTowerGridCellBlocked(map, cell))
        cells.push({ x: cx, y: cy });
    }
  const used = new Set<number>();
  const nearest = (a: number, b: number) => {
    const sorted = cells
      .map((point, index) => ({ point, index, distance: Math.hypot(point.x - x(a), point.y - y(b)) }))
      .filter(({ index }) => !used.has(index))
      .sort((a, b) => a.distance - b.distance);
    const selected = sorted[0];
    if (!selected) throw new Error('Mobile map does not have enough clear placement cells.');
    used.add(selected.index);
    return selected.point;
  };
  map.bonusAreas = mobileBonusAreas(base, nearest);
  if (base.name === 'Shattered Causeway') {
    placeShatteredCausewayBonuses(map.bonusAreas, cells, height, portrait);
  }
  map.perches = cells.slice(0, base.perches.length);
  if (cache.size >= 64) cache.delete(cache.keys().next().value!);
  cache.set(key, map);
  return map;
}
