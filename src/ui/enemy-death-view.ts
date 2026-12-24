import { enemyRoster, isDefenseMonster } from '../content/enemies';
import type { GameState, MonsterKind } from '../game/types';
import type { EnemySprite } from './battle-view-model';
import { monsterPortrait } from './monster-art';
import { attr, node, setPortrait } from './svg';

interface TrackedEnemy {
  id: number;
  kind: MonsterKind;
  x: number;
  y: number;
  progress: number;
  maxHp: number;
}

interface DeathBurst {
  id: number;
  x: number;
  y: number;
  color: string;
  portrait: string;
  boss: boolean;
  remaining: number;
  total: number;
}

const puffAngles = [0.2, 1.45, 2.7, 3.95, 5.2];
const sparkAngles = [0, 1.05, 2.1, 3.14, 4.19, 5.24];

const deathMarkup = `<circle class="death-ring" fill="none"/>
  <circle class="death-flash" fill="#fff3d1"/>
  <image class="death-ghost" x="-12" y="-14" width="24" height="24" preserveAspectRatio="xMidYMid meet"/>
  ${puffAngles.map((_, i) => `<circle class="death-puff" data-puff="${i}"/>`).join('')}
  ${sparkAngles.map((_, i) => `<line class="death-spark" data-spark="${i}" stroke-linecap="round"/>`).join('')}
  <polygon class="death-mote" points="0,-4 3.2,0 0,4 -3.2,0" fill="#ffe082" stroke="#fff6cf" stroke-width="0.6"/>`;

function enemyColor(kind: MonsterKind): string {
  return isDefenseMonster(kind) ? enemyRoster[kind].color : '#c26b54';
}

export class EnemyDeathLayer {
  private prevEnemies = new Map<number, TrackedEnemy>();
  private bursts: DeathBurst[] = [];
  private nodes = new Map<number, SVGElement>();
  private nextId = 1;
  private lastSimTime = 0;
  private lastKilled = 0;
  private initialized = false;

  sync(state: GameState, sprites: readonly EnemySprite[], host: Element): void {
    const simTime = state.simulationTime;
    const reset = !this.initialized || simTime < this.lastSimTime || state.enemiesKilled < this.lastKilled;
    if (reset) {
      this.clear();
      this.initialized = true;
      this.lastSimTime = simTime;
      this.lastKilled = state.enemiesKilled;
      this.recordEnemies(state, sprites);
      return;
    }

    const dt = simTime - this.lastSimTime;
    this.lastSimTime = simTime;
    const kills = Math.max(0, state.enemiesKilled - this.lastKilled);
    this.lastKilled = state.enemiesKilled;

    if (kills > 0 && dt > 0) this.spawnDeaths(sprites, kills);
    if (dt > 0) this.advance(dt);
    this.recordEnemies(state, sprites);
    this.render(host);
  }

  clear(): void {
    this.prevEnemies.clear();
    this.bursts = [];
    this.initialized = false;
    for (const el of this.nodes.values()) el.remove();
    this.nodes.clear();
  }

  private recordEnemies(state: GameState, sprites: readonly EnemySprite[]): void {
    this.prevEnemies.clear();
    const byId = new Map(state.enemies.map((e) => [e.id, e]));
    for (const sprite of sprites) {
      const raw = byId.get(sprite.id);
      this.prevEnemies.set(sprite.id, {
        id: sprite.id,
        kind: sprite.kind,
        x: sprite.x,
        y: sprite.y,
        progress: raw?.progress ?? 0,
        maxHp: raw?.max ?? 50,
      });
    }
  }

  private spawnDeaths(sprites: readonly EnemySprite[], kills: number): void {
    const liveIds = new Set(sprites.map((s) => s.id));
    const missing = [...this.prevEnemies.values()]
      .filter((enemy) => !liveIds.has(enemy.id))
      .sort((a, b) => a.progress - b.progress);
    const count = Math.min(kills, missing.length);
    for (let i = 0; i < count; i++) {
      if (this.bursts.length >= 24) break;
      const enemy = missing[i];
      const boss = enemy.maxHp >= 140;
      const total = boss ? 520 : 380;
      this.bursts.push({
        id: this.nextId++,
        x: enemy.x,
        y: enemy.y,
        color: enemyColor(enemy.kind),
        portrait: monsterPortrait(enemy.kind),
        boss,
        remaining: total,
        total,
      });
    }
  }

