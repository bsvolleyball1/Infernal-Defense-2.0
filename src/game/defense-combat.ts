import { getMap } from '../content/catalog';
import { colorCountsForTower, dragonForms } from '../content/dragon-forms';
import { tickEvolvedTower, formInterval, formTargetable } from './evolution-combat';
import { byDistanceFrom, clampToBattlefield, entityPosition, towerPosition } from './geometry';
import { advanceProjectile } from './projectile-motion';
import { towerRange } from './rules';
import { hasFormUpgrade, rankOf, rankTotal, randomValue } from './defense-state';
import { defenseRules } from '../content/defense-rules';
import { applyDamage, damageMultiplier, dragonDamageMultiplier } from './damage';
import type { DefenseBattle, Enemy, GameEvent, GameState, Projectile, ProjectileEffect, Tower } from './types';
import { attackIndex, fireLevels, iceLevels, poisonLevels } from '../content/dragon-attacks';
import { towerContext } from './tower-bonuses';
import type { TowerContext } from './tower-bonuses';

export function defenseRange(state: GameState, tower: Tower, index = state.towers.indexOf(tower)): number {
  return attackContext(state, tower, index).range;
}

function attackContext(state: GameState, tower: Tower, index: number): TowerContext {
  const blueCount = tower.evolution ? colorCountsForTower(tower).blue : tower.type === 'ice' ? 1 : 0;
  const ice = 1 + blueCount * rankTotal(state, 'ice') * defenseRules.nonAttackRankBonus;
  const form = tower.evolution?.form;
  const rangeMultiplier =
    (form === 'turquoise' && hasFormUpgrade(state, 'turquoise')) ||
    (form === 'blue3' && hasFormUpgrade(state, 'blue3'))
      ? 3
      : 1;
  const baseRange = towerRange(tower) + (form === 'black' ? 40 : 0);
  return towerContext(state, index, baseRange * ice * rangeMultiplier);
}

export function targetsInRange(
  state: GameState,
  tower: Tower,
  index: number,
  context = attackContext(state, tower, index),
): Enemy[] {
  return state.enemies
    .filter((e) => {
      const [x, y] = entityPosition(state, e);
      return (
        e.hp > 0 &&
        !e.rewarded &&
        !((e.untargetable ?? 0) > 0) &&
        Math.hypot(x - context.position.x, y - context.position.y) < context.range
      );
    })
    .sort((a, b) => b.progress - a.progress || a.id - b.id);
}
export function tickDefenseTowers(state: DefenseBattle, dt: number, events: GameEvent[]): void {
  state.towers.forEach((tower, index) => {
    if (!tower) return;
    const context = attackContext(state, tower, index);
    const targets = targetsInRange(state, tower, index, context);
    const rawCooldown = tower.cooldown - dt;
    const readyOvershoot = tower.cooldown > 0 ? Math.max(0, -rawCooldown) : 0;
    tower.cooldown = Math.max(0, rawCooldown);
    if (tower.evolution) {
      tickEvolvedTower(state, tower, index, targets, dt, events, context, readyOvershoot);
      return;
    }
    if (tower.type === 'fire') {
      tickFireTower(state, tower, targets, dt, events, context);
      return;
    }
    const fired =
      tower.type === 'ice'
        ? tickIceTower(state, tower, index, targets, dt, context, readyOvershoot)
        : tickPoisonTower(state, tower, index, targets, context);
    if (fired) events.push({ type: 'sound', dragon: tower.type });
  });
}

/** Levels 1-4 burn continuously along beams; level 5+ releases a periodic area wave. */
function tickFireTower(
  state: DefenseBattle,
  tower: Tower,
  targets: Enemy[],
  dt: number,
  events: GameEvent[],
  context: TowerContext,
): void {
  const profile = fireLevels[attackIndex(tower.level)];
  const damage = profile.dps * damageMultiplier(state, 'fire') * context.damageMultiplier;
  const affected = profile.area ? targets : targets.slice(0, profile.beams);
  tower.beamIds = tower.level < 5 ? affected.map((e) => e.id) : [];
  if (tower.level < 5) {
    if (affected.length) events.push({ type: 'sound', dragon: 'fire', attack: 'beam' });
    for (const e of affected) applyDamage(state, e, (damage * dt) / 1000, 'fire', events);
    return;
  }
  if (tower.cooldown > defenseRules.balanceEpsilon) return;
  tower.cooldown = defenseRules.fireWaveCooldownMs;
  for (const e of affected) applyDamage(state, e, damage, 'fire', events);
  if (!affected.length) return;
  events.push({ type: 'sound', dragon: 'fire', attack: 'wave' });
  state.defense.visuals.push({
    id: state.nextEntityId++,
    kind: 'fire',
    x: context.position.x,
    y: context.position.y,
    radius: context.range,
    remaining: defenseRules.fireWaveVisualMs,
    shape: 'wave',
  });
}

