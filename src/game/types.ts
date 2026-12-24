import type {
  DefenseProfile,
  DragonColor,
  DragonForm,
  DragonType,
  Level,
  MonsterKind,
  MobileMapLayout,
  SpellKind,
} from '../domain/model';
import type { FormUpgradeId } from '../content/upgrades';

export type { DefenseProfile, DragonColor, DragonForm, DragonType, Level, MonsterKind, SpellKind, MobileMapLayout };
export interface Point {
  x: number;
  y: number;
}
export interface DefenseState {
  ruleset: DefenseProfile;
  mobileLayout?: MobileMapLayout;
  mode: 'journey' | 'sandbox';
  ranks: Record<DragonType, number[]>;
  formUpgrades?: FormUpgradeId[];
  mana: number;
  maxMana: number;
  rng: number;
  countdown: number | null;
  nextWaveDelay?: number | null;
  activeWaves?: number[];
  spellCooldowns: Record<SpellKind, number>;
  targeting: 'poison' | 'fire' | null;
  preview: Point | null;
  impacts: { id: number; x: number; y: number; remaining: number; damage: number }[];
  visuals: {
    id: number;
    kind: SpellKind | 'lightning';
    x: number;
    y: number;
    radius: number;
    remaining: number;
    color?: string;
    shape?: 'cone' | 'chain' | 'wave' | 'explosion' | 'tar' | 'radius' | 'disable';
    points?: Point[];
    length?: number;
    targetId?: number;
    directionX?: number;
    directionY?: number;
  }[];
  testWave: Partial<Record<MonsterKind, number>>;
}
export type GamePhase = 'ready' | 'battle' | 'won' | 'lost';
export type GameSpeed = 1 | 2 | 4 | 5 | 10;

interface TowerCore {
  evolution?: undefined;
  level: number;
  /** Coordinates are absent only on pre-free-placement saves. */
  position?: Point;
  /** Remaining simulation milliseconds before the next shot. */
  cooldown: number;
}

/** Fire dragons track the enemies their beams currently burn. */
export interface FireTower extends TowerCore {
  type: 'fire';
  beamIds?: number[];
  charges?: undefined;
  chargeTimer?: undefined;
}

/** Ice dragons store charges and fire them sequentially one after another. */
export interface IceTower extends TowerCore {
  type: 'ice';
  charges?: number;
  chargeTimer?: number;
  beamIds?: undefined;
}

export interface PoisonTower extends TowerCore {
  type: 'poison';
  charges?: undefined;
  chargeTimer?: undefined;
  beamIds?: undefined;
}

export type EvolutionTower = Omit<TowerCore, 'evolution'> &
  ({ type: 'fire' } | { type: 'ice' } | { type: 'poison' }) & {
    evolution: { colors: DragonColor[]; form: DragonForm };
    charges?: number;
    chargeTimer?: number;
    beamIds?: number[];
  };
export type Tower = FireTower | IceTower | PoisonTower | EvolutionTower;
export function isEvolvedTower(tower: Tower): tower is EvolutionTower {
  return tower.evolution !== undefined;
}

export interface Enemy {
  /** Omitted for legacy single-route battles. */
  routeId?: number;
  /** True once a monster transitions onto the map's dedicated return path. */
  onReturnPath?: boolean;
  wave?: number;
  id: number;
  kind: MonsterKind;
  hp: number;
  max: number;
  spd: number;
  progress: number;
  slow: number;
  poison: number;
  poisonD: number;
  carryingEgg: number | null;
  returning: boolean;
  escaped: boolean;
  rewarded: boolean;
  frozen?: number;
  poisonDamage?: number;
  slowMultiplier?: number;
  poisonDamageMultiplier?: number;
  poisonSource?: DragonType | 'spell';
  poisonColors?: DragonColor[];
  nullified?: number;
  abilityDisabled?: number;
  untargetable?: number;
  ghostTriggered?: boolean;
  invulnerable?: number;
  deathDelay?: number;
  lastHitAgo?: number;
  summonClock?: number;
  summonPause?: number;
  empowered?: boolean;
  /** Free-roaming world coordinates used by Shades seeking dropped eggs after finding an empty nest. */
  x?: number;
  y?: number;
  seekingEggs?: boolean;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  targetId: number;
  color?: string;
  retarget?: { origin: Point; range: number };
  dragon: DragonType;
  colors?: DragonColor[];
  damage: number;
  /** Extra tower bonus applied to damage-over-time effects when the shot lands. */
  damageMultiplier?: number;
  speed: number;
  level: number;
  towerIndex?: number;
  freezeChance?: number;
  poisonDuration?: number;
  slowDuration?: number;
  /** Canonical payload. Older saves store the three fields above until they are read. */
  effect?: ProjectileEffect;
}

