import { activeRouteFor, entityPosition, nearestPathLocation, routeFor, sharesTrail } from './geometry';
import { advancePathProgress, retreatPathProgress } from '../content/path';
import { battleRules } from './rules';
import type { Enemy, Egg, GameEvent, GameState } from './types';
import { movementSpeed, enemyTraits } from '../content/enemies';
import { rankOf } from './defense-state';
import { getMap } from '../content/maps';
import { defenseRules, eggReturnDelay } from '../content/defense-rules';

function carryEgg(state: GameState, enemy: Enemy, egg: Egg, events?: GameEvent[]): void {
  if (state.defense?.mode === 'sandbox') {
    enemy.returning = true;
    return;
  }
  if (state.defense) events?.push({ type: 'trophyStat', stat: 'eggStolen' });
  egg.status = 'carried';
  egg.carrier = enemy.id;
  egg.progress = null;
  enemy.carryingEgg = egg.id;
  enemy.returning = true;
  if (enemy.routeId !== undefined) egg.routeId = enemy.routeId;
  if (enemy.onReturnPath) egg.onReturnPath = true;
  else delete egg.onReturnPath;
  if (state.defense) {
    delete egg.returnTimer;
    egg.direct = Boolean(enemyTraits(enemy.kind).directPath);
    const carry = enemyTraits(enemy.kind).onCarry;
    if (carry && !enemy.empowered) {
      enemy.max += carry.bonusHp;
      enemy.hp += carry.bonusHp;
      enemy.spd = movementSpeed(carry.speedRating);
      enemy.empowered = true;
    }
  }
}

export function dropEgg(state: GameState, enemy: Enemy): void {
  if (enemy.carryingEgg === null) return;
  const egg = state.eggs.find((item) => item.id === enemy.carryingEgg);
  if (egg) {
    egg.status = 'dropped';
    egg.carrier = null;
    if (state.defense && enemyTraits(enemy.kind).directPath) {
      const [x, y] = entityPosition(state, enemy);
      const nearest = nearestPathLocation(state, { x, y });
      egg.progress = nearest.progress;
      egg.routeId = nearest.routeId;
      delete egg.onReturnPath;
      delete egg.direct;
      egg.returnTimer = eggReturnDelay(rankOf(state, 'poison', 'eggReturn'));
    } else {
      egg.progress = enemy.progress;
      if (enemy.routeId !== undefined) egg.routeId = enemy.routeId;
      if (enemy.onReturnPath) egg.onReturnPath = true;
      else delete egg.onReturnPath;
      if (state.defense) {
        egg.direct = Boolean(enemyTraits(enemy.kind).directPath);
        egg.returnTimer = eggReturnDelay(rankOf(state, 'poison', 'eggReturn'));
      }
    }
  }
  enemy.carryingEgg = null;
}

function isPushableNeighbor(state: GameState, pusher: Enemy, other: Enemy): boolean {
  if (
    other === pusher ||
    other.returning !== pusher.returning ||
    other.hp <= 0 ||
    other.rewarded ||
    other.escaped ||
    (other.deathDelay ?? 0) > 0 ||
    enemyTraits(other.kind).directPath
  )
    return false;
  return sharesTrail(state, pusher.routeId, other.routeId, other.progress, pusher.onReturnPath, other.onReturnPath);
}

function forwardPushLimit(state: GameState, enemy: Enemy, previous: number, reached: number, gapPx: number): number {
  const route = activeRouteFor(state, enemy);
  let limit = Math.min(route.length - 1 - 1e-4, advancePathProgress(route, reached, gapPx));
  for (const egg of state.eggs) {
    if (
      egg.status === 'dropped' &&
      egg.progress !== null &&
      egg.progress > previous &&
      egg.progress <= limit &&
      !egg.direct &&
      sharesTrail(state, enemy.routeId, egg.routeId, egg.progress, enemy.onReturnPath, egg.onReturnPath)
    )
      limit = Math.min(limit, egg.progress - 1e-4);
  }
  return limit;
}

function pushTrailNeighbors(state: GameState, enemy: Enemy, previous: number, reached: number, gapPx: number): void {
  if (!enemy.returning) {
    const limit = forwardPushLimit(state, enemy, previous, reached, gapPx);
    for (const other of state.enemies) {
      if (isPushableNeighbor(state, enemy, other) && other.progress >= previous && other.progress < limit)
        other.progress = limit;
    }
    return;
  }
  const limit = Math.max(1e-4, retreatPathProgress(activeRouteFor(state, enemy), reached, gapPx));
  for (const other of state.enemies) {
    if (isPushableNeighbor(state, enemy, other) && other.progress <= previous && other.progress > limit)
      other.progress = limit;
  }
}

