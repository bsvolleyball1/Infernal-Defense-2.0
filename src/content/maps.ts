import type {
  DefenseProfile,
  DragonType,
  Level,
  MultiplayerLevel,
  SinglePlayerLevel,
  SpellKind,
  MobileMapLayout,
} from '../domain/model';
import { mobileBattlefield } from './mobile-maps';

export type Point = [number, number];
export type BonusAreaKind = 'damage' | 'range' | 'mana' | 'food' | 'gold';
export interface BonusArea {
  kind: BonusAreaKind;
  x: number;
  y: number;
  radius: number;
}
export interface Battlefield {
  mobile?: boolean;
  /** Scale authored routes into a device frame instead of using the standard theme template. */
  mobileRouteScale?: boolean;
  placementBounds?: { left: number; right: number; top: number; bottom: number };
  width: number;
  height: number;
  name: string;
  description: string;
  theme: 'gorge' | 'meadow' | 'volcanic';
  background: string;
  path: Point[];
  /** Additional complete routes; routes may split, meet, or have separate entrances. */
  forks: Point[][];
  /** Optional dedicated route used by monsters returning from the nest (e.g. carrying an egg). */
  returnPath?: Point[];
  perches: { x: number; y: number }[];
  bonusAreas: BonusArea[];
  nest: { x: number; y: number };
  /** Optional per-map enemy movement multiplier (defaults to 1). */
  enemySpeedMultiplier?: number;
  challenge?: { dragon: DragonType; spell: SpellKind; kind?: 'only' | 'exclude' };
}

export const gorge: Battlefield = {
  width: 700,
  height: 430,
  name: 'Emberfall Gorge',
  description: 'A river gorge and winding bridge crossing.',
  theme: 'gorge',
  background: '#2c4646',
  path: [
    [-30, 300],
    [80, 300],
    [145, 280],
    [175, 220],
    [150, 160],
    [95, 120],
    [130, 70],
    [225, 75],
    [285, 140],
    [300, 235],
    [350, 315],
    [455, 325],
    [525, 270],
    [520, 200],
    [475, 140],
    [535, 85],
    [640, 85],
  ],
  forks: [],
  perches: [
    { x: 90, y: 202 },
    { x: 230, y: 155 },
    { x: 365, y: 205 },
    { x: 430, y: 78 },
    { x: 594, y: 205 },
    { x: 220, y: 345 },
    { x: 410, y: 385 },
    { x: 590, y: 345 },
  ],
  bonusAreas: [
    { kind: 'damage', x: 240, y: 245, radius: 24 },
    { kind: 'range', x: 390, y: 145, radius: 24 },
    { kind: 'mana', x: 35, y: 35, radius: 24 },
    { kind: 'food', x: 665, y: 395, radius: 24 },
    { kind: 'gold', x: 35, y: 395, radius: 24 },
  ],
  nest: { x: 640, y: 64 },
};

const meadow: Battlefield = {
  width: 700,
  height: 430,
  name: 'Willow Bend',
  description: 'One broad trail crosses a quiet meadow.',
  theme: 'meadow',
  background: '#648262',
  path: [
    [-30, 110],
    [45, 110],
    [115, 110],
    [185, 110],
    [255, 110],
    [325, 110],
    [365, 150],
    [365, 210],
    [365, 270],
    [400, 315],
    [455, 315],
    [510, 315],
    [565, 315],
    [620, 315],
    [650, 280],
    [650, 235],
    [650, 190],
  ],
  forks: [],
  perches: [
    { x: 115, y: 183 },
    { x: 280, y: 185 },
    { x: 445, y: 230 },
    { x: 535, y: 385 },
    { x: 577, y: 157 },
  ],
  bonusAreas: [
    { kind: 'damage', x: 235, y: 200, radius: 24 },
    { kind: 'range', x: 510, y: 245, radius: 24 },
    { kind: 'mana', x: 35, y: 35, radius: 24 },
    { kind: 'food', x: 665, y: 35, radius: 24 },
    { kind: 'gold', x: 35, y: 395, radius: 24 },
  ],
  nest: { x: 650, y: 169 },
};

