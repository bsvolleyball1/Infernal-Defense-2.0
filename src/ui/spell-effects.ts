import { defenseRules } from '../content/defense-rules';
import type { DefenseState, Point } from '../game/types';
import { attr, node } from './svg';

export type DefenseVisual = DefenseState['visuals'][number];
export type EffectNodeFn = <T extends SVGElement = SVGElement>(id: string, tag: string, markup?: string) => T;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const meteorOffsets: readonly Point[] = [
  { x: 0, y: 0 },
  { x: -0.42, y: -0.24 },
  { x: 0.36, y: -0.2 },
  { x: -0.28, y: 0.34 },
  { x: 0.44, y: 0.28 },
  { x: 0.06, y: -0.46 },
];

const poisonLobes: readonly { angle: number; dist: number; r: number; fill: string; speed: number }[] = [
  { angle: 0, dist: 0.3, r: 0.62, fill: '#68b847', speed: 0.0012 },
  { angle: 1.6, dist: 0.34, r: 0.56, fill: '#8fe05a', speed: -0.001 },
  { angle: 3.1, dist: 0.28, r: 0.58, fill: '#4c9638', speed: 0.0014 },
  { angle: 4.7, dist: 0.32, r: 0.48, fill: '#b5f077', speed: -0.0015 },
];

const poisonBubbles: readonly { x: number; y: number; delay: number; r: number }[] = [
  { x: -0.58, y: 0.18, delay: 0, r: 4.2 },
  { x: 0.48, y: 0.32, delay: 140, r: 3.6 },
  { x: -0.22, y: -0.35, delay: 290, r: 4.8 },
  { x: 0.18, y: 0.48, delay: 430, r: 3.4 },
  { x: -0.45, y: -0.25, delay: 560, r: 3.9 },
  { x: 0.62, y: -0.14, delay: 710, r: 3.5 },
  { x: 0.02, y: 0.06, delay: 840, r: 5.0 },
  { x: -0.14, y: 0.56, delay: 970, r: 3.2 },
  { x: 0.34, y: -0.48, delay: 1120, r: 3.8 },
  { x: -0.66, y: -0.02, delay: 1250, r: 3.3 },
];

const snowSeeds: readonly { x: number; y: number; size: number; speed: number; phase: number }[] = [
  { x: 0.12, y: 0.18, size: 5.5, speed: 0.045, phase: 0.2 },
  { x: 0.28, y: 0.64, size: 4.5, speed: 0.06, phase: 1.4 },
  { x: 0.44, y: 0.32, size: 6.2, speed: 0.052, phase: 2.3 },
  { x: 0.61, y: 0.78, size: 4.8, speed: 0.058, phase: 0.7 },
  { x: 0.76, y: 0.22, size: 5.8, speed: 0.048, phase: 3.1 },
  { x: 0.89, y: 0.54, size: 4.4, speed: 0.065, phase: 1.9 },
  { x: 0.19, y: 0.86, size: 5.0, speed: 0.05, phase: 2.8 },
  { x: 0.37, y: 0.11, size: 4.2, speed: 0.062, phase: 4.0 },
  { x: 0.53, y: 0.52, size: 6.4, speed: 0.042, phase: 0.5 },
  { x: 0.71, y: 0.89, size: 4.6, speed: 0.056, phase: 2.1 },
  { x: 0.84, y: 0.14, size: 5.2, speed: 0.053, phase: 3.6 },
  { x: 0.06, y: 0.47, size: 4.7, speed: 0.059, phase: 1.1 },
  { x: 0.65, y: 0.39, size: 5.6, speed: 0.047, phase: 2.5 },
  { x: 0.93, y: 0.79, size: 4.9, speed: 0.055, phase: 0.9 },
];

