import { adoptSourceEvolution } from './adopt-source-evolution';
import { expandFiveTowerSlots } from './expand-five-towers';
import { migrateV1ToV2 } from './v1-to-v2';
import { normalizeDefenseEntities } from './normalize-defense-entities';
import { validateSave } from '../save-schema';
import type { SaveDataV2 } from '../save-schema';
import type { RecordValue } from '../validation/primitives';

/** Ordered save migrations: v1 to v2, five-tower slots, then defense entity defaults. */
export function readMigratedSave(value: RecordValue): {
  data: SaveDataV2;
  migrated: boolean;
} {
  if (value.version === 1) {
    const data = migrateV1ToV2(value);
    normalizeDefenseEntities(data.state);
    return { data, migrated: true };
  }
  const expanded = expandFiveTowerSlots(value);
  const adopted = adoptSourceEvolution(expanded.value);
  const speedMigrated = migrateRemovedSpeed(expanded.value);
  validateSave(expanded.value);
  const data = expanded.value as SaveDataV2;
  const normalized = normalizeDefenseEntities(data.state);
  return {
    data,
    migrated: adopted || expanded.expanded || speedMigrated || normalized,
  };
}

function migrateRemovedSpeed(value: RecordValue): boolean {
  if (value.version !== 2 || !value.state || typeof value.state !== 'object' || Array.isArray(value.state))
    return false;
  const state = value.state as RecordValue;
  if (state.speed === 1.5) {
    state.speed = 2;
    return true;
  }
  if (state.speed === 3 && state.activeLevel === 'endless') {
    state.speed = 4;
    return true;
  }
  return false;
}
