import { test, expect, type Page } from '@playwright/test';
import { monsters } from '../../src/content/monsters';

async function openBestiary(page: Page, kinds: string[]): Promise<void> {
  await page.addInitScript(
    (entries) => localStorage.setItem('infernalDefense.bestiary', JSON.stringify(entries)),
    kinds,
  );
  await page.goto('./');
  await page.locator('[data-open="bestiary"]').click();
}

test('empty bestiary retains discovery guidance', async ({ page }) => {
  await openBestiary(page, []);
  await expect(page.getByText('No creatures recorded yet')).toBeVisible();
  await expect(page.locator('.creature-card')).toHaveCount(0);
  await expect(page.locator('.creature-dialog')).toHaveCount(0);
});

test('single discovered creature opens accessible stats and returns focus on dismissal', async ({ page }) => {
  await openBestiary(page, ['hellhound']);
  const card = page.getByRole('button', { name: 'Hellhound', exact: true });
  await expect(page.locator('.bestiary-heading')).toHaveText('1 creature');
  await expect(page.locator('.creature-card')).toHaveCount(1);
  await expect(card).toHaveText('Hellhound');
  await card.click();
  const dialog = page.getByRole('dialog', { name: 'Hellhound' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('dd')).toHaveText(['50 HP', '5']);
  await expect(dialog).toContainText('75% resistance to fire dragons.');
  await expect
    .poll(() => dialog.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(card).toBeFocused();
  await expect(page.locator('[data-page="bestiary"]')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Close creature details' }).click();
  await expect(card).toBeFocused();
  await card.click();
  await page.mouse.click(2, 2);
  await expect(dialog).not.toBeVisible();
  await expect(card).toBeFocused();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 1440, height: 900 },
]) {
  test(`grid navigation and popup bounds at ${viewport.width}x${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, hasTouch: true, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await openBestiary(page, Object.keys(monsters));
      const count = Object.keys(monsters).length;
      const grid = page.locator('.bestiary-grid');
      await expect(page.locator('.bestiary-heading')).toHaveText(`${count} creatures`);
      await expect(page.locator('.creature-card')).toHaveCount(count);
      const cols = await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      if (viewport.width < 720) {
        expect(cols).toBe(3);
      } else {
        expect(cols).toBeGreaterThanOrEqual(3);
      }
      await page.locator('.creature-card').first().focus();
      await page.keyboard.press('End');
      await expect(page.locator('.creature-card').last()).toBeFocused();
      await page.keyboard.press('Home');
      await expect(page.locator('.creature-card').first()).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.creature-card').nth(1)).toBeFocused();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const bounds = (await dialog.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(8);
      expect(bounds.y).toBeGreaterThanOrEqual(8);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width - 8);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height - 8);
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Close creature details' })).toBeFocused();
      await page.keyboard.press('Escape');
      await page.locator('[data-creature="imp"]').click();
      await expect(page.locator('.creature-stats')).toContainText('Health15 HP');
      await expect(page.locator('.creature-stats')).toContainText('Speed rating5');
      await page.keyboard.press('Escape');
      await page.locator('[data-page="bestiary"] [data-home]').click();
      await page.locator('[data-open="bestiary"]').click();
      await expect(page.locator('.creature-dialog')).toHaveCount(1);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