const volcanic: Battlefield = {
  width: 700,
  height: 430,
  name: 'Obsidian Fork',
  description: 'Two routes split through a ruined volcanic fortress. Guard both branches.',
  theme: 'volcanic',
  background: '#403848',
  path: [
    [-30, 215],
    [45, 215],
    [120, 215],
    [195, 215],
    [235, 140],
    [270, 80],
    [330, 80],
    [390, 80],
    [450, 80],
    [490, 115],
    [510, 155],
    [530, 185],
    [550, 215],
    [580, 215],
    [610, 215],
    [635, 215],
    [660, 215],
  ],
  forks: [
    [
      [-30, 215],
      [45, 215],
      [120, 215],
      [195, 215],
      [235, 290],
      [270, 350],
      [330, 350],
      [390, 350],
      [450, 350],
      [490, 315],
      [510, 275],
      [530, 245],
      [550, 215],
      [580, 215],
      [610, 215],
      [635, 215],
      [660, 215],
    ],
  ],
  perches: [
    { x: 80, y: 140 },
    { x: 80, y: 290 },
    { x: 245, y: 215 },
    { x: 275, y: 155 },
    { x: 365, y: 145 },
    { x: 455, y: 160 },
    { x: 275, y: 275 },
    { x: 365, y: 285 },
    { x: 455, y: 270 },
    { x: 590, y: 130 },
  ],
  bonusAreas: [
    { kind: 'damage', x: 185, y: 135, radius: 24 },
    { kind: 'range', x: 625, y: 150, radius: 24 },
    { kind: 'mana', x: 35, y: 35, radius: 24 },
    { kind: 'food', x: 35, y: 395, radius: 24 },
    { kind: 'gold', x: 665, y: 395, radius: 24 },
  ],
  nest: { x: 660, y: 194 },
};

const experimentalVolcanic = (
  name: string,
  description: string,
  background: string,
  path: Point[],
  forks: Point[][],
  nest: { x: number; y: number },
  perches: { x: number; y: number }[],
): Battlefield => ({
  width: 700,
  height: 430,
  name,
  description,
  theme: 'volcanic',
  background,
  mobileRouteScale: true,
  path,
  forks,
  perches,
  bonusAreas: [
    { kind: 'damage', x: 25, y: 25, radius: 24 },
    { kind: 'range', x: 75, y: 25, radius: 24 },
    { kind: 'mana', x: 125, y: 25, radius: 24 },
    { kind: 'food', x: 675, y: 25, radius: 24 },
    { kind: 'gold', x: 675, y: 325, radius: 24 },
  ],
  nest,
});

const twinCinder = experimentalVolcanic(
  'Twin Cinder',
  'Two entrances face each other. The egg rests where their trails meet.',
  '#45343a',
  [
    [-30, 215],
    [70, 215],
    [150, 215],
    [210, 150],
    [270, 150],
    [315, 215],
    [350, 215],
  ],
  [
    [
      [730, 215],
      [630, 215],
      [550, 215],
      [490, 280],
      [430, 280],
      [385, 215],
      [350, 215],
    ],
  ],
  { x: 350, y: 194 },
  [
    { x: 80, y: 65 },
    { x: 210, y: 65 },
    { x: 350, y: 65 },
    { x: 490, y: 65 },
    { x: 620, y: 65 },
    { x: 80, y: 365 },
    { x: 210, y: 365 },
    { x: 350, y: 365 },
    { x: 490, y: 365 },
    { x: 620, y: 365 },
  ],
);

const spiralVault = experimentalVolcanic(
  'Spiral Vault',
  'A long spiral winds around the fortress before reaching the egg at its core.',
  '#392f45',
  [
    [-30, 215],
    [90, 215],
    [90, 75],
    [610, 75],
    [610, 355],
    [170, 355],
    [170, 135],
    [530, 135],
    [530, 295],
    [250, 295],
    [250, 185],
    [450, 185],
    [450, 245],
    [350, 245],
    [350, 215],
  ],
  [],
  { x: 350, y: 194 },
  [
    { x: 35, y: 35 },
    { x: 350, y: 35 },
    { x: 665, y: 35 },
    { x: 35, y: 395 },
    { x: 350, y: 395 },
    { x: 665, y: 395 },
  ],
);

