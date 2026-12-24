import { monsterPortrait } from './monster-art';
import { attr, node, setPortrait } from './svg';
import type { EnemySprite } from './battle-view-model';

const enemyMarkup =
  '<ellipse cy="9" rx="12" ry="4" fill="#263324" opacity=".35"/><image class="enemy-icon" x="-12" y="-14" width="24" height="24" preserveAspectRatio="xMidYMid meet"/><rect x="-11" y="-19" width="22" height="3" rx="1.5" fill="#433e35"/><rect class="health" x="-11" y="-19" height="3" rx="1.5" fill="#cd6651"/><g class="frozen" visibility="hidden"><polygon points="0,-16 12,-8 12,6 0,13 -12,6 -12,-8" fill="#7ce3f4" fill-opacity=".28" stroke="#b9f7ff" stroke-width="1.6" stroke-linejoin="round"/><path d="M-8,-6L0,-13L8,-6M-9,4L0,10L9,4M-5,-2L-1,-6M4,2L7,-1" fill="none" stroke="#e9fdff" stroke-width="1.1" stroke-linecap="round" opacity=".9"/></g>';

export function createEnemySprite(enemy: EnemySprite): SVGElement {
  const group = node('g', enemyMarkup);
  attr(group, 'data-appearance', enemy.appearance);
  setPortrait(group.querySelector('.enemy-icon')!, monsterPortrait(enemy.kind));
  const title = node('title');
  title.textContent = enemy.name;
  group.append(title);
  if (enemy.showName) {
    const label = node('text');
    label.textContent = enemy.name;
    attr(label, 'y', -25);
    attr(label, 'text-anchor', 'middle');
    attr(label, 'font-size', 9);
    attr(label, 'fill', '#fff1cf');
    group.append(label);
  }
  return group;
}

export function updateEnemySprite(group: SVGElement, enemy: EnemySprite): void {
  attr(group, 'transform', `translate(${enemy.x} ${enemy.y})`);
  attr(group.querySelector('.health')!, 'width', enemy.hpWidth);
  attr(group.querySelector('.frozen')!, 'visibility', enemy.frozen ? 'visible' : 'hidden');
  attr(group, 'opacity', enemy.opacity);
}

export function enemySpriteStale(group: Element, enemy: EnemySprite): boolean {
  return group.getAttribute('data-appearance') !== enemy.appearance;
}