const fireRainMarkup = `<g class="spell-fire-pre">
  <circle class="fire-fill" fill="#ff5a24"/>
  <circle class="fire-ring" fill="none" stroke="#ff9642" stroke-width="2.2" stroke-dasharray="10 6"/>
  <circle class="fire-lock" fill="none" stroke="#ffe29a" stroke-width="2"/>
  ${meteorOffsets
    .map(
      (_, i) => `<g class="fire-meteor" data-meteor="${i}">
        <polygon points="-24,-4 0,-2 -24,4 -16,0" fill="#ff6a28" opacity="0.88"/>
        <ellipse cx="-8" rx="11" ry="3.4" fill="#ffb347" opacity="0.9"/>
        <circle cx="0" cy="0" r="3.4" fill="#fff4bd"/>
      </g>`,
    )
    .join('')}
</g>
<g class="spell-fire-post">
  <circle class="fire-flash" fill="#fff0b3"/>
  <circle class="fire-shockwave" fill="none" stroke="#ff8e3c"/>
  <circle class="fire-inner-ring" fill="none" stroke="#ffd17a"/>
  ${Array.from({ length: 8 }, (_, i) => `<line class="fire-spark" data-spark="${i}" stroke="#ffd780" stroke-linecap="round"/>`).join('')}
</g>`;

const poisonMarkup = `<circle class="poison-burst" fill="none" stroke="#c7ff73"/>
  <circle class="poison-aura" fill="#68b847"/>
  ${poisonLobes.map((lobe, i) => `<circle class="poison-lobe" data-lobe="${i}" fill="${lobe.fill}"/>`).join('')}
  <circle class="poison-rim" fill="none" stroke="#a6e36b" stroke-width="2" stroke-dasharray="14 8"/>
  ${poisonBubbles.map((_, i) => `<circle class="poison-bubble" data-bubble="${i}" fill="#d8ff9c" stroke="#76c44d" stroke-width="1"/>`).join('')}`;

const iceMarkup = `<rect class="ice-flash" x="-1200" y="-1200" width="4000" height="4000" fill="#aef2ff"/>
  <rect class="ice-aura" x="-1200" y="-1200" width="4000" height="4000" fill="#5bc8e8"/>
  <circle class="ice-wave-outer" fill="none" stroke="#d8f9ff"/>
  <circle class="ice-wave-inner" fill="none" stroke="#78daf2"/>
  ${snowSeeds
    .map(
      (_, i) => `<g class="ice-flake" data-flake="${i}">
        <path d="M0-1L0 1M-1 0L1 0M-0.7-0.7L0.7 0.7M-0.7 0.7L0.7-0.7" stroke="#eefcff" stroke-width="0.32" stroke-linecap="round"/>
      </g>`,
    )
    .join('')}`;

const previewMarkup = `<circle class="preview-wash" stroke="none"/>
  <circle class="preview-ring" fill="none" stroke-width="2" stroke-dasharray="8 5"/>
  <circle class="preview-core" fill="none" stroke-width="1.5"/>
  <path class="preview-ticks" fill="none" stroke-width="1.8" stroke-linecap="round"/>`;

function renderFirePreImpact(pre: SVGGElement, effect: DefenseVisual, elapsed: number, impactAt: number): void {
  const t = clamp(elapsed / impactAt, 0, 1);
  const fill = pre.querySelector('.fire-fill');
  const ring = pre.querySelector('.fire-ring');
  const lock = pre.querySelector('.fire-lock');
  if (fill) {
    attr(fill, 'cx', effect.x);
    attr(fill, 'cy', effect.y);
    attr(fill, 'r', effect.radius);
    attr(fill, 'opacity', (0.09 + 0.14 * t).toFixed(3));
  }
  if (ring) {
    attr(ring, 'cx', effect.x);
    attr(ring, 'cy', effect.y);
    attr(ring, 'r', effect.radius);
    attr(ring, 'opacity', (0.65 + 0.3 * t).toFixed(3));
    attr(ring, 'transform', `rotate(${(elapsed * 0.14).toFixed(1)} ${effect.x} ${effect.y})`);
  }
  if (lock) {
    attr(lock, 'cx', effect.x);
    attr(lock, 'cy', effect.y);
    attr(lock, 'r', Math.max(8, effect.radius * (1 - t * 0.88)).toFixed(1));
    attr(lock, 'opacity', (0.3 + 0.65 * t).toFixed(3));
  }
  meteorOffsets.forEach((offset, i) => {
    const meteor = pre.querySelector(`[data-meteor="${i}"]`);
    if (!meteor) return;
    const stagger = i * 0.08;
    const mt = clamp((t - stagger) / (1 - stagger), 0, 1);
    if (mt <= 0 || mt >= 1) {
      attr(meteor, 'visibility', 'hidden');
      return;
    }
    attr(meteor, 'visibility', 'visible');
    const mx = effect.x + offset.x * effect.radius - (1 - mt) * 68;
    const my = effect.y + offset.y * effect.radius - (1 - mt) * 178;
    attr(
      meteor,
      'transform',
      `translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(69.1) scale(${(0.75 + 0.55 * mt).toFixed(2)})`,
    );
  });
}