const threeGates = experimentalVolcanic(
  'Three Gates',
  'Monsters pour in from the west, north, and south, converging on a central nest.',
  '#423746',
  [
    [-30, 215],
    [10, 215],
    [50, 215],
    [85, 205],
    [120, 190],
    [155, 185],
    [190, 190],
    [225, 205],
    [260, 220],
    [290, 225],
    [315, 220],
    [335, 215],
    [350, 215],
  ],
  [
    [
      [350, -30],
      [350, 0],
      [350, 30],
      [350, 60],
      [345, 85],
      [340, 110],
      [335, 135],
      [330, 160],
      [330, 180],
      [335, 195],
      [340, 205],
      [345, 212],
      [350, 215],
    ],
    [
      [350, 460],
      [350, 430],
      [350, 400],
      [350, 370],
      [355, 345],
      [360, 320],
      [365, 295],
      [370, 270],
      [370, 250],
      [365, 235],
      [360, 225],
      [355, 218],
      [350, 215],
    ],
  ],
  { x: 350, y: 194 },
  [
    { x: 70, y: 65 },
    { x: 200, y: 65 },
    { x: 500, y: 65 },
    { x: 630, y: 65 },
    { x: 70, y: 365 },
    { x: 200, y: 365 },
    { x: 500, y: 365 },
    { x: 630, y: 365 },
  ],
);

const ashSwitchbacks = experimentalVolcanic(
  'Ash Switchbacks',
  'One trail zigzags across the whole field through three exposed turns.',
  '#493638',
  [
    [-30, 70],
    [95, 70],
    [95, 165],
    [605, 165],
    [605, 265],
    [95, 265],
    [95, 355],
    [605, 355],
    [660, 395],
  ],
  [],
  { x: 660, y: 374 },
  [
    { x: 35, y: 35 },
    { x: 250, y: 35 },
    { x: 450, y: 35 },
    { x: 665, y: 35 },
    { x: 35, y: 395 },
    { x: 250, y: 395 },
    { x: 450, y: 395 },
  ],
);

const shatteredCausewayBonusAreas: BonusArea[] = [
  { kind: 'damage', x: 25, y: 25, radius: 24 },
  { kind: 'range', x: 75, y: 25, radius: 24 },
  { kind: 'mana', x: 125, y: 25, radius: 24 },
  { kind: 'food', x: 225, y: 25, radius: 24 },
  { kind: 'gold', x: 675, y: 325, radius: 24 },
];

const shatteredCauseway: Battlefield = {
  ...experimentalVolcanic(
    'Shattered Causeway',
    'Monsters wind around the ruined causeway loop before charging straight down the center to the nest.',
    '#44383d',
    [
      [-30, 215],
      [75, 215],
      [155, 215],
      [215, 320],
      [330, 320],
      [445, 320],
      [520, 215],
      [445, 110],
      [330, 110],
      [215, 110],
      [155, 215],
      [215, 215],
      [330, 215],
      [445, 215],
      [520, 215],
      [600, 215],
      [660, 215],
    ],
    [],
    { x: 660, y: 194 },
    [
      { x: 50, y: 65 },
      { x: 180, y: 65 },
      { x: 350, y: 65 },
      { x: 500, y: 65 },
      { x: 50, y: 365 },
      { x: 180, y: 365 },
      { x: 350, y: 365 },
      { x: 500, y: 365 },
    ],
  ),
  bonusAreas: shatteredCausewayBonusAreas,
};

const calderaOrbitBonusAreas: BonusArea[] = [
  { kind: 'damage', x: 25, y: 25, radius: 24 },
  { kind: 'range', x: 75, y: 25, radius: 24 },
  { kind: 'mana', x: 125, y: 25, radius: 24 },
  { kind: 'food', x: 775, y: 25, radius: 24 },
  { kind: 'gold', x: 775, y: 375, radius: 24 },
];

const calderaOrbit: Battlefield = {
  ...experimentalVolcanic(
    'Caldera Orbit',
    'A broad orbit curls inward around a molten crater and ends at its center.',
    '#49362f',
    [
      [-30, 250],
      [80, 250],
      [120, 145],
      [215, 70],
      [400, 55],
      [590, 80],
      [700, 165],
      [710, 305],
      [625, 405],
      [460, 445],
      [280, 430],
      [130, 355],
      [85, 250],
      [135, 155],
      [260, 110],
      [435, 115],
      [580, 175],
      [630, 265],
      [580, 350],
      [455, 390],
      [330, 365],
      [270, 290],
      [310, 215],
      [400, 185],
      [495, 220],
      [510, 280],
      [400, 285],
    ],
    [],
    { x: 400, y: 264 },
    [
      { x: 35, y: 35 },
      { x: 675, y: 35 },
      { x: 765, y: 35 },
      { x: 35, y: 465 },
      { x: 125, y: 465 },
      { x: 765, y: 465 },
    ],
  ),
  width: 800,
  height: 500,
  bonusAreas: calderaOrbitBonusAreas,
};

