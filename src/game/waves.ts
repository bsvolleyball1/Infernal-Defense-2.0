import { getMap, routesFor, waves } from '../content/catalog';
import { finishBattle } from './rewards';
import { battleRules, waveReward } from './rules';
import type { GameEvent, GameState } from './types';
import {
  wavesForLevel,
  waveCountForLevel,
  enemyRoster,
  enemyHealthMultiplier,
  isDefenseMonster,
  levelHealthMultiplier,
  movementSpeed,
} from '../content/enemies';
import { createEnemy } from './enemy-factory';
import { defenseRules } from '../content/defense-rules';
import { randomValue, rankOf } from './defense-state';
import type { DefenseBattle } from './types';

function totalWaves(state: GameState): number {
  return state.defense ? waveCountForLevel(state.activeLevel) : waves.length;
}

function endlessWave(state: DefenseBattle, wave: number): [keyof typeof enemyRoster, number][] {
  const maxDifficulty = Math.min(10, 3 + Math.floor((wave - 1) / 2));
  const pool = Object.entries(enemyRoster)
    .filter(([, enemy]) => enemy.difficulty <= maxDifficulty)
    .sort(([, a], [, b]) => a.difficulty - b.difficulty)
    .map(([kind]) => kind as keyof typeof enemyRoster);
  const count = Math.min(60, 8 + wave * 2);
  const groups = new Map<keyof typeof enemyRoster, number>();
  for (const kind of pool.slice(0, count)) groups.set(kind, 1);
  for (let index = pool.length; index < count; index++) {
    const pick = Math.pow(randomValue(state), 0.65);
    const kind = pool[Math.min(pool.length - 1, Math.floor(pick * pool.length))];
    groups.set(kind, (groups.get(kind) ?? 0) + 1);
  }
  return [...groups.entries()];
}

export function startWave(state: GameState): GameEvent[] {
  const d = state.defense,
    sandbox = d?.mode === 'sandbox',
    endless = d !== undefined && state.activeLevel === 'endless',
    canOverlap = d !== undefined && !sandbox && state.phase === 'battle' && d.countdown !== null;
  if (
    (state.phase !== 'ready' && !canOverlap) ||
    (!sandbox && !endless && state.wave >= totalWaves(state)) ||
    !state.eggs.some((egg) => egg.status !== 'escaped')
  )
    return [];
  state.wave++;
  state.phase = 'battle';
  state.paused = false;
  const interval = Math.max(
    battleRules.minimumSpawnIntervalMs,
    battleRules.initialSpawnIntervalMs - state.wave * battleRules.spawnIntervalReductionMs,
  );
  let at = state.simulationTime;
  if (!canOverlap) state.spawnSchedule = [];
  const levelScale = levelHealthMultiplier(state.activeLevel);
  const routeCount = routesFor(getMap(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout)).length;
  let groups = waves[state.wave - 1];
  if (d) {
    if (d.countdown !== null) {
      const earlyWaveBonus = 1 + defenseRules.earlyWaveManaPerRank * rankOf(state, 'poison', 'earlyWaveMana');
      d.mana = Math.min(
        d.maxMana,
        d.mana + Math.ceil(d.countdown / 1000) * defenseRules.earlyWaveManaPerSecond * earlyWaveBonus,
      );
    }
    d.countdown = null;
    if (d.nextWaveDelay !== undefined) d.nextWaveDelay = null;
    d.targeting = null;
    d.preview = null;
    const entries = sandbox
      ? Object.entries(d.testWave)
          .filter(([kind, count]) => isDefenseMonster(kind) && (count ?? 0) > 0)
          .map(([kind, count]) => [kind, count ?? 0] as const)
      : endless
        ? endlessWave(state as DefenseBattle, state.wave)
        : wavesForLevel(state.activeLevel)[state.wave - 1];
    groups = entries.map(([kind, n]) => {
      const stats = enemyRoster[kind as keyof typeof enemyRoster];
      return {
        kind: kind as keyof typeof enemyRoster,
        n,
        hp: stats.hp * levelScale * (endless ? 1 + (state.wave - 1) * 0.08 : 1),
        spd: movementSpeed(stats.rating),
      };
    });
    if (!groups.length) {
      state.wave--;
      state.phase = 'ready';
      return [{ type: 'message', text: 'Choose at least one monster' }];
    }
    if (!sandbox) d.activeWaves = [...(d.activeWaves ?? []).filter((w) => w !== state.wave), state.wave];
  }
  if (d && endless && !sandbox) {
    scheduleEndlessWave(state, groups, at, interval, routeCount);
    return [{ type: 'save' }];
  }
  const routeState = new Map<number, { at: number; spd: number }>();
  for (const group of groups) {
    for (let index = 0; index < group.n; index++) {
      const routeId = routeCount > 1 ? state.spawnSchedule.length % routeCount : 0;
      if (d && !sandbox) at = spacedDefenseSpawnAt(at, interval, routeId, routeState);
      state.spawnSchedule.push({
        kind: group.kind,
        hp: d ? group.hp : group.hp * enemyHealthMultiplier * levelScale,
        spd: group.spd,
        at,
        ...(routeCount > 1 ? { routeId } : {}),
        ...(d && !sandbox ? { wave: state.wave } : {}),
      });
      if (d && !sandbox) routeState.set(routeId, { at, spd: group.spd });
      at += interval;
    }
  }
  return [{ type: 'save' }];
}

