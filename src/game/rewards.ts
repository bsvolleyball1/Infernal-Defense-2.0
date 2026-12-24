import { monsters } from '../content/catalog';
import { enemyTraits } from '../content/enemies';
import { defenseRules } from '../content/defense-rules';
import { dropEgg } from './eggs';
import { battleRules } from './rules';
import type { Enemy, GameEvent, GameState } from './types';
import { randomValue, rankOf } from './defense-state';
import { summonEnemy } from './enemy-factory';

export function defeatEnemy(state: GameState, enemy: Enemy, events: GameEvent[]): void {
  if (enemy.rewarded || enemy.escaped) return;
  const carriedEggId = enemy.carryingEgg;
  dropEgg(state, enemy);
  enemy.rewarded = true;
  if (state.defense && state.defense.mode !== 'sandbox') {
    const survivingEggs = state.eggs.filter((egg) => egg.status !== 'escaped').length;
    const otherLiving = state.enemies.some(
      (other) => other !== enemy && !other.rewarded && !other.escaped && other.hp > 0,
    );
    const isFinalKill =
      carriedEggId !== null && survivingEggs === 1 && state.spawnSchedule.length === 0 && !otherLiving;
    events.push({ type: 'trophyStat', stat: 'lastEnemyCarriedLastEgg', value: isFinalKill ? 1 : 0 });
  }
  if (state.defense) events.push({ type: 'deathSound', monster: enemy.kind });
  state.enemiesKilled++;
  state.gold += state.defense
    ? defenseRules.enemyKillFood * (1 + defenseRules.killFoodBonusPerRank * rankOf(state, 'ice', 'foodFromKills'))
    : battleRules.enemyGold + (enemy.max >= 500 ? battleRules.bossBonusGold : 0);
  if (state.defense) {
    const death = (enemy.abilityDisabled ?? 0) > 0 ? undefined : enemyTraits(enemy.kind).onDeath;
    if (death) {
      const count = death.minimum + Math.floor(randomValue(state) * death.span);
      for (let i = 0; i < count; i++)
        summonEnemy(state, death.kinds[Math.floor(randomValue(state) * death.kinds.length)], enemy, i * 18);
    }
    if (state.defense.mode === 'sandbox') return;
  }
  if (state.knownMonsters.includes(enemy.kind)) return;
  state.knownMonsters.push(enemy.kind);
  events.push(
    { type: 'discovery', kind: enemy.kind },
    { type: 'save' },
    { type: 'message', text: 'Bestiary updated: ' + monsters[enemy.kind].name },
  );
}

export function terminalRewardGold(enemiesKilled: number, survivingEggs: number): number {
  return enemiesKilled + survivingEggs * battleRules.survivingEggGold;
}

export function finishBattle(state: GameState, won: boolean, events: GameEvent[]): void {
  if (state.phase === 'won' || state.phase === 'lost') return;
  state.phase = won ? 'won' : 'lost';
  for (const enemy of state.enemies) dropEgg(state, enemy);
  state.enemies = [];
  state.projectiles = [];
  state.spawnSchedule = [];
  if (state.defense) {
    state.defense.impacts = [];
    state.defense.targeting = null;
    state.defense.preview = null;
    state.defense.countdown = null;
    if (state.defense.nextWaveDelay !== undefined) state.defense.nextWaveDelay = null;
    if (state.defense.activeWaves !== undefined) state.defense.activeWaves = [];
    for (const tower of state.towers) if (tower?.beamIds) tower.beamIds = [];
  }
  if (!state.rewardsApplied) {
    const survivingEggs = state.eggs.filter((egg) => egg.status !== 'escaped').length;
    state.rewardGold = terminalRewardGold(state.enemiesKilled, survivingEggs);
    state.bankedGold += state.rewardGold;
    state.rewardsApplied = true;
  }
  events.push({ type: 'result' }, { type: 'save' });
}
