import type { MultiplayerLevel } from '../domain/model';
import type {
  DragonAttackVariant,
  DragonColor,
  DragonForm,
  DragonType,
  GameSpeed,
  GameState,
  MonsterKind,
  Point,
  SpellKind,
} from '../game/types';

export type MultiplayerMode = 'coop' | 'vs';
export type PlayerSeat = 'p1' | 'p2';
export type SendableRaiderKind = 'imp' | 'hellhound' | 'gargoyle';

export interface VersusRaiderOption {
  kind: MonsterKind;
  name: string;
  cost: number;
  count: number;
}

export const versusRaiderCatalog: Record<SendableRaiderKind, VersusRaiderOption> = {
  imp: { kind: 'imp', name: 'Imps', cost: 25, count: 3 },
  hellhound: { kind: 'hellhound', name: 'Hellhounds', cost: 50, count: 2 },
  gargoyle: { kind: 'gargoyle', name: 'Gargoyle', cost: 85, count: 1 },
};

export const coopLevels: readonly MultiplayerLevel[] = ['coopTwinBastion', 'coopCrossroads'];
export const vsLevels: readonly MultiplayerLevel[] = ['vsMirrorGorge', 'vsObsidianGauntlet'];

export function isMultiplayerMode(value: unknown): value is MultiplayerMode {
  return value === 'coop' || value === 'vs';
}

export function isMultiplayerLevelForMode(level: unknown, mode: MultiplayerMode): level is MultiplayerLevel {
  const allowed: readonly string[] = mode === 'coop' ? coopLevels : vsLevels;
  return typeof level === 'string' && allowed.includes(level);
}

export interface CoopPlayerState {
  gold: number;
  mana: number;
  maxMana: number;
  spellCooldowns: Record<SpellKind, number>;
}

export interface OpponentSummary {
  name: string;
  wave: number;
  lives: number;
  totalEggs: number;
  gold: number;
  kills: number;
  phase: GameState['phase'];
}

export interface RoomPlayerInfo {
  seat: PlayerSeat;
  name: string;
  connected: boolean;
}

export interface RoomLobbyState {
  code: string;
  mode: MultiplayerMode;
  level: MultiplayerLevel;
  status: 'waiting' | 'playing' | 'finished';
  hostSeat: PlayerSeat;
  players: RoomPlayerInfo[];
}

export interface MultiplayerBattleSnapshot {
  mode: MultiplayerMode;
  seat: PlayerSeat;
  level: MultiplayerLevel;
  status: 'playing' | 'finished';
  state: GameState;
  towerOwners?: (PlayerSeat | null)[];
  coopPlayers?: Record<PlayerSeat, CoopPlayerState>;
  opponent?: OpponentSummary;
  winnerSeat?: PlayerSeat | 'draw' | null;
  endReason?: string;
  partnerConnected: boolean;
}

export type MultiplayerBattleCommand =
  | { type: 'place'; dragon: DragonType; point: Point }
  | { type: 'evolve'; towerIndex: number; color: DragonColor; form: DragonForm }
  | { type: 'sell'; towerIndex: number }
  | { type: 'spell'; spell: SpellKind; point?: Point }
  | { type: 'startWave' }
  | { type: 'speed'; speed: GameSpeed }
  | { type: 'sendRaider'; raider: SendableRaiderKind };

export type ClientMessage =
  | { type: 'createRoom'; mode: MultiplayerMode; level: MultiplayerLevel; name: string }
  | { type: 'joinRoom'; code: string; name: string; reconnectToken?: string }
  | { type: 'setRoomConfig'; mode: MultiplayerMode; level: MultiplayerLevel }
  | { type: 'startMatch' }
  | { type: 'rematch' }
  | { type: 'command'; command: MultiplayerBattleCommand }
  | { type: 'leaveRoom' };

export type ServerMessage =
  | { type: 'joined'; seat: PlayerSeat; reconnectToken: string; lobby: RoomLobbyState }
  | { type: 'lobby'; lobby: RoomLobbyState }
  | { type: 'snapshot'; snapshot: MultiplayerBattleSnapshot }
  | {
      type: 'event';
      message?: string;
      sound?: DragonType;
      form?: DragonForm;
      attack?: DragonAttackVariant;
      spell?: SpellKind;
      death?: MonsterKind;
    }
  | { type: 'error'; message: string }
  | { type: 'left' };
