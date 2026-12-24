import { colorCountsForTower, dragonForms } from '../content/dragon-forms';
import type { DragonFormDefinition } from '../content/dragon-forms';
import { defenseRules } from '../content/defense-rules';
import { getMap } from '../content/catalog';
import { applyDamage, dragonDamageMultiplier } from './damage';
import { hasFormUpgrade, rankOf, rankTotal } from './defense-state';
import { byDistanceFrom, entityPosition } from './geometry';
import type { TowerContext } from './tower-bonuses';
import type { DefenseBattle, Enemy, EvolutionTower, GameEvent, Point } from './types';

export const mapBeamWidth = 24;
export const maxBeamBendRadians = (5 * Math.PI) / 180;
export const maxTotalBeamBendRadians = Math.PI / 2;

export interface CurvedBeamCandidate {
  id: number;
  point: Point;
}

export interface CurvedBeamTrace {
  points: Point[];
  hitIds: number[];
}

function rayMapEdge(
  origin: Point,
  direction: Point,
  bounds: { width: number; height: number },
): { point: Point; length: number } {
  let furthest = Number.POSITIVE_INFINITY;
  if (direction.x !== 0)
    for (const boundary of [0, bounds.width]) {
      const candidate = (boundary - origin.x) / direction.x;
      if (Number.isFinite(candidate) && candidate > 0 && candidate < furthest) furthest = candidate;
    }
  if (direction.y !== 0)
    for (const boundary of [0, bounds.height]) {
      const candidate = (boundary - origin.y) / direction.y;
      if (Number.isFinite(candidate) && candidate > 0 && candidate < furthest) furthest = candidate;
    }
  if (!Number.isFinite(furthest)) return { point: { ...origin }, length: 0 };
  return {
    point: { x: origin.x + direction.x * furthest, y: origin.y + direction.y * furthest },
    length: furthest,
  };
}

function rotateUnit(direction: Point, angle: number): Point {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: direction.x * cos - direction.y * sin,
    y: direction.x * sin + direction.y * cos,
  };
}

/** Traces a normal-width map beam that bends up to maxBend per enemy toward the nearest unhit enemy ahead, capped at maxTotalBend. */
export function traceCurvedMapBeam(
  origin: Point,
  initialTarget: Point,
  candidates: readonly CurvedBeamCandidate[],
  bounds: { width: number; height: number },
  width = mapBeamWidth,
  maxBend = maxBeamBendRadians,
  maxTotalBend = maxTotalBeamBendRadians,
): CurvedBeamTrace {
  const dx = initialTarget.x - origin.x;
  const dy = initialTarget.y - origin.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { points: [{ ...origin }], hitIds: [] };

  let cursor: Point = { ...origin };
  let direction: Point = { x: dx / distance, y: dy / distance };
  let totalBend = 0;
  const hit = new Set<number>();
  const hitIds: number[] = [];
  const points: Point[] = [{ ...origin }];

  for (let step = 0; step <= candidates.length; step++) {
    const edge = rayMapEdge(cursor, direction, bounds);
    let bestHit: { candidate: CurvedBeamCandidate; along: number } | null = null;
    for (const candidate of candidates) {
      if (hit.has(candidate.id)) continue;
      const ex = candidate.point.x - cursor.x;
      const ey = candidate.point.y - cursor.y;
      const along = ex * direction.x + ey * direction.y;
      const across = Math.abs(ex * direction.y - ey * direction.x);
      if (along < 0 || along > edge.length + width || across > width) continue;
      if (!bestHit || along < bestHit.along) bestHit = { candidate, along };
    }
    if (!bestHit) {
      points.push(edge.point);
      break;
    }

    const hitCandidate = bestHit.candidate;
    hit.add(hitCandidate.id);
    hitIds.push(hitCandidate.id);
    cursor = { ...hitCandidate.point };
    points.push(cursor);

    const remainingBend = maxTotalBend - totalBend;
    if (remainingBend <= 0) continue;

    let nearestAhead: { ex: number; ey: number; dist: number } | null = null;
    for (const candidate of candidates) {
      if (hit.has(candidate.id)) continue;
      const ex = candidate.point.x - cursor.x;
      const ey = candidate.point.y - cursor.y;
      const along = ex * direction.x + ey * direction.y;
      if (along <= 0) continue;
      const dist = Math.hypot(ex, ey);
      if (dist > 0 && (!nearestAhead || dist < nearestAhead.dist)) nearestAhead = { ex, ey, dist };
    }
    if (nearestAhead) {
      const dot = direction.x * nearestAhead.ex + direction.y * nearestAhead.ey;
      const cross = direction.x * nearestAhead.ey - direction.y * nearestAhead.ex;
      const delta = Math.atan2(cross, dot);
      const stepLimit = Math.min(maxBend, remainingBend);
      const clamped = Math.max(-stepLimit, Math.min(stepLimit, delta));
      direction = rotateUnit(direction, clamped);
      totalBend += Math.abs(clamped);
    }
  }

  return { points, hitIds };
}

