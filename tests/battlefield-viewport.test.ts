import { describe, expect, it } from 'vitest';
import { battlefieldViewBox } from '../src/ui/battlefield-viewport';

describe('full-viewport battlefield camera', () => {
  it('uses the whole viewport for an authored device-shaped map', () => {
    const world = { width: (500 * 844) / 390, height: 500, mobile: true };
    const [x, y, width, height] = battlefieldViewBox(844, 390, { left: 0, right: 844, top: 60, bottom: 350 }, world)
      .split(' ')
      .map(Number);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(0);
    expect(width).toBeCloseTo(world.width);
    expect(height).toBeCloseTo(world.height);
  });
  for (const [width, height] of [
    [568, 320],
    [844, 390],
    [1024, 768],
    [1920, 1080],
  ]) {
    it(`keeps every world edge clear of controls without stretching at ${width}x${height}`, () => {
      const bounds = { left: 52, right: width - 52, top: 72, bottom: height - 52 };
      const [x, y, vw, vh] = battlefieldViewBox(width, height, bounds, { width: 700, height: 430 })
        .split(' ')
        .map(Number);
      const scale = width / vw;
      expect(scale).toBeCloseTo(height / vh);
      expect(-x * scale).toBeGreaterThanOrEqual(bounds.left - 0.001);
      expect((700 - x) * scale).toBeLessThanOrEqual(bounds.right + 0.001);
      expect(-y * scale).toBeGreaterThanOrEqual(bounds.top - 0.001);
      expect((430 - y) * scale).toBeLessThanOrEqual(bounds.bottom + 0.001);
    });
  }
  it('fits a rotated portrait mobile map cleanly between top and bottom HUD bounds', () => {
    const areaWidth = 390;
    const areaHeight = 844;
    const bounds = { left: 72, right: 772, top: 8, bottom: 382 };
    const [x, y, vw, vh] = battlefieldViewBox(
      areaHeight,
      areaWidth,
      bounds,
      { width: 888, height: 500, mobile: true },
      true,
    )
      .split(' ')
      .map(Number);
    const scale = areaHeight / vw;
    expect(scale).toBeCloseTo(areaWidth / vh);
    expect(-x * scale).toBeGreaterThanOrEqual(bounds.left - 0.001);
    expect((888 - x) * scale).toBeLessThanOrEqual(bounds.right + 0.001);
    expect(-y * scale).toBeGreaterThanOrEqual(bounds.top - 0.001);
    expect((500 - y) * scale).toBeLessThanOrEqual(bounds.bottom + 0.001);
  });
  it('zooms into a focus rectangle to crop dead inset margins in portrait', () => {
    const areaWidth = 390;
    const areaHeight = 844;
    const bounds = { left: 72, right: 772, top: 2, bottom: 388 };
    const focus = { x: 40, y: 90, width: 808, height: 320 };
    const [x, y, vw, vh] = battlefieldViewBox(
      areaHeight,
      areaWidth,
      bounds,
      { width: 888, height: 500, mobile: true },
      true,
      focus,
    )
      .split(' ')
      .map(Number);
    const scale = areaHeight / vw;
    expect(scale).toBeCloseTo(areaWidth / vh);
    expect((focus.x - x) * scale).toBeGreaterThanOrEqual(bounds.left - 0.001);
    expect((focus.x + focus.width - x) * scale).toBeLessThanOrEqual(bounds.right + 0.001);
    expect((focus.y - y) * scale).toBeGreaterThanOrEqual(bounds.top - 0.001);
    expect((focus.y + focus.height - y) * scale).toBeLessThanOrEqual(bounds.bottom + 0.001);
    // Zoomed scale is tighter than fitting the full uncropped 888x500 world.
    expect(scale).toBeGreaterThan(Math.min((bounds.right - bounds.left) / 888, (bounds.bottom - bounds.top) / 500));
  });
  it('prevents #battleStatus from dynamically wrapping and triggering map zoom jumps', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/ui/defense.css', 'utf8');
    const statusBlock = css.match(/#battleStatus\s*\{[^}]*\}/)?.[0] ?? '';
    expect(statusBlock).toContain('flex-wrap: nowrap');
    expect(statusBlock).not.toContain('flex-wrap: wrap');

    const narrowBlock = css.match(/@media\s*\(max-width:\s*520px\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(narrowBlock).toContain('display: grid');
    expect(narrowBlock).not.toContain('flex-wrap: wrap');
  });
});
