import { getMap } from '../content/catalog';
import { levelHealthMultiplier, waveCountForLevel } from '../content/enemies';
import { battlefields, challengeLabel } from '../content/maps';
import { trophies as trophyList } from '../content/trophies';
export { renderBestiary } from './bestiary';
export { renderTowerary } from './towerary';
export { renderTrophies, renderTrophiesMenuCount } from './trophies';
import { renderTrophiesMenuCount } from './trophies';
import type { Settings, SlotResult } from '../services/storage';
import type { GameState } from '../game/types';
import type { JourneyProgress } from '../game/journey';
import { importJourney, isLevelUnlocked, levelPrerequisite } from '../game/journey';
import type { SinglePlayerLevel } from '../domain/model';
import { element, elements, setText } from './dom';
import { formatGold } from './currency-format';

const menuPages = [
  'home',
  'bestiary',
  'towerary',
  'trophies',
  'options',
  'saves',
  'levels',
  'upgrades',
  'multiplayer',
] as const;
export type MenuPage = (typeof menuPages)[number];

export function isMenuPage(value: unknown): value is MenuPage {
  return typeof value === 'string' && menuPages.some((page) => page === value);
}

export function showMenu(page: MenuPage): void {
  const options = element<HTMLDialogElement>('#optionsDialog');
  if (page === 'options') {
    if (!options.open) options.showModal();
    return;
  }
  if (options.open) options.close();
  element<HTMLElement>('#upgradeChoices').hidden = true;
  element('#menuScreen').style.display = 'flex';
  element('#gameScreen').removeAttribute('data-pause-open');
  element('#gameScreen').style.display = 'none';
  elements('.menu-page').forEach((section) => section.classList.toggle('active', section.dataset.page === page));
  element('#gameOver').classList.remove('show');
}

export function showBattle(): void {
  element('#menuScreen').style.display = 'none';
  element('#gameScreen').style.display = 'block';
}

export interface ConfirmOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

let activeConfirm: { onConfirm: () => void } | null = null;
let confirmBound = false;

function dismissConfirm(): void {
  activeConfirm = null;
  const dialog = element<HTMLDialogElement>('#confirmDialog');
  if (dialog.open) dialog.close();
}

function bindConfirmDialog(): void {
  if (confirmBound) return;
  confirmBound = true;
  const dialog = element<HTMLDialogElement>('#confirmDialog');
  element('#confirmAccept').addEventListener('click', () => {
    const pending = activeConfirm;
    dismissConfirm();
    pending?.onConfirm();
  });
  element('#confirmCancel').addEventListener('click', dismissConfirm);
  element('#confirmClose').addEventListener('click', dismissConfirm);
  dialog.addEventListener('cancel', () => {
    activeConfirm = null;
  });
  dialog.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key !== 'Tab') return;
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button'));
    const index = controls.indexOf(document.activeElement as HTMLElement);
    if (index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === controls.length - 1)) {
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      dismissConfirm();
  });
}

export function showConfirmDialog(text: string, onConfirm: () => void, options: ConfirmOptions = {}): void {
  bindConfirmDialog();
  const dialog = element<HTMLDialogElement>('#confirmDialog');
  setText('#confirmTitle', options.title ?? 'Confirm');
  setText('#confirmMessage', text);
  setText('#confirmAccept', options.confirmLabel ?? 'Confirm');
  setText('#confirmCancel', options.cancelLabel ?? 'Cancel');
  activeConfirm = { onConfirm };
  if (!dialog.open) dialog.showModal();
  element<HTMLButtonElement>('#confirmAccept').focus();
}

const challengeDragonNames = { fire: 'Ember', ice: 'Frost', poison: 'Thorn' } as const;

