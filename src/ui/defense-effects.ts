import { getMap } from '../content/catalog';
import { dragonForms } from '../content/dragon-forms';
import { formTargetable, traceCurvedMapBeam } from '../game/evolution-combat';
import { entityPosition, towerPosition } from '../game/geometry';
import type { GameState, Point } from '../game/types';
import { element } from './dom';
import { visualEnemyPositions } from './enemy-layout';
import {
  defaultVisualDuration,
  renderBeam,
  renderChainLightning,
  renderCurvedBeam,
  renderDragonAreaEffect,
} from './dragon-attack-effects';
import { node, renderFireRainSpell, renderIceSpell, renderPoisonSpell, renderSpellPreview } from './spell-effects';

function mapEdgeEndpoint(state: GameState, origin: Point, target: Point): Point {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { ...origin };
  const dirX = dx / distance;
  const dirY = dy / distance;
  const geometry = getMap(state.activeLevel, state.defense?.ruleset, state.defense?.mobileLayout);
  let furthest = Number.POSITIVE_INFINITY;
  if (dirX !== 0)
    for (const boundary of [0, geometry.width]) {
      const candidate = (boundary - origin.x) / dirX;
      if (Number.isFinite(candidate) && candidate > 0 && candidate < furthest) furthest = candidate;
    }
  if (dirY !== 0)
    for (const boundary of [0, geometry.height]) {
      const candidate = (boundary - origin.y) / dirY;
      if (Number.isFinite(candidate) && candidate < furthest && candidate > 0) furthest = candidate;
    }
  return Number.isFinite(furthest) ? { x: origin.x + dirX * furthest, y: origin.y + dirY * furthest } : { ...target };
}

/** Retained effect nodes: no frame-by-frame SVG reconstruction. */
export class DefenseEffects {
  private nodes = new Map<string, SVGElement>();
  private visualTotals = new Map<number, number>();

  render(state: GameState): void {
    const active = new Set<string>();
    const root = element('#effects');
    const simTime = state.simulationTime;

    const use = <T extends SVGElement = SVGElement>(id: string, tag: string, markup = ''): T => {
      active.add(id);
      let el = this.nodes.get(id);
      if (!el || !el.isConnected) {
        el = node(tag, markup);
        el.setAttribute('pointer-events', 'none');
        this.nodes.set(id, el);
        root.append(el);
      }
      return el as T;
    };

    if (state.defense) {
      this.renderBeams(state, use, simTime);
      this.renderVisuals(state, use, simTime);
      const preview = state.defense.preview;
      if (state.defense.targeting && preview) renderSpellPreview(use, state.defense.targeting, preview, simTime);
    }

    for (const [id, el] of this.nodes)
      if (!active.has(id)) {
        el.remove();
        this.nodes.delete(id);
      }
  }

  private renderBeams(
    state: GameState,
    use: <T extends SVGElement = SVGElement>(id: string, tag: string, markup?: string) => T,
    simTime: number,
  ): void {
    const enemyPositions = visualEnemyPositions(state);
    const resolvePoint = (enemy: GameState['enemies'][number]): Point => {
      const visual = enemyPositions.get(enemy.id);
      if (visual) return visual;
      const [x, y] = entityPosition(state, enemy);
      return { x, y };
    };
    state.towers.forEach((t, i) => {
      if (!t?.beamIds || state.phase !== 'battle') return;
      const p = towerPosition(state, i);
      if (t.evolution?.form === 'white' && t.beamIds.length) {
        const target = state.enemies.find((enemy) => enemy.id === t.beamIds?.[0]);
        if (!target || !state.defense) return;
        const origin = { x: p.x, y: p.y - 18 };
        if (state.defense.formUpgrades?.includes('white')) {
          const geometry = getMap(state.activeLevel, state.defense.ruleset, state.defense.mobileLayout);
          const candidates = state.enemies
            .filter(formTargetable)
            .map((enemy) => ({ id: enemy.id, point: resolvePoint(enemy) }));
          const trace = traceCurvedMapBeam(origin, resolvePoint(target), candidates, geometry);
          renderCurvedBeam(use, `curved-beam-${i}`, trace.points, dragonForms.white.color, simTime);
          return;
        }
        const endpoint = mapEdgeEndpoint(state, origin, resolvePoint(target));
        renderBeam(
          use,
          {
            id: `map-beam-${i}`,
            x1: origin.x,
            y1: origin.y,
            x2: endpoint.x,
            y2: endpoint.y,
            color: dragonForms.white.color,
            variant: 'mapBeam',
          },
          simTime,
        );
        return;
      }
      const color = t.evolution ? dragonForms[t.evolution.form].color : '#ee7959';
      const variant =
        t.evolution?.form === 'bloodRed' ? 'focus' : t.evolution?.form === 'black' ? 'shadow' : 'standard';
      for (const id of t.beamIds) {
        const enemy = state.enemies.find((e) => e.id === id);
        if (!enemy) continue;
        const point = resolvePoint(enemy);
        renderBeam(
          use,
          { id: `beam-${i}-${id}`, x1: p.x, y1: p.y - 18, x2: point.x, y2: point.y, color, variant },
          simTime,
        );
      }
    });
  }

  private renderVisuals(
    state: GameState,
    use: <T extends SVGElement = SVGElement>(id: string, tag: string, markup?: string) => T,
    simTime: number,
  ): void {
    const visuals = state.defense?.visuals ?? [];
    const liveIds = new Set(visuals.map((v) => v.id));
    for (const id of this.visualTotals.keys()) if (!liveIds.has(id)) this.visualTotals.delete(id);

    for (const effect of visuals) {
      const total = Math.max(this.visualTotals.get(effect.id) ?? defaultVisualDuration(effect), effect.remaining);
      this.visualTotals.set(effect.id, total);

      if (effect.shape === 'chain') {
        renderChainLightning(use, effect, simTime);
      } else if (effect.shape) {
        renderDragonAreaEffect(use, effect, simTime, total);
      } else if (effect.kind === 'fire') {
        renderFireRainSpell(use, effect);
      } else if (effect.kind === 'poison') {
        renderPoisonSpell(use, effect, simTime);
      } else if (effect.kind === 'ice') {
        renderIceSpell(use, effect, simTime, total);
      }
    }
  }
}
