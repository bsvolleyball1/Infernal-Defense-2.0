import { enemyRoster, enemyTraits, isDefenseMonster, levelHealthMultiplier, movementSpeed } from '../content/enemies';
import { defenseRules } from '../content/defense-rules';
import { advancePathProgress, retreatPathProgress } from '../content/path';
import { activeRouteFor } from './geometry';
import type { Enemy, GameState, MonsterKind } from './types';

export interface DefenseEnemy extends Enemy {
  frozen: number;
  poisonDamage: number;
  untargetable: number;
  ghostTriggered: boolean;
  invulnerable: number;
  deathDelay: number;
  lastHitAgo: number;
  summonClock: number;
  summonPause: number;
  empowered: boolean;
}

/** Fills timers older saves omit, using the same defaults as a newly created defense enemy. */
export function withDefenseTimers(enemy: Enemy): DefenseEnemy {
  enemy.frozen ??= 0;
  enemy.poisonDamage ??= 0;
  enemy.untargetable ??= 0;
  enemy.ghostTriggered ??= false;
  enemy.invulnerable ??= 0;
  enemy.deathDelay ??= 0;
  enemy.lastHitAgo ??= 0;
  enemy.summonClock ??= enemyTraits(enemy.kind).summoner?.travelMs ?? defenseRules.defaultSummonClockMs;
  enemy.summonPause ??= 0;
  enemy.empowered ??= false;
  return enemy as DefenseEnemy;
}

export function createEnemy(
  state: GameState,
  kind: MonsterKind,
  hp: number,
  spd: number,
  progress = 0,
  routeId?: number,
  wave?: number,
  onReturnPath?: boolean,
): Enemy {
  return {
    id: state.nextEntityId++,
    kind,
    hp,
    max: hp,
    spd,
    progress,
    slow: 0,
    poison: 0,
    poisonD: 0,
    carryingEgg: null,
    returning: false,
    escaped: false,
    rewarded: false,
    ...(routeId !== undefined ? { routeId } : {}),
    ...(onReturnPath ? { onReturnPath: true } : {}),
    ...(wave !== undefined ? { wave } : {}),
    ...(state.defense
      ? {
          frozen: 0,
          poisonDamage: 0,
          untargetable: 0,
          ghostTriggered: false,
          invulnerable: enemyTraits(kind).spawnInvulnerableMs ?? 0,
          deathDelay: 0,
          lastHitAgo: 0,
          summonClock: enemyTraits(kind).summoner?.travelMs ?? defenseRules.defaultSummonClockMs,
          summonPause: 0,
          empowered: false,
        }
      : {}),
  };
}
function offsetSummonProgress(state: GameState, parent: Enemy, trailOffsetPx: number): number {
  if (trailOffsetPx <= 0) return parent.progress;
  const route = activeRouteFor(state, parent);
  if (state.defense && enemyTraits(parent.kind).directPath) {
    const first = route[0];
    const last = route[route.length - 1];
    const distance = Math.max(1, Math.hypot(last[0] - first[0], last[1] - first[1]));
    const delta = (trailOffsetPx / distance) * (route.length - 1);
    return parent.returning
      ? Math.min(route.length - 1, parent.progress + delta)
      : Math.max(0, parent.progress - delta);
  }
  return parent.returning
    ? advancePathProgress(route, parent.progress, trailOffsetPx)
    : retreatPathProgress(route, parent.progress, trailOffsetPx);
}

export function summonEnemy(state: GameState, kind: MonsterKind, parent: Enemy, trailOffsetPx = 0): void {
  if (!isDefenseMonster(kind) || state.enemies.length + state.spawnSchedule.length >= defenseRules.summonCap) return;
  const stats = enemyRoster[kind];
  const levelScale = levelHealthMultiplier(state.activeLevel);
  const endlessScale = state.defense && state.activeLevel === 'endless' ? 1 + Math.max(0, state.wave - 1) * 0.08 : 1;
  state.enemies.push(
    createEnemy(
      state,
      kind,
      stats.hp * levelScale * endlessScale,
      movementSpeed(stats.rating),
      offsetSummonProgress(state, parent, trailOffsetPx),
      parent.routeId,
      parent.wave,
      parent.onReturnPath,
    ),
  );
  state.enemiesSummoned++;
}