const glassLabyrinth: Battlefield = {
  ...experimentalVolcanic(
    'Glass Labyrinth',
    'A hard switchback course snakes between tall obsidian walls.',
    '#35384a',
    [
      [350, -30],
      [350, 70],
      [105, 70],
      [105, 155],
      [595, 155],
      [595, 245],
      [105, 245],
      [105, 335],
      [595, 335],
      [595, 215],
      [660, 215],
    ],
    [],
    { x: 660, y: 194 },
    [
      { x: 35, y: 35 },
      { x: 230, y: 35 },
      { x: 470, y: 35 },
      { x: 665, y: 35 },
      { x: 35, y: 395 },
      { x: 230, y: 395 },
      { x: 470, y: 395 },
      { x: 665, y: 395 },
    ],
  ),
  enemySpeedMultiplier: 0.65,
};

const forkedCrownBonusAreas: BonusArea[] = [
  { kind: 'damage', x: 25, y: 25, radius: 24 },
  { kind: 'range', x: 75, y: 25, radius: 24 },
  { kind: 'mana', x: 125, y: 25, radius: 24 },
  { kind: 'food', x: 975, y: 25, radius: 24 },
  { kind: 'gold', x: 975, y: 525, radius: 24 },
];

const forkedCrown: Battlefield = {
  ...experimentalVolcanic(
    'Forked Crown',
    'Twin crossing forks weave to the nest; stolen eggs return straight up the center lane.',
    '#493c37',
    [
      [-30, 275],
      [80, 275],
      [135, 455],
      [189, 500],
      [244, 500],
      [299, 455],
      [353, 275],
      [408, 95],
      [463, 50],
      [517, 50],
      [572, 95],
      [627, 275],
      [681, 455],
      [736, 500],
      [791, 500],
      [845, 455],
      [900, 275],
      [950, 275],
    ],
    [
      [
        [-30, 275],
        [80, 275],
        [135, 95],
        [189, 50],
        [244, 50],
        [299, 95],
        [353, 275],
        [408, 455],
        [463, 500],
        [517, 500],
        [572, 455],
        [627, 275],
        [681, 95],
        [736, 50],
        [791, 50],
        [845, 95],
        [900, 275],
        [950, 275],
      ],
    ],
    { x: 950, y: 254 },
    [
      { x: 216, y: 155 },
      { x: 216, y: 395 },
      { x: 490, y: 155 },
      { x: 490, y: 395 },
      { x: 763, y: 155 },
      { x: 763, y: 395 },
      { x: 55, y: 55 },
      { x: 55, y: 495 },
    ],
  ),
  width: 1000,
  height: 550,
  bonusAreas: forkedCrownBonusAreas,
  returnPath: [
    [-30, 275],
    [950, 275],
  ],
};

const emberGauntletBonusAreas: BonusArea[] = [
  { kind: 'damage', x: 25, y: 25, radius: 24 },
  { kind: 'range', x: 125, y: 25, radius: 24 },
  { kind: 'mana', x: 225, y: 25, radius: 24 },
  { kind: 'food', x: 1075, y: 25, radius: 24 },
  { kind: 'gold', x: 1075, y: 625, radius: 24 },
];