/** Recharges over time, then fires stored charges one after another at the nearest target. Returns true when it fires. */
function tickIceTower(
  state: DefenseBattle,
  tower: Tower,
  index: number,
  targets: Enemy[],
  dt: number,
  context: TowerContext,
  readyOvershoot: number,
): boolean {
  const capacity = iceLevels[attackIndex(tower.level)].capacity;
  if (tower.charges === undefined) {
    tower.charges = capacity;
    tower.chargeTimer = defenseRules.iceChargeIntervalMs;
  }
  if (tower.charges < capacity) {
    tower.chargeTimer = (tower.chargeTimer ?? defenseRules.iceChargeIntervalMs) - dt;
    while (tower.chargeTimer <= defenseRules.balanceEpsilon && tower.charges < capacity) {
      tower.charges++;
      tower.chargeTimer += defenseRules.iceChargeIntervalMs;
    }
  }
  if (tower.charges >= capacity) tower.chargeTimer = defenseRules.iceChargeIntervalMs;
  if (!targets.length || !tower.charges || tower.cooldown > defenseRules.balanceEpsilon) return false;
  targets.sort(byDistanceFrom(state, context.position));
  fireProjectile(state, tower, index, targets[0], context);
  tower.charges--;
  if (tower.charges > 0) tower.cooldown = Math.max(0, defenseRules.chargedBurstIntervalMs - readyOvershoot);
  return true;
}

/** Fires at the most advanced target whenever its cooldown allows. Returns true when it fires. */
function tickPoisonTower(
  state: DefenseBattle,
  tower: Tower,
  index: number,
  targets: Enemy[],
  context: TowerContext,
): boolean {
  if (!targets.length || tower.cooldown > defenseRules.balanceEpsilon) return false;
  fireProjectile(state, tower, index, targets[0], context);
  tower.cooldown =
    defenseRules.poisonShotIntervalMs / (1 + rankTotal(state, 'poison') * defenseRules.nonAttackRankBonus);
  return true;
}

function projectileEffect(tower: Tower): ProjectileEffect {
  if (tower.type === 'ice') return { kind: 'freeze', chance: iceLevels[attackIndex(tower.level)].freeze };
  if (tower.type === 'poison') {
    const profile = poisonLevels[attackIndex(tower.level)];
    return { kind: 'poison', duration: profile.poison, slow: profile.slow };
  }
  return { kind: 'none' };
}

function fireProjectile(state: GameState, tower: Tower, index: number, target: Enemy, context: TowerContext): void {
  const ice = iceLevels[attackIndex(tower.level)],
    poison = poisonLevels[attackIndex(tower.level)];
  const base = tower.type === 'ice' ? ice.damage : poison.damage;
  const bonus = context.damageMultiplier;
  state.projectiles.push({
    id: state.nextEntityId++,
    x: context.position.x,
    y: context.position.y - defenseRules.projectileOriginOffset,
    targetId: target.id,
    dragon: tower.type,
    damage: base * damageMultiplier(state, tower.type) * bonus,
    ...(bonus > 1 ? { damageMultiplier: bonus } : {}),
    speed: defenseRules.projectileSpeed,
    level: tower.level,
    towerIndex: index,
    effect: projectileEffect(tower),
  });
}

/** Ice shots retarget the nearest enemy in range when theirs is gone; other shots fizzle. */
function liveTarget(state: DefenseBattle, shot: Projectile): Enemy | undefined {
  const target = state.enemies.find(
    (e) => e.id === shot.targetId && e.hp > 0 && !e.rewarded && !((e.untargetable ?? 0) > 0),
  );
  if (target || shot.dragon !== 'ice' || shot.towerIndex === undefined) return target;
  if (shot.retarget) {
    const { origin, range } = shot.retarget;
    const replacement = state.enemies
      .filter((enemy) => {
        const [x, y] = entityPosition(state, enemy);
        return formTargetable(enemy) && Math.hypot(x - origin.x, y - origin.y) < range;
      })
      .sort(byDistanceFrom(state, origin))[0];
    if (replacement) shot.targetId = replacement.id;
    return replacement;
  }
  const tower = state.towers[shot.towerIndex];
  const replacement = tower
    ? targetsInRange(state, tower, shot.towerIndex).sort(
        byDistanceFrom(state, towerPosition(state, shot.towerIndex)),
      )[0]
    : undefined;
  if (replacement) shot.targetId = replacement.id;
  return replacement;
}