function spacedDefenseSpawnAt(
  candidateAt: number,
  baseInterval: number,
  routeId: number,
  routeState: Map<number, { at: number; spd: number }>,
): number {
  const prev = routeState.get(routeId);
  if (!prev) return candidateAt;
  const approxPxPerMs = Math.max(0.005, prev.spd * 0.1125);
  const targetRouteGapMs = Math.min(1400, Math.max(baseInterval, Math.round(14 / approxPxPerMs)));
  return Math.max(candidateAt, prev.at + targetRouteGapMs);
}

function scheduleEndlessWave(
  state: GameState,
  groups: { kind: GameState['spawnSchedule'][number]['kind']; n: number; hp: number; spd: number }[],
  startAt: number,
  interval: number,
  routeCount: number,
): void {
  const remaining = groups.map((group) => group.n);
  const routeState = new Map<number, { at: number; spd: number }>();
  let at = startAt;
  while (remaining.some((count) => count > 0)) {
    for (let i = 0; i < groups.length; i++) {
      if (remaining[i] <= 0) continue;
      const group = groups[i];
      const routeId = routeCount > 1 ? state.spawnSchedule.length % routeCount : 0;
      at = spacedDefenseSpawnAt(at, interval, routeId, routeState);
      state.spawnSchedule.push({
        kind: group.kind,
        hp: group.hp,
        spd: group.spd,
        at,
        ...(routeCount > 1 ? { routeId } : {}),
        wave: state.wave,
      });
      routeState.set(routeId, { at, spd: group.spd });
      at += interval;
      remaining[i]--;
    }
  }
}

export function spawnNextEnemy(state: GameState): void {
  const spawn = state.spawnSchedule[0];
  // Preserve the original one-admission-per-step rule and population cap.
  if (!spawn || spawn.at > state.simulationTime || state.enemies.length >= battleRules.maximumEnemies) return;
  state.spawnSchedule.shift();
  state.enemies.push(
    state.defense
      ? createEnemy(state, spawn.kind, spawn.hp, spawn.spd, 0, spawn.routeId, spawn.wave)
      : {
          id: state.nextEntityId++,
          kind: spawn.kind,
          hp: spawn.hp,
          max: spawn.hp,
          spd: spawn.spd,
          progress: 0,
          slow: 0,
          poison: 0,
          poisonD: 0,
          carryingEgg: null,
          returning: false,
          escaped: false,
          rewarded: false,
          ...(spawn.routeId !== undefined ? { routeId: spawn.routeId } : {}),
        },
  );
  state.enemiesSummoned++;
  const d = state.defense;
  if (
    d &&
    d.mode !== 'sandbox' &&
    state.spawnSchedule.length === 0 &&
    d.countdown === null &&
    d.nextWaveDelay == null &&
    (state.activeLevel === 'endless' || state.wave < totalWaves(state))
  ) {
    d.nextWaveDelay = defenseRules.postSpawnWaveDelayMs;
  }
}

function awardDefeatedDefenseWaves(state: DefenseBattle, boardClear: boolean, events: GameEvent[]): boolean {
  const d = state.defense;
  const endless = state.activeLevel === 'endless';
  const trackedWaves =
    d.activeWaves !== undefined
      ? [...d.activeWaves].sort((a, b) => a - b)
      : boardClear && state.wave > 0
        ? [state.wave]
        : [];
  const cleared = trackedWaves.filter(
    (wave) =>
      !state.spawnSchedule.some((spawn) => (spawn.wave ?? state.wave) === wave) &&
      !state.enemies.some((enemy) => (enemy.wave ?? state.wave) === wave),
  );
  for (let i = 0; i < cleared.length; i++) {
    const wave = cleared[i];
    if (d.activeWaves) d.activeWaves = d.activeWaves.filter((w) => w !== wave);
    state.gold += waveReward(wave);
    if (endless && d.mode !== 'sandbox')
      events.push({ type: 'trophyStat', stat: 'endlessWaveCleared', value: wave });
    const isFinalWave = !endless && state.wave >= totalWaves(state) && boardClear && i === cleared.length - 1;
    events.push({
      type: 'message',
      text: isFinalWave ? 'All waves repelled · bonus gold awarded' : 'Wave ' + wave + ' repelled · bonus gold awarded',
    });
  }
  return cleared.length > 0;
}

export function finishWaveIfClear(state: GameState, events: GameEvent[]): void {
  const d = state.defense;
  if (d?.mode === 'sandbox') {
    if (state.spawnSchedule.length || state.enemies.length) return;
    state.phase = 'ready';
    state.projectiles = [];
    events.push({ type: 'message', text: 'Test wave complete' });
    return;
  }
  if (!d) {
    if (state.spawnSchedule.length || state.enemies.length) return;
    state.gold += waveReward(state.wave);
    const isFinalWave = state.wave >= totalWaves(state);
    events.push({
      type: 'message',
      text: isFinalWave
        ? 'All waves repelled · bonus gold awarded'
        : 'Wave ' + state.wave + ' repelled · bonus gold awarded',
    });
    if (isFinalWave) finishBattle(state, true, events);
    else {
      state.phase = 'ready';
      events.push({ type: 'save' });
    }
    return;
  }

  const boardClear = state.spawnSchedule.length === 0 && state.enemies.length === 0;
  const saved = awardDefeatedDefenseWaves(state as DefenseBattle, boardClear, events);
  if (!boardClear) {
    if (saved) events.push({ type: 'save' });
    return;
  }
  const endless = state.activeLevel === 'endless';
  if (!endless && state.wave >= totalWaves(state)) finishBattle(state, true, events);
  else {
    state.phase = 'ready';
    if (d.nextWaveDelay !== undefined) d.nextWaveDelay = null;
    if (d.countdown === null) d.countdown = defenseRules.waveCountdownMs;
    events.push({ type: 'save' });
  }
}
