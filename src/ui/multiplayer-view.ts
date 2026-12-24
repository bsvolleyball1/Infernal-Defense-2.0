import { multiplayerBattlefields } from '../content/maps';
import type { MultiplayerLevel } from '../domain/model';
import {
  coopLevels,
  versusRaiderCatalog,
  vsLevels,
  type MultiplayerBattleSnapshot,
  type MultiplayerMode,
  type PlayerSeat,
  type RoomLobbyState,
  type SendableRaiderKind,
} from '../services/multiplayer-protocol';
import { element, elements, setText } from './dom';

export function renderMultiplayerSetup(
  mode: MultiplayerMode,
  selectedLevel: MultiplayerLevel,
  roomCodePrefill: string,
  notice: string,
): void {
  element<HTMLElement>('#mpSetup').hidden = false;
  element<HTMLElement>('#mpLobby').hidden = true;
  setText('#mpNotice', notice);

  elements<HTMLButtonElement>('[data-mp-mode]').forEach((button) => {
    const active = button.dataset.mpMode === mode;
    button.classList.toggle('on', active);
    button.setAttribute('aria-pressed', String(active));
  });

  const codeInput = element<HTMLInputElement>('#mpRoomCode');
  if (roomCodePrefill && !codeInput.value) codeInput.value = roomCodePrefill;

  const levels = mode === 'coop' ? coopLevels : vsLevels;
  const host = element<HTMLElement>('#mpMapList');
  host.innerHTML = levels
    .map((levelId) => {
      const map = multiplayerBattlefields[levelId];
      const active = levelId === selectedLevel;
      return `<button type="button" class="mp-map-option${active ? ' selected' : ''}" data-mp-level="${levelId}" role="radio" aria-checked="${active}"><strong>${map.name}</strong><small>${map.description}</small></button>`;
    })
    .join('');
}

export function renderMultiplayerLobby(lobby: RoomLobbyState, mySeat: PlayerSeat | null, notice: string): void {
  element<HTMLElement>('#mpSetup').hidden = true;
  element<HTMLElement>('#mpLobby').hidden = false;
  setText('#mpNotice', notice);
  setText('#mpLobbyCode', lobby.code);
  const modeLabel = lobby.mode === 'coop' ? 'Co-op · Shared Nest' : 'Versus · Duel';
  setText('#mpLobbySummary', `${modeLabel} · ${multiplayerBattlefields[lobby.level].name}`);

  const playersHost = element<HTMLElement>('#mpLobbyPlayers');
  const slots: PlayerSeat[] = ['p1', 'p2'];
  playersHost.innerHTML = slots
    .map((seat) => {
      const player = lobby.players.find((item) => item.seat === seat);
      const isMe = seat === mySeat;
      const title = player ? `${player.name}${isMe ? ' (You)' : ''}` : `Player ${seat === 'p1' ? '1' : '2'}`;
      const status = !player ? 'Waiting for player…' : player.connected ? 'Connected' : 'Disconnected';
      return `<div class="mp-player-slot${isMe ? ' is-me' : ''}"><strong>${title}</strong><span>${status}</span></div>`;
    })
    .join('');

  const connectedCount = lobby.players.filter((item) => item.connected).length;
  const startButton = element<HTMLButtonElement>('#mpStartMatch');
  if (mySeat === lobby.hostSeat) {
    startButton.disabled = connectedCount < 2;
    startButton.textContent = connectedCount < 2 ? 'Waiting for 2nd player…' : 'Start Match';
  } else {
    startButton.disabled = true;
    startButton.textContent = 'Waiting for host to start…';
  }
}

export function renderMultiplayerBattleHud(snapshot: MultiplayerBattleSnapshot | null): void {
  const hud = element<HTMLElement>('#mpHud');
  const sendBar = element<HTMLElement>('#vsSendBar');
  const saveButton = element<HTMLButtonElement>('#saveProgress');

  if (!snapshot) {
    hud.hidden = true;
    sendBar.hidden = true;
    saveButton.hidden = false;
    setText('#pauseMenu', 'Save and return to menu');
    return;
  }

  hud.hidden = false;
  saveButton.hidden = true;
  setText('#pauseMenu', 'Leave match');

  if (snapshot.mode === 'coop') {
    sendBar.hidden = true;
    const partnerSeat: PlayerSeat = snapshot.seat === 'p1' ? 'p2' : 'p1';
    const partner = snapshot.coopPlayers?.[partnerSeat];
    if (!snapshot.partnerConnected) {
      setText('#vsOpponent', 'Partner offline');
    } else if (partner) {
      setText('#vsOpponent', `Partner · ${Math.floor(partner.gold)} food · ${Math.floor(partner.mana)} mana`);
    } else {
      setText('#vsOpponent', 'Co-op');
    }
    return;
  }

  const opp = snapshot.opponent;
  sendBar.hidden = false;
  if (!snapshot.partnerConnected) {
    setText('#vsOpponent', 'Rival offline');
  } else if (opp) {
    setText('#vsOpponent', `${opp.name}: W${opp.wave} · ♥${opp.lives}/${opp.totalEggs} · ${opp.gold} food`);
  }

  const canSend = snapshot.status === 'playing' && opp?.phase === 'battle';
  elements<HTMLButtonElement>('[data-vs-send]').forEach((button) => {
    const key = button.dataset.vsSend as SendableRaiderKind | undefined;
    const option = key ? versusRaiderCatalog[key] : undefined;
    button.disabled = !option || !canSend || snapshot.state.gold < option.cost;
  });
}
