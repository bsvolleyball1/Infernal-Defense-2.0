import { regularCampaignLevels, trophyMap, type TrophyDefinition, type TrophyId } from '../content/trophies';
import { createEmptyTrophies, type JourneyProgress, type TrophyProgress, type TrophyStats } from '../game/journey';
import type { GameState, Tower, TrophyStat } from '../game/types';

export interface TrophyStatResult {
  unlocked: TrophyDefinition[];
  dirty: boolean;
}

function totalPermanentRanks(state: GameState): number {
  if (!state.defense) return 0;
  const treeRanks = (['fire', 'ice', 'poison'] as const).reduce(
    (sum, dragon) => sum + state.defense!.ranks[dragon].reduce((rowSum, rank) => rowSum + rank, 0),
    0,
  );
  return treeRanks + (state.defense.formUpgrades?.length ?? 0);
}

function isSingleTypeAtTier(towers: (Tower | null)[], tier: 1 | 2 | 3): boolean {
  const placed = towers.filter((tower): tower is Tower => tower !== null);
  if (!placed.length) return false;
  if (!placed.every((tower) => tower.level === tier)) return false;
  const identities = new Set(placed.map((tower) => (tower.evolution ? tower.evolution.form : tower.type)));
  return identities.size === 1;
}

/** Tracks hidden trophy unlocks and cumulative stats for the currently loaded player save. */
export class TrophyStore {
  private unlockedSet = new Set<TrophyId>();
  private statsData: TrophyStats = createEmptyTrophies().stats;

  private eggStolenThisBattle = false;
  private spellsCastThisBattle = 0;
  private lastKilledCarriedLastEgg = false;

  get unlocked(): TrophyId[] {
    return [...this.unlockedSet];
  }

  get stats(): TrophyStats {
    return { ...this.statsData };
  }

  isUnlocked(id: TrophyId): boolean {
    return this.unlockedSet.has(id);
  }

  load(progress?: TrophyProgress): void {
    const initial = progress ?? createEmptyTrophies();
    this.unlockedSet = new Set(initial.unlocked);
    this.statsData = { ...initial.stats };
    this.eggStolenThisBattle = false;
    this.spellsCastThisBattle = 0;
    this.lastKilledCarriedLastEgg = false;
  }

  snapshot(): TrophyProgress {
    return {
      unlocked: [...this.unlockedSet],
      stats: { ...this.statsData },
    };
  }

  beginBattle(state: GameState): void {
    this.eggStolenThisBattle = state.eggs.some((egg) => egg.status !== 'nest');
    this.spellsCastThisBattle = 0;
    this.lastKilledCarriedLastEgg = false;
  }

  recordStat(stat: TrophyStat, value = 1): TrophyStatResult {
    const unlocked: TrophyDefinition[] = [];
    let dirty = false;
    switch (stat) {
      case 'eggStolen':
        this.eggStolenThisBattle = true;
        break;
      case 'spellCast':
        this.spellsCastThisBattle += value;
        break;
      case 'enemyFrozen':
        this.statsData.frozen += value;
        dirty = true;
        if (this.statsData.frozen >= 50) this.unlock('freeze50', unlocked);
        break;
      case 'fireSpellKill':
        this.statsData.fireSpellKills += value;
        dirty = true;
        if (this.statsData.fireSpellKills >= 10) this.unlock('fireSpell10', unlocked);
        break;
      case 'endlessWaveCleared':
        if (value > this.statsData.bestEndlessWave) {
          this.statsData.bestEndlessWave = value;
          dirty = true;
        }
        if (value >= 100) this.unlock('endless100', unlocked);
        break;
      case 'lastEnemyCarriedLastEgg':
        this.lastKilledCarriedLastEgg = value > 0;
        break;
    }
    return { unlocked, dirty: dirty || unlocked.length > 0 };
  }

  checkState(state: GameState, journey?: JourneyProgress): TrophyDefinition[] {
    if (!state.defense || state.defense.mode === 'sandbox') return [];
    const newlyUnlocked: TrophyDefinition[] = [];

    if (state.bankedGold >= 5000 || state.gold >= 5000) this.unlock('gold5000', newlyUnlocked);
    if (state.defense && state.activeLevel !== 'endless' && state.gold > 1000) {
      this.unlock('gold1000NonEndless', newlyUnlocked);
    }

    if (state.phase === 'won') {
      const completed = new Set([...(journey?.completedLevels ?? []), state.activeLevel]);
      if (totalPermanentRanks(state) === 0 && regularCampaignLevels.every((level) => completed.has(level))) {
        this.unlock('noUpgradesCampaign', newlyUnlocked);
      }
      if (isSingleTypeAtTier(state.towers, 3)) this.unlock('tier3SingleType', newlyUnlocked);
      if (isSingleTypeAtTier(state.towers, 2)) this.unlock('tier2SingleType', newlyUnlocked);
      if (isSingleTypeAtTier(state.towers, 1)) this.unlock('tier1SingleType', newlyUnlocked);
      const survivingEggs = state.eggs.filter((egg) => egg.status !== 'escaped').length;
      if (survivingEggs === 1) this.unlock('oneEggLeft', newlyUnlocked);
      if (!this.eggStolenThisBattle && state.eggs.every((egg) => egg.status === 'nest')) {
        this.unlock('noEggStolen', newlyUnlocked);
      }
      if (this.spellsCastThisBattle === 0) this.unlock('noSpells', newlyUnlocked);
      if (survivingEggs === 1 && this.lastKilledCarriedLastEgg) {
        this.unlock('buzzerBeater', newlyUnlocked);
      }
    }

    return newlyUnlocked;
  }

  private unlock(id: TrophyId, out: TrophyDefinition[]): void {
    if (this.unlockedSet.has(id)) return;
    this.unlockedSet.add(id);
    out.push(trophyMap[id]);
  }
}
