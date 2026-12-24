import { dragonForms } from '../content/dragon-forms';
import { defenseRules } from '../content/defense-rules';
import { isDefenseMonster } from '../content/enemies';
import { getMap } from '../content/maps';
import { isFormUpgradeId } from '../content/upgrades';
import type { DefenseState, GameState } from '../game/types';

const check = (ok: unknown, message: string): void => {
  if (!ok) throw new Error(`Defense save: ${message}`);
};
function record(value: unknown): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected an object.');
}
const finite = (n: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): boolean =>
  typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const integer = (n: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): boolean =>
  finite(n, min, max) && Number.isSafeInteger(n);
function point(value: unknown, width: number, height: number): void {
  record(value);
  check(finite(value.x, 0, width) && finite(value.y, 0, height), 'Invalid spell coordinates.');
}

export function validateDefense(value: unknown, mapSize?: { width: number; height: number }): asserts value is DefenseState {
  record(value);
  check(['defense-1', 'defense-2'].includes(value.ruleset as string), 'Unknown combat ruleset.');
  let width = mapSize?.width ?? 700,
    height = mapSize?.height ?? 430;
  if (value.mobileLayout !== undefined) {
    const layout = value.mobileLayout;
    record(layout);
    check(value.ruleset === 'defense-2' && layout.version === 1, 'Invalid mobile map version.');
    check(finite(layout.width, 600, 4000) && finite(layout.height, 400, 3000), 'Invalid mobile map dimensions.');
    width = layout.width as number;
    height = layout.height as number;
    check(width / height >= 1.2 && width / height <= 3.1, 'Invalid mobile map proportions.');
    record(layout.insets);
    for (const side of ['left', 'right', 'top', 'bottom'])
      check(
        integer(layout.insets[side], 0, Math.min(width, height) / 3) && (layout.insets[side] as number) % 50 === 0,
        'Invalid mobile map safe area.',
      );
    check(
      (layout.insets.left as number) + (layout.insets.right as number) < width - 200 &&
        (layout.insets.top as number) + (layout.insets.bottom as number) < height - 100,
      'Mobile map has no playable area.',
    );
    if (mapSize) {
      width = Math.max(width, mapSize.width);
      height = Math.max(height, mapSize.height);
    }
  }
  check(value.mode === 'journey' || value.mode === 'sandbox', 'Invalid mode.');
  record(value.ranks);
  for (const type of ['fire', 'ice', 'poison']) {
    const ranks = value.ranks[type];
    check(
      Array.isArray(ranks) && (ranks.length === 5 || ranks.length === 6) && ranks.every((n) => integer(n, 0, 1000)),
      'Invalid upgrade ranks.',
    );
  }
  if (value.formUpgrades !== undefined) {
    check(
      Array.isArray(value.formUpgrades) &&
        value.formUpgrades.every(isFormUpgradeId) &&
        new Set(value.formUpgrades).size === value.formUpgrades.length,
      'Invalid form mastery upgrades.',
    );
  }
  check(finite(value.maxMana, 200) && finite(value.mana, 0, value.maxMana as number), 'Invalid mana.');
  check(integer(value.rng, 1, 0xffffffff), 'Invalid RNG state.');
  check(
    value.countdown === null || finite(value.countdown, 0, defenseRules.waveCountdownMs),
    'Invalid wave countdown.',
  );
  if (value.nextWaveDelay !== undefined && value.nextWaveDelay !== null)
    check(finite(value.nextWaveDelay, 0, defenseRules.postSpawnWaveDelayMs), 'Invalid next wave delay.');
  if (value.activeWaves !== undefined)
    check(
      Array.isArray(value.activeWaves) &&
        value.activeWaves.every((w) => integer(w, 1)) &&
        new Set(value.activeWaves).size === value.activeWaves.length,
      'Invalid active waves.',
    );
  record(value.spellCooldowns);
  for (const key of ['fire', 'ice', 'poison'])
    check(finite(value.spellCooldowns[key], 0, 5000), 'Invalid spell cooldown.');
  check(
    value.targeting === null || value.targeting === 'fire' || value.targeting === 'poison',
    'Invalid spell targeting.',
  );
  if (value.preview !== null) point(value.preview, width, height);
  check(Array.isArray(value.impacts) && Array.isArray(value.visuals), 'Invalid spell effects.');
  for (const impact of value.impacts as unknown[]) {
    record(impact);
    point(impact, width, height);
    check(integer(impact.id, 1) && finite(impact.remaining, 0, 500) && finite(impact.damage), 'Invalid impact.');
  }
  for (const visual of value.visuals as unknown[]) {
    record(visual);
    point(visual, width, height);
    if (visual.points !== undefined) {
      check(
        Array.isArray(visual.points) && visual.points.length >= 2 && visual.points.length <= 100,
        'Invalid visual path.',
      );
      for (const pathPoint of visual.points as unknown[]) {
        record(pathPoint);
        point(pathPoint, width, height);
      }
    }
    if (visual.color !== undefined)
      check(typeof visual.color === 'string' && /^#[0-9a-f]{6}$/i.test(visual.color), 'Invalid visual color.');
    check(
      integer(visual.id, 1) &&
        ['fire', 'ice', 'poison', 'lightning'].includes(visual.kind as string) &&
        finite(visual.remaining, 0, 3000) &&
        finite(visual.radius, 0, 10000) &&
        (visual.shape === undefined ||
          ['cone', 'chain', 'wave', 'explosion', 'tar', 'radius', 'disable'].includes(
            visual.shape as string,
          )) &&
        (visual.shape !== 'chain' || Array.isArray(visual.points)) &&
        (visual.length === undefined || finite(visual.length, 0, 10000)) &&
        (visual.directionX === undefined || finite(visual.directionX, -1, 1)) &&
        (visual.directionY === undefined || finite(visual.directionY, -1, 1)) &&
        (visual.targetId === undefined || integer(visual.targetId, 1)),
      'Invalid spell visual.',
    );
  }
  record(value.testWave);
  check(
    Object.entries(value.testWave).every(([kind, n]) => isDefenseMonster(kind) && integer(n, 0, 999)),
    'Invalid test wave.',
  );
}

export function validateDefenseEntities(state: GameState): void {
  const d = state.defense;
  if (!d) return;
  check(state.eggs.length >= 3 && state.eggs.length <= 8, 'Invalid upgraded egg count.');
  for (const tower of state.towers)
    if (tower) {
      check(tower.level <= (d.ruleset === 'defense-2' ? 3 : 6), 'Dragon exceeds this battle tier cap.');
      if (tower.charges !== undefined)
        check(
          integer(
            tower.charges,
            0,
            (tower.evolution ? (dragonForms[tower.evolution.form].count ?? 1) : 3),
          ),
          'Invalid ice charges.',
        );
      if (tower.evolution)
        check(
          (tower.charges === undefined) === (tower.chargeTimer === undefined),
          'Charges and recharge timer must be saved together.',
        );
      if (tower.chargeTimer !== undefined) check(finite(tower.chargeTimer, 0, 1000), 'Invalid charge timer.');
      if (tower.beamIds !== undefined)
        check(
          Array.isArray(tower.beamIds) &&
            new Set(tower.beamIds).size === tower.beamIds.length &&
            tower.beamIds.every((id) => state.enemies.some((e) => e.id === id)),
          'Invalid beam target.',
        );
    }
  for (const enemy of state.enemies) {
    for (const key of [
      'frozen',
      'poisonDamage',
      'poisonDamageMultiplier',
      'untargetable',
      'nullified',
      'abilityDisabled',
      'invulnerable',
      'deathDelay',
      'lastHitAgo',
      'summonPause',
      'x',
      'y',
    ] as const)
      if (enemy[key] !== undefined) check(finite(enemy[key]), `Invalid ${key}.`);
    if (enemy.slowMultiplier !== undefined) check(finite(enemy.slowMultiplier, 0, 1), 'Invalid slow multiplier.');
    // A 5000ms travel at the 1000/60 step undershoots zero by a rounding error.
    if (enemy.summonClock !== undefined)
      check(finite(enemy.summonClock, -defenseRules.balanceEpsilon), 'Invalid summonClock.');
    for (const key of ['ghostTriggered', 'empowered', 'onReturnPath', 'seekingEggs'] as const)
      if (enemy[key] !== undefined) check(typeof enemy[key] === 'boolean', `Invalid ${key}.`);
    if (enemy.poisonSource !== undefined)
      check(['fire', 'ice', 'poison', 'spell'].includes(enemy.poisonSource), 'Invalid poison source.');
    if (enemy.poisonColors !== undefined)
      check(
        Array.isArray(enemy.poisonColors) &&
          enemy.poisonColors.length >= 1 &&
          enemy.poisonColors.length <= 3 &&
          enemy.poisonColors.every((color) => ['red', 'blue', 'yellow'].includes(color)),
        'Invalid poison colors.',
      );
    if (enemy.wave !== undefined) check(integer(enemy.wave, 1), 'Invalid enemy wave.');
  }
  for (const spawn of state.spawnSchedule)
    if (spawn.wave !== undefined) check(integer(spawn.wave, 1), 'Invalid spawn wave.');
  for (const shot of state.projectiles) {
    if (shot.effect !== undefined) {
      record(shot.effect);
      check(['none', 'freeze', 'poison', 'chain'].includes(shot.effect.kind), 'Invalid projectile effect.');
      if (shot.effect.kind === 'freeze') check(finite(shot.effect.chance, 0, 1), 'Invalid freeze payload.');
      if (shot.effect.kind === 'chain')
        check(finite(shot.effect.radius, 0, 10000) && finite(shot.effect.decay, 0, 1), 'Invalid chain payload.');
      if (shot.effect.kind === 'poison') {
        check(finite(shot.effect.duration, 0, 5000) && finite(shot.effect.slow), 'Invalid poison payload.');
        if (shot.effect.tickDamage !== undefined)
          check(finite(shot.effect.tickDamage), 'Invalid poison damage payload.');
        if (shot.effect.slowMultiplier !== undefined)
          check(finite(shot.effect.slowMultiplier, 0, 1), 'Invalid poison slow multiplier.');
      }
    }
    if (shot.retarget !== undefined) {
      record(shot.retarget);
      const map = getMap(state.activeLevel, d.ruleset, d.mobileLayout);
      point(shot.retarget.origin, map.width, map.height);
      check(finite(shot.retarget.range, 0, 10000), 'Invalid retarget range.');
    }
    if (shot.color !== undefined) check(/^#[0-9a-f]{6}$/i.test(shot.color), 'Invalid projectile color.');
    if (shot.colors !== undefined)
      check(
        Array.isArray(shot.colors) &&
          shot.colors.length >= 1 &&
          shot.colors.length <= 3 &&
          shot.colors.every((color) => ['red', 'blue', 'yellow'].includes(color)),
        'Invalid projectile colors.',
      );
    if (shot.damageMultiplier !== undefined)
      check(finite(shot.damageMultiplier, 1, 10), 'Invalid projectile damage multiplier.');
    if (shot.freezeChance !== undefined) check(finite(shot.freezeChance, 0, 1), 'Invalid freeze chance.');
    for (const key of ['poisonDuration', 'slowDuration'] as const)
      if (shot[key] !== undefined) check(finite(shot[key]), 'Invalid projectile payload.');
    if (shot.towerIndex !== undefined)
      check(integer(shot.towerIndex, 0, state.towers.length - 1), 'Invalid projectile origin.');
  }
  for (const egg of state.eggs) {
    if (egg.returnTimer !== undefined)
      check(egg.status === 'dropped' && finite(egg.returnTimer, 0, defenseRules.eggReturnMs), 'Invalid egg return.');
    if (egg.direct !== undefined) check(typeof egg.direct === 'boolean', 'Invalid direct egg route.');
    if (egg.onReturnPath !== undefined) check(typeof egg.onReturnPath === 'boolean', 'Invalid egg return path.');
  }
  const ids = new Set([...state.eggs, ...state.enemies, ...state.projectiles].map((e) => e.id));
  for (const effect of [...d.impacts, ...d.visuals]) {
    check(!ids.has(effect.id) && effect.id < state.nextEntityId, 'Invalid spell entity ID.');
    ids.add(effect.id);
  }
}
