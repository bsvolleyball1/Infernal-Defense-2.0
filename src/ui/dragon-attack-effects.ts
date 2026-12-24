import { defenseRules } from '../content/defense-rules';
import type { Point } from '../game/types';
import type { DefenseVisual, EffectNodeFn } from './spell-effects';
import { attr } from './svg';

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const beamMarkup = `<line class="beam-glow" stroke-linecap="round"/>
  <line class="beam-stream" stroke-linecap="round"/>
  <line class="beam-core" stroke="#fff9e6" stroke-linecap="round"/>
  <circle class="beam-muzzle"/>
  <circle class="beam-hit"/>
  <circle class="beam-focus-ring" fill="none"/>`;

const curvedBeamMarkup = `<path class="beam-glow" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="beam-stream" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="beam-core" fill="none" stroke="#fff9e6" stroke-linecap="round" stroke-linejoin="round"/>
  <circle class="beam-muzzle"/>
  <circle class="beam-hit"/>`;

const chainMarkup = `<polyline class="chain-glow" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <polyline class="chain-core" fill="none" stroke="#eaffff" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="chain-nodes" fill="none" stroke-width="1.8"/>`;

const coneMarkup = `<polygon class="cone-outer"/>
  <polygon class="cone-inner"/>
  <line class="cone-ray" data-ray="0" stroke-linecap="round"/>
  <line class="cone-ray" data-ray="1" stroke-linecap="round"/>
  <line class="cone-ray" data-ray="2" stroke-linecap="round"/>
  ${Array.from({ length: 5 }, (_, i) => `<circle class="cone-mote" data-mote="${i}" fill="#f5dbff"/>`).join('')}`;

const waveMarkup = `<circle class="wave-wash"/>
  <circle class="wave-outer" fill="none"/>
  <circle class="wave-inner" fill="none" stroke="#ffe09c"/>
  ${Array.from({ length: 8 }, (_, i) => `<line class="wave-spark" data-spark="${i}" stroke="#ffd68a" stroke-linecap="round"/>`).join('')}`;

const explosionMarkup = `<circle class="exp-flash" fill="#fff2be"/>
  <polygon class="exp-star"/>
  <circle class="exp-ring" fill="none"/>
  ${Array.from({ length: 6 }, (_, i) => `<circle class="exp-ember" data-ember="${i}" fill="#ffd27d"/>`).join('')}`;

const tarMarkup = `<circle class="tar-pool" fill="#231f2b"/>
  <circle class="tar-rim" fill="none" stroke="#766d84"/>
  ${Array.from({ length: 8 }, (_, i) => `<circle class="tar-drop" data-drop="${i}" fill="#352f40" stroke="#6c637a" stroke-width="0.9"/>`).join('')}
  ${Array.from({ length: 4 }, (_, i) => `<circle class="tar-bubble" data-bubble="${i}" fill="#6e657d"/>`).join('')}`;

const sunMarkup = `<circle class="sun-glow" fill="#ffe794"/>
  <circle class="sun-ring" fill="none"/>
  <g class="sun-rays">${Array.from({ length: 10 }, (_, i) => `<line class="sun-ray" data-ray="${i}" stroke="#ffe694" stroke-linecap="round"/>`).join('')}</g>`;

const disableMarkup = `<line class="disable-glow" stroke-linecap="round"/>
  <line class="disable-core" stroke="#ffe2f1" stroke-linecap="round"/>
  <polygon class="disable-hex" fill="#ee78ae"/>
  <circle class="disable-ring" fill="none" stroke="#ffd2e9"/>`;

export interface BeamStyle {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  variant: 'standard' | 'focus' | 'mapBeam' | 'shadow';
  thickness?: number;
}

