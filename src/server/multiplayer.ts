import { randomBytes } from 'node:crypto';
import { getMap, routesFor } from '../content/catalog';
import { defenseRules } from '../content/defense-rules';
import { enemyRoster, movementSpeed } from '../content/enemies';
import type { MultiplayerLevel } from '../domain/model';
import { createDefenseState } from '../game/defense-state';
import { createEnemy } from '../game/enemy-factory';
import { GameEngine } from '../game/engine';
import type { DefenseBattle, GameEvent, GameState, MobileMapLayout } from '../game/types';
import {
  coopLevels,
  isMultiplayerLevelForMode,
  isMultiplayerMode,
  versusRaiderCatalog,
  vsLevels,
  type CoopPlayerState,
  type MultiplayerBattleCommand,
  type MultiplayerBattleSnapshot,
  type MultiplayerMode,
  type OpponentSummary,
  type PlayerSeat,
  type RoomLobbyState,
  type SendableRaiderKind,
  type ServerMessage,
} from '../services/multiplayer-protocol';

const MULTIPLAYER_LAYOUT: MobileMapLayout = {
  version: 1,
  width: 888,
  height: 500,
  insets: { top: 100, right: 50, bottom: 100, left: 50 },
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_IDLE_TTL_MS = 5 * 60 * 1000;
const BROADCAST_INTERVAL_MS = 100;
const COOP_REWARD_FACTOR = 0.65;

interface SeatSlot {
  seat: PlayerSeat;
  name: string;
  clientId: string | null;
  reconnectToken: string;
}

interface CoopRuntime {
  engine: GameEngine;
  towerOwners: (PlayerSeat | null)[];
  players: Record<PlayerSeat, CoopPlayerState>;
}

interface VsRuntime {
  engines: Record<PlayerSeat, GameEngine>;
  winnerSeat: PlayerSeat | 'draw' | null;
  endReason?: string;
}

interface Room {
  code: string;
  mode: MultiplayerMode;
  level: MultiplayerLevel;
  status: 'waiting' | 'playing' | 'finished';
  hostSeat: PlayerSeat;
  seats: Partial<Record<PlayerSeat, SeatSlot>>;
  coop?: CoopRuntime;
  vs?: VsRuntime;
  lastBroadcastAt: number;
  emptySince: number | null;
}

export type ServerSender = (clientId: string, message: ServerMessage) => void;

function sanitizeName(name: unknown, fallback: string): string {
  if (typeof name !== 'string') return fallback;
  const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 18);
  return trimmed || fallback;
}

function defaultLevelForMode(mode: MultiplayerMode): MultiplayerLevel {
  return mode === 'coop' ? coopLevels[0] : vsLevels[0];
}

function otherSeat(seat: PlayerSeat): PlayerSeat {
  return seat === 'p1' ? 'p2' : 'p1';
}

function createRoomEngine(level: MultiplayerLevel): GameEngine {
  const state = createDefenseState(level, undefined, false, 'defense-2', MULTIPLAYER_LAYOUT);
  state.defense.countdown = defenseRules.waveCountdownMs;
  return new GameEngine(state);
}

function makeCoopWallet(state: DefenseBattle): CoopPlayerState {
  return {
    gold: state.gold,
    mana: state.defense.mana,
    maxMana: state.defense.maxMana,
    spellCooldowns: { ...state.defense.spellCooldowns },
  };
}

function countLives(state: GameState): number {
  return state.eggs.filter((egg) => egg.status !== 'escaped').length;
}

function summarizeOpponent(state: GameState, name: string): OpponentSummary {
  return {
    name,
    wave: state.wave,
    lives: countLives(state),
    totalEggs: state.eggs.length,
    gold: Math.floor(state.gold),
    kills: state.enemiesKilled,
    phase: state.phase,
  };
}

