import { dragons } from '../content/catalog';
import type { GameState, Point, Projectile } from '../game/types';
import { attr, node } from './svg';

export type BurstKind = 'ice' | 'poison' | 'chain' | 'fire';

function projectileKind(shot: Projectile): BurstKind {
  if (shot.effect?.kind === 'chain') return 'chain';
  if (shot.dragon === 'ice') return 'ice';
  if (shot.dragon === 'poison') return 'poison';
  return 'fire';
}

function projectileMarkup(shot: Projectile, color: string): string {
  const kind = projectileKind(shot);
  if (kind === 'chain') {
    return `<polygon class="shot-trail" points="-13,-2.5 0,-1.5 0,1.5 -13,2.5" fill="${color}" opacity="0.5"/>
      <circle class="shot-glow" r="6" fill="${color}" opacity="0.34"/>
      <polygon class="shot-spark" points="0,-5.5 1.8,-1.8 5.5,0 1.8,1.8 0,5.5 -1.8,1.8 -5.5,0 -1.8,-1.8" fill="#d9ffff" stroke="${color}" stroke-width="0.9"/>`;
  }
  if (kind === 'ice') {
    return `<polygon class="shot-trail" points="-15,-2.2 0,-1.2 0,1.2 -15,2.2" fill="#aef2ff" opacity="0.48"/>
      <circle class="shot-glow" r="5.5" fill="${color}" opacity="0.3"/>
      <polygon points="7,0 -1,-4.2 -5,0 -1,4.2" fill="${color}" stroke="#e9fbff" stroke-width="1" stroke-linejoin="round"/>
      <polygon points="6,0 0,-2 -2.5,0 0,2" fill="#e9fbff" opacity="0.85"/>`;
  }
  if (kind === 'poison') {
    const isAcid = shot.effect?.kind === 'poison';
    const highlight = isAcid ? '#e5ffad' : '#fff2b8';
    return `<polygon class="shot-trail" points="-13,-2.2 0,-1.2 0,1.2 -13,2.2" fill="${color}" opacity="0.52"/>
      <circle class="shot-glow" r="5" fill="${color}" opacity="0.28"/>
      <polygon points="7,0 -2.5,-3.6 -5.5,-1.5 -3.5,0 -5.5,1.5 -2.5,3.6" fill="${color}" stroke="${highlight}" stroke-width="0.9" stroke-linejoin="round"/>
      <circle cx="1.5" r="1.6" fill="${highlight}"/>`;
  }
  return `<polygon class="shot-trail" points="-14,-2.6 0,-1.4 0,1.4 -14,2.6" fill="#ff9d47" opacity="0.58"/>
    <circle class="shot-glow" r="5.5" fill="${color}" opacity="0.32"/>
    <polygon points="7,0 -1,-4 -5,0 -1,4" fill="${color}" stroke="#fff0b8" stroke-width="1"/>
    <circle cx="1.5" r="2" fill="#fff4c4"/>`;
}

export function createProjectileSprite(shot: Projectile): SVGElement {
  const color = shot.color ?? dragons[shot.dragon].color;
  const group = node('g', projectileMarkup(shot, color));
  group.setAttribute('pointer-events', 'none');
  group.dataset.angle = '0';
  return group;
}

export function updateProjectileSprite(
  group: SVGElement,
  shot: Projectile,
  previous: Point | undefined,
  simTime: number,
): void {
  let angle = Number(group.dataset.angle ?? 0);
  if (previous) {
    const dx = shot.x - previous.x;
    const dy = shot.y - previous.y;
    if (Math.hypot(dx, dy) > 0.05) {
      angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      group.dataset.angle = angle.toFixed(1);
    }
  }
  attr(group, 'transform', `translate(${shot.x.toFixed(1)} ${shot.y.toFixed(1)}) rotate(${angle.toFixed(1)})`);
  const spark = group.querySelector('.shot-spark');
  if (spark) attr(spark, 'transform', `rotate(${((simTime * 0.45) % 360).toFixed(1)})`);
}

interface Burst {
  id: number;
  x: number;
  y: number;
  color: string;
  kind: BurstKind;
  remaining: number;
  total: number;
}

interface TrackedShot {
  x: number;
  y: number;
  color: string;
  kind: BurstKind;
}

