import type { TrophyId } from '../content/trophies';
import type { GameState, Level } from './types';

export interface TrophyStats {
  frozen: number;
  fireSpellKills: number;
  bestEndlessWave: number;
}

export interface TrophyProgress {
  unlocked: TrophyId[];
  stats: TrophyStats;
}

export function createEmptyTrophies(): TrophyProgress {
  return {
    unlocked: [],
    stats: { frozen: 0, fireSpellKills: 0, bestEndlessWave: 0 },
  };
}

/** Player progress is outside the engine's one-battle snapshot. */
export interface JourneyProgress {
  activeBattle: boolean;
  completedLevels: Level[];
  trophies?: TrophyProgress;
}

export const challengeLevels: readonly Level[] = [
  'fireTrial',
  'iceTrial',
  'poisonTrial',
  'noPoisonTrial',
  'noIceTrial',
  'noFireTrial',
];

export function levelPrerequisite(level: Level): Level | null {
  const index = challengeLevels.indexOf(level);
  return index > 0 ? challengeLevels[index - 1] : null;
}

export function isLevelUnlocked(level: Level, journey: JourneyProgress): boolean {
  const prerequisite = levelPrerequisite(level);
  return prerequisite === null || journey.completedLevels.includes(prerequisite);
}

export function createJourney(): JourneyProgress {
  return { activeBattle: false, completedLevels: [] };
}

/** Older saves can recover their current result, not unrecorded level history. */
export function importJourney(state: GameState): JourneyProgress {
  return {
    activeBattle: state.phase === 'ready' || state.phase === 'battle',
    completedLevels: state.phase === 'won' ? [state.activeLevel] : [],
  };
}

export function recordJourneyResult(journey: JourneyProgress, state: GameState): JourneyProgress {
  if (state.phase !== 'won' && state.phase !== 'lost') return journey;
  return {
    activeBattle: false,
    completedLevels:
      state.phase === 'won'
        ? [...new Set([...journey.completedLevels, state.activeLevel])]
        : [...journey.completedLevels],
    ...(journey.trophies ? { trophies: journey.trophies } : {}),
  };
}
