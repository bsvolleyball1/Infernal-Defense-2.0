import type { MobileMapLayout } from '../game/types';

const roundToCell = (value: number): number => Math.round(value / 50) * 50;

/** Size portrait maps to fill the clear area between top and bottom HUD bars with zero dead side margins. */
export function portraitMapLayout(viewportWidth: number, viewportHeight: number): MobileMapLayout {
  const clearW = Math.max(240, viewportWidth - 8);
  const reservedH = viewportWidth < 520 ? 148 : 134;
  const clearH = Math.max(300, viewportHeight - reservedH);
  const targetAspect = clearH / clearW;
  const height = Math.max(500, Math.min(750, Math.round(clearW / 44) * 50));
  const minWidth = Math.ceil((height * 1.25) / 50) * 50;
  const maxWidth = Math.floor((height * 2.15) / 50) * 50;
  const width = Math.max(minWidth, Math.min(maxWidth, roundToCell(height * targetAspect)));
  return {
    version: 1,
    width,
    height,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

/** Keep authored mobile maps consistent in landscape and expand across the full screen in portrait. */
export function deviceMapLayout(): MobileMapLayout {
  if (typeof window !== 'undefined' && window.innerHeight > window.innerWidth) {
    return portraitMapLayout(window.innerWidth, window.innerHeight);
  }
  return {
    version: 1,
    width: 888,
    height: 500,
    insets: { top: 100, right: 50, bottom: 100, left: 50 },
  };
}