const emberGauntlet: Battlefield = {
  ...experimentalVolcanic(
    'Ember Gauntlet',
    'A vast fortress gauntlet of ten full-height switchbacks leading to the eastern nest.',
    '#44323a',
    [
      [-30, 575],
      [75, 575],
      [75, 75],
      [175, 75],
      [175, 575],
      [275, 575],
      [275, 75],
      [375, 75],
      [375, 575],
      [475, 575],
      [475, 75],
      [575, 75],
      [575, 575],
      [675, 575],
      [675, 75],
      [775, 75],
      [775, 575],
      [875, 575],
      [875, 75],
      [975, 75],
      [975, 325],
      [1050, 325],
    ],
    [],
    { x: 1050, y: 304 },
    [
      { x: 125, y: 175 },
      { x: 225, y: 475 },
      { x: 325, y: 175 },
      { x: 425, y: 475 },
      { x: 525, y: 175 },
      { x: 625, y: 475 },
      { x: 725, y: 175 },
      { x: 825, y: 475 },
    ],
  ),
  width: 1100,
  height: 650,
  bonusAreas: emberGauntletBonusAreas,
  enemySpeedMultiplier: 0.45,
};

const endlessCore: Point[] = [
  [350, -30],
  [350, 25],
  [650, 25],
  [675, 50],
  [675, 375],
  [650, 405],
  [50, 405],
  [25, 375],
  [25, 200],
  [125, 125],
  [575, 125],
  [575, 300],
  [125, 300],
  [100, 275],
  [100, 200],
  [175, 225],
  [525, 225],
  [350, 215],
];
const endlessBastion: Battlefield = {
  ...experimentalVolcanic(
    'Endless Bastion',
    'Four gates feed a broad spiral with room to build along the routes. Each wave grows larger and tougher until the nest falls.',
    '#382f42',
    endlessCore,
    [
      [[730, 200], [700, 200], [675, 200], ...endlessCore.slice(3)],
      [[350, 460], [350, 430], [350, 405], ...endlessCore.slice(6)],
      [[-30, 200], [0, 200], [25, 200], ...endlessCore.slice(9)],
    ],
    { x: 350, y: 194 },
    [
      { x: 150, y: 75 },
      { x: 250, y: 75 },
      { x: 350, y: 75 },
      { x: 450, y: 75 },
      { x: 550, y: 75 },
      { x: 625, y: 75 },
      { x: 75, y: 100 },
      { x: 75, y: 325 },
      { x: 150, y: 350 },
      { x: 250, y: 350 },
      { x: 350, y: 350 },
      { x: 450, y: 350 },
      { x: 550, y: 350 },
    ],
  ),
  bonusAreas: [
    { kind: 'damage', x: 150, y: 75, radius: 24 },
    { kind: 'range', x: 250, y: 75, radius: 24 },
    { kind: 'mana', x: 35, y: 35, radius: 24 },
    { kind: 'damage', x: 550, y: 75, radius: 24 },
    { kind: 'range', x: 550, y: 350, radius: 24 },
  ],
};

export function bonusAreaAt(
  geometry: Battlefield,
  point: { x: number; y: number },
): { area: BonusArea; index: number } | null {
  const index = geometry.bonusAreas.findIndex((area) => Math.hypot(point.x - area.x, point.y - area.y) <= area.radius);
  return index < 0 ? null : { area: geometry.bonusAreas[index], index };
}

const challengeLevel = (
  name: string,
  description: string,
  background: string,
  dragon: DragonType,
  spell: SpellKind,
): Battlefield => ({
  ...volcanic,
  name,
  description,
  background,
  challenge: { dragon, spell },
});

export function challengeAllowsDragon(geometry: Battlefield, dragon: DragonType): boolean {
  const challenge = geometry.challenge;
  return !challenge || (challenge.kind !== 'exclude' ? dragon === challenge.dragon : dragon !== challenge.dragon);
}

export function challengeAllowsSpell(geometry: Battlefield, spell: SpellKind): boolean {
  const challenge = geometry.challenge;
  return !challenge || (challenge.kind !== 'exclude' ? spell === challenge.spell : spell !== challenge.spell);
}

export function challengeLabel(geometry: Battlefield): string | null {
  const challenge = geometry.challenge;
  if (!challenge) return null;
  const dragonNames: Record<DragonType, string> = { fire: 'Ember', ice: 'Frost', poison: 'Thorn' };
  const spellNames: Record<SpellKind, string> = {
    fire: 'Fire Rain',
    ice: 'Ice Freeze',
    poison: 'Poison Gas',
  };
  return challenge.kind !== 'exclude'
    ? `${dragonNames[challenge.dragon]} dragon · ${spellNames[challenge.spell]} spell`
    : `No ${dragonNames[challenge.dragon]} dragon · no ${spellNames[challenge.spell]} spell`;
}

