import type { SinglePlayerLevel } from '../domain/model';

export const trophyGoldReward = 500;

export const trophyIds = [
  'noUpgradesCampaign',
  'gold5000',
  'tier3SingleType',
  'tier2SingleType',
  'tier1SingleType',
  'endless100',
  'oneEggLeft',
  'noEggStolen',
  'freeze50',
  'fireSpell10',
  'gold1000NonEndless',
  'noSpells',
  'buzzerBeater',
] as const;

export type TrophyId = (typeof trophyIds)[number];

export interface TrophyDefinition {
  readonly id: TrophyId;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly rewardGold: number;
  readonly target?: number;
}

export const regularCampaignLevels: readonly SinglePlayerLevel[] = [
  'level1',
  'meadow',
  'volcanic',
  'twinCinder',
  'spiralVault',
  'threeGates',
  'ashSwitchbacks',
  'shatteredCauseway',
  'calderaOrbit',
  'glassLabyrinth',
  'forkedCrown',
  'emberGauntlet',
];

export const trophies: readonly TrophyDefinition[] = [
  {
    id: 'noUpgradesCampaign',
    name: 'Purist Defender',
    description: 'Beat the regular campaign (all 12 standard levels) without buying any permanent upgrades.',
    icon: '🛡',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'gold5000',
    name: "Dragon's Hoard",
    description: 'Accumulate 5,000 gold.',
    icon: '💰',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'tier3SingleType',
    name: 'Apex Flock',
    description: 'Beat any level using only 1 type of Tier 3 dragon.',
    icon: '👑',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'tier2SingleType',
    name: 'Ascendant Flock',
    description: 'Beat any level using only 1 type of Tier 2 dragon.',
    icon: '✦',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'tier1SingleType',
    name: 'Hatchling Flock',
    description: 'Beat any level using only 1 type of Tier 1 dragon.',
    icon: '🐣',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'endless100',
    name: 'Century Sentinel',
    description: 'Last 100 rounds on Endless.',
    icon: '∞',
    rewardGold: trophyGoldReward,
    target: 100,
  },
  {
    id: 'oneEggLeft',
    name: 'Last Clutch',
    description: 'Survive and win with only 1 egg remaining.',
    icon: '🥚',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'noEggStolen',
    name: 'Untouched Nest',
    description: 'Win a level without ever letting an enemy steal an egg.',
    icon: '🏰',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'freeze50',
    name: 'Deep Freeze',
    description: 'Freeze 50 enemies.',
    icon: '❄',
    rewardGold: trophyGoldReward,
    target: 50,
  },
  {
    id: 'fireSpell10',
    name: 'Skyfire Reaper',
    description: 'Kill 10 enemies with the Fire Rain spell.',
    icon: '🔥',
    rewardGold: trophyGoldReward,
    target: 10,
  },
  {
    id: 'gold1000NonEndless',
    name: 'Feast Stockpile',
    description: 'Accumulate more than 1,000 food on a level (outside of Endless).',
    icon: '🥩',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'noSpells',
    name: 'No Magic Needed',
    description: 'Win a level without casting a single spell.',
    icon: '⚔',
    rewardGold: trophyGoldReward,
  },
  {
    id: 'buzzerBeater',
    name: 'Photo Finish',
    description: 'Kill the last enemy holding your last egg to win.',
    icon: '⚡',
    rewardGold: trophyGoldReward,
  },
];

export const trophyMap: Record<TrophyId, TrophyDefinition> = Object.fromEntries(
  trophies.map((entry) => [entry.id, entry]),
) as Record<TrophyId, TrophyDefinition>;

export function isTrophyId(value: unknown): value is TrophyId {
  return typeof value === 'string' && trophyIds.some((id) => id === value);
}