export class MultiplayerRoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly clientRooms = new Map<string, { code: string; seat: PlayerSeat }>();
  private nowMs = 0;

  constructor(private readonly send: ServerSender) {}

  handleMessage(clientId: string, raw: unknown): void {
    if (!raw || typeof raw !== 'object') {
      this.sendError(clientId, 'Invalid message');
      return;
    }
    const msg = raw as Record<string, unknown>;
    switch (msg.type) {
      case 'createRoom':
        this.createRoom(clientId, msg.mode, msg.level, msg.name);
        break;
      case 'joinRoom':
        this.joinRoom(clientId, msg.code, msg.name, msg.reconnectToken);
        break;
      case 'setRoomConfig':
        this.setRoomConfig(clientId, msg.mode, msg.level);
        break;
      case 'startMatch':
        this.startMatch(clientId);
        break;
      case 'rematch':
        this.rematch(clientId);
        break;
      case 'command':
        this.handleCommand(clientId, msg.command as MultiplayerBattleCommand);
        break;
      case 'leaveRoom':
        this.leaveRoom(clientId);
        break;
      default:
        this.sendError(clientId, 'Unsupported multiplayer message');
    }
  }

  disconnect(clientId: string): void {
    const membership = this.clientRooms.get(clientId);
    if (!membership) return;
    this.clientRooms.delete(clientId);
    const room = this.rooms.get(membership.code);
    if (!room) return;
    const slot = room.seats[membership.seat];
    if (!slot) return;
    if (room.status === 'waiting') {
      delete room.seats[membership.seat];
      if (room.hostSeat === membership.seat) {
        const remaining = room.seats[otherSeat(membership.seat)];
        if (remaining) room.hostSeat = remaining.seat;
      }
      if (!room.seats.p1 && !room.seats.p2) {
        this.rooms.delete(room.code);
        return;
      }
    } else {
      slot.clientId = null;
      if (!room.seats.p1?.clientId && !room.seats.p2?.clientId) {
        room.emptySince = this.nowMs;
      }
    }
    this.broadcastLobby(room);
    if (room.status !== 'waiting') this.broadcastSnapshots(room);
  }

  tick(elapsedMs: number): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return;
    this.nowMs += elapsedMs;
    for (const [code, room] of this.rooms.entries()) {
      if (room.emptySince !== null && this.nowMs - room.emptySince >= ROOM_IDLE_TTL_MS) {
        this.rooms.delete(code);
        continue;
      }
      if (room.status !== 'playing') continue;
      const transitioned = room.mode === 'coop' ? this.tickCoop(room, elapsedMs) : this.tickVs(room, elapsedMs);
      if (transitioned || this.nowMs - room.lastBroadcastAt >= BROADCAST_INTERVAL_MS) {
        room.lastBroadcastAt = this.nowMs;
        if (transitioned) this.broadcastLobby(room);
        this.broadcastSnapshots(room);
      }
    }
  }

  getLobby(code: string): RoomLobbyState | null {
    const room = this.rooms.get(code.toUpperCase());
    return room ? this.toLobbyState(room) : null;
  }

  private createRoom(clientId: string, rawMode: unknown, rawLevel: unknown, rawName: unknown): void {
    this.detachClient(clientId);
    const mode: MultiplayerMode = isMultiplayerMode(rawMode) ? rawMode : 'coop';
    const level: MultiplayerLevel = isMultiplayerLevelForMode(rawLevel, mode)
      ? rawLevel
      : defaultLevelForMode(mode);
    const code = this.generateCode();
    const token = randomBytes(12).toString('hex');
    const slot: SeatSlot = {
      seat: 'p1',
      name: sanitizeName(rawName, 'Player 1'),
      clientId,
      reconnectToken: token,
    };
    const room: Room = {
      code,
      mode,
      level,
      status: 'waiting',
      hostSeat: 'p1',
      seats: { p1: slot },
      lastBroadcastAt: this.nowMs,
      emptySince: null,
    };
    this.rooms.set(code, room);
    this.clientRooms.set(clientId, { code, seat: 'p1' });
    this.send(clientId, {
      type: 'joined',
      seat: 'p1',
      reconnectToken: token,
      lobby: this.toLobbyState(room),
    });
  }

  private joinRoom(clientId: string, rawCode: unknown, rawName: unknown, rawToken: unknown): void {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const room = this.rooms.get(code);
    if (!room) {
      this.sendError(clientId, `Room ${code || 'code'} was not found`);
      return;
    }
    this.detachClient(clientId);
    const token = typeof rawToken === 'string' ? rawToken : undefined;
    let targetSeat: PlayerSeat | null = null;
    if (token) {
      for (const seat of ['p1', 'p2'] as const) {
        if (room.seats[seat]?.reconnectToken === token) targetSeat = seat;
      }
    }
    if (!targetSeat) {
      if (!room.seats.p1) targetSeat = 'p1';
      else if (!room.seats.p2) targetSeat = 'p2';
      else if (!room.seats.p1.clientId && room.status === 'waiting') targetSeat = 'p1';
      else if (!room.seats.p2.clientId && room.status === 'waiting') targetSeat = 'p2';
    }
    if (!targetSeat) {
      this.sendError(clientId, 'This room is already full');
      return;
    }
    const existing = room.seats[targetSeat];
    if (existing?.clientId && existing.clientId !== clientId) {
      this.clientRooms.delete(existing.clientId);
    }
    const nextToken = existing?.reconnectToken ?? randomBytes(12).toString('hex');
    const slot: SeatSlot = {
      seat: targetSeat,
      name: sanitizeName(rawName, existing?.name ?? (targetSeat === 'p1' ? 'Player 1' : 'Player 2')),
      clientId,
      reconnectToken: nextToken,
    };
    room.seats[targetSeat] = slot;
    room.emptySince = null;
    this.clientRooms.set(clientId, { code: room.code, seat: targetSeat });
    const lobby = this.toLobbyState(room);
    this.send(clientId, { type: 'joined', seat: targetSeat, reconnectToken: nextToken, lobby });
    this.broadcastLobby(room);
    if (room.status !== 'waiting') {
      this.sendSnapshotToSeat(room, targetSeat);
      this.sendSnapshotToSeat(room, otherSeat(targetSeat));
    }
  }

  private setRoomConfig(clientId: string, rawMode: unknown, rawLevel: unknown): void {
    const context = this.requireMembership(clientId);
    if (!context) return;
    const { room, seat } = context;
    if (room.hostSeat !== seat || room.status !== 'waiting') {
      this.sendError(clientId, 'Only the host can change room settings before starting');
      return;
    }
    const mode = isMultiplayerMode(rawMode) ? rawMode : room.mode;
    const level = isMultiplayerLevelForMode(rawLevel, mode) ? rawLevel : defaultLevelForMode(mode);
    room.mode = mode;
    room.level = level;
    this.broadcastLobby(room);
  }

  private startMatch(clientId: string): void {
    const context = this.requireMembership(clientId);
    if (!context) return;
    const { room, seat } = context;
    if (room.hostSeat !== seat) {
      this.sendError(clientId, 'Only the host can start the match');
      return;
    }
    if (room.status !== 'waiting') return;
    if (!room.seats.p1?.clientId || !room.seats.p2?.clientId) {
      this.sendError(clientId, 'Waiting for a second player to join');
      return;
    }
    this.initializeMatch(room);
    this.broadcastLobby(room);
    this.broadcastSnapshots(room);
  }

  private rematch(clientId: string): void {
    const context = this.requireMembership(clientId);
    if (!context) return;
    const { room } = context;
    if (room.status !== 'finished') return;
    if (!room.seats.p1?.clientId || !room.seats.p2?.clientId) {
      this.sendError(clientId, 'Both players must be connected for a rematch');
      return;
    }
    this.initializeMatch(room);
    this.broadcastLobby(room);
    this.broadcastSnapshots(room);
  }

  private leaveRoom(clientId: string): void {
    this.disconnect(clientId);
    this.send(clientId, { type: 'left' });
  }

  private initializeMatch(room: Room): void {
    room.status = 'playing';
    room.lastBroadcastAt = this.nowMs;
    if (room.mode === 'coop') {
      const engine = createRoomEngine(room.level);
      const state = engine.state as DefenseBattle;
      room.vs = undefined;
      room.coop = {
        engine,
        towerOwners: Array.from({ length: state.towers.length }, () => null),
        players: {
          p1: makeCoopWallet(state),
          p2: makeCoopWallet(state),
        },
      };
    } else {
      room.coop = undefined;
      room.vs = {
        engines: {
          p1: createRoomEngine(room.level),
          p2: createRoomEngine(room.level),
        },
        winnerSeat: null,
      };
    }
  }

  private handleCommand(clientId: string, command: MultiplayerBattleCommand): void {
    const context = this.requireMembership(clientId);
    if (!context || !command || typeof command !== 'object') return;
    const { room, seat } = context;
    if (room.status !== 'playing') return;
    if (room.mode === 'coop') this.applyCoopCommand(room, seat, command, clientId);
    else this.applyVsCommand(room, seat, command, clientId);
    room.lastBroadcastAt = this.nowMs;
    this.broadcastSnapshots(room);
  }

  private applyCoopCommand(
    room: Room,
    seat: PlayerSeat,
    command: MultiplayerBattleCommand,
    clientId: string,
  ): void {
    const coop = room.coop;
    if (!coop) return;
    const state = coop.engine.state as DefenseBattle;
    const wallet = coop.players[seat];
    if (command.type === 'sendRaider') return;
    if (command.type === 'startWave') {
      const beforeMana = state.defense.mana;
      const events = coop.engine.dispatch({ type: 'startWave' });
      const bonusMana = Math.max(0, state.defense.mana - beforeMana);
      if (bonusMana > 0) {
        coop.players.p1.mana = Math.min(coop.players.p1.maxMana, coop.players.p1.mana + bonusMana);
        coop.players.p2.mana = Math.min(coop.players.p2.maxMana, coop.players.p2.mana + bonusMana);
      }
      this.relayEvents(room, events);
      return;
    }
    if (command.type === 'speed') {
      coop.engine.dispatch({ type: 'speed', speed: command.speed });
      return;
    }
    if (command.type === 'place') {
      this.loadWallet(state, wallet);
      state.chosen = command.dragon;
      state.selected = null;
      const beforeTowers = state.towers.map((tower) => Boolean(tower));
      const events = coop.engine.dispatch({ type: 'place', point: command.point });
      this.saveWallet(state, wallet);
      state.chosen = null;
      const placedIndex = state.towers.findIndex((tower, idx) => Boolean(tower) && !beforeTowers[idx]);
      if (placedIndex >= 0) coop.towerOwners[placedIndex] = seat;
      state.selected = null;
      this.relaySeatFeedback(clientId, events);
      return;
    }
    if (command.type === 'evolve') {
      if (coop.towerOwners[command.towerIndex] !== seat) {
        this.send(clientId, { type: 'event', message: 'You can only evolve your own dragons' });
        return;
      }
      this.loadWallet(state, wallet);
      state.selected = command.towerIndex;
      const events = coop.engine.dispatch({ type: 'evolve', color: command.color, form: command.form });
      this.saveWallet(state, wallet);
      state.selected = null;
      this.relaySeatFeedback(clientId, events);
      return;
    }
    if (command.type === 'sell') {
      if (coop.towerOwners[command.towerIndex] !== seat) {
        this.send(clientId, { type: 'event', message: 'You can only sell your own dragons' });
        return;
      }
      this.loadWallet(state, wallet);
      state.selected = command.towerIndex;
      const events = coop.engine.dispatch({ type: 'sell' });
      this.saveWallet(state, wallet);
      if (!state.towers[command.towerIndex]) coop.towerOwners[command.towerIndex] = null;
      state.selected = null;
      this.relaySeatFeedback(clientId, events);
      return;
    }
    if (command.type === 'spell') {
      this.loadWallet(state, wallet);
      const events = coop.engine.dispatch({ type: 'spell', spell: command.spell, point: command.point });
      this.saveWallet(state, wallet);
      this.relaySeatFeedback(clientId, events);
    }
  }

  private applyVsCommand(
    room: Room,
    seat: PlayerSeat,
    command: MultiplayerBattleCommand,
    clientId: string,
  ): void {
    const vs = room.vs;
    if (!vs) return;
    const engine = vs.engines[seat];
    const state = engine.state;
    if (command.type === 'sendRaider') {
      this.handleSendRaider(room, seat, command.raider, clientId);
      return;
    }
    let events: GameEvent[] = [];
    if (command.type === 'place') {
      state.chosen = command.dragon;
      state.selected = null;
      events = engine.dispatch({ type: 'place', point: command.point });
      state.chosen = null;
      state.selected = null;
    } else if (command.type === 'evolve') {
      state.selected = command.towerIndex;
      events = engine.dispatch({ type: 'evolve', color: command.color, form: command.form });
      state.selected = null;
    } else if (command.type === 'sell') {
      state.selected = command.towerIndex;
      events = engine.dispatch({ type: 'sell' });
      state.selected = null;
    } else if (command.type === 'spell') {
      events = engine.dispatch({ type: 'spell', spell: command.spell, point: command.point });
    } else if (command.type === 'startWave') {
      events = engine.dispatch({ type: 'startWave' });
    } else if (command.type === 'speed') {
      events = engine.dispatch({ type: 'speed', speed: command.speed });
    }
    this.relaySeatFeedback(clientId, events);
  }

  private handleSendRaider(
    room: Room,
    senderSeat: PlayerSeat,
    raider: SendableRaiderKind,
    senderClientId: string,
  ): void {
    const vs = room.vs;
    if (!vs) return;
    const option = versusRaiderCatalog[raider];
    if (!option) return;
    const senderState = vs.engines[senderSeat].state;
    const targetSeat = otherSeat(senderSeat);
    const targetState = vs.engines[targetSeat].state;
    if (targetState.phase !== 'battle') {
      this.send(senderClientId, { type: 'event', message: 'Wait until rival wave starts to send raiders' });
      return;
    }
    if (senderState.gold < option.cost) {
      this.send(senderClientId, { type: 'event', message: 'Not enough food to send raiders' });
      return;
    }
    senderState.gold -= option.cost;
    const map = getMap(targetState.activeLevel, targetState.defense?.ruleset, targetState.defense?.mobileLayout);
    const routeCount = routesFor(map).length;
    const stats = enemyRoster[option.kind];
    const hpScale = 1 + Math.max(0, targetState.wave - 1) * 0.15;
    for (let i = 0; i < option.count; i++) {
      const routeId = routeCount > 1 ? i % routeCount : undefined;
      const enemy = createEnemy(targetState, option.kind, stats.hp * hpScale, movementSpeed(stats.rating), 0, routeId);
      targetState.enemies.push(enemy);
      targetState.enemiesSummoned++;
    }
    const senderName = room.seats[senderSeat]?.name ?? 'Rival';
    this.send(senderClientId, { type: 'event', message: `Sent ${option.name} to rival!` });
    const targetClientId = room.seats[targetSeat]?.clientId;
    if (targetClientId) {
      this.send(targetClientId, { type: 'event', message: `${senderName} sent ${option.name}!` });
    }
  }

  private tickCoop(room: Room, elapsedMs: number): boolean {
    const coop = room.coop;
    if (!coop) return false;
    const state = coop.engine.state as DefenseBattle;
    if (!coop.engine.isRunning()) return false;
    const prevGold = state.gold;
    state.defense.mana = 0;
    const events = coop.engine.step(elapsedMs);
    const deltaGold = Math.max(0, state.gold - prevGold);
    const deltaMana = Math.max(0, state.defense.mana);
    const dt = elapsedMs * state.speed;
    for (const seat of ['p1', 'p2'] as const) {
      const wallet = coop.players[seat];
      wallet.gold += deltaGold * COOP_REWARD_FACTOR;
      wallet.mana = Math.min(wallet.maxMana, wallet.mana + deltaMana);
      for (const spell of ['fire', 'ice', 'poison'] as const) {
        wallet.spellCooldowns[spell] = Math.max(0, wallet.spellCooldowns[spell] - dt);
      }
    }
    this.relayEvents(room, events);
    if (state.phase === 'won' || state.phase === 'lost') {
      room.status = 'finished';
      return true;
    }
    return events.some((e) => e.type === 'result');
  }

  private tickVs(room: Room, elapsedMs: number): boolean {
    const vs = room.vs;
    if (!vs) return false;
    for (const seat of ['p1', 'p2'] as const) {
      const engine = vs.engines[seat];
      if (!engine.isRunning()) continue;
      const events = engine.step(elapsedMs);
      const clientId = room.seats[seat]?.clientId;
      if (clientId) this.relaySeatFeedback(clientId, events);
    }
    const s1 = vs.engines.p1.state;
    const s2 = vs.engines.p2.state;
    if (s1.phase === 'lost' && s2.phase === 'lost') {
      vs.winnerSeat = 'draw';
      vs.endReason = 'Both nests fell on the same moment';
      room.status = 'finished';
      return true;
    }
    if (s1.phase === 'lost') {
      vs.winnerSeat = 'p2';
      vs.endReason = `${room.seats.p1?.name ?? 'Player 1'}'s nest fell`;
      room.status = 'finished';
      return true;
    }
    if (s2.phase === 'lost') {
      vs.winnerSeat = 'p1';
      vs.endReason = `${room.seats.p2?.name ?? 'Player 2'}'s nest fell`;
      room.status = 'finished';
      return true;
    }
    if (s1.phase === 'won' && s2.phase === 'won') {
      const l1 = countLives(s1);
      const l2 = countLives(s2);
      if (l1 !== l2) vs.winnerSeat = l1 > l2 ? 'p1' : 'p2';
      else if (s1.enemiesKilled !== s2.enemiesKilled) vs.winnerSeat = s1.enemiesKilled > s2.enemiesKilled ? 'p1' : 'p2';
      else vs.winnerSeat = 'draw';
      vs.endReason = 'Both defenders cleared all waves';
      room.status = 'finished';
      return true;
    }
    if (s1.phase === 'won' || s2.phase === 'won') {
      const winner: PlayerSeat = s1.phase === 'won' ? 'p1' : 'p2';
      vs.winnerSeat = winner;
      vs.endReason = `${room.seats[winner]?.name ?? winner.toUpperCase()} cleared all waves first`;
      room.status = 'finished';
      return true;
    }
    return false;
  }

  private loadWallet(state: DefenseBattle, wallet: CoopPlayerState): void {
    state.gold = wallet.gold;
    state.defense.mana = wallet.mana;
    state.defense.spellCooldowns = { ...wallet.spellCooldowns };
  }

  private saveWallet(state: DefenseBattle, wallet: CoopPlayerState): void {
    wallet.gold = state.gold;
    wallet.mana = state.defense.mana;
    wallet.spellCooldowns = { ...state.defense.spellCooldowns };
  }

  private relayEvents(room: Room, events: GameEvent[]): void {
    for (const seat of ['p1', 'p2'] as const) {
      const clientId = room.seats[seat]?.clientId;
      if (clientId) this.relaySeatFeedback(clientId, events);
    }
  }

  private relaySeatFeedback(clientId: string, events: GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'message') this.send(clientId, { type: 'event', message: event.text });
      else if (event.type === 'sound')
        this.send(clientId, {
          type: 'event',
          sound: event.dragon,
          ...(event.form ? { form: event.form } : {}),
          ...(event.attack ? { attack: event.attack } : {}),
        });
      else if (event.type === 'spellSound') this.send(clientId, { type: 'event', spell: event.spell });
      else if (event.type === 'deathSound') this.send(clientId, { type: 'event', death: event.monster });
    }
  }

  private broadcastLobby(room: Room): void {
    const lobby = this.toLobbyState(room);
    for (const seat of ['p1', 'p2'] as const) {
      const clientId = room.seats[seat]?.clientId;
      if (clientId) this.send(clientId, { type: 'lobby', lobby });
    }
  }

  private broadcastSnapshots(room: Room): void {
    for (const seat of ['p1', 'p2'] as const) {
      this.sendSnapshotToSeat(room, seat);
    }
  }

  private sendSnapshotToSeat(room: Room, seat: PlayerSeat): void {
    const clientId = room.seats[seat]?.clientId;
    if (!clientId) return;
    const partnerConnected = Boolean(room.seats[otherSeat(seat)]?.clientId);
    if (room.mode === 'coop' && room.coop) {
      const state = structuredClone(room.coop.engine.snapshot()) as DefenseBattle;
      const wallet = room.coop.players[seat];
      state.gold = wallet.gold;
      state.defense.mana = wallet.mana;
      state.defense.maxMana = wallet.maxMana;
      state.defense.spellCooldowns = { ...wallet.spellCooldowns };
      state.chosen = null;
      state.selected = null;
      const snapshot: MultiplayerBattleSnapshot = {
        mode: 'coop',
        seat,
        level: room.level,
        status: room.status === 'finished' ? 'finished' : 'playing',
        state,
        towerOwners: [...room.coop.towerOwners],
        coopPlayers: structuredClone(room.coop.players),
        partnerConnected,
      };
      this.send(clientId, { type: 'snapshot', snapshot });
      return;
    }
    if (room.mode === 'vs' && room.vs) {
      const state = structuredClone(room.vs.engines[seat].snapshot()) as DefenseBattle;
      state.chosen = null;
      state.selected = null;
      const oppSeat = otherSeat(seat);
      const opponent = summarizeOpponent(
        room.vs.engines[oppSeat].state,
        room.seats[oppSeat]?.name ?? (oppSeat === 'p1' ? 'Player 1' : 'Player 2'),
      );
      const snapshot: MultiplayerBattleSnapshot = {
        mode: 'vs',
        seat,
        level: room.level,
        status: room.status === 'finished' ? 'finished' : 'playing',
        state,
        opponent,
        winnerSeat: room.vs.winnerSeat,
        endReason: room.vs.endReason,
        partnerConnected,
      };
      this.send(clientId, { type: 'snapshot', snapshot });
    }
  }

  private toLobbyState(room: Room): RoomLobbyState {
    const players = (['p1', 'p2'] as const)
      .map((seat) => room.seats[seat])
      .filter((slot): slot is SeatSlot => slot !== undefined)
      .map((slot) => ({
        seat: slot.seat,
        name: slot.name,
        connected: slot.clientId !== null,
      }));
    return {
      code: room.code,
      mode: room.mode,
      level: room.level,
      status: room.status,
      hostSeat: room.hostSeat,
      players,
    };
  }

  private requireMembership(clientId: string): { room: Room; seat: PlayerSeat } | null {
    const membership = this.clientRooms.get(clientId);
    if (!membership) return null;
    const room = this.rooms.get(membership.code);
    if (!room) return null;
    return { room, seat: membership.seat };
  }

  private detachClient(clientId: string): void {
    if (this.clientRooms.has(clientId)) this.disconnect(clientId);
  }

  private sendError(clientId: string, message: string): void {
    this.send(clientId, { type: 'error', message });
  }

  private generateCode(): string {
    for (;;) {
      let code = '';
      const bytes = randomBytes(5);
      for (let i = 0; i < 5; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
      if (!this.rooms.has(code)) return code;
    }
  }
}