const excludedChallenge = (...args: Parameters<typeof challengeLevel>): Battlefield => {
  const map = challengeLevel(...args);
  return { ...map, challenge: { ...map.challenge!, kind: 'exclude' } };
};

export const battlefields: Record<SinglePlayerLevel, Battlefield> = {
  tutorial: gorge,
  fireTrial: challengeLevel(
    'Ember Fork',
    'Two paths converge at one nest. Use the Ember dragon and Fire Rain spell.',
    '#49332f',
    'fire',
    'fire',
  ),
  iceTrial: challengeLevel(
    'Frost Fork',
    'Two paths converge at one nest. Use the Frost dragon and Ice Freeze spell.',
    '#34454a',
    'ice',
    'ice',
  ),
  poisonTrial: challengeLevel(
    'Venom Fork',
    'Two paths converge at one nest. Use the Thorn dragon and Poison Gas spell.',
    '#354333',
    'poison',
    'poison',
  ),
  noPoisonTrial: excludedChallenge(
    'Blightless Fork',
    'Two paths converge at one nest. Defend without the Thorn dragon or Poison Gas spell.',
    '#354333',
    'poison',
    'poison',
  ),
  noIceTrial: excludedChallenge(
    'Frostless Fork',
    'Two paths converge at one nest. Defend without the Frost dragon or Ice Freeze spell.',
    '#34454a',
    'ice',
    'ice',
  ),
  noFireTrial: excludedChallenge(
    'Emberless Fork',
    'Two paths converge at one nest. Defend without the Ember dragon or Fire Rain spell.',
    '#49332f',
    'fire',
    'fire',
  ),
  level1: gorge,
  meadow,
  volcanic,
  twinCinder,
  spiralVault,
  threeGates,
  ashSwitchbacks,
  shatteredCauseway,
  calderaOrbit,
  glassLabyrinth,
  forkedCrown,
  emberGauntlet,
  endless: endlessBastion,
};

const experimentalGridBonusAreas: BonusArea[] = [
  { kind: 'damage', x: 25, y: 25, radius: 24 },
  { kind: 'range', x: 75, y: 25, radius: 24 },
  { kind: 'mana', x: 125, y: 25, radius: 24 },
  { kind: 'food', x: 675, y: 25, radius: 24 },
  { kind: 'gold', x: 675, y: 325, radius: 24 },
];

const multiplayerMap = (
  theme: Battlefield['theme'],
  name: string,
  description: string,
  background: string,
  path: Point[],
  forks: Point[][],
  nest: { x: number; y: number },
  perches: { x: number; y: number }[],
): Battlefield => ({
  width: 700,
  height: 430,
  name,
  description,
  theme,
  background,
  mobileRouteScale: true,
  path,
  forks,
  perches,
  bonusAreas: experimentalGridBonusAreas,
  nest,
});

