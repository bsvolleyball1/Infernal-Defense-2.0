import type { DragonType } from '../domain/model';

export type UpgradeNodeId =
  | 'totalMana'
  | 'placementMana'
  | 'fireRain'
  | 'poisonSpell'
  | 'iceDuration'
  | 'startingFood'
  | 'manaRegeneration'
  | 'foodFromKills'
  | 'startingMana'
  | 'waveDelay'
  | 'dragonCost'
  | 'enemySpeed'
  | 'slowAndStunDuration'
  | 'earlyWaveMana'
  | 'eggReturn';

export interface UpgradeNode {
  id: UpgradeNodeId;
  name: string;
  effect: string;
  cap?: number;
}

export const upgradeTrees: Record<DragonType, { name: string; nodes: UpgradeNode[] }> = {
  fire: {
    name: 'Red · Damage',
    nodes: [
      { id: 'totalMana', name: 'Total mana', effect: '+25 maximum mana' },
      { id: 'placementMana', name: 'Placement mana', effect: '+5 mana when placing a dragon' },
      { id: 'fireRain', name: 'Fire Rain', effect: '+10% Fire Rain spell damage' },
      { id: 'poisonSpell', name: 'Poison Gas', effect: '+5% Poison Gas damage and +5% slow duration' },
      { id: 'iceDuration', name: 'Ice Freeze', effect: '+5% Ice Freeze spell duration (base 1s)' },
    ],
  },
  ice: {
    name: 'Blue · Range',
    nodes: [
      { id: 'startingFood', name: 'Starting food', effect: '+15 starting food' },
      { id: 'manaRegeneration', name: 'Mana regeneration', effect: '+10% mana regeneration' },
      { id: 'foodFromKills', name: 'Food from kills', effect: '+1% food from kills' },
      { id: 'startingMana', name: 'Starting mana', effect: '+5 starting mana' },
      { id: 'waveDelay', name: 'Wave delay', effect: '-5% wave countdown wheel speed' },
    ],
  },
  poison: {
    name: 'Yellow · Rate',
    nodes: [
      { id: 'dragonCost', name: 'Dragon cost', effect: '-1% dragon placement and upgrade cost' },
      { id: 'enemySpeed', name: 'Enemy speed', effect: '-1% monster movement speed' },
      { id: 'slowAndStunDuration', name: 'Slow & stun', effect: '+1% slow and stun duration' },
      { id: 'earlyWaveMana', name: 'Early wave mana', effect: '+5% early wave mana bonus' },
      { id: 'eggReturn', name: 'Egg return', effect: '-1% faster egg return time (base 60s)' },
    ],
  },
};

/** Save files store ranks by this order. Callers use node ids, not these indexes. */
export function nodeIndex(dragon: DragonType, id: UpgradeNodeId): number {
  const index = upgradeTrees[dragon].nodes.findIndex((node) => node.id === id);
  if (index < 0) throw new Error(`Upgrade ${id} is not on the ${dragon} tree.`);
  return index;
}

export const upgradeCost = (rank: number): number => 30 + rank * 20;

export const formUpgradeCost = 5000;

export const formUpgradeIds = [
  'turquoise',
  'pink',
  'bloodRed',
  'white',
  'sun',
  'black',
  'gray',
  'red3',
  'blue3',
  'yellow3',
] as const;

export type FormUpgradeId = (typeof formUpgradeIds)[number];

export interface FormUpgradeDefinition {
  readonly form: FormUpgradeId;
  readonly name: string;
  readonly effect: string;
}

export const formUpgrades: readonly FormUpgradeDefinition[] = [
  { form: 'turquoise', name: 'Turquoise', effect: 'Triple attack range' },
  { form: 'pink', name: 'Pink', effect: 'Ability lasts 3x as long' },
  { form: 'bloodRed', name: 'Blood Red', effect: 'Shoots 2 beams' },
  { form: 'white', name: 'White', effect: 'Beam curves up to 5° per enemy (90° max)' },
  { form: 'sun', name: 'Sun', effect: 'Also slows enemies by 25%' },
  { form: 'black', name: 'Black', effect: 'Shoots 2 beams' },
  { form: 'gray', name: 'Gray', effect: 'Damage and radius doubled' },
  { form: 'red3', name: 'Red 3', effect: 'Shoots 6 beams' },
  { form: 'blue3', name: 'Blue 3', effect: 'Triple attack range' },
  { form: 'yellow3', name: 'Yellow 3', effect: 'Attack speed doubled' },
];

export function isFormUpgradeId(value: unknown): value is FormUpgradeId {
  return typeof value === 'string' && formUpgradeIds.some((id) => id === value);
}
