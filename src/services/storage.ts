import { battlefields } from '../content/maps';
import { createDefenseState } from '../game/defense-state';
import type { DefenseProfile, GameState, Level, MobileMapLayout } from '../game/types';
import { importJourney } from '../game/journey';
import type { JourneyProgress, TrophyProgress } from '../game/journey';
import { readMigratedSave } from './migrations/pipeline';
import { kinds, validateSave } from './save-schema';
import type { SaveDataV2 } from './save-schema';
import { monsters } from '../content/monsters';
import { isTrophyId } from '../content/trophies';
import { isFormUpgradeId } from '../content/upgrades';
import { boolean, integer, number, object, own, storageMessage } from './validation/primitives';

export type { SaveDataV2 } from './save-schema';

export type SlotResult =
  | { status: 'empty' }
  | { status: 'valid'; data: SaveDataV2; migrated: boolean }
  | { status: 'error'; message: string; recoverable?: boolean };
export type RecoverResult = { ok: true; data: SaveDataV2 } | { ok: false; message: string };
export type WriteFailureCode = 'conflict' | 'quota' | 'blocked' | 'failure';
export type WriteResult = { ok: true } | { ok: false; code: WriteFailureCode; message: string };
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface Settings {
  music: number;
  sound: number;
  quiet: boolean;
}

const prefix = 'infernalDefense.';
const defaults: Settings = { music: 24, sound: 55, quiet: false };

function settings(value: unknown): Settings {
  object(value, 'Settings');
  const result = { ...defaults };
  for (const key of ['music', 'sound'] as const) {
    if (own(value, key)) {
      number(value[key], key, 0, 100);
      result[key] = value[key];
    }
  }
  if (own(value, 'quiet')) {
    boolean(value.quiet, 'Quiet');
    result.quiet = value.quiet;
  }
  return result;
}

function writeFailure(operation: string, error: unknown): WriteResult {
  let code: WriteFailureCode = 'failure';
  if (error instanceof Error && error.name === 'QuotaExceededError') code = 'quota';
  if (error instanceof Error && error.name === 'SecurityError') code = 'blocked';
  return { ok: false, code, message: `${operation}: ${storageMessage(error)}` };
}

function slot(index: number): string {
  integer(index, 'Save slot', 0, 2);
  return `${prefix}save.${index}`;
}

function isMapMismatchError(message: string): boolean {
  return (
    message.includes('Tower cannot touch the road or map edge.') ||
    message.includes('Invalid grid cell.') ||
    message.includes('Two towers occupy one grid cell.') ||
    message.includes('Map has no return path.') ||
    message.includes('Path progress') ||
    message.includes('Route id')
  );
}