export function mapBeamEndpoint(state: DefenseBattle, origin: Point, target: Enemy): Point {
  const [tx, ty] = entityPosition(state, target);
  const dx = tx - origin.x;
  const dy = ty - origin.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { ...origin };
  const direction = { x: dx / distance, y: dy / distance };
  const geometry = getMap(state.activeLevel, state.defense.ruleset, state.defense.mobileLayout);
  return rayMapEdge(origin, direction, geometry).point;
}

/** Untargetable enemies (such as Ghost) cannot be targeted; invulnerable or death-delayed enemies soak attacks without taking damage. */
export function formTargetable(enemy: Enemy): boolean {
  return enemy.hp > 0 && !enemy.rewarded && !enemy.escaped && (enemy.untargetable ?? 0) <= 0;
}

function formVulnerable(enemy: Enemy): boolean {
  return formTargetable(enemy) && (enemy.invulnerable ?? 0) <= 0 && (enemy.deathDelay ?? 0) <= 0;
}

export function formInterval(state: DefenseBattle, tower: EvolutionTower): number {
  const yellowCount = colorCountsForTower(tower).yellow;
  const rate = 1 + yellowCount * rankTotal(state, 'poison') * defenseRules.nonAttackRankBonus;
  const speedBonus = tower.evolution.form === 'yellow3' && hasFormUpgrade(state, 'yellow3') ? 2 : 1;
  return dragonForms[tower.evolution.form].interval / (rate * speedBonus);
}

