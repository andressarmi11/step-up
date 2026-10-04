import { test, expect } from './fixtures';

/**
 * On a 390px iPhone (12, 13, 14) the "back to today" button and the month
 * arrows drew over the word "Movimientos" once you paged away. The title
 * keeps its width now, and the navigator goes under it when both don't fit.
 */
test.use({ viewport: { width: 390, height: 844 } });

test('paged away on a 390px phone, the navigator never covers the title, and does not jump', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await expect(page.getByRole('button', { name: 'Cargar datos de ejemplo' })).toBeHidden();

  for (const path of ['movimientos', 'analisis']) {
    await page.goto(path);
    const prev = page.getByRole('button', { name: /anterior/ }).first();
    const before = (await prev.boundingBox())!;
    await prev.click();
    const today = page.getByRole('button', { name: /^Volver al/ }).first();
    await expect(today).toBeVisible();

    // The title's text, not its box: the box used to shrink under it.
    const titleRight = await page.locator('h1').first().evaluate((h) => {
      const r = document.createRange();
      r.selectNodeContents(h);
      return r.getBoundingClientRect().right;
    });
    const titleBox = (await page.locator('h1').first().boundingBox())!;
    const todayBox = (await today.boundingBox())!;
    const overlaps = todayBox.x < titleRight && todayBox.y < titleBox.y + titleBox.height && todayBox.y + todayBox.height > titleBox.y;
    expect(overlaps, `${path}: Today overlaps the title`).toBe(false);

    // Today appearing didn't move the arrows.
    expect((await prev.boundingBox())!).toEqual(before);
  }
});