export type ProjectileEffect =
  | { kind: 'none' }
  | { kind: 'freeze'; chance: number }
  | { kind: 'poison'; duration: number; slow: number; tickDamage?: number; slowMultiplier?: number }
  | { kind: 'chain'; radius: number; decay: number };

export interface Egg {
  /** Route on which the egg is carried or dropped. */
  routeId?: number;
  /** True when the egg is being carried or was dropped on the map's dedicated return path. */
  onReturnPath?: boolean;
  id: number;
  status: 'nest' | 'carried' | 'dropped' | 'escaped';
  progress: number | null;
  carrier: number | null;
  returnTimer?: number;
  direct?: boolean;
}

export interface Spawn {
  routeId?: number;
  wave?: number;
  kind: MonsterKind;
  hp: number;
  spd: number;
  /** Absolute simulation timestamp in milliseconds. */
  at: number;
}

/** Fields shared by both rulesets. Save-file schema versions belong to persistence, not the simulation. */
export interface BattleCore {
  phase: GamePhase;
  paused: boolean;
  simulationTime: number;
  speed: GameSpeed;
  gold: number;
  bankedGold: number;
  wave: number;
  enemiesKilled: number;
  enemiesSummoned: number;
  rewardGold: number;
  rewardsApplied: boolean;
  activeLevel: Level;
  knownMonsters: string[];
  selected: number | null;
  chosen: DragonType | null;
  towers: (Tower | null)[];
  enemies: Enemy[];
  projectiles: Projectile[];
  eggs: Egg[];
  spawnSchedule: Spawn[];
  nextEntityId: number;
}

/** The original rules, retained for interrupted legacy saves. */
export interface LegacyBattle extends BattleCore {
  defense?: undefined;
}

/** The `defense-1` rules used by every new journey and level. */
export interface DefenseBattle extends BattleCore {
  defense: DefenseState;
}

/**
 * Tagged by the presence of `defense`, so `if (state.defense)` narrows to `DefenseBattle`
 * while the stored snapshot keeps its existing shape.
 */
export type GameState = LegacyBattle | DefenseBattle;

export function isDefenseBattle(state: GameState): state is DefenseBattle {
  return state.defense !== undefined;
}

export type GameCommand =
  | { type: 'choose'; dragon: DragonType }
  | { type: 'cancelPlacement' }
  | { type: 'perch'; index: number }
  | { type: 'place'; point: Point }
  | { type: 'upgrade' }
  | { type: 'evolve'; color: DragonColor; form: DragonForm }
  | { type: 'sell' }
  | { type: 'startWave' }
  | { type: 'spell'; spell: SpellKind; point?: Point }
  | { type: 'spellTarget'; spell: 'poison' | 'fire' | null }
  | { type: 'previewSpell'; point: Point }
  | { type: 'buyPermanent'; dragon: DragonType; node: number }
  | { type: 'buyFormUpgrade'; form: FormUpgradeId }
  | { type: 'testWave'; counts: Partial<Record<MonsterKind, number>> }
  | { type: 'speed'; speed: GameSpeed }
  | { type: 'pause' }
  | { type: 'resume' };

export type DragonAttackVariant = 'beam' | 'wave';

export type TrophyStat =
  | 'eggStolen'
  | 'spellCast'
  | 'enemyFrozen'
  | 'fireSpellKill'
  | 'endlessWaveCleared'
  | 'lastEnemyCarriedLastEgg';

export type GameEvent =
  | { type: 'message'; text: string }
  | { type: 'sound'; dragon: DragonType; form?: DragonForm; attack?: DragonAttackVariant }
  | { type: 'spellSound'; spell: SpellKind }
  | { type: 'deathSound'; monster: MonsterKind }
  | { type: 'discovery'; kind: MonsterKind }
  | { type: 'trophyStat'; stat: TrophyStat; value?: number }
  | { type: 'save' }
  | { type: 'result' };

/** Application/runtime depend on this contract, not engine implementation details. */
export interface SimulationEngine {
  readonly state: GameState;
  dispatch(command: GameCommand): GameEvent[];
  step(elapsedMs: number): GameEvent[];
  /** True while unpaused in a phase whose ruleset advances simulation time. */
  isRunning(): boolean;
  snapshot(): GameState;
  restore(state: GameState): void;
}