function updateBeamFlares(group: SVGGElement, beam: BeamStyle, simTime: number, pulse: number): void {
  const isMap = beam.variant === 'mapBeam';
  const isFocus = beam.variant === 'focus';
  const isShadow = beam.variant === 'shadow';
  const muzzle = group.querySelector('.beam-muzzle');
  const hit = group.querySelector('.beam-hit');
  const focusRing = group.querySelector('.beam-focus-ring');
  const scale = beam.thickness ?? 1;
  if (muzzle) {
    attr(muzzle, 'cx', beam.x1.toFixed(1));
    attr(muzzle, 'cy', beam.y1.toFixed(1));
    attr(muzzle, 'r', (((isMap ? 6 : isShadow ? 4.8 : 4) + 1.2 * pulse) * scale).toFixed(2));
    attr(muzzle, 'fill', isMap ? '#ffffff' : isShadow ? '#15101d' : beam.color);
    attr(muzzle, 'opacity', isShadow ? 0.92 : 0.85);
  }
  if (hit) {
    attr(hit, 'cx', beam.x2.toFixed(1));
    attr(hit, 'cy', beam.y2.toFixed(1));
    attr(hit, 'r', (((isFocus ? 6.2 : isShadow ? 5.2 : 4.6) + 1.5 * Math.cos(simTime * 0.032)) * scale).toFixed(2));
    attr(hit, 'fill', isShadow ? '#d8cfe6' : '#fff4d4');
    attr(hit, 'opacity', isMap ? 0.45 : isShadow ? 0.65 : 0.78);
  }
  if (focusRing) {
    attr(focusRing, 'visibility', isFocus ? 'visible' : 'hidden');
    if (isFocus) {
      attr(focusRing, 'cx', beam.x2.toFixed(1));
      attr(focusRing, 'cy', beam.y2.toFixed(1));
      attr(focusRing, 'r', (11 + 2.5 * pulse).toFixed(2));
      attr(focusRing, 'stroke', beam.color);
      attr(focusRing, 'stroke-width', 1.6);
      attr(focusRing, 'opacity', 0.7);
    }
  }
}

export function renderBeam(use: EffectNodeFn, beam: BeamStyle, simTime: number): void {
  const group = use<SVGGElement>(beam.id, 'g', beamMarkup);
  const pulse = Math.sin(simTime * 0.025 + beam.x2 * 0.05);
  const isShadow = beam.variant === 'shadow';
  const scale = beam.thickness ?? 1;
  const baseWidths =
    beam.variant === 'mapBeam'
      ? [14, 5.5, 2.4]
      : isShadow
        ? [10.5, 4.6, 2.6]
        : beam.variant === 'focus'
          ? [9.5, 4.2, 1.8]
          : [7.5, 3.2, 1.4];
  const widths = [baseWidths[0] * scale, baseWidths[1] * scale, baseWidths[2] * scale];

  const glow = group.querySelector('.beam-glow');
  const stream = group.querySelector('.beam-stream');
  const core = group.querySelector('.beam-core');

  for (const line of [glow, stream, core]) {
    if (!line) continue;
    attr(line, 'x1', beam.x1.toFixed(1));
    attr(line, 'y1', beam.y1.toFixed(1));
    attr(line, 'x2', beam.x2.toFixed(1));
    attr(line, 'y2', beam.y2.toFixed(1));
  }
  if (glow) {
    attr(glow, 'stroke', isShadow ? '#14101a' : beam.color);
    attr(glow, 'stroke-width', (widths[0] + pulse * 1.4).toFixed(2));
    attr(glow, 'opacity', isShadow ? 0.56 : beam.variant === 'mapBeam' ? 0.36 : 0.32);
  }
  if (stream) {
    attr(stream, 'stroke', isShadow ? '#7a708c' : beam.color);
    attr(stream, 'stroke-width', widths[1]);
    attr(stream, 'stroke-dasharray', beam.variant === 'mapBeam' ? '18 9' : isShadow ? '12 7' : '11 6');
    attr(
      stream,
      'stroke-dashoffset',
      (-((simTime * (beam.variant === 'focus' ? 0.14 : isShadow ? 0.12 : 0.1)) % 27)).toFixed(1),
    );
    attr(stream, 'opacity', isShadow ? 0.64 : 0.92);
  }
  if (core) {
    attr(core, 'stroke', isShadow ? '#07050a' : '#fff9e6');
    attr(core, 'stroke-width', widths[2]);
    attr(core, 'opacity', (isShadow ? 0.94 + 0.06 * pulse : 0.82 + 0.16 * pulse).toFixed(2));
  }
  updateBeamFlares(group, beam, simTime, pulse);
}