function renderFirePostImpact(
  post: SVGGElement,
  effect: DefenseVisual,
  elapsed: number,
  impactAt: number,
  total: number,
): void {
  const postT = clamp((elapsed - impactAt) / Math.max(1, total - impactAt), 0, 1);
  const fade = 1 - postT;
  const flash = post.querySelector('.fire-flash');
  const shockwave = post.querySelector('.fire-shockwave');
  const inner = post.querySelector('.fire-inner-ring');
  if (flash) {
    attr(flash, 'cx', effect.x);
    attr(flash, 'cy', effect.y);
    attr(flash, 'r', (effect.radius * (0.22 + 0.68 * Math.min(1, postT * 2.2))).toFixed(1));
    attr(flash, 'opacity', (Math.pow(fade, 1.8) * 0.62).toFixed(3));
  }
  if (shockwave) {
    attr(shockwave, 'cx', effect.x);
    attr(shockwave, 'cy', effect.y);
    attr(shockwave, 'r', (effect.radius * (0.18 + 0.94 * (1 - Math.pow(fade, 2)))).toFixed(1));
    attr(shockwave, 'stroke-width', (1.5 + 6.5 * fade).toFixed(2));
    attr(shockwave, 'opacity', (fade * 0.95).toFixed(3));
  }
  if (inner) {
    attr(inner, 'cx', effect.x);
    attr(inner, 'cy', effect.y);
    attr(inner, 'r', (effect.radius * (0.1 + 0.72 * postT)).toFixed(1));
    attr(inner, 'stroke-width', (1 + 3.2 * fade).toFixed(2));
    attr(inner, 'opacity', (fade * 0.78).toFixed(3));
  }
  for (let i = 0; i < 8; i++) {
    const spark = post.querySelector(`[data-spark="${i}"]`);
    if (!spark) continue;
    const angle = (i * Math.PI) / 4 + 0.25;
    const r0 = effect.radius * (0.14 + 0.56 * postT);
    const r1 = effect.radius * (0.34 + 0.72 * postT);
    attr(spark, 'x1', (effect.x + Math.cos(angle) * r0).toFixed(1));
    attr(spark, 'y1', (effect.y + Math.sin(angle) * r0).toFixed(1));
    attr(spark, 'x2', (effect.x + Math.cos(angle) * r1).toFixed(1));
    attr(spark, 'y2', (effect.y + Math.sin(angle) * r1).toFixed(1));
    attr(spark, 'stroke-width', (1.2 + 2.2 * fade).toFixed(2));
    attr(spark, 'opacity', (fade * 0.9).toFixed(3));
  }
}

export function renderFireRainSpell(use: EffectNodeFn, effect: DefenseVisual): void {
  const group = use<SVGGElement>(`spell-fire-${effect.id}`, 'g', fireRainMarkup);
  const total = defenseRules.fireRainDurationMs;
  const impactAt = defenseRules.fireRainImpactDelayMs;
  const elapsed = Math.max(0, total - effect.remaining);
  const pre = group.querySelector<SVGGElement>('.spell-fire-pre');
  const post = group.querySelector<SVGGElement>('.spell-fire-post');
  if (!pre || !post) return;
  if (elapsed < impactAt) {
    attr(pre, 'visibility', 'visible');
    attr(post, 'visibility', 'hidden');
    renderFirePreImpact(pre, effect, elapsed, impactAt);
    return;
  }
  attr(pre, 'visibility', 'hidden');
  attr(post, 'visibility', 'visible');
  renderFirePostImpact(post, effect, elapsed, impactAt, total);
}