function shotEffect(shot: Projectile): ProjectileEffect {
  if (shot.effect) return shot.effect;
  if (shot.freezeChance) return { kind: 'freeze', chance: shot.freezeChance };
  if (shot.poisonDuration || shot.slowDuration)
    return { kind: 'poison', duration: shot.poisonDuration ?? 0, slow: shot.slowDuration ?? 0 };
  return { kind: 'none' };
}

function applyShotEffects(state: DefenseBattle, shot: Projectile, target: Enemy, events: GameEvent[]): void {
  if (target.hp <= 0 || target.deathDelay || target.invulnerable) return;
  const effect = shotEffect(shot);
  const slowAndStun = 1 + defenseRules.slowAndStunPerRank * rankOf(state, 'poison', 'slowAndStunDuration');
  if (effect.kind === 'freeze' && effect.chance && randomValue(state) < effect.chance) {
    if (state.defense.mode !== 'sandbox' && (target.frozen ?? 0) <= 0)
      events.push({ type: 'trophyStat', stat: 'enemyFrozen' });
    target.frozen = Math.max(target.frozen ?? 0, defenseRules.iceFreezeOnHitMs * slowAndStun);
  }
  if (effect.kind === 'poison') {
    const poisonWasActive = target.poison > 0;
    target.poison = Math.max(target.poison, effect.duration);
    if (!poisonWasActive) target.poisonD = defenseRules.poisonTickMs;
    target.poisonDamage =
      effect.tickDamage ??
      target.max *
        defenseRules.poisonShotHealthFraction *
        damageMultiplier(state, shot.dragon) *
        (shot.damageMultiplier ?? 1);
    target.poisonSource = shot.dragon;
    if (shot.colors?.length) target.poisonColors = [...shot.colors];
    else delete target.poisonColors;
    target.slow = Math.max(target.slow, effect.slow * slowAndStun);
    if (effect.slowMultiplier !== undefined)
      target.slowMultiplier = Math.min(target.slowMultiplier ?? defenseRules.slowMultiplier, effect.slowMultiplier);
  }
}

export function tickDefenseProjectiles(state: DefenseBattle, dt: number, events: GameEvent[]): void {
  for (const shot of state.projectiles) {
    const target = liveTarget(state, shot);
    if (!target) {
      shot.speed = 0;
      continue;
    }
    if (!advanceProjectile(state, shot, target, dt, defenseRules.projectileHitSlop)) continue;
    applyDamage(state, target, shot.damage, shot.dragon, events, shot.colors);
    applyShotEffects(state, shot, target, events);
    const effect = shotEffect(shot);
    if (effect.kind === 'chain') resolveChainLightning(state, shot, target, effect, events);
    shot.speed = 0;
  }
  state.projectiles = state.projectiles.filter(
    (p) => p.speed > 0 && state.enemies.some((e) => e.id === p.targetId && e.hp > 0 && !e.rewarded),
  );
}