/** Returns true only when a carrier escapes with an egg. */
export function moveEnemy(state: GameState, enemy: Enemy, elapsedMs: number, events?: GameEvent[]): boolean {
  if (state.defense) {
    const frozen = enemy.frozen ?? 0;
    if (frozen > 0) {
      enemy.frozen = Math.max(0, frozen - elapsedMs);
      return false;
    }
    const slowed = enemy.slow > 0;
    enemy.slow = Math.max(0, enemy.slow - elapsedMs);
    if (slowed) elapsedMs *= enemy.slowMultiplier ?? defenseRules.slowMultiplier;
    if (enemy.slow === 0) delete enemy.slowMultiplier;
  }
  if (!state.defense && enemy.slow > 0) {
    enemy.slow = Math.max(0, enemy.slow - elapsedMs);
    return false;
  }
  const route = activeRouteFor(state, enemy);
  const map = getMap(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout);
  const traits = state.defense ? enemyTraits(enemy.kind) : {};
  const directPath = Boolean(traits.directPath);
  const speedReduction = state.defense
    ? Math.pow(defenseRules.enemySpeedFactorPerRank, rankOf(state, 'poison', 'enemySpeed'))
    : 1;
  const mapSpeedMultiplier = map.enemySpeedMultiplier ?? 1;
  let travel =
    enemy.spd *
    elapsedMs *
    battleRules.movementPerMillisecond *
    battleRules.enemySpeedMultiplier *
    speedReduction *
    mapSpeedMultiplier;
  if (directPath) {
    const first = route[0],
      last = route[route.length - 1];
    const distance = Math.hypot(last[0] - first[0], last[1] - first[1]);
    // Main expresses direct speed as a fraction of the entry-to-nest line.
    travel *= (route.length - 1) ** 2 / Math.max(1, distance / defenseRules.directDistanceUnit);
  } else {
    // Keep visual pixel speed consistent when switching to a shorter-segmented return path.
    const speedRoute = enemy.onReturnPath ? routeFor(state, enemy.routeId) : route;
    const pathLength = speedRoute.slice(0, -1).reduce((sum, [x, y], index) => {
      const next = speedRoute[index + 1];
      return sum + Math.hypot(next[0] - x, next[1] - y);
    }, 0);
    travel *= pathLength / Math.max(1, speedRoute.length - 1);
  }
  const pushGap = !directPath && (enemy.abilityDisabled ?? 0) <= 0 ? (traits.pushAhead?.gapPx ?? 0) : 0;
  const routeEnd = route.length - 1;
  if (state.defense && directPath && enemy.seekingEggs) {
    const first = route[0],
      last = route[route.length - 1];
    const lineDistance = Math.max(1, Math.hypot(last[0] - first[0], last[1] - first[1]));
    const pixelTravel = (travel / Math.max(1, routeEnd)) * lineDistance;
    return moveSeekingShade(state, enemy, route, pixelTravel, events);
  }
  if (enemy.returning) return moveReturningEnemy(state, enemy, travel, directPath, pushGap);
  const previous = enemy.progress;
  const next = directPath ? Math.min(routeEnd, previous + travel) : advancePathProgress(route, previous, travel);
  const dropped = state.eggs.find(
    (egg) =>
      egg.status === 'dropped' &&
      egg.progress !== null &&
      egg.progress >= previous &&
      egg.progress <= next &&
      (!state.defense || !!egg.direct === directPath) &&
      sharesTrail(state, enemy.routeId, egg.routeId, egg.progress, enemy.onReturnPath, egg.onReturnPath),
  );
  if (dropped && dropped.progress !== null) {
    enemy.progress = dropped.progress;
    if (pushGap > 0) pushTrailNeighbors(state, enemy, previous, dropped.progress, pushGap);
    carryEgg(state, enemy, dropped, events);
    return false;
  }
  enemy.progress = next;
  if (pushGap > 0) pushTrailNeighbors(state, enemy, previous, next, pushGap);
  if (enemy.progress >= routeEnd) {
    const egg = state.eggs.find((item) => item.status === 'nest');
    if (egg) carryEgg(state, enemy, egg, events);
    else if (state.defense && directPath && hasRemainingEgg(state, enemy)) {
      const last = route[route.length - 1];
      enemy.seekingEggs = true;
      enemy.x = last[0];
      enemy.y = last[1];
    } else enemy.returning = true;
    if (map.returnPath && !enemy.onReturnPath && !enemy.seekingEggs) {
      enemy.onReturnPath = true;
      enemy.progress = map.returnPath.length - 1;
      if (enemy.carryingEgg !== null) {
        const carried = state.eggs.find((item) => item.id === enemy.carryingEgg);
        if (carried) carried.onReturnPath = true;
      }
    }
  }
  return false;
}

function hasRemainingEgg(state: GameState, enemy: Enemy): boolean {
  return state.eggs.some(
    (egg) =>
      egg.status === 'nest' ||
      (egg.status === 'dropped' && egg.progress !== null) ||
      (egg.status === 'carried' && egg.carrier !== null && egg.carrier !== enemy.id),
  );
}