function smoothBeamPath(points: readonly Point[]): string {
  if (points.length < 2) return '';
  if (points.length === 2) {
    return `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}L${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }
  let d = `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += `Q${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  return `${d}L${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
}

export function renderCurvedBeam(
  use: EffectNodeFn,
  id: string,
  points: readonly Point[],
  color: string,
  simTime: number,
): void {
  if (points.length < 2) return;
  const start = points[0];
  const end = points[points.length - 1];
  const group = use<SVGGElement>(id, 'g', curvedBeamMarkup);
  const pulse = Math.sin(simTime * 0.025 + end.x * 0.05);
  const path = smoothBeamPath(points);

  const glow = group.querySelector('.beam-glow');
  const stream = group.querySelector('.beam-stream');
  const core = group.querySelector('.beam-core');
  for (const el of [glow, stream, core]) if (el) attr(el, 'd', path);
  if (glow) {
    attr(glow, 'stroke', color);
    attr(glow, 'stroke-width', (14 + pulse * 1.4).toFixed(2));
    attr(glow, 'opacity', 0.36);
  }
  if (stream) {
    attr(stream, 'stroke', color);
    attr(stream, 'stroke-width', 5.5);
    attr(stream, 'stroke-dasharray', '18 9');
    attr(stream, 'stroke-dashoffset', (-((simTime * 0.1) % 27)).toFixed(1));
    attr(stream, 'opacity', 0.92);
  }
  if (core) {
    attr(core, 'stroke-width', 2.4);
    attr(core, 'opacity', (0.82 + 0.16 * pulse).toFixed(2));
  }
  updateBeamFlares(
    group,
    { id, x1: start.x, y1: start.y, x2: end.x, y2: end.y, color, variant: 'mapBeam', thickness: 1 },
    simTime,
    pulse,
  );
}

function jaggedPoints(points: Point[], seed: number, flickerStep: number): Point[] {
  if (points.length < 2) return points;
  const result: Point[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const steps = 4;
    for (let s = 1; s < steps; s++) {
      const frac = s / steps;
      const jitter = Math.sin(seed * 13.7 + i * 31.3 + s * 17.9 + flickerStep * 23.1) * Math.min(9, len * 0.16);
      result.push({
        x: a.x + dx * frac + nx * jitter,
        y: a.y + dy * frac + ny * jitter,
      });
    }
    result.push(b);
  }
  return result;
}

export function renderChainLightning(use: EffectNodeFn, effect: DefenseVisual, simTime: number): void {
  const group = use<SVGGElement>(`lightning-${effect.id}`, 'g', chainMarkup);
  const points = effect.points ?? [];
  const total = 420;
  const fade = clamp(effect.remaining / total, 0, 1);
  const flickerStep = Math.floor(simTime / 58);
  const jagged = jaggedPoints(points, effect.id, flickerStep);
  const pointText = jagged.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const color = effect.color ?? '#37c8c1';

  const glow = group.querySelector('.chain-glow');
  const core = group.querySelector('.chain-core');
  const nodes = group.querySelector('.chain-nodes');
  if (glow) {
    attr(glow, 'points', pointText);
    attr(glow, 'stroke', color);
    attr(glow, 'stroke-width', (3.5 + 4.5 * fade).toFixed(2));
    attr(glow, 'opacity', (0.58 * fade).toFixed(3));
  }
  if (core) {
    attr(core, 'points', pointText);
    attr(core, 'stroke-width', (1.2 + 1.6 * fade).toFixed(2));
    attr(core, 'opacity', fade.toFixed(3));
  }
  if (nodes) {
    const r = (4 + 8 * (1 - fade)).toFixed(1);
    const path = points
      .slice(1)
      .map(
        (p) =>
          `M${(p.x - Number(r)).toFixed(1)} ${p.y.toFixed(1)}a${r} ${r} 0 1 0 ${(Number(r) * 2).toFixed(1)} 0a${r} ${r} 0 1 0 ${(-Number(r) * 2).toFixed(1)} 0`,
      )
      .join('');
    attr(nodes, 'd', path);
    attr(nodes, 'stroke', '#b7ffff');
    attr(nodes, 'opacity', (fade * 0.9).toFixed(3));
  }
}

export function renderDragonAreaEffect(use: EffectNodeFn, effect: DefenseVisual, simTime: number, total: number): void {
  const progress = clamp((total - effect.remaining) / Math.max(1, total), 0, 1);
  if (effect.shape === 'cone') renderBreathCone(use, effect, progress);
  else if (effect.shape === 'explosion') renderExplosion(use, effect, progress);
  else if (effect.shape === 'tar') renderTarSplash(use, effect, progress, simTime);
  else if (effect.shape === 'radius') renderSunNova(use, effect, progress, simTime);
  else if (effect.shape === 'disable') renderDisableBolt(use, effect, progress);
  else renderFireWave(use, effect, progress);
}

function renderBreathCone(use: EffectNodeFn, effect: DefenseVisual, progress: number): void {
  const group = use<SVGGElement>(`cone-${effect.id}`, 'g', coneMarkup);
  const ux = effect.directionX ?? 1;
  const uy = effect.directionY ?? 0;
  const px = -uy;
  const py = ux;
  const maxLength = effect.length ?? effect.radius;
  const reach = maxLength * (0.28 + 0.72 * (1 - Math.pow(1 - progress, 2)));
  const spread = effect.radius * (reach / Math.max(1, maxLength));
  const fade = 1 - Math.pow(progress, 1.4);
  const color = effect.color ?? '#a26ce0';

  const ex = effect.x + ux * reach;
  const ey = effect.y + uy * reach;
  const outerPts = [
    `${effect.x.toFixed(1)},${effect.y.toFixed(1)}`,
    `${(ex + px * spread).toFixed(1)},${(ey + py * spread).toFixed(1)}`,
    `${(ex + ux * 8).toFixed(1)},${(ey + uy * 8).toFixed(1)}`,
    `${(ex - px * spread).toFixed(1)},${(ey - py * spread).toFixed(1)}`,
  ].join(' ');
  const innerPts = [
    `${effect.x.toFixed(1)},${effect.y.toFixed(1)}`,
    `${(ex + px * spread * 0.45).toFixed(1)},${(ey + py * spread * 0.45).toFixed(1)}`,
    `${(ex - px * spread * 0.45).toFixed(1)},${(ey - py * spread * 0.45).toFixed(1)}`,
  ].join(' ');

  const outer = group.querySelector('.cone-outer');
  const inner = group.querySelector('.cone-inner');
  if (outer) {
    attr(outer, 'points', outerPts);
    attr(outer, 'fill', color);
    attr(outer, 'stroke', color);
    attr(outer, 'stroke-width', 1.8);
    attr(outer, 'opacity', (0.34 * fade).toFixed(3));
  }
  if (inner) {
    attr(inner, 'points', innerPts);
    attr(inner, 'fill', '#e7bfff');
    attr(inner, 'opacity', (0.42 * fade).toFixed(3));
  }
  for (const [i, lateral] of [-0.5, 0, 0.5].entries()) {
    const ray = group.querySelector(`[data-ray="${i}"]`);
    if (!ray) continue;
    const rx = effect.x + ux * reach * 0.9 + px * spread * lateral;
    const ry = effect.y + uy * reach * 0.9 + py * spread * lateral;
    attr(ray, 'x1', effect.x.toFixed(1));
    attr(ray, 'y1', effect.y.toFixed(1));
    attr(ray, 'x2', rx.toFixed(1));
    attr(ray, 'y2', ry.toFixed(1));
    attr(ray, 'stroke', i === 1 ? '#f6e1ff' : color);
    attr(ray, 'stroke-width', (1.2 + 1.8 * fade).toFixed(2));
    attr(ray, 'opacity', (0.78 * fade).toFixed(3));
  }
  for (let i = 0; i < 5; i++) {
    const mote = group.querySelector(`[data-mote="${i}"]`);
    if (!mote) continue;
    const along = 0.25 + 0.72 * progress;
    const lat = ((i - 2) / 2) * 0.7;
    const mx = effect.x + ux * reach * along + px * spread * along * lat;
    const my = effect.y + uy * reach * along + py * spread * along * lat;
    attr(mote, 'cx', mx.toFixed(1));
    attr(mote, 'cy', my.toFixed(1));
    attr(mote, 'r', (1.8 + 1.6 * fade).toFixed(2));
    attr(mote, 'opacity', (0.85 * fade).toFixed(3));
  }
}

function renderFireWave(use: EffectNodeFn, effect: DefenseVisual, progress: number): void {
  const group = use<SVGGElement>(`wave-${effect.id}`, 'g', waveMarkup);
  const fade = 1 - progress;
  const r = effect.radius * (0.2 + 0.85 * (1 - Math.pow(1 - progress, 2)));
  const color = effect.color ?? '#ee7959';

  const wash = group.querySelector('.wave-wash');
  const outer = group.querySelector('.wave-outer');
  const inner = group.querySelector('.wave-inner');
  if (wash) {
    attr(wash, 'cx', effect.x);
    attr(wash, 'cy', effect.y);
    attr(wash, 'r', r.toFixed(1));
    attr(wash, 'fill', color);
    attr(wash, 'opacity', (0.18 * fade).toFixed(3));
  }
  if (outer) {
    attr(outer, 'cx', effect.x);
    attr(outer, 'cy', effect.y);
    attr(outer, 'r', r.toFixed(1));
    attr(outer, 'stroke', color);
    attr(outer, 'stroke-width', (1.8 + 4.5 * fade).toFixed(2));
    attr(outer, 'opacity', (0.9 * fade).toFixed(3));
  }
  if (inner) {
    attr(inner, 'cx', effect.x);
    attr(inner, 'cy', effect.y);
    attr(inner, 'r', (r * 0.72).toFixed(1));
    attr(inner, 'stroke-width', (1 + 2.2 * fade).toFixed(2));
    attr(inner, 'opacity', (0.72 * fade).toFixed(3));
  }
  for (let i = 0; i < 8; i++) {
    const spark = group.querySelector(`[data-spark="${i}"]`);
    if (!spark) continue;
    const angle = (i * Math.PI) / 4 + progress * 0.45;
    attr(spark, 'x1', (effect.x + Math.cos(angle) * r * 0.65).toFixed(1));
    attr(spark, 'y1', (effect.y + Math.sin(angle) * r * 0.65).toFixed(1));
    attr(spark, 'x2', (effect.x + Math.cos(angle) * r * 1.06).toFixed(1));
    attr(spark, 'y2', (effect.y + Math.sin(angle) * r * 1.06).toFixed(1));
    attr(spark, 'stroke-width', (1.2 + 1.8 * fade).toFixed(2));
    attr(spark, 'opacity', (0.85 * fade).toFixed(3));
  }
}

function renderExplosion(use: EffectNodeFn, effect: DefenseVisual, progress: number): void {
  const group = use<SVGGElement>(`exp-${effect.id}`, 'g', explosionMarkup);
  const fade = 1 - progress;
  const color = effect.color ?? '#e99039';
  const r = effect.radius * (0.28 + 0.8 * (1 - Math.pow(1 - progress, 2)));

  const flash = group.querySelector('.exp-flash');
  const star = group.querySelector('.exp-star');
  const ring = group.querySelector('.exp-ring');
  if (flash) {
    attr(flash, 'cx', effect.x);
    attr(flash, 'cy', effect.y);
    attr(flash, 'r', (r * 0.52).toFixed(1));
    attr(flash, 'opacity', (Math.pow(fade, 1.5) * 0.7).toFixed(3));
  }
  if (star) {
    const pts: string[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const rad = i % 2 === 0 ? r * 0.92 : r * 0.36;
      pts.push(`${(effect.x + Math.cos(a) * rad).toFixed(1)},${(effect.y + Math.sin(a) * rad).toFixed(1)}`);
    }
    attr(star, 'points', pts.join(' '));
    attr(star, 'fill', color);
    attr(star, 'opacity', (0.42 * fade).toFixed(3));
  }
  if (ring) {
    attr(ring, 'cx', effect.x);
    attr(ring, 'cy', effect.y);
    attr(ring, 'r', r.toFixed(1));
    attr(ring, 'stroke', color);
    attr(ring, 'stroke-width', (1.5 + 5 * fade).toFixed(2));
    attr(ring, 'opacity', (0.9 * fade).toFixed(3));
  }
  for (let i = 0; i < 6; i++) {
    const ember = group.querySelector(`[data-ember="${i}"]`);
    if (!ember) continue;
    const angle = (i * Math.PI) / 3 + 0.4;
    const dist = r * (0.35 + 0.72 * progress);
    attr(ember, 'cx', (effect.x + Math.cos(angle) * dist).toFixed(1));
    attr(ember, 'cy', (effect.y + Math.sin(angle) * dist).toFixed(1));
    attr(ember, 'r', (1.6 + 2.2 * fade).toFixed(2));
    attr(ember, 'opacity', (0.85 * fade).toFixed(3));
  }
}

function renderTarSplash(use: EffectNodeFn, effect: DefenseVisual, progress: number, simTime: number): void {
  const group = use<SVGGElement>(`tar-${effect.id}`, 'g', tarMarkup);
  const expand = clamp(progress * 3.2, 0, 1);
  const fade = Math.min(1, (1 - progress) * 2.2);
  const r = effect.radius * (0.35 + 0.65 * (1 - Math.pow(1 - expand, 2)));

  const pool = group.querySelector('.tar-pool');
  const rim = group.querySelector('.tar-rim');
  if (pool) {
    attr(pool, 'cx', effect.x);
    attr(pool, 'cy', effect.y);
    attr(pool, 'r', r.toFixed(1));
    attr(pool, 'opacity', (0.34 * fade).toFixed(3));
  }
  if (rim) {
    attr(rim, 'cx', effect.x);
    attr(rim, 'cy', effect.y);
    attr(rim, 'r', r.toFixed(1));
    attr(rim, 'stroke-width', (1.2 + 2.4 * (1 - progress)).toFixed(2));
    attr(rim, 'opacity', (0.75 * fade).toFixed(3));
  }
  for (let i = 0; i < 8; i++) {
    const drop = group.querySelector(`[data-drop="${i}"]`);
    if (!drop) continue;
    const angle = (i * Math.PI) / 4 + 0.2;
    const dist = r * (0.82 + 0.25 * progress);
    attr(drop, 'cx', (effect.x + Math.cos(angle) * dist).toFixed(1));
    attr(drop, 'cy', (effect.y + Math.sin(angle) * dist).toFixed(1));
    attr(drop, 'r', (2.2 + 2.4 * (1 - progress)).toFixed(2));
    attr(drop, 'opacity', (0.8 * fade).toFixed(3));
  }
  for (let i = 0; i < 4; i++) {
    const bubble = group.querySelector(`[data-bubble="${i}"]`);
    if (!bubble) continue;
    const angle = i * 1.57 + 0.6;
    const dist = r * 0.45;
    const cycle = ((simTime + i * 180) % 320) / 320;
    attr(bubble, 'cx', (effect.x + Math.cos(angle) * dist).toFixed(1));
    attr(bubble, 'cy', (effect.y + Math.sin(angle) * dist - cycle * 5).toFixed(1));
    attr(bubble, 'r', (1.8 + 2.4 * cycle).toFixed(2));
    attr(bubble, 'opacity', (Math.sin(cycle * Math.PI) * 0.78 * fade).toFixed(3));
  }
}

function renderSunNova(use: EffectNodeFn, effect: DefenseVisual, progress: number, simTime: number): void {
  const group = use<SVGGElement>(`sun-${effect.id}`, 'g', sunMarkup);
  const fade = 1 - progress;
  const r = effect.radius * (0.24 + 0.8 * (1 - Math.pow(1 - progress, 2)));
  const color = effect.color ?? '#f7a635';

  const glow = group.querySelector('.sun-glow');
  const ring = group.querySelector('.sun-ring');
  const rays = group.querySelector('.sun-rays');
  if (glow) {
    attr(glow, 'cx', effect.x);
    attr(glow, 'cy', effect.y);
    attr(glow, 'r', (r * 0.72).toFixed(1));
    attr(glow, 'opacity', (0.22 * fade).toFixed(3));
  }
  if (ring) {
    attr(ring, 'cx', effect.x);
    attr(ring, 'cy', effect.y);
    attr(ring, 'r', r.toFixed(1));
    attr(ring, 'stroke', color);
    attr(ring, 'stroke-width', (1.6 + 4.4 * fade).toFixed(2));
    attr(ring, 'opacity', (0.92 * fade).toFixed(3));
  }
  if (rays) {
    attr(rays, 'transform', `rotate(${(simTime * 0.08).toFixed(1)} ${effect.x} ${effect.y})`);
    for (let i = 0; i < 10; i++) {
      const ray = rays.querySelector(`[data-ray="${i}"]`);
      if (!ray) continue;
      const angle = (i * Math.PI) / 5;
      const r0 = r * 0.35;
      const r1 = r * (i % 2 === 0 ? 1.04 : 0.82);
      attr(ray, 'x1', (effect.x + Math.cos(angle) * r0).toFixed(1));
      attr(ray, 'y1', (effect.y + Math.sin(angle) * r0).toFixed(1));
      attr(ray, 'x2', (effect.x + Math.cos(angle) * r1).toFixed(1));
      attr(ray, 'y2', (effect.y + Math.sin(angle) * r1).toFixed(1));
      attr(ray, 'stroke-width', (1.2 + 2.2 * fade).toFixed(2));
      attr(ray, 'opacity', (0.8 * fade).toFixed(3));
    }
  }
}

function renderDisableBolt(use: EffectNodeFn, effect: DefenseVisual, progress: number): void {
  const group = use<SVGGElement>(`disable-${effect.id}`, 'g', disableMarkup);
  const fade = 1 - progress;
  const color = effect.color ?? '#ee78ae';
  const [from, to] = effect.points ?? [
    { x: effect.x, y: effect.y },
    { x: effect.x, y: effect.y },
  ];

  const glow = group.querySelector('.disable-glow');
  const core = group.querySelector('.disable-core');
  const hex = group.querySelector('.disable-hex');
  const ring = group.querySelector('.disable-ring');
  for (const line of [glow, core]) {
    if (!line) continue;
    attr(line, 'x1', from.x.toFixed(1));
    attr(line, 'y1', from.y.toFixed(1));
    attr(line, 'x2', to.x.toFixed(1));
    attr(line, 'y2', to.y.toFixed(1));
  }
  if (glow) {
    attr(glow, 'stroke', color);
    attr(glow, 'stroke-width', (2 + 5 * fade).toFixed(2));
    attr(glow, 'opacity', (0.65 * fade).toFixed(3));
  }
  if (core) {
    attr(core, 'stroke-width', (1 + 1.8 * fade).toFixed(2));
    attr(core, 'opacity', fade.toFixed(3));
  }
  const sealR = 22 * (1.15 - 0.55 * progress);
  if (hex) {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (i * Math.PI) / 3 + progress * 1.2;
      return `${(to.x + Math.cos(a) * sealR).toFixed(1)},${(to.y + Math.sin(a) * sealR).toFixed(1)}`;
    }).join(' ');
    attr(hex, 'points', pts);
    attr(hex, 'fill-opacity', (0.28 * fade).toFixed(3));
    attr(hex, 'stroke', color);
    attr(hex, 'stroke-width', 1.8);
    attr(hex, 'opacity', fade.toFixed(3));
  }
  if (ring) {
    attr(ring, 'cx', to.x.toFixed(1));
    attr(ring, 'cy', to.y.toFixed(1));
    attr(ring, 'r', (sealR * 1.25).toFixed(1));
    attr(ring, 'stroke-width', (1 + 2.2 * fade).toFixed(2));
    attr(ring, 'opacity', (0.85 * fade).toFixed(3));
  }
}

export function defaultVisualDuration(effect: DefenseVisual): number {
  if (effect.shape === 'chain') return 420;
  if (effect.kind === 'poison' && !effect.shape) return defenseRules.poisonCloudDurationMs;
  if (effect.kind === 'fire' && !effect.shape) return defenseRules.fireRainDurationMs;
  return defenseRules.fireWaveVisualMs;
}