function resolveChainLightning(
  state: DefenseBattle,
  shot: Projectile,
  firstTarget: Enemy,
  chain: Extract<ProjectileEffect, { kind: 'chain' }>,
  events: GameEvent[],
): void {
  const geometry = getMap(state.activeLevel, state.defense.ruleset, state.defense.mobileLayout);
  const clamp = (point: { x: number; y: number }) => clampToBattlefield(point, geometry);
  const path = [
    clamp(shot.towerIndex === undefined ? { x: shot.x, y: shot.y } : towerPosition(state, shot.towerIndex)),
    (() => {
      const [x, y] = entityPosition(state, firstTarget);
      return clamp({ x, y });
    })(),
  ];
  const hit = new Set([firstTarget.id]);
  let previous = firstTarget;
  let damage = shot.damage;
  while (true) {
    const nextDamage = damage * chain.decay;
    if (nextDamage < 3) break;
    const [x, y] = entityPosition(state, previous);
    const next = state.enemies
      .filter((enemy) => !hit.has(enemy.id) && formTargetable(enemy))
      .map((enemy) => {
        const [ex, ey] = entityPosition(state, enemy);
        return { enemy, distance: Math.hypot(ex - x, ey - y), position: { x: ex, y: ey } };
      })
      .filter((candidate) => candidate.distance <= chain.radius)
      .sort((a, b) => a.distance - b.distance || a.enemy.id - b.enemy.id)[0];
    if (!next) break;
    hit.add(next.enemy.id);
    damage = nextDamage;
    applyDamage(state, next.enemy, damage, shot.dragon, events, shot.colors);
    path.push(clamp(next.position));
    previous = next.enemy;
  }
  state.defense.visuals.push({
    id: state.nextEntityId++,
    kind: 'lightning',
    x: path[0].x,
    y: path[0].y,
    radius: chain.radius,
    remaining: 420,
    color: shot.color ?? dragonForms.turquoise.color,
    shape: 'chain',
    points: path,
  });
}

export function towerSummary(state: GameState, tower: Tower): string {
  const context = attackContext(state, tower, state.towers.indexOf(tower));
  const damage = dragonDamageMultiplier(state, tower) * context.damageMultiplier,
    index = attackIndex(tower.level);
  if (tower.evolution && state.defense) {
    const form = tower.evolution.form;
    const profile = dragonForms[form];
    const damageScale = form === 'gray' && hasFormUpgrade(state, 'gray') ? 2 : 1;
    const totalDamage = profile.damage * damage * damageScale;
    const amount = totalDamage.toFixed(1);
    const rate = 1000 / formInterval(state as DefenseBattle, tower);
    const description =
      form === 'bloodRed' && hasFormUpgrade(state, 'bloodRed')
        ? 'Two focused beams'
        : form === 'red3' && hasFormUpgrade(state, 'red3')
          ? 'Six beams'
          : form === 'white' && hasFormUpgrade(state, 'white')
            ? 'Area beam curving up to 5° per enemy toward the nearest target (90° max)'
            : form === 'pink' && hasFormUpgrade(state, 'pink')
              ? 'Hits disable enemy special abilities for 12 seconds'
              : form === 'sun' && hasFormUpgrade(state, 'sun')
                ? 'Radius attack · 25% slow'
                : form === 'black' && hasFormUpgrade(state, 'black')
                  ? 'Two black beams targeting Shades first; deals 90% less damage to non-Shades'
                  : form === 'gray' && hasFormUpgrade(state, 'gray')
                    ? 'Tar slows enemies in a 116-radius area by 75% for 2 seconds'
                    : profile.description;
    if (profile.ability === 'shadeBeam') {
      const shadeDps = totalDamage * rate;
      const otherDps = shadeDps * 0.1;
      return `${description} · ${shadeDps.toFixed(1)} DPS vs Shades / ${otherDps.toFixed(1)} DPS others (${rate.toFixed(2)}/s)`;
    }
    if (['beam', 'focus', 'mapBeam'].includes(profile.ability))
      return `${description} · ${(totalDamage * rate).toFixed(1)} DPS (${amount} damage · ${rate.toFixed(2)}/s)`;
    if (profile.ability === 'charged') {
      const capacity = profile.count ?? 1;
      return `${tower.charges ?? capacity} / ${capacity} charges · ${amount} damage · ${rate.toFixed(2)} charges/s`;
    }
    return `${description} · ${amount} damage · ${rate.toFixed(2)} attacks/s`;
  }
  if (tower.type === 'fire') {
    const profile = fireLevels[index];
    return `${profile.area ? 'Area waves' : `${profile.beams} beam(s)`} · ${(profile.dps * damage).toFixed(1)} DPS`;
  }
  if (tower.type === 'ice') {
    const profile = iceLevels[index],
      capacity = profile.capacity;
    return `${tower.charges ?? capacity} / ${capacity} charges · ${(profile.damage * damage).toFixed(1)} damage · ${profile.freeze * 100}% freeze`;
  }
  const profile = poisonLevels[index];
  return `${(profile.damage * damage).toFixed(1)} damage · ${((1000 / defenseRules.poisonShotIntervalMs) * (1 + rankTotal(state, 'poison') * defenseRules.nonAttackRankBonus)).toFixed(2)} shots/s${profile.poison ? ' · poison' : ''}${profile.slow ? ' · 50% slow' : ''}`;
}