function buildRecoveredSave(value: unknown, mapLayout?: MobileMapLayout): SaveDataV2 | null {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;
    if (raw.version !== 2 || !raw.state || typeof raw.state !== 'object' || Array.isArray(raw.state)) return null;
    const state = raw.state as Record<string, unknown>;
    if (typeof state.activeLevel !== 'string' || !Object.hasOwn(battlefields, state.activeLevel)) return null;
    const activeLevel = state.activeLevel as Level;
    const rawDefense =
      state.defense && typeof state.defense === 'object' && !Array.isArray(state.defense)
        ? (state.defense as Record<string, unknown>)
        : undefined;
    const ruleset: DefenseProfile = rawDefense?.ruleset === 'defense-1' ? 'defense-1' : 'defense-2';
    const layout = mapLayout ?? (rawDefense?.mobileLayout as MobileMapLayout | undefined);
    const bankedGold =
      typeof state.bankedGold === 'number' && Number.isFinite(state.bankedGold) && state.bankedGold >= 0
        ? state.bankedGold
        : 0;
    const knownMonsters = Array.isArray(state.knownMonsters)
      ? [
          ...new Set(
            state.knownMonsters.filter(
              (kind): kind is string => typeof kind === 'string' && Object.hasOwn(monsters, kind),
            ),
          ),
        ]
      : [];
    const rawRanks = rawDefense?.ranks as Record<string, unknown> | undefined;
    const cleanRankRow = (row: unknown): number[] =>
      Array.isArray(row) &&
      (row.length === 5 || row.length === 6) &&
      row.every((n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1000)
        ? [...row]
        : [0, 0, 0, 0, 0];
    const ranks = {
      fire: cleanRankRow(rawRanks?.fire),
      ice: cleanRankRow(rawRanks?.ice),
      poison: cleanRankRow(rawRanks?.poison),
    };
    const formUpgrades = Array.isArray(rawDefense?.formUpgrades)
      ? [...new Set(rawDefense.formUpgrades.filter(isFormUpgradeId))]
      : [];
    const previous = {
      bankedGold,
      knownMonsters,
      defense: {
        ruleset,
        ranks,
        ...(formUpgrades.length ? { formUpgrades } : {}),
        mobileLayout: layout,
      },
    } as GameState;
    const recoveredState = createDefenseState(activeLevel, previous, false, ruleset, layout);
    const rawJourney =
      raw.journey && typeof raw.journey === 'object' && !Array.isArray(raw.journey)
        ? (raw.journey as Record<string, unknown>)
        : undefined;
    const completedLevels = Array.isArray(rawJourney?.completedLevels)
      ? [
          ...new Set(
            rawJourney.completedLevels.filter(
              (level): level is Level => typeof level === 'string' && Object.hasOwn(battlefields, level),
            ),
          ),
        ]
      : importJourney(recoveredState).completedLevels;
    const rawTrophies =
      rawJourney?.trophies && typeof rawJourney.trophies === 'object' && !Array.isArray(rawJourney.trophies)
        ? (rawJourney.trophies as Record<string, unknown>)
        : undefined;
    const cleanCount = (candidate: unknown): number =>
      typeof candidate === 'number' && Number.isSafeInteger(candidate) && candidate >= 0 ? candidate : 0;
    const rawStats =
      rawTrophies?.stats && typeof rawTrophies.stats === 'object' && !Array.isArray(rawTrophies.stats)
        ? (rawTrophies.stats as Record<string, unknown>)
        : undefined;
    const trophies: TrophyProgress | undefined = rawTrophies
      ? {
          unlocked: Array.isArray(rawTrophies.unlocked) ? [...new Set(rawTrophies.unlocked.filter(isTrophyId))] : [],
          stats: {
            frozen: cleanCount(rawStats?.frozen),
            fireSpellKills: cleanCount(rawStats?.fireSpellKills),
            bestEndlessWave: cleanCount(rawStats?.bestEndlessWave),
          },
        }
      : undefined;
    const data: SaveDataV2 = {
      version: 2,
      savedAt: Date.now(),
      state: recoveredState,
      journey: { activeBattle: false, completedLevels, ...(trophies ? { trophies } : {}) },
    };
    validateSave(data);
    return data;
  } catch {
    return null;
  }
}

export class SaveRepository {
  private readonly revisions = new Map<number, string | null>();
  constructor(private readonly storage: KeyValueStorage) {}

  /** adopt=true is reserved for explicitly loading/replacing a journey. */
  readSlot(index: number, adopt = false): SlotResult {
    let parsed: unknown;
    try {
      const raw = this.storage.getItem(slot(index));
      if (raw === null) {
        if (adopt || !this.revisions.has(index)) this.revisions.set(index, null);
        return { status: 'empty' };
      }
      parsed = JSON.parse(raw);
      object(parsed, 'Save');
      const read = readMigratedSave(parsed);
      if (adopt || !this.revisions.has(index)) this.revisions.set(index, raw);
      return { status: 'valid', data: read.data, migrated: read.migrated };
    } catch (error) {
      const message = storageMessage(error);
      const recoverable = isMapMismatchError(message) && buildRecoveredSave(parsed) !== null;
      return {
        status: 'error',
        message: `Could not read this save: ${message}`,
        ...(recoverable ? { recoverable: true } : {}),
      };
    }
  }