export function tickEvolvedTower(
  state: DefenseBattle,
  tower: EvolutionTower,
  index: number,
  candidates: Enemy[],
  dt: number,
  events: GameEvent[],
  context: TowerContext,
  readyOvershoot = 0,
): void {
  const form = tower.evolution.form;
  const baseProfile = dragonForms[form];
  const doubleArea = form === 'gray' && hasFormUpgrade(state, 'gray');
  const profile: DragonFormDefinition = doubleArea
    ? { ...baseProfile, radius: (baseProfile.radius ?? 48) * 2 }
    : baseProfile;
  const targets = candidates.filter(formTargetable);
  const damage = profile.damage * dragonDamageMultiplier(state, tower) * context.damageMultiplier * (doubleArea ? 2 : 1);
  if (['beam', 'focus', 'mapBeam', 'shadeBeam'].includes(profile.ability)) {
    if (profile.ability === 'mapBeam') {
      if (!targets.length) {
        tower.beamIds = [];
        return;
      }
      const trigger = targets[0];
      const [tx, ty] = entityPosition(state, trigger);
      let affected: Enemy[];
      if (form === 'white' && hasFormUpgrade(state, 'white')) {
        const geometry = getMap(state.activeLevel, state.defense.ruleset, state.defense.mobileLayout);
        const candidatesList = state.enemies.filter(formTargetable).map((enemy) => {
          const [x, y] = entityPosition(state, enemy);
          return { id: enemy.id, point: { x, y } };
        });
        const trace = traceCurvedMapBeam(context.position, { x: tx, y: ty }, candidatesList, geometry);
        const hitSet = new Set(trace.hitIds);
        affected = state.enemies.filter((enemy) => hitSet.has(enemy.id));
      } else {
        const dx = tx - context.position.x;
        const dy = ty - context.position.y;
        const length = Math.hypot(dx, dy);
        const dirX = length > 0 ? dx / length : 0;
        const dirY = length > 0 ? dy / length : 0;
        const endpoint = mapBeamEndpoint(state, context.position, trigger);
        const rayLength = Math.hypot(endpoint.x - context.position.x, endpoint.y - context.position.y);
        affected = state.enemies.filter((enemy) => {
          if (!formTargetable(enemy)) return false;
          const [x, y] = entityPosition(state, enemy);
          const ex = x - context.position.x;
          const ey = y - context.position.y;
          const along = ex * dirX + ey * dirY;
          const across = Math.abs(ex * dirY - ey * dirX);
          return along >= 0 && along <= rayLength + mapBeamWidth && across <= mapBeamWidth;
        });
      }
      tower.beamIds = [trigger.id, ...affected.filter((enemy) => enemy.id !== trigger.id).map((enemy) => enemy.id)];
      if (tower.cooldown > defenseRules.balanceEpsilon) return;
      if (affected.length) events.push({ type: 'sound', dragon: tower.type, form });
      for (const enemy of affected) applyDamage(state, enemy, damage, tower.type, events, tower.evolution.colors);
      tower.cooldown = Math.max(0, formInterval(state, tower) - readyOvershoot);
      return;
    }
    const isShadeBeam = profile.ability === 'shadeBeam';
    const orderedTargets = isShadeBeam
      ? [...targets].sort((a, b) => Number(b.kind === 'shade') - Number(a.kind === 'shade'))
      : targets;
    const beamCount =
      profile.ability === 'focus'
        ? hasFormUpgrade(state, 'bloodRed')
          ? 2
          : 1
        : isShadeBeam
          ? hasFormUpgrade(state, 'black')
            ? 2
            : 1
          : form === 'red3' && hasFormUpgrade(state, 'red3')
            ? 6
            : (profile.count ?? 1);
    const affected = orderedTargets.slice(0, beamCount);
    tower.beamIds = affected.map((enemy) => enemy.id);
    if (!affected.length || tower.cooldown > defenseRules.balanceEpsilon) return;
    events.push({ type: 'sound', dragon: tower.type, form });
    for (const enemy of affected) {
      const hitDamage = isShadeBeam && enemy.kind !== 'shade' ? damage * 0.1 : damage;
      applyDamage(state, enemy, hitDamage, tower.type, events, tower.evolution.colors);
    }
    tower.cooldown = Math.max(0, formInterval(state, tower) - readyOvershoot);
    return;
  }
  if (profile.ability === 'charged') {
    tickCharges(state, tower, index, targets, dt, damage, context, events, readyOvershoot);
    return;
  }
  if (profile.ability === 'radius') {
    if (tower.cooldown > defenseRules.balanceEpsilon) return;
    const [radiusX, radiusY] = [context.position.x, context.position.y];
    const radius = context.range;
    const affected = state.enemies.filter((enemy) => {
      if (!formTargetable(enemy)) return false;
      const [x, y] = entityPosition(state, enemy);
      return Math.hypot(x - radiusX, y - radiusY) <= radius;
    });
    if (!affected.length) return;
    attackArea(state, tower, targets, damage, events, context, profile);
    tower.cooldown = Math.max(0, formInterval(state, tower) - readyOvershoot);
    events.push({ type: 'sound', dragon: tower.type, form: tower.evolution.form });
    return;
  }
  if (!targets.length || tower.cooldown > defenseRules.balanceEpsilon) return;
  if (['rapid', 'acid', 'chainLightning'].includes(profile.ability)) {
    fireFormProjectile(state, tower, index, targets[0], damage, context, profile);
  } else {
    attackArea(state, tower, targets, damage, events, context, profile);
  }
  tower.cooldown = Math.max(0, formInterval(state, tower) - readyOvershoot);
  events.push({ type: 'sound', dragon: tower.type, form: tower.evolution.form });
}