  private advance(dt: number): void {
    for (const burst of this.bursts) burst.remaining -= dt;
    this.bursts = this.bursts.filter((b) => b.remaining > 0);
  }

  private render(host: Element): void {
    const active = new Set<number>();
    for (const burst of this.bursts) {
      active.add(burst.id);
      let el = this.nodes.get(burst.id);
      if (!el || !el.isConnected) {
        el = node('g', deathMarkup);
        el.setAttribute('pointer-events', 'none');
        const ghost = el.querySelector('.death-ghost');
        if (ghost) setPortrait(ghost, burst.portrait);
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

  private updateBurst(group: SVGElement, burst: DeathBurst): void {
    const t = 1 - Math.max(0, Math.min(1, burst.remaining / burst.total));
    const fade = 1 - t;
    const scale = burst.boss ? 1.45 : 1;
    attr(group, 'transform', `translate(${burst.x.toFixed(1)} ${burst.y.toFixed(1)})`);

    const ring = group.querySelector('.death-ring');
    if (ring) {
      attr(ring, 'r', ((6 + 22 * (1 - Math.pow(fade, 2))) * scale).toFixed(1));
      attr(ring, 'stroke', burst.boss ? '#ffcf70' : burst.color);
      attr(ring, 'stroke-width', (0.9 + 2.4 * fade).toFixed(2));
      attr(ring, 'opacity', (0.88 * fade).toFixed(3));
    }

    const flash = group.querySelector('.death-flash');
    if (flash) {
      const flashFade = Math.max(0, 1 - t * 2.4);
      attr(flash, 'r', ((8 + 10 * t) * scale).toFixed(1));
      attr(flash, 'opacity', (0.65 * flashFade).toFixed(3));
    }

    const ghost = group.querySelector('.death-ghost');
    if (ghost) {
      const ghostFade = Math.max(0, 1 - t * 1.9);
      const shrink = 1 - 0.55 * Math.min(1, t * 1.6);
      attr(ghost, 'transform', `translate(0 ${(-10 * t).toFixed(1)}) scale(${shrink.toFixed(2)})`);
      attr(ghost, 'opacity', (0.85 * ghostFade).toFixed(3));
    }

    this.updateParticles(group, burst, t, fade, scale);
  }

  private updateParticles(group: SVGElement, burst: DeathBurst, t: number, fade: number, scale: number): void {
    puffAngles.forEach((angle, i) => {
      const puff = group.querySelector(`[data-puff="${i}"]`);
      if (!puff) return;
      const dist = (4 + 14 * t) * scale;
      attr(puff, 'cx', (Math.cos(angle) * dist).toFixed(1));
      attr(puff, 'cy', (Math.sin(angle) * dist - 8 * t).toFixed(1));
      attr(puff, 'r', ((3.2 + 4.8 * t) * scale).toFixed(1));
      attr(puff, 'fill', i % 2 === 0 ? burst.color : '#42493f');
      attr(puff, 'opacity', (0.62 * fade).toFixed(3));
    });

    sparkAngles.forEach((angle, i) => {
      const spark = group.querySelector(`[data-spark="${i}"]`);
      if (!spark) return;
      const a = angle + (burst.id % 5) * 0.25;
      const r0 = (4 + 14 * t) * scale;
      const r1 = (7 + 21 * t) * scale;
      attr(spark, 'x1', (Math.cos(a) * r0).toFixed(1));
      attr(spark, 'y1', (Math.sin(a) * r0).toFixed(1));
      attr(spark, 'x2', (Math.cos(a) * r1).toFixed(1));
      attr(spark, 'y2', (Math.sin(a) * r1).toFixed(1));
      attr(spark, 'stroke', i % 2 === 0 ? '#ffe59c' : burst.color);
      attr(spark, 'stroke-width', (0.9 + 1.4 * fade).toFixed(2));
      attr(spark, 'opacity', (0.88 * fade).toFixed(3));
    });

    const mote = group.querySelector('.death-mote');
    if (mote) {
      const moteY = -12 - 18 * t;
      attr(mote, 'transform', `translate(0 ${moteY.toFixed(1)}) scale(${(0.8 + 0.35 * fade).toFixed(2)})`);
      attr(mote, 'opacity', (0.95 * fade).toFixed(3));
    }
  }
}
