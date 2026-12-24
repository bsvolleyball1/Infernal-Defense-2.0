import type { MultiplayerLevel } from '../domain/model';
import type {
  ClientMessage,
  MultiplayerBattleCommand,
  MultiplayerBattleSnapshot,
  MultiplayerMode,
  PlayerSeat,
  RoomLobbyState,
  ServerMessage,
} from './multiplayer-protocol';

export interface MultiplayerClientHooks {
  onJoined(seat: PlayerSeat, lobby: RoomLobbyState): void;
  onLobby(lobby: RoomLobbyState): void;
  onSnapshot(snapshot: MultiplayerBattleSnapshot): void;
  onEvent(event: {
    message?: string;
    sound?: import('../game/types').DragonType;
    form?: import('../game/types').DragonForm;
    attack?: import('../game/types').DragonAttackVariant;
    spell?: import('../game/types').SpellKind;
    death?: import('../game/types').MonsterKind;
  }): void;
  onError(message: string): void;
  onLeft(): void;
  onConnectionChange(connected: boolean): void;
}

export function readRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('room');
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned || null;
}

export function buildRoomInviteUrl(code: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  return url.toString();
}

export class MultiplayerClient {
  private socket: WebSocket | null = null;
  private connectPromise: Promise<void> | null = null;
  private reconnectTimer = 0;
  private disposed = false;
  private activeSession: { code: string; name: string; reconnectToken: string } | null = null;

  constructor(private readonly hooks: MultiplayerClientHooks) {}

  async createRoom(mode: MultiplayerMode, level: MultiplayerLevel, name: string): Promise<void> {
    this.activeSession = null;
    await this.sendMessage({ type: 'createRoom', mode, level, name });
  }

  async joinRoom(code: string, name: string): Promise<void> {
    const cleanCode = code.trim().toUpperCase();
    const reconnectToken = this.activeSession?.code === cleanCode ? this.activeSession.reconnectToken : undefined;
    await this.sendMessage({ type: 'joinRoom', code: cleanCode, name, reconnectToken });
  }

  setRoomConfig(mode: MultiplayerMode, level: MultiplayerLevel): void {
    void this.sendMessage({ type: 'setRoomConfig', mode, level });
  }

  startMatch(): void {
    void this.sendMessage({ type: 'startMatch' });
  }

  rematch(): void {
    void this.sendMessage({ type: 'rematch' });
  }

  sendCommand(command: MultiplayerBattleCommand): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type: 'command', command } satisfies ClientMessage));
  }

  leaveRoom(): void {
    this.activeSession = null;
    clearTimeout(this.reconnectTimer);
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'leaveRoom' } satisfies ClientMessage));
    } else {
      this.hooks.onLeft();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.activeSession = null;
    clearTimeout(this.reconnectTimer);
    this.socket?.close();
    this.socket = null;
  }

  private async sendMessage(message: ClientMessage): Promise<void> {
    try {
      await this.ensureConnected();
      if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
        this.hooks.onError('Could not connect to multiplayer server');
        return;
      }
      this.socket.send(JSON.stringify(message));
    } catch {
      this.hooks.onError('Could not connect to multiplayer server');
    }
  }

  private ensureConnected(): Promise<void> {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = new Promise<void>((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      let settled = false;

      socket.addEventListener('open', () => {
        this.socket = socket;
        this.connectPromise = null;
        this.hooks.onConnectionChange(true);
        if (!settled) {
          settled = true;
          resolve();
        }
      });

      socket.addEventListener('message', (event) => {
        this.handleServerMessage(String(event.data));
      });

      socket.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          reject(new Error('WebSocket error'));
        }
      });

      socket.addEventListener('close', () => {
        if (this.socket === socket) this.socket = null;
        this.connectPromise = null;
        this.hooks.onConnectionChange(false);
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket closed'));
        }
        if (!this.disposed && this.activeSession) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(() => {
            const session = this.activeSession;
            if (!session || this.disposed) return;
            void this.sendMessage({
              type: 'joinRoom',
              code: session.code,
              name: session.name,
              reconnectToken: session.reconnectToken,
            });
          }, 1200);
        }
      });
    });

    return this.connectPromise;
  }

  private handleServerMessage(raw: string): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(raw) as ServerMessage;
    } catch {
      return;
    }
    switch (msg.type) {
      case 'joined': {
        const selfPlayer = msg.lobby.players.find((p) => p.seat === msg.seat);
        this.activeSession = {
          code: msg.lobby.code,
          name: selfPlayer?.name ?? 'Player',
          reconnectToken: msg.reconnectToken,
        };
        this.hooks.onJoined(msg.seat, msg.lobby);
        break;
      }
      case 'lobby':
        this.hooks.onLobby(msg.lobby);
        break;
      case 'snapshot':
        this.hooks.onSnapshot(msg.snapshot);
        break;
      case 'event':
        this.hooks.onEvent({
          message: msg.message,
          sound: msg.sound,
          form: msg.form,
          attack: msg.attack,
          spell: msg.spell,
          death: msg.death,
        });
        break;
      case 'error':
        this.hooks.onError(msg.message);
        break;
      case 'left':
        this.activeSession = null;
        this.hooks.onLeft();
        break;
    }
  }
}
