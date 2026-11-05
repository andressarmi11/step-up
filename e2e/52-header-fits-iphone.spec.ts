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
  // The button hides before the seed commits, and a navigation right after
  // it aborted the write (as in 31-analytics-paging). Wait for the rows.
  await expect.poll(() => page.evaluate(() => new Promise<number>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const req = open.result.transaction('transactions').objectStore('transactions').count();
      req.onsuccess = () => resolve(req.result);
    };
  }))).toBeGreaterThan(0);

  for (const path of ['movimientos', 'analisis']) {
    await page.goto(path);
    const prev = page.getByRole('button', { name: /anterior/ }).first();
    await expect(prev).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });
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
    // Sub-pixel rounding (half a pixel) is not a jump.
    const after = (await prev.boundingBox())!;
    expect(Math.abs(after.x - before.x), `${path}: arrows moved`).toBeLessThan(1);
    expect(Math.abs(after.y - before.y), `${path}: arrows moved`).toBeLessThan(1);
  }
});
