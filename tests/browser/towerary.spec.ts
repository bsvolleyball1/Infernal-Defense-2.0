import { test, expect } from '@playwright/test';

test('Dragon Roost groups the catalog by tier', async ({ page }) => {
  await page.goto('./');
  await page.locator('[data-open="towerary"]').click();

  const tiers = page.locator('#toweraryContent .towerary-tier');
  await expect(tiers).toHaveCount(3);
  for (const [tier, count] of [
    [1, 3],
    [2, 6],
    [3, 10],
  ]) {
    const tierSection = page.locator(`#toweraryContent [data-tier="${tier}"]`);
    await expect(tierSection.locator('h3')).toHaveText(`Tier ${tier} · ${count} dragons`);
    await expect(tierSection.locator('.towerary-card')).toHaveCount(count);
  }
  await expect(page.locator('#toweraryContent .towerary-card')).toHaveCount(19);
  await page.setViewportSize({ width: 390, height: 844 });
  const cols = await page
    .locator('#toweraryContent .towerary-grid')
    .first()
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(cols).toBe(3);
});
