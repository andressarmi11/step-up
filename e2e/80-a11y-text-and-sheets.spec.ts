import { test, expect } from './fixtures';

// Audit 2026-11-15 T-15.
test.use({ viewport: { width: 390, height: 844 } });

test('FE-3: the budget sheet closes with Cancelar', async ({ page }) => {
  await page.goto('ajustes/presupuestos');
  await page.getByRole('button', { name: /Definir presupuesto/ }).first().click();
  const sheet = page.getByRole('dialog', { name: /^Presupuesto de / });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(sheet).toBeHidden();
});

test('FE-4: Tamaño del texto Grande makes <html> and the letters bigger, and it stays', async ({ page }) => {
  await page.goto('ajustes/tema');
  const group = page.getByRole('group', { name: 'Tamaño del texto' });
  await expect(group.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');
  const title = page.getByRole('heading', { name: 'Tamaño del texto' });
  const before = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('16px');

  await group.getByRole('button', { name: 'Grande' }).click();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('18px');
  const after = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(after).toBeCloseTo(before * 1.125, 1);

  await page.reload();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('18px');
  await page.getByRole('group', { name: 'Tamaño del texto' }).getByRole('button', { name: 'Normal' }).click();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('16px');
});

// Audit 2026-12-14 FE-1 (Root's D4 a): at 360 px with Texto grande a row's
// name may take two lines instead of "Arrien…"; the day and "En tarjeta"
// don't cut each other either.
test.describe('rows at 360 px with Texto grande', () => {
  test.use({ viewport: { width: 360, height: 780 } });
  test('names read whole, in up to two lines', async ({ page }) => {
    await page.goto('movimientos');
    await page.evaluate(() => localStorage.setItem('stepup.textSize', 'large'));
    await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
    await page.waitForTimeout(600);
    await page.reload();
    await expect(page.locator('main .tx-concept').first()).toBeVisible();
    const names = await page.locator('main .tx-concept').evaluateAll((els) => els.map((el) => ({
      text: el.textContent ?? '',
      cut: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
      lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight || '20')),
    })));
    expect(names.length).toBeGreaterThan(3);
    // Sample names ("Arriendo (ejemplo)", "Saldo a favor") fit whole.
    expect(names.filter((n) => n.cut).map((n) => n.text)).toEqual([]);
    expect(Math.max(...names.map((n) => n.lines))).toBeLessThanOrEqual(2);
    // The day header never cuts its date: "En tarjeta" drops below when needed.
    const days = await page.locator('main [data-testid="day-on-card"]').evaluateAll((els) => els.map((el) => {
      const title = el.parentElement!.firstElementChild as HTMLElement;
      return title.scrollWidth <= title.clientWidth + 1;
    }));
    expect(days.every(Boolean)).toBe(true);
  });
});