export function renderPoisonSpell(use: EffectNodeFn, effect: DefenseVisual, simTime: number): void {
  const group = use<SVGGElement>(`spell-poison-${effect.id}`, 'g', poisonMarkup);
  const total = defenseRules.poisonCloudDurationMs;
  const elapsed = Math.max(0, total - effect.remaining);
  const castT = clamp(elapsed / 320, 0, 1);
  const fade = Math.min(1, elapsed / 180) * Math.min(1, effect.remaining / 550);
  const scale = 0.35 + 0.65 * (1 - Math.pow(1 - castT, 2));

  const burst = group.querySelector('.poison-burst');
  if (burst) {
    attr(burst, 'cx', effect.x);
    attr(burst, 'cy', effect.y);
    attr(burst, 'r', (effect.radius * (0.25 + 0.8 * castT)).toFixed(1));
    attr(burst, 'stroke-width', (1 + 4.5 * (1 - castT)).toFixed(2));
    attr(burst, 'opacity', ((1 - castT) * 0.85).toFixed(3));
  }
  const aura = group.querySelector('.poison-aura');
  if (aura) {
    attr(aura, 'cx', effect.x);
    attr(aura, 'cy', effect.y);
    attr(aura, 'r', (effect.radius * scale).toFixed(1));
    attr(aura, 'opacity', (0.11 * fade).toFixed(3));
  }
  poisonLobes.forEach((lobe, i) => {
    const nodeLobe = group.querySelector(`[data-lobe="${i}"]`);
    if (!nodeLobe) return;
    const theta = lobe.angle + simTime * lobe.speed;
    const dist = effect.radius * lobe.dist * scale;
    const pulse = 1 + 0.06 * Math.sin(simTime * 0.004 + i * 1.3);
    attr(nodeLobe, 'cx', (effect.x + Math.cos(theta) * dist).toFixed(1));
    attr(nodeLobe, 'cy', (effect.y + Math.sin(theta) * dist).toFixed(1));
    attr(nodeLobe, 'r', (effect.radius * lobe.r * scale * pulse).toFixed(1));
    attr(nodeLobe, 'opacity', (0.1 * fade).toFixed(3));
  });
  const rim = group.querySelector('.poison-rim');
  if (rim) {
    attr(rim, 'cx', effect.x);
    attr(rim, 'cy', effect.y);
    attr(rim, 'r', (effect.radius * scale).toFixed(1));
    attr(rim, 'opacity', (0.48 * fade).toFixed(3));
    attr(rim, 'transform', `rotate(${(simTime * 0.025).toFixed(1)} ${effect.x} ${effect.y})`);
  }
  poisonBubbles.forEach((b, i) => {
    const bubble = group.querySelector(`[data-bubble="${i}"]`);
    if (!bubble) return;
    const cycle = ((simTime + b.delay) % 1050) / 1050;
    const bx = effect.x + b.x * effect.radius * scale + Math.sin(cycle * Math.PI * 2 + i) * 5;
    const by = effect.y + b.y * effect.radius * scale - cycle * 22;
    attr(bubble, 'cx', bx.toFixed(1));
    attr(bubble, 'cy', by.toFixed(1));
    attr(bubble, 'r', (b.r * (0.45 + 0.7 * cycle)).toFixed(2));
    attr(bubble, 'opacity', (Math.sin(cycle * Math.PI) * 0.72 * fade).toFixed(3));
  });
}

