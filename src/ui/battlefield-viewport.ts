import type { Battlefield } from '../content/maps';
import { element } from './dom';

export interface ViewFocusRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Fit simulation coordinates into clear touch bounds while the SVG covers the viewport. */
export function battlefieldViewBox(
  width: number,
  height: number,
  bounds: { left: number; right: number; top: number; bottom: number },
  world: { width: number; height: number; mobile?: boolean },
  fitBounds = false,
  focus?: ViewFocusRect,
): string {
  if (world.mobile && !fitBounds) {
    const scale = Math.min(width / world.width, height / world.height);
    return `${-(width / scale - world.width) / 2} ${-(height / scale - world.height) / 2} ${width / scale} ${height / scale}`;
  }
  const target = focus ?? { x: 0, y: 0, width: world.width, height: world.height };
  const scale = Math.min((bounds.right - bounds.left) / target.width, (bounds.bottom - bounds.top) / target.height);
  if (scale <= 0 || !Number.isFinite(scale)) return `0 0 ${world.width} ${world.height}`;
  const x = (bounds.left + bounds.right - target.width * scale) / 2;
  const y = (bounds.top + bounds.bottom - target.height * scale) / 2;
  return `${target.x - x / scale} ${target.y - y / scale} ${width / scale} ${height / scale}`;
}

function portraitFocusRect(
  world: Pick<Battlefield, 'width' | 'height' | 'placementBounds'>,
): ViewFocusRect | undefined {
  const pb = world.placementBounds;
  if (!pb) return undefined;
  const pad = 10;
  const x = Math.max(0, pb.left - pad);
  const y = Math.max(0, pb.top - pad);
  const maxX = Math.min(world.width, pb.right + pad);
  const maxY = Math.min(world.height, pb.bottom + pad);
  if (x === 0 && y === 0 && maxX === world.width && maxY === world.height) return undefined;
  return { x, y, width: maxX - x, height: maxY - y };
}

export class BattlefieldViewport {
  private world: Pick<Battlefield, 'width' | 'height' | 'mobile' | 'placementBounds'> = { width: 700, height: 430 };
  private readonly observer: ResizeObserver;

  constructor() {
    this.observer = new ResizeObserver(() => this.fit());
    for (const selector of [
      '.battlefield',
      '#viewportSafeArea',
      '#battleMiddle',
      '#battleStatus',
      '#battleSpells',
      '#battleDragons',
    ])
      this.observer.observe(element(selector));
  }

  setMap(map: Battlefield): void {
    this.world = map;
    this.fit();
  }

  private fit(): void {
    const battlefield = element<HTMLElement>('.battlefield');
    const area = battlefield.getBoundingClientRect();
    if (!area.width || !area.height) return;
    const portrait = area.height > area.width;
    battlefield.classList.toggle('is-portrait', portrait);
    const battleWorld = element<HTMLElement>('#battleWorld');
    if (portrait) {
      battleWorld.style.width = `${area.height}px`;
      battleWorld.style.height = `${area.width}px`;
    } else {
      battleWorld.style.width = '';
      battleWorld.style.height = '';
    }
    const safe = element('#viewportSafeArea').getBoundingClientRect();
    const controls = element('#battleMiddle').getBoundingClientRect();
    const status = element('#battleStatus').getBoundingClientRect();
    const dragons = element('#battleDragons').getBoundingClientRect();
    const spells = element('#battleSpells').getBoundingClientRect();
    const sidePad = portrait ? 2 : 8;
    const topGap = portrait ? 6 : 12;
    const bottomGap = portrait ? 4 : 8;
    const screenBounds = {
      left: safe.left - area.left + sidePad,
      right: safe.right - area.left - sidePad,
      top: Math.max(safe.top, controls.bottom + topGap, status.bottom + topGap) - area.top,
      bottom:
        Math.min(safe.bottom, dragons.top - bottomGap, spells.height ? spells.top - bottomGap : safe.bottom) - area.top,
    };
    const pb = this.world.placementBounds;
    const landscapeFitBounds =
      !this.world.mobile ||
      (pb !== undefined &&
        (pb.top < 80 || this.world.height - pb.bottom < 80 || pb.left < 30 || this.world.width - pb.right < 30));
    const viewBox = portrait
      ? battlefieldViewBox(
          area.height,
          area.width,
          {
            left: screenBounds.top,
            right: screenBounds.bottom,
            top: area.width - screenBounds.right,
            bottom: area.width - screenBounds.left,
          },
          this.world,
          true,
          portraitFocusRect(this.world),
        )
      : battlefieldViewBox(area.width, area.height, screenBounds, this.world, landscapeFitBounds);
    const map = element('#map');
    if (map.getAttribute('viewBox') !== viewBox) {
      map.setAttribute('viewBox', viewBox);
      element('#battleScenery').setAttribute('viewBox', viewBox);
    }
  }
}