  recoverSlot(index: number, mapLayout?: MobileMapLayout): RecoverResult {
    try {
      const key = slot(index);
      const raw = this.storage.getItem(key);
      if (raw === null) return { ok: false, message: 'No save found in this slot.' };
      const parsed: unknown = JSON.parse(raw);
      try {
        validateSave(parsed);
        return { ok: true, data: parsed };
      } catch (error) {
        if (!isMapMismatchError(storageMessage(error))) {
          return { ok: false, message: 'This save cannot be automatically recovered.' };
        }
      }
      const recovered = buildRecoveredSave(parsed, mapLayout);
      if (!recovered) return { ok: false, message: 'Could not recover progress from this save.' };
      const encoded = JSON.stringify(recovered);
      validateSave(JSON.parse(encoded));
      this.storage.setItem(key, encoded);
      this.revisions.set(index, encoded);
      return { ok: true, data: recovered };
    } catch (error) {
      return { ok: false, message: `Could not recover save: ${storageMessage(error)}` };
    }
  }

  saveSlot(index: number, state: GameState, journey?: JourneyProgress): WriteResult {
    try {
      const key = slot(index);
      // Preserve campaign metadata if a compatibility caller updates only battle state.
      const previous = this.revisions.get(index);
      const progress = journey ?? (previous ? (JSON.parse(previous) as SaveDataV2).journey : undefined);
      const data: SaveDataV2 = { version: 2, savedAt: Date.now(), state, ...(progress ? { journey: progress } : {}) };
      validateSave(data);
      const raw = JSON.stringify(data);
      validateSave(JSON.parse(raw));
      const expected = this.revisions.has(index) ? this.revisions.get(index) : null;
      if (this.storage.getItem(key) !== expected) {
        return {
          ok: false,
          code: 'conflict',
          message:
            'Could not save journey: This slot changed in another tab. Reload this app and use Load Save to continue the newer journey before saving.',
        };
      }
      this.storage.setItem(key, raw);
      this.revisions.set(index, raw);
      return { ok: true };
    } catch (error) {
      return writeFailure('Could not save journey', error);
    }
  }

  readSettings(): Settings {
    try {
      const raw = this.storage.getItem(`${prefix}settings`);
      return raw === null ? { ...defaults } : settings(JSON.parse(raw));
    } catch {
      return { ...defaults };
    }
  }

  writeSettings(value: Settings): WriteResult {
    try {
      object(value, 'Settings');
      number(value.music, 'Music volume', 0, 100);
      number(value.sound, 'Sound volume', 0, 100);
      boolean(value.quiet, 'Quiet');
      return this.write(`${prefix}settings`, settings(value), 'Could not save settings');
    } catch (error) {
      return writeFailure('Could not save settings', error);
    }
  }

  readBestiary(): string[] {
    try {
      const raw = this.storage.getItem(`${prefix}bestiary`);
      if (raw === null) return [];
      const value: unknown = JSON.parse(raw);
      if (!Array.isArray(value)) return [];
      const available = [
        ...new Set(value.filter((kind): kind is string => typeof kind === 'string' && Object.hasOwn(monsters, kind))),
      ];
      if (available.length !== value.length) {
        try {
          this.storage.setItem(`${prefix}bestiary`, JSON.stringify(available));
        } catch {
          // The clean in-memory bestiary is safe to show if storage is unavailable.
        }
      }
      return available;
    } catch {
      return [];
    }
  }

  writeBestiary(value: string[]): WriteResult {
    try {
      kinds(value, false);
      return this.write(`${prefix}bestiary`, [...new Set(value)], 'Could not save bestiary');
    } catch (error) {
      return writeFailure('Could not save bestiary', error);
    }
  }

  private write(key: string, value: unknown, operation: string): WriteResult {
    try {
      this.storage.setItem(key, JSON.stringify(value));
      return { ok: true };
    } catch (error) {
      return writeFailure(operation, error);
    }
  }
}