export function renderLevelSelect(): void {
  element('#levelList').innerHTML = Object.entries(battlefields)
    .map(([id, map]) => {
      const level = id as SinglePlayerLevel;
      const waves = waveCountForLevel(level);
      const hp = `${Math.round(levelHealthMultiplier(level) * 100)}% HP`;
      const baseTag =
        level === 'tutorial'
          ? 'Training grounds'
          : (challengeLabel(map) ?? (map.forks.length ? 'Branching routes' : 'Grid dragon placement'));
      const scaleTag = level === 'endless' ? 'Scaling waves' : `${waves} waves · ${hp}`;
      const shortTag =
        level === 'tutorial'
          ? 'Training'
          : level === 'endless'
            ? 'Endless'
            : map.challenge
              ? map.challenge.kind === 'exclude'
                ? `No ${challengeDragonNames[map.challenge.dragon]}`
                : `${challengeDragonNames[map.challenge.dragon]} only`
              : `${waves} waves`;
      const shortMeta =
        level === 'endless' ? 'Scaling waves' : map.challenge ? `${waves}w · ${hp}` : hp;
      const displayName = id === 'tutorial' ? 'Tutorial' : map.name;
      return `
    <button class="level-card" data-level="${id}" title="${displayName} — ${baseTag} · ${scaleTag}. ${map.description}">
      <div class="level-card-head">
        <span class="level-tag">${shortTag}</span>
        <span class="level-number">${map.forks.length ? '⑂' : '✦'}</span>
      </div>
      <strong>${displayName}</strong>
      <small>${shortMeta}</small>
    </button>`;
    })
    .join('');
}

function snapToLevelTile(target: HTMLElement | null): void {
  const stage = document.querySelector<HTMLElement>('.menu-stage');
  if (!stage) return;
  if (!target || stage.scrollHeight <= stage.clientHeight + 4) {
    stage.scrollTop = 0;
    return;
  }
  const stageRect = stage.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  if (targetRect.top < stageRect.top + 8 || targetRect.bottom > stageRect.bottom - 8) {
    const nextTop =
      stage.scrollTop + (targetRect.top - stageRect.top) - (stage.clientHeight - targetRect.height) / 2;
    const top = Math.max(0, nextTop);
    if (typeof stage.scrollTo === 'function') stage.scrollTo({ top, behavior: 'auto' });
    else stage.scrollTop = top;
  }
}

export function renderJourney(_slot: number, state: GameState, journey: JourneyProgress): void {
  setText('#journeyGold', `${formatGold(state.bankedGold)} gold`);
  setText('#journeyCleared', `${journey.completedLevels.length} / ${Object.keys(battlefields).length} levels cleared`);
  renderTrophiesMenuCount(journey.trophies?.unlocked.length ?? 0);
  setText(
    '#journeyLevelNotice',
    journey.activeBattle
      ? `${getMap(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout).name} is in progress. Continue it, or end this attempt before choosing another level.`
      : '',
  );
  const resume = element<HTMLButtonElement>('#journeyResume');
  const terminal = state.phase === 'won' || state.phase === 'lost';
  resume.hidden = !journey.activeBattle && !terminal;
  resume.textContent = journey.activeBattle
    ? `Continue ${getMap(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout).name}`
    : 'View last result';
  element('#abandonBattle').hidden = !journey.activeBattle;
  const upgrades = document.querySelector<HTMLButtonElement>('#openPermanent');
  if (upgrades) upgrades.disabled = journey.activeBattle;
  let firstUnchecked: HTMLButtonElement | null = null;
  let firstUnlockedUnchecked: HTMLButtonElement | null = null;
  let activeButton: HTMLButtonElement | null = null;
  for (const button of elements<HTMLButtonElement>('[data-level]')) {
    const level = button.dataset.level as SinglePlayerLevel,
      prerequisite = levelPrerequisite(level),
      locked = !isLevelUnlocked(level, journey);
    button.disabled = journey.activeBattle || locked;
    const cleared = journey.completedLevels.includes(level);
    if (!cleared && !firstUnchecked) firstUnchecked = button;
    if (!cleared && !locked && !firstUnlockedUnchecked) firstUnlockedUnchecked = button;
    if (journey.activeBattle && level === state.activeLevel) activeButton = button;
    button.classList.toggle('level-cleared', cleared);
    button.classList.remove('level-next');
    button.querySelector('.level-number')!.textContent = cleared
      ? '✓'
      : battlefields[level].forks.length > 0
        ? '⑂'
        : '✦';
    button.setAttribute(
      'aria-label',
      `${button.querySelector('strong')!.textContent}${cleared ? ', cleared' : ''}${locked ? `, locked until ${getMap(prerequisite!).name} is cleared` : ''}${journey.activeBattle ? ', finish your current attempt first' : ''}`,
    );
  }
  const target = activeButton ?? firstUnlockedUnchecked ?? firstUnchecked;
  if (target && !journey.activeBattle) target.classList.add('level-next');
  const pageActive = document.querySelector('.menu-page[data-page="levels"]')?.classList.contains('active') ?? false;
  if (pageActive) {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => snapToLevelTile(target));
    else snapToLevelTile(target);
  }
}

