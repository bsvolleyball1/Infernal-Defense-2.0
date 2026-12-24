import { describe, expect, it } from 'vitest';
import { TrophyStore } from '../src/app/trophy-store';
import { regularCampaignLevels, trophies, trophyGoldReward } from '../src/content/trophies';
import { createDefenseState } from '../src/game/defense-state';
import { moveEnemy } from '../src/game/eggs';
import { createJourney } from '../src/game/journey';
import { defeatEnemy } from '../src/game/rewards';
import { castSpell, tickSpells } from '../src/game/spells';
import { createEnemy } from '../src/game/enemy-factory';
import { entityPosition } from '../src/game/geometry';
import { finishWaveIfClear } from '../src/game/waves';
import type { DefenseBattle, GameEvent, Tower } from '../src/game/types';
import { SaveRepository } from '../src/services/storage';
import { isMenuPage } from '../src/ui/menus';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    raw: data,
  };
}

function makeStore() {
  return { store: new TrophyStore() };
}

function wonBattle(level: DefenseBattle['activeLevel'] = 'level1'): DefenseBattle {
  const state = createDefenseState(level, undefined, false, 'defense-2');
  state.phase = 'won';
  return state;
}

describe('trophies', () => {
  it('defines all 13 trophies with 500 gold reward each and registers the menu route', () => {
    expect(trophies).toHaveLength(13);
    expect(new Set(trophies.map((entry) => entry.id)).size).toBe(13);
    expect(trophies.every((entry) => entry.rewardGold === 500)).toBe(true);
    expect(trophyGoldReward).toBe(500);
    expect(isMenuPage('trophies')).toBe(true);
  });

  it('persists trophies per save slot independently and validates journey.trophies', () => {
    const storage = memoryStorage();
    const repo = new SaveRepository(storage);
    const slot0Journey = {
      ...createJourney(),
      trophies: { unlocked: ['gold5000' as const], stats: { frozen: 12, fireSpellKills: 3, bestEndlessWave: 25 } },
    };
    const slot1Journey = createJourney();
    expect(repo.saveSlot(0, createDefenseState('level1', undefined, false, 'defense-2'), slot0Journey).ok).toBe(true);
    expect(repo.saveSlot(1, createDefenseState('level1', undefined, false, 'defense-2'), slot1Journey).ok).toBe(true);

    const read0 = repo.readSlot(0);
    const read1 = repo.readSlot(1);
    expect(read0.status).toBe('valid');
    expect(read1.status).toBe('valid');
    if (read0.status === 'valid') expect(read0.data.journey?.trophies).toEqual(slot0Journey.trophies);
    if (read1.status === 'valid') expect(read1.data.journey?.trophies).toBeUndefined();

    // Corrupt/duplicate trophy data is rejected
    const bad = {
      version: 2,
      savedAt: 1,
      state: createDefenseState('level1', undefined, false, 'defense-2'),
      journey: {
        activeBattle: false,
        completedLevels: [],
        trophies: { unlocked: ['gold5000', 'gold5000'], stats: { frozen: 0, fireSpellKills: 0, bestEndlessWave: 0 } },
      },
    };
    storage.raw.set('infernalDefense.save.2', JSON.stringify(bad));
    expect(repo.readSlot(2).status).toBe('error');

    // Recovering a map-mismatch save preserves trophies
    const recoveryStorage = memoryStorage();
    const recoveryRepo = new SaveRepository(recoveryStorage);
    const broken = createDefenseState('level1', undefined, false, 'defense-2');
    expect(
      recoveryRepo.saveSlot(0, broken, {
        activeBattle: false,
        completedLevels: ['level1'],
        trophies: {
          unlocked: ['freeze50'],
          stats: { frozen: 50, fireSpellKills: 4, bestEndlessWave: 12 },
        },
      }).ok,
    ).toBe(true);
    const raw = JSON.parse(recoveryStorage.raw.get('infernalDefense.save.0')!);
    raw.state.towers[0] = {
      type: 'fire',
      level: 1,
      cooldown: 0,
      position: { x: 25, y: 275 },
      evolution: { colors: ['red'], form: 'red' },
    };
    recoveryStorage.raw.set('infernalDefense.save.0', JSON.stringify(raw));
    const recovered = recoveryRepo.recoverSlot(0);
    expect(recovered).toMatchObject({
      ok: true,
      data: {
        journey: {
          trophies: {
            unlocked: ['freeze50'],
            stats: { frozen: 50, fireSpellKills: 4, bestEndlessWave: 12 },
          },
        },
      },
    });
  });

  it('unlocks noUpgradesCampaign only when all 12 regular levels are cleared with 0 ranks', () => {
    const { store } = makeStore();
    const almost = { ...createJourney(), completedLevels: regularCampaignLevels.slice(0, 11) };
    const state = wonBattle(regularCampaignLevels[11]);

    // With 1 upgrade bought, must not unlock
    state.defense.ranks.fire[0] = 1;
    expect(store.checkState(state, almost).map((t) => t.id)).not.toContain('noUpgradesCampaign');

    // With 0 upgrades bought across all 12 levels, unlocks once
    state.defense.ranks.fire[0] = 0;
    const first = store.checkState(state, almost).map((t) => t.id);
    expect(first).toContain('noUpgradesCampaign');
    const second = store.checkState(state, almost).map((t) => t.id);
    expect(second).not.toContain('noUpgradesCampaign');
  });

  it('unlocks gold5000 and food > 1000 non-endless achievement properly', () => {
    const { store } = makeStore();
    const endless = createDefenseState('endless', undefined, false, 'defense-2');
    endless.gold = 1500;
    expect(store.checkState(endless).map((t) => t.id)).toEqual([]);

    const regular = createDefenseState('level1', undefined, false, 'defense-2');
    regular.bankedGold = 1500;
    regular.gold = 1000;
    expect(store.checkState(regular).map((t) => t.id)).toEqual([]);

    regular.gold = 1001;
    expect(store.checkState(regular).map((t) => t.id)).toEqual(['gold1000NonEndless']);

    endless.gold = 5000;
    expect(store.checkState(endless).map((t) => t.id)).toEqual(['gold5000']);
  });

  it('unlocks single-type dragon trophies for tier 1, tier 2, and tier 3', () => {
    const { store } = makeStore();
    const t1 = wonBattle();
    t1.towers = [
      { type: 'fire', level: 1, cooldown: 0, position: { x: 100, y: 100 } },
      { type: 'fire', level: 1, cooldown: 0, position: { x: 150, y: 100 } },
    ];
    expect(store.checkState(t1).map((t) => t.id)).toContain('tier1SingleType');

    const mixedT2 = wonBattle();
    mixedT2.towers = [
      {
        type: 'fire',
        level: 2,
        cooldown: 0,
        position: { x: 100, y: 100 },
        evolution: { colors: ['red', 'red'], form: 'red' },
      },
      {
        type: 'ice',
        level: 2,
        cooldown: 0,
        position: { x: 150, y: 100 },
        evolution: { colors: ['blue', 'blue'], form: 'blue' },
      },
    ] as Tower[];
    expect(store.checkState(mixedT2).map((t) => t.id)).not.toContain('tier2SingleType');

    const t2 = wonBattle();
    t2.towers = [
      {
        type: 'fire',
        level: 2,
        cooldown: 0,
        position: { x: 100, y: 100 },
        evolution: { colors: ['red', 'red'], form: 'red' },
      },
      {
        type: 'fire',
        level: 2,
        cooldown: 0,
        position: { x: 150, y: 100 },
        evolution: { colors: ['red', 'red'], form: 'red' },
      },
    ] as Tower[];
    expect(store.checkState(t2).map((t) => t.id)).toContain('tier2SingleType');

    const t3 = wonBattle();
    t3.towers = [
      {
        type: 'ice',
        level: 3,
        cooldown: 0,
        position: { x: 100, y: 100 },
        evolution: { colors: ['blue', 'blue', 'blue'], form: 'blue' },
      },
    ] as Tower[];
    expect(store.checkState(t3).map((t) => t.id)).toContain('tier3SingleType');
  });

  it('tracks noEggStolen, oneEggLeft, noSpells, and buzzerBeater per battle', () => {
    const { store } = makeStore();
    const cleanWin = wonBattle();
    store.beginBattle(cleanWin);
    const unlocked = store.checkState(cleanWin).map((t) => t.id);
    expect(unlocked).toContain('noEggStolen');
    expect(unlocked).toContain('noSpells');

    const { store: store2 } = makeStore();
    const dirtyWin = wonBattle();
    store2.beginBattle(dirtyWin);
    store2.recordStat('eggStolen');
    store2.recordStat('spellCast');
    dirtyWin.eggs[0].status = 'escaped';
    dirtyWin.eggs[1].status = 'escaped';
    dirtyWin.eggs[2].status = 'dropped';
    store2.recordStat('lastEnemyCarriedLastEgg', 1);
    const unlocked2 = store2.checkState(dirtyWin).map((t) => t.id);
    expect(unlocked2).not.toContain('noEggStolen');
    expect(unlocked2).not.toContain('noSpells');
    expect(unlocked2).toContain('oneEggLeft');
    expect(unlocked2).toContain('buzzerBeater');
  });

  it('tracks cumulative freeze50, fireSpell10, endless100, and load/snapshot isolation', () => {
    const { store } = makeStore();
    expect(store.recordStat('enemyFrozen', 49)).toEqual({ unlocked: [], dirty: true });
    expect(store.recordStat('enemyFrozen', 1).unlocked.map((t) => t.id)).toEqual(['freeze50']);
    expect(store.recordStat('fireSpellKill', 9)).toEqual({ unlocked: [], dirty: true });
    expect(store.recordStat('fireSpellKill', 1).unlocked.map((t) => t.id)).toEqual(['fireSpell10']);
    expect(store.recordStat('endlessWaveCleared', 99)).toEqual({ unlocked: [], dirty: true });
    expect(store.recordStat('endlessWaveCleared', 100).unlocked.map((t) => t.id)).toEqual(['endless100']);

    const saved = store.snapshot();
    store.load(undefined);
    expect(store.unlocked).toEqual([]);
    expect(store.stats).toEqual({ frozen: 0, fireSpellKills: 0, bestEndlessWave: 0 });

    store.load(saved);
    expect(store.unlocked).toEqual(['freeze50', 'fireSpell10', 'endless100']);
    expect(store.stats).toEqual({ frozen: 50, fireSpellKills: 10, bestEndlessWave: 100 });
  });

  it('ignores sandbox mode for trophy unlocks', () => {
    const { store } = makeStore();
    const sandbox = createDefenseState('level1', undefined, true, 'defense-2');
    sandbox.gold = 9999;
    sandbox.phase = 'won';
    expect(store.checkState(sandbox)).toEqual([]);
  });

  it('emits trophyStat events from simulation for spellCast, enemyFrozen, fireSpellKill, eggStolen, endlessWaveCleared, and lastEnemyCarriedLastEgg', () => {
    // 1. Ice spell emits spellCast and enemyFrozen
    const state = createDefenseState('level1', undefined, false, 'defense-2');
    state.phase = 'battle';
    state.defense.mana = state.defense.maxMana;
    const imp = createEnemy(state, 'imp', 10, 1, 0);
    state.enemies = [imp];
    const iceEvents = castSpell(state, 'ice', undefined);
    expect(iceEvents).toContainEqual({ type: 'trophyStat', stat: 'spellCast' });
    expect(iceEvents).toContainEqual({ type: 'trophyStat', stat: 'enemyFrozen' });

    // 2. Fire Rain impact emits fireSpellKill
    const fireState = createDefenseState('level1', undefined, false, 'defense-2');
    fireState.phase = 'battle';
    const victim = createEnemy(fireState, 'imp', 1, 1, 0);
    fireState.enemies = [victim];
    const [vx, vy] = entityPosition(fireState, victim);
    fireState.defense.impacts.push({ id: 100, x: vx, y: vy, remaining: 10, damage: 500 });
    const fireEvents: GameEvent[] = [];
    tickSpells(fireState, 20, fireEvents);
    expect(fireEvents).toContainEqual({ type: 'trophyStat', stat: 'fireSpellKill' });

    // 3. eggStolen emitted when enemy picks up an egg
    const eggState = createDefenseState('level1', undefined, false, 'defense-2');
    eggState.phase = 'battle';
    const thief = createEnemy(eggState, 'imp', 100, 1, 1000);
    eggState.enemies = [thief];
    const eggEvents: GameEvent[] = [];
    moveEnemy(eggState, thief, 10, eggEvents);
    expect(eggEvents).toContainEqual({ type: 'trophyStat', stat: 'eggStolen' });

    // 4. lastEnemyCarriedLastEgg emitted on killing the final enemy carrying the last egg
    eggState.eggs[1].status = 'escaped';
    eggState.eggs[2].status = 'escaped';
    eggState.spawnSchedule = [];
    const killEvents: GameEvent[] = [];
    defeatEnemy(eggState, thief, killEvents);
    expect(killEvents).toContainEqual({ type: 'trophyStat', stat: 'lastEnemyCarriedLastEgg', value: 1 });

    // 5. endlessWaveCleared emitted at wave 100
    const endless = createDefenseState('endless', undefined, false, 'defense-2');
    endless.phase = 'battle';
    endless.wave = 100;
    endless.defense.activeWaves = [100];
    endless.enemies = [];
    endless.spawnSchedule = [];
    const waveEvents: GameEvent[] = [];
    finishWaveIfClear(endless, waveEvents);
    expect(waveEvents).toContainEqual({ type: 'trophyStat', stat: 'endlessWaveCleared', value: 100 });
  });
});