const burstMarkup = `<circle class="burst-ring" fill="none"/>
  ${Array.from({ length: 5 }, (_, i) => `<line class="burst-ray" data-ray="${i}" stroke-linecap="round"/>`).join('')}`;

export class ProjectileBurstLayer {
  private prevShots = new Map<number, TrackedShot>();
  private bursts: Burst[] = [];
  private nodes = new Map<number, SVGElement>();
  private nextId = 1;
  private lastSimTime = 0;

  sync(state: GameState, host: Element): void {
    const simTime = state.simulationTime;
    const dt = simTime >= this.lastSimTime ? simTime - this.lastSimTime : 0;
    if (simTime < this.lastSimTime) this.clear();
    this.lastSimTime = simTime;

    if (state.phase === 'battle' && dt > 0) this.spawnBursts(state.projectiles, dt);
    this.recordShots(state.projectiles);
    this.renderBursts(host);
  }

  private spawnBursts(projectiles: readonly Projectile[], dt: number): void {
    const currentIds = new Set(projectiles.map((p) => p.id));
    for (const [id, prev] of this.prevShots) {
      if (currentIds.has(id) || this.bursts.length >= 24) continue;
      this.bursts.push({ id: this.nextId++, ...prev, remaining: 180, total: 180 });
    }
    for (const burst of this.bursts) burst.remaining -= dt;
    this.bursts = this.bursts.filter((b) => b.remaining > 0);
  }

  private recordShots(projectiles: readonly Projectile[]): void {
    this.prevShots.clear();
    for (const shot of projectiles) {
      this.prevShots.set(shot.id, {
        x: shot.x,
        y: shot.y,
        color: shot.color ?? dragons[shot.dragon].color,
        kind: projectileKind(shot),
      });
    }
  }

  private renderBursts(host: Element): void {
    const active = new Set<number>();
    for (const burst of this.bursts) {
      active.add(burst.id);
      let el = this.nodes.get(burst.id);
      if (!el || !el.isConnected) {
        el = node('g', burstMarkup);
        el.setAttribute('pointer-events', 'none');
        this.nodes.set(burst.id, el);
        host.append(el);
      }
      this.updateBurst(el, burst);
    }
    for (const [id, el] of this.nodes) {
      if (!active.has(id)) {
        el.remove();
        this.nodes.delete(id);
      }
    }
  }

  clear(): void {
    this.prevShots.clear();
    this.bursts = [];
    for (const el of this.nodes.values()) el.remove();
    this.nodes.clear();
  }

  private updateBurst(group: SVGElement, burst: Burst): void {
    const progress = 1 - Math.max(0, Math.min(1, burst.remaining / burst.total));
    const fade = 1 - progress;
    const maxR = burst.kind === 'chain' ? 16 : 13;
    const ring = group.querySelector('.burst-ring');
    if (ring) {
      attr(ring, 'cx', burst.x.toFixed(1));
      attr(ring, 'cy', burst.y.toFixed(1));
      attr(ring, 'r', (3 + maxR * progress).toFixed(1));
      attr(ring, 'stroke', burst.color);
      attr(ring, 'stroke-width', (0.8 + 1.8 * fade).toFixed(2));
      attr(ring, 'opacity', (0.82 * fade).toFixed(3));
    }
    const accent = burst.kind === 'ice' ? '#e6fbff' : burst.kind === 'chain' ? '#e8ffff' : '#fff3c4';
    for (let i = 0; i < 5; i++) {
      const ray = group.querySelector(`[data-ray="${i}"]`);
      if (!ray) continue;
      const angle = (i * Math.PI * 2) / 5 + (burst.id % 7) * 0.4;
      const r0 = 2 + maxR * 0.45 * progress;
      const r1 = 5 + maxR * 0.95 * progress;
      attr(ray, 'x1', (burst.x + Math.cos(angle) * r0).toFixed(1));
      attr(ray, 'y1', (burst.y + Math.sin(angle) * r0).toFixed(1));
      attr(ray, 'x2', (burst.x + Math.cos(angle) * r1).toFixed(1));
      attr(ray, 'y2', (burst.y + Math.sin(angle) * r1).toFixed(1));
      attr(ray, 'stroke', i % 2 === 0 ? accent : burst.color);
      attr(ray, 'stroke-width', (0.9 + 1.4 * fade).toFixed(2));
      attr(ray, 'opacity', (0.9 * fade).toFixed(3));
    }
  }
}
