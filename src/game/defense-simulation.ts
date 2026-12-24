import { waveCountForLevel } from '../content/enemies';
import { defenseRules } from '../content/defense-rules';
import { rankOf } from './defense-state';
import { tickEnemyAbilities } from './enemy-abilities';
import { tickDefenseTowers, tickDefenseProjectiles } from './defense-combat';
import { tickSpells } from './spells';
import { moveEnemy } from './eggs';
import { finishBattle } from './rewards';
import { finishWaveIfClear, spawnNextEnemy, startWave } from './waves';
import type { DefenseBattle, GameEvent } from './types';
import { produceJourneyBonusResources } from './tower-bonuses';

export function stepDefense(state: DefenseBattle, elapsed: number): GameEvent[] {
  const events: GameEvent[] = [],
    dt = elapsed * state.speed,
    d = state.defense;
  state.simulationTime += dt;
  produceJourneyBonusResources(state, dt);
  tickSpells(state, dt, events);
  let countdownDt = dt;
  if (state.phase === 'battle' && d.nextWaveDelay != null) {
    const remainingDelay = d.nextWaveDelay;
    d.nextWaveDelay = Math.max(0, remainingDelay - dt);
    if (d.nextWaveDelay < 1e-7) {
      d.nextWaveDelay = null;
      countdownDt = Math.max(0, dt - remainingDelay);
      if (
        d.countdown === null &&
        (state.activeLevel === 'endless' || state.wave < waveCountForLevel(state.activeLevel))
      )
        d.countdown = defenseRules.waveCountdownMs;
    }
  }
  if (d.countdown !== null) {
    const wheelSpeed = Math.pow(defenseRules.waveDelayRateMultiplier, rankOf(state, 'ice', 'waveDelay'));
    d.countdown = Math.max(0, d.countdown - countdownDt * wheelSpeed);
    if (d.countdown < 1e-7) {
      d.countdown = 0; // An automatic wave never earns an early-summon bonus.
      const wasReady = state.phase === 'ready';
      events.push(...startWave(state));
      if (wasReady) return events;
    }
  }
  if (state.phase === 'ready') return events;
  spawnNextEnemy(state);
  for (const enemy of [...state.enemies]) {
    if (!tickEnemyAbilities(state, enemy, dt, events)) continue;
    if (moveEnemy(state, enemy, dt, events) && state.eggs.every((e) => e.status === 'escaped')) {
      finishBattle(state, false, events);
      return events;
    }
  }
  state.enemies = state.enemies.filter((e) => e.hp > 0 && !e.rewarded && !e.escaped);
  tickDefenseTowers(state, dt, events);
  tickDefenseProjectiles(state, dt, events);
  state.enemies = state.enemies.filter((e) => e.hp > 0 && !e.rewarded && !e.escaped);
  for (const tower of state.towers)
    if (tower?.beamIds) tower.beamIds = tower.beamIds.filter((id) => state.enemies.some((e) => e.id === id));
  finishWaveIfClear(state, events);
  return events;
}