function updateShadeProgress(enemy: Enemy, route: [number, number][]): void {
  const first = route[0],
    last = route[route.length - 1];
  const total = Math.max(1, Math.hypot(last[0] - first[0], last[1] - first[1]));
  const distFromStart = Math.hypot((enemy.x ?? first[0]) - first[0], (enemy.y ?? first[1]) - first[1]);
  enemy.progress = Math.max(0, Math.min(route.length - 1, (distFromStart / total) * (route.length - 1)));
}

function moveTowardPoint(enemy: Enemy, tx: number, ty: number, pixelTravel: number): boolean {
  const x = enemy.x ?? tx;
  const y = enemy.y ?? ty;
  const dx = tx - x;
  const dy = ty - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= pixelTravel) {
    enemy.x = tx;
    enemy.y = ty;
    return true;
  }
  enemy.x = x + (dx / dist) * pixelTravel;
  enemy.y = y + (dy / dist) * pixelTravel;
  return false;
}

function moveSeekingShade(
  state: GameState,
  enemy: Enemy,
  route: [number, number][],
  pixelTravel: number,
  events?: GameEvent[],
): boolean {
  const first = route[0],
    last = route[route.length - 1];
  if (enemy.x === undefined || enemy.y === undefined) {
    const [sx, sy] = entityPosition(state, { ...enemy, seekingEggs: false });
    enemy.x = sx;
    enemy.y = sy;
  }
  if (enemy.returning) {
    const arrived = moveTowardPoint(enemy, first[0], first[1], pixelTravel);
    updateShadeProgress(enemy, route);
    if (!arrived) return false;
    enemy.progress = 0;
    enemy.escaped = true;
    enemy.hp = 0;
    if (enemy.carryingEgg === null) return false;
    const carried = state.eggs.find((item) => item.id === enemy.carryingEgg);
    if (carried) {
      carried.status = 'escaped';
      carried.carrier = null;
    }
    enemy.carryingEgg = null;
    return true;
  }

  const nestEgg = state.eggs.find((item) => item.status === 'nest');
  if (nestEgg) {
    const arrived = moveTowardPoint(enemy, last[0], last[1], pixelTravel);
    updateShadeProgress(enemy, route);
    if (arrived) {
      carryEgg(state, enemy, nestEgg, events);
      enemy.progress = route.length - 1;
      delete enemy.seekingEggs;
      delete enemy.x;
      delete enemy.y;
    }
    return false;
  }

  const originX = enemy.x;
  const originY = enemy.y;
  let nearestDropped: { egg: Egg; x: number; y: number; dist: number } | null = null;
  for (const egg of state.eggs) {
    if (egg.status !== 'dropped' || egg.progress === null) continue;
    const [ex, ey] = entityPosition(state, {
      progress: egg.progress,
      routeId: egg.routeId,
      onReturnPath: egg.onReturnPath,
      direct: egg.direct,
    });
    const dist = Math.hypot(ex - originX, ey - originY);
    if (
      !nearestDropped ||
      dist < nearestDropped.dist ||
      (dist === nearestDropped.dist && egg.id < nearestDropped.egg.id)
    )
      nearestDropped = { egg, x: ex, y: ey, dist };
  }
  if (nearestDropped) {
    const arrived = moveTowardPoint(enemy, nearestDropped.x, nearestDropped.y, pixelTravel);
    updateShadeProgress(enemy, route);
    if (arrived) carryEgg(state, enemy, nearestDropped.egg, events);
    return false;
  }

  let nearestCarrier: { x: number; y: number; dist: number } | null = null;
  for (const egg of state.eggs) {
    if (egg.status !== 'carried' || egg.carrier === null || egg.carrier === enemy.id) continue;
    const carrier = state.enemies.find((item) => item.id === egg.carrier);
    if (!carrier) continue;
    const [cx, cy] = entityPosition(state, carrier);
    const dist = Math.hypot(cx - originX, cy - originY);
    if (!nearestCarrier || dist < nearestCarrier.dist) nearestCarrier = { x: cx, y: cy, dist };
  }
  if (nearestCarrier) {
    moveTowardPoint(enemy, nearestCarrier.x, nearestCarrier.y, pixelTravel);
    updateShadeProgress(enemy, route);
    return false;
  }

  enemy.returning = true;
  return false;
}

function moveReturningEnemy(
  state: GameState,
  enemy: Enemy,
  travel: number,
  directPath: boolean,
  pushGap: number,
): boolean {
  const previous = enemy.progress;
  enemy.progress = directPath
    ? Math.max(0, enemy.progress - travel)
    : retreatPathProgress(activeRouteFor(state, enemy), enemy.progress, travel);
  if (pushGap > 0 && enemy.progress > 0) pushTrailNeighbors(state, enemy, previous, enemy.progress, pushGap);
  if (enemy.progress !== 0) return false;
  enemy.escaped = true;
  enemy.hp = 0;
  if (enemy.carryingEgg === null) return false;
  const egg = state.eggs.find((item) => item.id === enemy.carryingEgg);
  if (egg) {
    egg.status = 'escaped';
    egg.carrier = null;
  }
  enemy.carryingEgg = null;
  return true;
}
