import { defenseProfiles, newBattleProfile } from '../content/battle-profiles';
import { createInitialState } from './state';
import { defenseRules, maximumMana, upgradedEggCount } from '../content/defense-rules';
import { nodeIndex } from '../content/upgrades';
import type { FormUpgradeId, UpgradeNodeId } from '../content/upgrades';
import type {
  DefenseBattle,
  DefenseProfile,
  DefenseState,
  DragonType,
  GameState,
  Level,
  MobileMapLayout,
} from './types';

export function createDefenseState(
  level: Level = 'level1',
  previous?: GameState,
  sandbox = false,
  profile: DefenseProfile = previous?.defense?.ruleset ?? 'defense-1',
  layout: MobileMapLayout | undefined = previous?.defense?.mobileLayout,
): DefenseBattle {
  const initial = createInitialState(level, previous?.bankedGold ?? 0);
  const ranks: DefenseState['ranks'] = previous?.defense
    ? structuredClone(previous.defense.ranks)
    : { fire: [0, 0, 0, 0, 0], ice: [0, 0, 0, 0, 0], poison: [0, 0, 0, 0, 0] };
  const totalMana = ranks.fire[nodeIndex('fire', 'totalMana')] ?? 0;
  const startingMana = ranks.ice[nodeIndex('ice', 'startingMana')] ?? 0;
  const startingFood = ranks.ice[nodeIndex('ice', 'startingFood')] ?? 0;
  const defense: DefenseState = {
    ruleset: profile,
    ...(layout && profile === 'defense-2' ? { mobileLayout: structuredClone(layout) } : {}),
    mode: sandbox ? 'sandbox' : 'journey',
    ranks,
    ...(previous?.defense?.formUpgrades?.length ? { formUpgrades: [...new Set(previous.defense.formUpgrades)] } : {}),
    mana: Math.min(maximumMana(totalMana), defenseRules.startingManaPerRank * startingMana),
    maxMana: maximumMana(totalMana),
    rng: 0x12345678,
    countdown: null,
    spellCooldowns: { fire: 0, ice: 0, poison: 0 },
    targeting: null,
    preview: null,
    impacts: [],
    visuals: [],
    testWave: { imp: 3 },
  };
  const state: DefenseBattle = { ...initial, defense };
  state.gold += defenseRules.startingFoodPerRank * startingFood;
  const count = upgradedEggCount();
  state.eggs = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    status: 'nest',
    progress: null,
    carrier: null,
  }));
  state.nextEntityId = count + 1;
  state.knownMonsters = [...(previous?.knownMonsters ?? [])];
  return state;
}

export function nextBattle(previous: GameState, level: Level, layout?: MobileMapLayout): DefenseBattle {
  return createDefenseState(level, previous, false, newBattleProfile, layout);
}

export function rankOf(state: GameState, dragon: DragonType, id: UpgradeNodeId): number {
  return state.defense?.ranks[dragon][nodeIndex(dragon, id)] ?? 0;
}

/** Sums all active upgrade nodes on a dragon's tree for its +1% per-rank passive. */
export const rankTotal = (state: GameState, dragon: DragonType): number => {
  return state.defense?.ranks[dragon].slice(0, 5).reduce((sum, n) => sum + n, 0) ?? 0;
};

export function hasFormUpgrade(state: GameState, form: FormUpgradeId): boolean {
  return Boolean(state.defense?.formUpgrades?.includes(form));
}

/** Returns the single color tree with the most total upgrade ranks (ties break Red > Blue > Yellow). */
export function highestUpgradeTree(state: GameState): { dragon: DragonType; total: number } {
  const order: readonly DragonType[] = ['fire', 'ice', 'poison'];
  let dragon: DragonType = order[0];
  let total = rankTotal(state, dragon);
  for (const candidate of order.slice(1)) {
    const count = rankTotal(state, candidate);
    if (count > total) {
      dragon = candidate;
      total = count;
    }
  }
  return { dragon, total };
}

export const levelCap = (state: GameState): number =>
  state.defense?.ruleset === 'defense-2'
    ? state.defense.mode === 'sandbox'
      ? defenseProfiles[state.defense.ruleset].maximumTier
      : state.activeLevel === 'tutorial'
        ? 1
        : ['level1', 'meadow', 'volcanic'].includes(state.activeLevel)
          ? 2
          : defenseProfiles[state.defense.ruleset].maximumTier
    : state.defense
      ? state.defense.mode === 'sandbox'
        ? defenseRules.maximumDragonLevel
        : defenseRules.baseDragonLevel
      : Infinity;

export function randomValue(state: DefenseBattle): number {
  const defense = state.defense;
  let x = defense.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  defense.rng = x >>> 0;
  return defense.rng / 0x100000000;
}