export const multiplayerBattlefields: Record<MultiplayerLevel, Battlefield> = {
  coopTwinBastion: multiplayerMap(
    'gorge',
    'Twin Bastion',
    'Two mountain trails wind across the gorge before meeting at the eastern nest. Split flanks with a partner.',
    '#2c4646',
    [
      [-30, 85],
      [90, 85],
      [175, 165],
      [320, 165],
      [410, 85],
      [535, 85],
      [595, 215],
      [660, 215],
    ],
    [
      [
        [-30, 345],
        [90, 345],
        [175, 265],
        [320, 265],
        [410, 345],
        [535, 345],
        [595, 215],
        [660, 215],
      ],
    ],
    { x: 660, y: 194 },
    [
      { x: 135, y: 35 },
      { x: 250, y: 115 },
      { x: 470, y: 35 },
      { x: 250, y: 215 },
      { x: 135, y: 395 },
      { x: 250, y: 315 },
      { x: 470, y: 395 },
      { x: 540, y: 215 },
    ],
  ),
  coopCrossroads: multiplayerMap(
    'volcanic',
    'Crossroads Citadel',
    'North, west, and south gates weave through obsidian ruins toward the stronghold. Coordinate crossfire and spells.',
    '#3e3142',
    [
      [-30, 215],
      [120, 215],
      [220, 140],
      [360, 140],
      [470, 215],
      [640, 215],
    ],
    [
      [
        [260, -30],
        [260, 75],
        [170, 140],
        [170, 290],
        [360, 290],
        [470, 215],
        [640, 215],
      ],
      [
        [260, 460],
        [260, 355],
        [420, 355],
        [520, 260],
        [520, 150],
        [640, 215],
      ],
    ],
    { x: 640, y: 194 },
    [
      { x: 75, y: 95 },
      { x: 365, y: 55 },
      { x: 575, y: 75 },
      { x: 285, y: 215 },
      { x: 75, y: 335 },
      { x: 365, y: 395 },
      { x: 585, y: 355 },
      { x: 430, y: 215 },
    ],
  ),
  vsMirrorGorge: multiplayerMap(
    'meadow',
    'Mirror Gorge',
    'A brisk river-meadow loop built for head-to-head duels. Hold your line while sending raiders to your rival.',
    '#527451',
    [
      [-30, 110],
      [135, 110],
      [200, 215],
      [120, 325],
      [320, 325],
      [415, 130],
      [555, 130],
      [555, 295],
      [660, 215],
    ],
    [],
    { x: 660, y: 194 },
    [
      { x: 70, y: 215 },
      { x: 285, y: 135 },
      { x: 245, y: 390 },
      { x: 485, y: 235 },
      { x: 485, y: 365 },
      { x: 625, y: 80 },
    ],
  ),
  vsObsidianGauntlet: multiplayerMap(
    'volcanic',
    'Obsidian Duel',
    'Split volcanic lanes converge on your nest. Watch both approaches when your opponent sends waves.',
    '#44323a',
    [
      [-30, 125],
      [120, 125],
      [230, 70],
      [410, 70],
      [520, 175],
      [660, 215],
    ],
    [
      [
        [-30, 305],
        [120, 305],
        [230, 360],
        [410, 360],
        [520, 255],
        [660, 215],
      ],
    ],
    { x: 660, y: 194 },
    [
      { x: 65, y: 215 },
      { x: 205, y: 215 },
      { x: 350, y: 215 },
      { x: 465, y: 215 },
      { x: 320, y: 145 },
      { x: 320, y: 285 },
    ],
  ),
};

const standardGridBonusAreas: BonusArea[] = [
  { kind: 'damage', x: 225, y: 25, radius: 24 },
  { kind: 'range', x: 475, y: 25, radius: 24 },
  { kind: 'mana', x: 25, y: 75, radius: 24 },
  { kind: 'food', x: 675, y: 75, radius: 24 },
  { kind: 'gold', x: 25, y: 25, radius: 24 },
];
const allMaps: Record<Level, Battlefield> = { ...battlefields, ...multiplayerBattlefields };
const gridBattlefields = Object.fromEntries(
  Object.entries(allMaps).map(([level, map]) => [
    level,
    {
      ...map,
      bonusAreas:
        level === 'endless'
          ? [
              { kind: 'damage', x: 25, y: 25, radius: 24 },
              { kind: 'range', x: 75, y: 25, radius: 24 },
              { kind: 'mana', x: 125, y: 25, radius: 24 },
              { kind: 'damage', x: 175, y: 25, radius: 24 },
              { kind: 'range', x: 225, y: 25, radius: 24 },
            ]
          : level === 'calderaOrbit'
            ? calderaOrbitBonusAreas
            : level === 'forkedCrown'
              ? forkedCrownBonusAreas
              : level === 'emberGauntlet'
                ? emberGauntletBonusAreas
                : level === 'shatteredCauseway'
                  ? shatteredCausewayBonusAreas
                  : map.mobileRouteScale
                    ? experimentalGridBonusAreas
                    : standardGridBonusAreas,
    },
  ]),
) as Record<Level, Battlefield>;

export function getMap(level: Level, profile?: DefenseProfile, layout?: MobileMapLayout): Battlefield {
  const base = (profile === 'defense-2' ? gridBattlefields : allMaps)[level];
  return layout && profile === 'defense-2' ? mobileBattlefield(base, layout) : base;
}

export function routesFor(geometry: Battlefield): [number, number][][] {
  return [geometry.path, ...geometry.forks];
}

export function allPathsFor(geometry: Battlefield): [number, number][][] {
  return geometry.returnPath
    ? [geometry.path, ...geometry.forks, geometry.returnPath]
    : [geometry.path, ...geometry.forks];
}
