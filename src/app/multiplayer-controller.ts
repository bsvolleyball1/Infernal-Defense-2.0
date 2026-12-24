import { getMap } from '../content/catalog';
import type { MultiplayerLevel } from '../domain/model';
import { clampToBattlefield, canPlaceTower } from '../game/geometry';
import { copyState } from '../game/state';
import type {
  DragonAttackVariant,
  DragonForm,
  DragonType,
  GameCommand,
  GameState,
  MonsterKind,
  Point,
  SimulationEngine,
  SpellKind,
} from '../game/types';
import {
  buildRoomInviteUrl,
  MultiplayerClient,
  readRoomCodeFromUrl,
} from '../services/multiplayer-client';
import {
  coopLevels,
  vsLevels,
  type MultiplayerBattleSnapshot,
  type MultiplayerMode,
  type PlayerSeat,
  type RoomLobbyState,
  type SendableRaiderKind,
} from '../services/multiplayer-protocol';
import type { RenderBattleMeta } from '../ui/battle-view-model';
import { element } from '../ui/dom';
import {
  renderMultiplayerBattleHud,
  renderMultiplayerLobby,
  renderMultiplayerSetup,
} from '../ui/multiplayer-view';

export interface MultiplayerControllerHooks {
  engine: Pick<SimulationEngine, 'state' | 'restore'>;
  isMultiplayerMenuActive: () => boolean;
  isBattleVisible: () => boolean;
  showMultiplayerMenu: () => void;
  showBattleScreen: () => void;
  renderBattle: (meta?: RenderBattleMeta) => void;
  notify: (text: string) => void;
  unlockAudio: () => void;
  playSound: (dragon: DragonType, form?: DragonForm, attack?: DragonAttackVariant) => void;
  playSpellSound?: (spell: SpellKind) => void;
  playMonsterDeath?: (monster: MonsterKind) => void;
}

export class MultiplayerController {
  readonly client: MultiplayerClient;
  private hostMode: MultiplayerMode = 'coop';
  private hostLevel: MultiplayerLevel = coopLevels[0];
  private roomCodePrefill = '';
  private notice = '';
  private seat: PlayerSeat | null = null;
  private lobby: RoomLobbyState | null = null;
  private snapshot: MultiplayerBattleSnapshot | null = null;
  private localChosen: DragonType | null = null;
  private localSelected: number | null = null;
  private localTargeting: 'fire' | 'poison' | null = null;
  private localPreview: Point | null = null;
  private matchShown = false;
  private suppressLeftMenu = false;

  constructor(private readonly hooks: MultiplayerControllerHooks) {
    this.roomCodePrefill = readRoomCodeFromUrl() ?? '';
    this.client = new MultiplayerClient({
      onJoined: (seat, lobby) => {
        this.seat = seat;
        this.lobby = lobby;
        this.notice = '';
        this.renderMenu();
      },
      onLobby: (lobby) => {
        this.lobby = lobby;
        if (lobby.status === 'waiting') {
          this.snapshot = null;
          this.matchShown = false;
          this.clearLocalSelection();
        }
        if (this.hooks.isMultiplayerMenuActive()) this.renderMenu();
      },
      onSnapshot: (snapshot) => {
        this.handleSnapshot(snapshot);
      },
      onEvent: (event) => {
        if (event.message) this.hooks.notify(event.message);
        if (event.sound) this.hooks.playSound(event.sound, event.form, event.attack);
        if (event.spell) this.hooks.playSpellSound?.(event.spell);
        if (event.death) this.hooks.playMonsterDeath?.(event.death);
      },
      onError: (message) => {
        this.notice = message;
        this.hooks.notify(message);
        if (this.hooks.isMultiplayerMenuActive()) this.renderMenu();
      },
      onLeft: () => {
        const silent = this.suppressLeftMenu;
        this.suppressLeftMenu = false;
        this.resetRoomState();
        renderMultiplayerBattleHud(null);
        if (!silent) this.hooks.showMultiplayerMenu();
      },
      onConnectionChange: (connected) => {
        if (!connected && this.inMatch) {
          this.hooks.notify('Reconnecting to room…');
        }
      },
    });
  }

