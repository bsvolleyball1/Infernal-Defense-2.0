import { withDefenseTimers } from './enemy-factory';
import { defeatEnemy } from './rewards';
import { rankTotal } from './defense-state';
import { colorCountsForTower, dragonTypeForColor } from '../content/dragon-forms';
import { enemyTraits, type EnemyTraits } from '../content/enemies';
import { defenseRules } from '../content/defense-rules';
import type { DragonColor, DragonType, Enemy, GameEvent, GameState, Tower } from './types';

export type DamageSource = DragonType | 'spell';
export function damageMultiplier(state: GameState, source: DamageSource): number {
  if (source === 'spell') return 1;
  return 1 + (source === 'fire' ? rankTotal(state, 'fire') * defenseRules.nonAttackRankBonus : 0);
}

export function dragonDamageMultiplier(state: GameState, tower: Tower): number {
  if (!tower.evolution) return damageMultiplier(state, tower.type);
  const counts = colorCountsForTower(tower);
  return 1 + counts.red * rankTotal(state, 'fire') * defenseRules.nonAttackRankBonus;
}

export function resistanceMultiplier(
  traits: EnemyTraits,
  source: DamageSource,
  colors?: readonly DragonColor[],
): number {
  if (source === 'spell' || !traits.resist) return 1;
  if (colors?.length) {
    let total = 0;
    for (const color of colors) {
      const type = dragonTypeForColor[color];
      total += traits.resist[type] ?? traits.resist.all ?? 1;
    }
    return total / colors.length;
  }
  return traits.resist[source] ?? traits.resist.all ?? 1;
}

export function applyDamage(
  state: GameState,
  enemy: Enemy,
  amount: number,
  source: DamageSource,
  events: GameEvent[],
  colors?: readonly DragonColor[],
): void {
  const subject = withDefenseTimers(enemy);
  if (subject.hp <= 0 || subject.escaped || subject.rewarded || subject.invulnerable > 0 || subject.deathDelay > 0)
    return;
  const traits = enemyTraits(subject.kind);
  const abilitiesDisabled = (subject.abilityDisabled ?? 0) > 0;
  if (source === 'spell' && traits.spellImmune && !abilitiesDisabled) return;
  const resistance =
    source !== 'spell' && !abilitiesDisabled && (subject.nullified ?? 0) <= 0
      ? resistanceMultiplier(traits, source, colors)
      : 1;
  const damage = amount * resistance;
  if (damage <= 0) return;
  subject.lastHitAgo = 0;
  if (!abilitiesDisabled && traits.lethalDelay && subject.hp <= damage) {
    subject.hp = traits.lethalDelay.residualHp;
    subject.deathDelay = traits.lethalDelay.delayMs;
    return;
  }
  subject.hp = Math.max(0, subject.hp - damage);
  if (subject.hp === 0) defeatEnemy(state, subject, events);
  else if (!abilitiesDisabled && traits.untargetableAfterHitMs && source !== 'spell' && !subject.ghostTriggered) {
    subject.ghostTriggered = true;
    subject.untargetable = traits.untargetableAfterHitMs;
  }
}
