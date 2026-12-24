import { dragonForms } from '../content/dragon-forms';
import type { DragonForm, DragonType } from '../game/types';
import type { PlacedTowerView } from './battle-view-model';
import { attr, node } from './svg';

interface TrackedTower {
  level: number;
  type: DragonType;
  form?: DragonForm;
}

interface UpgradeBurst {
  id: number;
  x: number;
  y: number;
  color: string;
  label: string;
  evolved: boolean;
  startAt: number;
  duration: number;
}

const rayAngles = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
const sparkleSeeds = [
  { x: -14, y: -6, delay: 0 },
  { x: 14, y: -8, delay: 0.08 },
  { x: -9, y: -16, delay: 0.14 },
  { x: 10, y: -15, delay: 0.04 },
  { x: -18, y: 4, delay: 0.12 },
  { x: 17, y: 3, delay: 0.18 },
];

const upgradeMarkup = `<circle class="upg-wash"/>
  <circle class="upg-ring-outer" fill="none"/>
  <circle class="upg-ring-inner" fill="none" stroke="#fff6cc"/>
  <g class="upg-rays">${rayAngles.map((_, i) => `<line class="upg-ray" data-ray="${i}" stroke-linecap="round"/>`).join('')}</g>
  ${sparkleSeeds.map((_, i) => `<polygon class="upg-sparkle" data-sparkle="${i}" points="0,-3.5 2.5,0 0,3.5 -2.5,0"/>`).join('')}
  <text class="upg-label" text-anchor="middle" font-size="10" font-weight="700" stroke="#182019" stroke-width="2.4" paint-order="stroke"/>`;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export class TowerUpgradeLayer {
  private prevTowers = new Map<number, TrackedTower>();
  private bursts: UpgradeBurst[] = [];
  private nodes = new Map<number, SVGElement>();
  private nextId = 1;
  private initialized = false;

  sync(towers: readonly PlacedTowerView[], host: Element): void {
    const now = nowMs();
    if (!this.initialized) {
      this.initialized = true;
      this.recordTowers(towers);
      return;
    }

    for (const tower of towers) {
      const prev = this.prevTowers.get(tower.index);
      if (!prev) continue;
      const leveledUp = tower.level > prev.level && tower.type === prev.type;
      const evolved = tower.form !== undefined && tower.form !== prev.form;
      if (!leveledUp && !evolved) continue;
      const formName = tower.form ? dragonForms[tower.form].name : '';
      this.bursts.push({
        id: this.nextId++,
        x: tower.x,
        y: tower.y,
        color: evolved ? tower.color : '#f3cf73',
        label: evolved ? `${formName}!` : `LV ${tower.level}`,
        evolved,
        startAt: now,
        duration: evolved ? 720 : 560,
      });
    }

    this.recordTowers(towers);
    this.bursts = this.bursts.filter((b) => now - b.startAt < b.duration);
    this.render(host, now);
  }

  clear(): void {
    this.prevTowers.clear();
    this.bursts = [];
    this.initialized = false;
    for (const el of this.nodes.values()) el.remove();
    this.nodes.clear();
  }

  private recordTowers(towers: readonly PlacedTowerView[]): void {
    this.prevTowers.clear();
    for (const tower of towers) {
      this.prevTowers.set(tower.index, {
        level: tower.level,
        type: tower.type,
        form: tower.form,
      });
    }
  }

  private render(host: Element, now: number): void {
    const active = new Set<number>();
    for (const burst of this.bursts) {
      active.add(burst.id);
      let el = this.nodes.get(burst.id);
      if (!el || !el.isConnected) {
        el = node('g', upgradeMarkup);
        el.setAttribute('pointer-events', 'none');
        const label = el.querySelector('.upg-label');
        if (label) label.textContent = burst.label;
        this.nodes.set(burst.id, el);
        host.append(el);
      }
      this.updateBurst(el, burst, now);
    }
    for (const [id, el] of this.nodes) {
      if (!active.has(id)) {
        el.remove();
        this.nodes.delete(id);
      }
    }
  }

  private updateBurst(group: SVGElement, burst: UpgradeBurst, now: number): void {
    const t = Math.max(0, Math.min(1, (now - burst.startAt) / burst.duration));
    const fade = 1 - t;
    const easeOut = 1 - Math.pow(fade, 2);
    const maxR = burst.evolved ? 52 : 40;
    attr(group, 'transform', `translate(${burst.x.toFixed(1)} ${burst.y.toFixed(1)})`);

    const wash = group.querySelector('.upg-wash');
    if (wash) {
      attr(wash, 'r', (16 + maxR * 0.55 * easeOut).toFixed(1));
      attr(wash, 'fill', burst.color);
      attr(wash, 'opacity', (0.3 * fade).toFixed(3));
    }

    const outer = group.querySelector('.upg-ring-outer');
    if (outer) {
      attr(outer, 'r', (15 + maxR * 0.8 * easeOut).toFixed(1));
      attr(outer, 'stroke', burst.color);
      attr(outer, 'stroke-width', (1.2 + 3.4 * fade).toFixed(2));
      attr(outer, 'opacity', (0.95 * fade).toFixed(3));
    }

    const inner = group.querySelector('.upg-ring-inner');
    if (inner) {
      attr(inner, 'r', (11 + maxR * 0.52 * t).toFixed(1));
      attr(inner, 'stroke-width', (0.8 + 1.8 * fade).toFixed(2));
      attr(inner, 'opacity', (0.82 * fade).toFixed(3));
    }

    this.updateDetails(group, burst, t, fade, maxR);
  }

  private updateDetails(group: SVGElement, burst: UpgradeBurst, t: number, fade: number, maxR: number): void {
    const rays = group.querySelector('.upg-rays');
    if (rays) {
      attr(rays, 'transform', `rotate(${(t * (burst.evolved ? 75 : 45)).toFixed(1)})`);
      rayAngles.forEach((angle, i) => {
        const ray = rays.querySelector(`[data-ray="${i}"]`);
        if (!ray) return;
        const r0 = 13 + maxR * 0.25 * t;
        const r1 = 19 + maxR * 0.72 * t;
        attr(ray, 'x1', (Math.cos(angle) * r0).toFixed(1));
        attr(ray, 'y1', (Math.sin(angle) * r0).toFixed(1));
        attr(ray, 'x2', (Math.cos(angle) * r1).toFixed(1));
        attr(ray, 'y2', (Math.sin(angle) * r1).toFixed(1));
        attr(ray, 'stroke', i % 2 === 0 ? '#fff5be' : burst.color);
        attr(ray, 'stroke-width', (1 + 1.6 * fade).toFixed(2));
        attr(ray, 'opacity', (0.88 * fade).toFixed(3));
      });
    }

    sparkleSeeds.forEach((s, i) => {
      const sp = group.querySelector(`[data-sparkle="${i}"]`);
      if (!sp) return;
      const st = Math.max(0, Math.min(1, (t - s.delay) / (1 - s.delay)));
      const sf = 1 - st;
      attr(
        sp,
        'transform',
        `translate(${(s.x * (1 + 0.3 * st)).toFixed(1)} ${(s.y - 24 * st).toFixed(1)}) scale(${(0.5 + 0.7 * sf).toFixed(2)})`,
      );
      attr(sp, 'fill', i % 2 === 0 ? '#fff7cc' : burst.color);
      attr(sp, 'opacity', (st > 0 ? 0.95 * sf : 0).toFixed(3));
    });

    const label = group.querySelector('.upg-label');
    if (label) {
      const labelFade = Math.min(1, t * 5) * Math.min(1, fade * 2.2);
      attr(label, 'y', (-22 - 15 * t).toFixed(1));
      attr(label, 'fill', burst.evolved ? '#ffffff' : '#ffe89c');
      attr(label, 'opacity', labelFade.toFixed(3));
    }
  }
}