export function renderContinue(readSlot: (index: number) => SlotResult): number | null {
  let latest: { slot: number; time: number } | null = null;
  for (let index = 0; index < 3; index++) {
    const read = readSlot(index);
    if (read.status === 'valid' && (!latest || read.data.savedAt > latest.time))
      latest = { slot: index, time: read.data.savedAt };
  }
  const button = element<HTMLButtonElement>('#continueJourney');
  button.hidden = latest === null;
  return latest?.slot ?? null;
}

export function renderSaveSlots(readSlot: (index: number) => SlotResult): void {
  const host = element('#saveList');
  host.replaceChildren();
  for (let index = 0; index < 3; index++) host.append(createSaveCard(index, readSlot(index)));
}

function createSaveCard(index: number, read: SlotResult): HTMLElement {
  const card = document.createElement('article');
  card.className = 'save-card';
  const label = document.createElement('span');
  label.className = 'slot';
  label.textContent = `Save slot ${index + 1}`;
  const title = document.createElement('strong');
  title.textContent =
    read.status === 'valid' ? 'Journey in progress' : read.status === 'error' ? 'Save needs attention' : 'Empty slot';
  const meta = document.createElement('small');
  if (read.status === 'valid') {
    const state = read.data.state;
    const journey = read.data.journey ?? importJourney(state);
    const totalWaves = state.defense ? waveCountForLevel(state.activeLevel) : 5;
    const current = journey.activeBattle
      ? `${getMap(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout).name} · Wave ${state.wave}${state.activeLevel === 'endless' ? '' : `/${totalWaves}`}`
      : 'Choose a level';
    const trophyCount = journey.trophies?.unlocked.length ?? 0;
    meta.textContent = `${journey.completedLevels.length} levels cleared · ${trophyCount}/${trophyList.length} trophies · ${formatGold(state.bankedGold)} gold banked · ${current} · Last played ${new Date(read.data.savedAt).toLocaleDateString()}`;
  } else {
    meta.textContent =
      read.status === 'error'
        ? read.message + ' Your stored save has been preserved.'
        : 'No journey saved in this slot yet.';
  }
  card.append(label, title, meta);
  if (read.status === 'error') {
    card.classList.add('error-card');
    if (read.recoverable) {
      const buttons = document.createElement('div');
      buttons.className = 'save-buttons';
      const recover = document.createElement('button');
      recover.dataset.recover = String(index);
      recover.textContent = 'Keep progress & reset battle';
      buttons.append(recover);
      card.append(buttons);
    }
    return card;
  }
  const buttons = document.createElement('div');
  buttons.className = 'save-buttons';
  if (read.status === 'valid') {
    const load = document.createElement('button');
    load.dataset.load = String(index);
    load.textContent = 'Continue';
    buttons.append(load);
  }
  const fresh = document.createElement('button');
  fresh.className = 'alt';
  fresh.dataset.new = String(index);
  fresh.textContent = read.status === 'valid' ? 'New journey' : 'Start journey';
  buttons.append(fresh);
  card.append(buttons);
  return card;
}

export function renderOptions(settings: Settings): void {
  element<HTMLInputElement>('#musicVolume').value = String(settings.music);
  element<HTMLInputElement>('#soundVolume').value = String(settings.sound);
  setText('#musicValue', `${settings.music}%`);
  setText('#soundValue', `${settings.sound}%`);
}

export function renderSoundToggle(settings: Settings): void {
  const label = settings.quiet ? 'Turn sound on' : 'Turn sound off';
  const button = element<HTMLButtonElement>('#sound');
  setText('#sound', '♫');
  button.setAttribute('aria-label', label);
  button.title = label;
}