  get inMatch(): boolean {
    return this.snapshot !== null;
  }

  get inLobby(): boolean {
    return this.lobby !== null;
  }

  get initialRoomCode(): string {
    return this.roomCodePrefill;
  }

  renderMenu(): void {
    if (this.lobby) renderMultiplayerLobby(this.lobby, this.seat, this.notice);
    else renderMultiplayerSetup(this.hostMode, this.hostLevel, this.roomCodePrefill, this.notice);
  }

  setHostMode(mode: MultiplayerMode): void {
    this.hostMode = mode;
    this.hostLevel = mode === 'coop' ? coopLevels[0] : vsLevels[0];
    this.notice = '';
    this.renderMenu();
  }

  setHostLevel(level: MultiplayerLevel): void {
    this.hostLevel = level;
    this.notice = '';
    this.renderMenu();
  }

  createRoom(name: string): void {
    this.hooks.unlockAudio();
    this.notice = 'Creating room…';
    this.renderMenu();
    void this.client.createRoom(this.hostMode, this.hostLevel, name || 'Player 1');
  }

  joinRoom(code: string, name: string): void {
    this.hooks.unlockAudio();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      this.notice = 'Enter a room code first';
      this.renderMenu();
      return;
    }
    this.notice = `Joining ${cleaned}…`;
    this.renderMenu();
    void this.client.joinRoom(cleaned, name || 'Player 2');
  }

  startMatch(): void {
    this.hooks.unlockAudio();
    this.client.startMatch();
  }

  rematch(): void {
    this.hooks.unlockAudio();
    this.clearLocalSelection();
    this.client.rematch();
  }

  leaveRoom(silent = false): void {
    this.suppressLeftMenu = silent;
    this.client.leaveRoom();
  }

  copyInviteLink(): void {
    if (!this.lobby) return;
    const url = buildRoomInviteUrl(this.lobby.code);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => this.hooks.notify(`Invite link copied for ${this.lobby?.code}`),
        () => this.hooks.notify(`Share room code: ${this.lobby?.code}`),
      );
    } else {
      this.hooks.notify(`Share room code: ${this.lobby.code}`);
    }
  }

  canEditSelected(): boolean {
    if (!this.snapshot || this.snapshot.mode !== 'coop' || this.localSelected === null) return true;
    const owner = this.snapshot.towerOwners?.[this.localSelected];
    return !owner || owner === this.snapshot.seat;
  }

  sendRaider(raider: SendableRaiderKind): void {
    if (!this.snapshot || this.snapshot.mode !== 'vs' || this.snapshot.status !== 'playing') return;
    this.hooks.unlockAudio();
    this.client.sendCommand({ type: 'sendRaider', raider });
  }

  currentMeta(): RenderBattleMeta | undefined {
    const snap = this.snapshot;
    if (!snap) return undefined;
    const towerOwners =
      snap.mode === 'coop' && snap.towerOwners
        ? snap.towerOwners.map((owner) => (!owner ? null : owner === snap.seat ? 'me' : 'partner'))
        : undefined;

    if (snap.status !== 'finished') return towerOwners ? { towerOwners } : undefined;

    let kicker = snap.state.phase === 'won' ? 'Co-op victory' : 'Nest fallen';
    let title = snap.state.phase === 'won' ? 'Valley defended together' : 'The nest has fallen';
    let goldLabel = snap.mode === 'coop' ? 'Shared defense' : 'Duel complete';

    if (snap.mode === 'vs') {
      const won = snap.winnerSeat === snap.seat;
      const draw = snap.winnerSeat === 'draw';
      kicker = snap.endReason ?? (draw ? 'Tie game' : won ? 'Rival defeated' : 'Defeat');
      title = draw ? 'Draw!' : won ? 'Victory!' : 'Defeat';
      if (snap.opponent) {
        goldLabel = `${snap.opponent.name}: W${snap.opponent.wave} · ${snap.opponent.lives} eggs`;
      }
    }

    return {
      towerOwners,
      resultOverride: {
        ended: true,
        kicker,
        title,
        goldLabel,
        continueLabel: 'Leave room',
        showRematch: snap.partnerConnected,
      },
    };
  }

  dispatchBattleCommand(command: GameCommand): void {
    if (!this.snapshot) return;
    this.hooks.unlockAudio();
    switch (command.type) {
      case 'choose':
        this.localChosen = command.dragon;
        this.localSelected = null;
        this.localTargeting = null;
        this.localPreview = null;
        this.syncOverlayToEngine();
        return;
      case 'cancelPlacement':
        this.localChosen = null;
        this.syncOverlayToEngine();
        return;
      case 'perch':
        this.localSelected = this.snapshot.state.towers[command.index] ? command.index : null;
        this.localChosen = null;
        this.localTargeting = null;
        this.syncOverlayToEngine();
        return;
      case 'spellTarget':
        this.localTargeting = command.spell;
        this.localPreview = null;
        this.syncOverlayToEngine();
        return;
      case 'previewSpell':
        if (this.localTargeting) {
          const map = getMap(
            this.snapshot.state.activeLevel,
            this.snapshot.state.defense?.ruleset,
            this.snapshot.state.defense?.mobileLayout,
          );
          this.localPreview = clampToBattlefield(command.point, map);
          this.syncOverlayToEngine();
        }
        return;
      case 'pause':
      case 'resume':
        this.syncOverlayToEngine();
        return;
      case 'place': {
        if (!this.localChosen) {
          this.hooks.notify('Choose a dragon first');
          return;
        }
        const previewState = copyState(this.snapshot.state);
        previewState.chosen = this.localChosen;
        if (!canPlaceTower(previewState, command.point)) {
          this.hooks.notify('Choose an empty, open grid cell');
          return;
        }
        const dragon = this.localChosen;
        this.localChosen = null;
        this.client.sendCommand({ type: 'place', dragon, point: command.point });
        this.syncOverlayToEngine();
        return;
      }
      case 'evolve':
        if (this.localSelected === null || !this.canEditSelected()) return;
        this.client.sendCommand({
          type: 'evolve',
          towerIndex: this.localSelected,
          color: command.color,
          form: command.form,
        });
        return;
      case 'sell':
        if (this.localSelected === null || !this.canEditSelected()) return;
        this.client.sendCommand({ type: 'sell', towerIndex: this.localSelected });
        this.localSelected = null;
        this.syncOverlayToEngine();
        return;
      case 'spell':
        this.localTargeting = null;
        this.localPreview = null;
        this.client.sendCommand({ type: 'spell', spell: command.spell, point: command.point });
        this.syncOverlayToEngine();
        return;
      case 'startWave':
        this.client.sendCommand({ type: 'startWave' });
        return;
      case 'speed':
        this.client.sendCommand({ type: 'speed', speed: command.speed });
        return;
      default:
        return;
    }
  }

  exitToMenu(): void {
    this.leaveRoom();
  }

  private handleSnapshot(snapshot: MultiplayerBattleSnapshot): void {
    this.snapshot = snapshot;
    if (!this.matchShown || !this.hooks.isBattleVisible()) {
      this.matchShown = true;
      element('#gameScreen').removeAttribute('data-pause-open');
      this.hooks.showBattleScreen();
    }
    this.syncOverlayToEngine();
  }

  private syncOverlayToEngine(): void {
    const snap = this.snapshot;
    if (!snap) return;
    const state: GameState = copyState(snap.state);
    if (this.localSelected !== null && !state.towers[this.localSelected]) {
      this.localSelected = null;
    }
    state.chosen = snap.status === 'playing' ? this.localChosen : null;
    state.selected = this.localSelected;
    if (state.defense) {
      state.defense.targeting =
        snap.status === 'playing' && state.phase === 'battle' ? this.localTargeting : null;
      state.defense.preview = state.defense.targeting ? this.localPreview : null;
    }
    this.hooks.engine.restore(state);
    renderMultiplayerBattleHud(snap);
    this.hooks.renderBattle(this.currentMeta());
  }

  private clearLocalSelection(): void {
    this.localChosen = null;
    this.localSelected = null;
    this.localTargeting = null;
    this.localPreview = null;
  }

  private resetRoomState(): void {
    this.seat = null;
    this.lobby = null;
    this.snapshot = null;
    this.matchShown = false;
    this.notice = '';
    this.clearLocalSelection();
  }
}