export function renderIceSpell(use: EffectNodeFn, effect: DefenseVisual, simTime: number, total: number): void {
  const group = use<SVGGElement>(`spell-ice-${effect.id}`, 'g', iceMarkup);
  const elapsed = Math.max(0, total - effect.remaining);
  const life = clamp(effect.remaining / total, 0, 1);
  const flashT = clamp(elapsed / 260, 0, 1);

  const flash = group.querySelector('.ice-flash');
  const aura = group.querySelector('.ice-aura');
  const outer = group.querySelector('.ice-wave-outer');
  const inner = group.querySelector('.ice-wave-inner');
  if (flash) attr(flash, 'opacity', ((1 - flashT) * 0.24).toFixed(3));
  if (aura) attr(aura, 'opacity', (life * 0.13).toFixed(3));

  const waveProgress = clamp(elapsed / 560, 0, 1);
  const waveFade = 1 - waveProgress;
  if (outer) {
    attr(outer, 'cx', effect.x);
    attr(outer, 'cy', effect.y);
    attr(outer, 'r', (effect.radius * (0.1 + 0.95 * waveProgress)).toFixed(1));
    attr(outer, 'stroke-width', (1.5 + 5 * waveFade).toFixed(2));
    attr(outer, 'opacity', (waveFade * 0.85).toFixed(3));
  }
  const innerProgress = clamp((elapsed - 90) / 520, 0, 1);
  const innerFade = 1 - innerProgress;
  if (inner) {
    attr(inner, 'cx', effect.x);
    attr(inner, 'cy', effect.y);
    attr(inner, 'r', (effect.radius * (0.06 + 0.82 * innerProgress)).toFixed(1));
    attr(inner, 'stroke-width', (1 + 3.5 * innerFade).toFixed(2));
    attr(inner, 'opacity', (innerFade * 0.75).toFixed(3));
  }

  const width = effect.x * 2;
  const height = effect.y * 2;
  snowSeeds.forEach((seed, i) => {
    const flake = group.querySelector(`[data-flake="${i}"]`);
    if (!flake) return;
    const fx = ((seed.x * width + simTime * seed.speed) % (width + 40)) - 20;
    const fy = ((seed.y * height + simTime * seed.speed * 0.65) % (height + 40)) - 20;
    const spin = simTime * 0.08 * (i % 2 === 0 ? 1 : -1);
    const scale = seed.size * (0.75 + 0.25 * Math.sin(simTime * 0.005 + seed.phase));
    attr(
      flake,
      'transform',
      `translate(${fx.toFixed(1)} ${fy.toFixed(1)}) rotate(${spin.toFixed(1)}) scale(${scale.toFixed(2)})`,
    );
    attr(flake, 'opacity', (0.78 * Math.min(1, life * 1.4)).toFixed(3));
  });
}

export function renderSpellPreview(use: EffectNodeFn, spell: 'fire' | 'poison', point: Point, simTime: number): void {
  const group = use<SVGGElement>('target-preview', 'g', previewMarkup);
  const radius = spell === 'fire' ? defenseRules.fireRainRadius : defenseRules.poisonCloudRadius;
  const color = spell === 'fire' ? '#f6b25b' : '#a3df74';
  const wash = group.querySelector('.preview-wash');
  const ring = group.querySelector('.preview-ring');
  const core = group.querySelector('.preview-core');
  const ticks = group.querySelector('.preview-ticks');
  if (wash) {
    attr(wash, 'cx', point.x);
    attr(wash, 'cy', point.y);
    attr(wash, 'r', radius);
    attr(wash, 'fill', color);
    attr(wash, 'opacity', 0.09);
  }
  if (ring) {
    attr(ring, 'cx', point.x);
    attr(ring, 'cy', point.y);
    attr(ring, 'r', radius);
    attr(ring, 'stroke', color);
    attr(ring, 'transform', `rotate(${(simTime * 0.04).toFixed(1)} ${point.x} ${point.y})`);
  }
  if (core) {
    const pulse = 9 + 2 * Math.sin(simTime * 0.008);
    attr(core, 'cx', point.x);
    attr(core, 'cy', point.y);
    attr(core, 'r', pulse.toFixed(1));
    attr(core, 'stroke', color);
  }
  if (ticks) {
    const r0 = radius - 8;
    const r1 = radius + 6;
    attr(
      ticks,
      'd',
      `M${point.x} ${point.y - r1}V${point.y - r0}M${point.x} ${point.y + r0}V${point.y + r1}M${point.x - r1} ${point.y}H${point.x - r0}M${point.x + r0} ${point.y}H${point.x + r1}`,
    );
    attr(ticks, 'stroke', color);
  }
}

export { node };