function tickCharges(
  state: DefenseBattle,
  tower: EvolutionTower,
  index: number,
  targets: Enemy[],
  dt: number,
  damage: number,
  context: TowerContext,
  events: GameEvent[],
  readyOvershoot: number,
): void {
  const profile = dragonForms[tower.evolution.form];
  const capacity = profile.count ?? 1;
  const interval = formInterval(state, tower);
  tower.charges ??= capacity;
  tower.chargeTimer ??= interval;
  if (tower.charges < capacity) {
    tower.chargeTimer -= dt;
    while (tower.chargeTimer <= defenseRules.balanceEpsilon && tower.charges < capacity) {
      tower.charges++;
      tower.chargeTimer += interval;
    }
  }
  if (tower.charges >= capacity) tower.chargeTimer = interval;
  // An epsilon-inclusive recharge can otherwise leave interval + rounding residue in a valid save.
  tower.chargeTimer = Math.min(interval, Math.max(0, tower.chargeTimer));
  const target = [...targets].sort(byDistanceFrom(state, context.position))[0];
  if (!target || tower.charges <= 0 || tower.cooldown > defenseRules.balanceEpsilon) return;
  fireFormProjectile(state, tower, index, target, damage, context, profile);
  events.push({ type: 'sound', dragon: tower.type, form: tower.evolution.form });
  tower.charges--;
  if (tower.charges > 0) {
    const burstDelay = Math.min(defenseRules.chargedBurstIntervalMs, interval);
    tower.cooldown = Math.max(0, burstDelay - readyOvershoot);
  }
}

function fireFormProjectile(
  state: DefenseBattle,
  tower: EvolutionTower,
  index: number,
  target: Enemy,
  damage: number,
  context: TowerContext,
  profile: DragonFormDefinition,
): void {
  state.projectiles.push({
    id: state.nextEntityId++,
    x: context.position.x,
    y: context.position.y - defenseRules.projectileOriginOffset,
    targetId: target.id,
    dragon: tower.type,
    colors: [...tower.evolution.colors],
    damage,
    speed: defenseRules.projectileSpeed,
    level: tower.level,
    towerIndex: index,
    color: profile.color,
    ...(tower.type === 'ice' ? { retarget: { origin: { ...context.position }, range: context.range } } : {}),
    effect:
      profile.ability === 'chainLightning'
        ? { kind: 'chain', radius: profile.radius ?? 35, decay: 0.8 }
        : profile.ability === 'acid'
          ? {
              kind: 'poison',
              duration: profile.duration ?? 5000,
              slow:
                defenseRules.poisonSlowMs *
                (1 + defenseRules.slowAndStunPerRank * rankOf(state, 'poison', 'slowAndStunDuration')),
              tickDamage:
                target.max *
                (profile.poisonHealthFraction ?? defenseRules.poisonShotHealthFraction) *
                dragonDamageMultiplier(state, tower) *
                context.damageMultiplier,
              ...(profile.slowMultiplier !== undefined ? { slowMultiplier: profile.slowMultiplier } : {}),
            }
          : { kind: 'none' },
  });
}

