import { monsters } from '../content/monsters';
import { enemyHealthMultiplier, enemyRoster, isDefenseMonster } from '../content/enemies';
import { waves } from '../content/legacy-waves';
import type { MonsterKind } from '../game/types';
import { element } from './dom';
import { monsterPortrait } from './monster-art';

function portrait(kind: MonsterKind): HTMLImageElement {
  const image = document.createElement('img');
  image.src = monsterPortrait(kind);
  image.alt = '';
  image.draggable = false;
  return image;
}

function range(values: number[]): string {
  const low = Math.min(...values),
    high = Math.max(...values);
  return low === high ? String(low) : `${low}–${high} (varies by wave)`;
}

/** A discovered-creature catalog grid with one native, keyboard-accessible detail dialog. */
export function renderBestiary(bestiary: string[]): void {
  const host = element('#bestiaryContent');
  host.replaceChildren();
  const kinds = [...new Set(bestiary)].filter((kind): kind is MonsterKind => Object.hasOwn(monsters, kind));
  if (!kinds.length) {
    host.innerHTML =
      '<div class="empty-state"><div class="empty-icon">⌕</div><h3>No creatures recorded yet</h3><p>Your field notes are blank. Encounter and defeat new creatures during a level to uncover them here.</p></div>';
    return;
  }

  const catalog = document.createElement('section');
  catalog.className = 'bestiary-catalog';
  catalog.setAttribute('aria-labelledby', 'bestiaryHeading');
  const heading = document.createElement('h3');
  heading.id = 'bestiaryHeading';
  heading.className = 'bestiary-heading';
  heading.textContent = `${kinds.length} ${kinds.length === 1 ? 'creature' : 'creatures'}`;

  const grid = document.createElement('div');
  grid.className = 'bestiary-grid';
  grid.id = 'bestiaryGrid';
  grid.setAttribute('role', 'list');

  const dialog = document.createElement('dialog');
  dialog.className = 'creature-dialog';
  dialog.setAttribute('aria-labelledby', 'creatureName');
  dialog.innerHTML =
    '<button class="back-btn creature-close" autofocus aria-label="Close creature details">Close</button><div class="creature-portrait"></div><h2 id="creatureName"></h2><dl class="creature-stats"></dl><h3>Traits</h3><p class="creature-description"></p>';
  let opener: HTMLButtonElement | null = null;
  dialog.querySelector('button')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (event) => {
    // Let the native dialog close without also triggering the menu's Escape shortcut.
    if (event.key === 'Escape') event.stopPropagation();
    if (event.key === 'Tab') {
      event.preventDefault();
      dialog.querySelector('button')!.focus();
    }
  });
  dialog.addEventListener('close', () => opener?.focus({ preventScroll: true }));
  dialog.addEventListener('click', (event) => {
    const bounds = dialog.getBoundingClientRect();
    if (
      event.target === dialog &&
      (event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom)
    )
      dialog.close();
  });

  const cards = kinds.map((kind) => {
    const item = document.createElement('div');
    item.setAttribute('role', 'listitem');
    const card = document.createElement('button');
    card.className = 'creature-card';
    card.dataset.creature = kind;
    card.setAttribute('aria-haspopup', 'dialog');
    const name = document.createElement('strong');
    name.textContent = monsters[kind].name;
    card.append(portrait(kind), name);
    card.addEventListener('click', () => {
      opener = card;
      dialog.querySelector('.creature-portrait')!.replaceChildren(portrait(kind));
      dialog.querySelector('h2')!.textContent = monsters[kind].name;
      dialog.querySelector('.creature-description')!.textContent = monsters[kind].description;
      const stats = dialog.querySelector('dl')!;
      stats.replaceChildren();
      const legacy = waves.flat().filter((group) => group.kind === kind);
      const pairs = isDefenseMonster(kind)
        ? [
            ['Health', `${enemyRoster[kind].hp} HP`],
            ['Speed rating', String(enemyRoster[kind].rating)],
          ]
        : [
            ['Health', `${range(legacy.map((group) => group.hp * enemyHealthMultiplier))} HP`],
            ['Speed', range(legacy.map((group) => group.spd))],
          ];
      for (const [label, value] of pairs) {
        const term = document.createElement('dt'),
          definition = document.createElement('dd');
        term.textContent = label;
        definition.textContent = value;
        stats.append(term, definition);
      }
      dialog.showModal();
    });
    item.append(card);
    grid.append(item);
    return card;
  });

  grid.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const focused = cards.indexOf(document.activeElement as HTMLButtonElement);
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? cards.length - 1
          : Math.max(0, Math.min(cards.length - 1, focused + (event.key === 'ArrowRight' ? 1 : -1)));
    cards[index].focus();
  });

  catalog.append(heading, grid);
  host.append(catalog, dialog);
}
