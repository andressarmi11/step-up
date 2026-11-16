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