function attackArea(
  state: DefenseBattle,
  tower: EvolutionTower,
  targets: Enemy[],
  damage: number,
  events: GameEvent[],
  context: TowerContext,
  profile: DragonFormDefinition,
): void {
  const target = targets[0];
  const targetPosition = target ? entityPosition(state, target) : null;
  const centerX = profile.ability === 'radius' ? context.position.x : (targetPosition?.[0] ?? context.position.x);
  const centerY = profile.ability === 'radius' ? context.position.y : (targetPosition?.[1] ?? context.position.y);
  const centered = ['explosion', 'radius', 'tar'].includes(profile.ability);
  const affected =
    profile.ability === 'cone'
      ? targets.filter((enemy) => inCone(state, enemy, target, context, profile.radius ?? 45))
      : centered
        ? state.enemies.filter((enemy) => {
            const [x, y] = entityPosition(state, enemy);
            const radius = profile.ability === 'radius' ? context.range : (profile.radius ?? 48);
            return formTargetable(enemy) && Math.hypot(x - centerX, y - centerY) <= radius;
          })
        : [target];
  const slowAndStun = 1 + defenseRules.slowAndStunPerRank * rankOf(state, 'poison', 'slowAndStunDuration');
  const pinkDuration = (profile.duration ?? 4000) * (hasFormUpgrade(state, 'pink') ? 3 : 1);
  const sunSlow = tower.evolution.form === 'sun' && hasFormUpgrade(state, 'sun');
  for (const enemy of affected) {
    if (profile.ability === 'disable' && formVulnerable(enemy)) {
      enemy.abilityDisabled = Math.max(enemy.abilityDisabled ?? 0, pinkDuration);
      // Older saves and combat code use nullified to represent resistance bypass.
      enemy.nullified = Math.max(enemy.nullified ?? 0, pinkDuration);
    }
    applyDamage(state, enemy, damage, tower.type, events, tower.evolution.colors);
    if (!formVulnerable(enemy)) continue;
    if (sunSlow) {
      const currentMult = enemy.slow > 0 ? (enemy.slowMultiplier ?? defenseRules.slowMultiplier) : 1;
      enemy.slow = Math.max(enemy.slow, 2000 * slowAndStun);
      enemy.slowMultiplier = Math.min(currentMult, 0.75);
    }
    if (profile.ability === 'tar') {
      enemy.slow = Math.max(enemy.slow, (profile.duration ?? 2000) * slowAndStun);
      if (profile.slowMultiplier !== undefined)
        enemy.slowMultiplier = Math.min(enemy.slowMultiplier ?? defenseRules.slowMultiplier, profile.slowMultiplier);
    }
  }
  const geometry = getMap(state.activeLevel, state.defense.ruleset, state.defense.mobileLayout);
  const clampPoint = (px: number, py: number) => ({
    x: Math.max(0, Math.min(geometry.width, px)),
    y: Math.max(0, Math.min(geometry.height, py)),
  });
  const originPoint = clampPoint(centered ? centerX : context.position.x, centered ? centerY : context.position.y);
  const disableTarget =
    profile.ability === 'disable' && targetPosition
      ? clampPoint(targetPosition[0], targetPosition[1])
      : undefined;
  state.defense.visuals.push({
    id: state.nextEntityId++,
    kind: tower.type,
    x: disableTarget ? disableTarget.x : originPoint.x,
    y: disableTarget ? disableTarget.y : originPoint.y,
    radius: profile.ability === 'radius' ? context.range : (profile.radius ?? 38),
    remaining: defenseRules.fireWaveVisualMs,
    color: profile.color,
    ...(profile.ability === 'cone'
      ? {
          shape: 'cone' as const,
          targetId: target.id,
          length: context.range,
          directionX:
            (centerX - context.position.x) /
            (Math.hypot(centerX - context.position.x, centerY - context.position.y) || 1),
          directionY:
            (centerY - context.position.y) /
            (Math.hypot(centerX - context.position.x, centerY - context.position.y) || 1),
        }
      : profile.ability === 'disable'
        ? {
            shape: 'disable' as const,
            ...(disableTarget
              ? { points: [clampPoint(context.position.x, context.position.y - 18), disableTarget] }
              : {}),
          }
        : profile.ability === 'explosion' ||
            profile.ability === 'tar' ||
            profile.ability === 'radius'
          ? { shape: profile.ability }
          : {}),
  });
}

function inCone(state: DefenseBattle, candidate: Enemy, target: Enemy, context: TowerContext, width: number): boolean {
  const [tx, ty] = entityPosition(state, target),
    [cx, cy] = entityPosition(state, candidate);
  const dx = tx - context.position.x,
    dy = ty - context.position.y;
  const distance = Math.hypot(dx, dy) || 1;
  const x = cx - context.position.x,
    y = cy - context.position.y;
  const along = (x * dx + y * dy) / distance;
  const across = Math.abs(x * dy - y * dx) / distance;
  return along >= 0 && along <= context.range && across <= Math.min(width, along * 0.55);
}
