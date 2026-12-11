import { test, expect } from './fixtures';

// Audit 2026-11-10 (UX-1, QA-2): the filter chips of Movimientos don't move
// up and down when dragged (Root's video), and a vertical swipe that starts
// on them still scrolls the page: the row must not swallow the gesture.
test.use({ viewport: { width: 390, height: 480 }, hasTouch: true, isMobile: true });
// The finger is driven through Chromium's DevTools protocol.
test.skip(({ browserName }) => browserName !== 'chromium', 'touch gestures need CDP');

test('a vertical swipe that starts on the filters scrolls the page, and the row stays put', async ({ page }) => {
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  // 1.42.0: every filter waits behind the lupa, in one row.
  await page.getByRole('button', { name: 'Buscar en todo el historial' }).click();
  const row = page.getByTestId('movements-filters');
  await expect(row).toBeVisible();
  await expect(row).toHaveCSS('overflow-y', 'hidden');
  await expect(row).toHaveCSS('touch-action', 'auto');

  const box = (await row.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 16; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 10 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
  expect(await row.evaluate((el) => el.scrollTop)).toBe(0);
});
