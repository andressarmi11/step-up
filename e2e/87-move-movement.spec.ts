import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// "Mover un movimiento" (Root, 2026-12-08, first-round design): "Sale la
// plata" in the form and "Mover" in a selection move a row to another
// quincena; "Pagarla antes" moves a whole card statement to the day you'll
// pay it. Only WHEN the money leaves changes.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

async function teQueda(page: Page): Promise<number> {
  const heading = page.getByRole('heading', { level: 1, name: /Te queda en/ });
  await heading.waitFor();
  const text = (await heading.locator('xpath=following-sibling::*[1]').textContent()) ?? '';
  return Number(text.replace(/[^\d-]/g, ''));
}

async function add(page: Page, concept: string, amount: string, method: string, type?: 'ingreso') {
  await page.goto(`movimientos?nuevo=1${type ? `&tipo=${type}` : ''}`);
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill(concept);
  await dialog.getByLabel('Valor', { exact: true }).fill(amount);
  await dialog.getByRole('button', { name: method, exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
}

test('Sale la plata: an expense moved to another quincena, from its form and from a selection', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00'));
  await add(page, 'Sueldo', '3000000', 'Débito', 'ingreso');
  await page.goto('');
  const before = await teQueda(page);
  await add(page, 'Mercado', '120000', 'Débito');
  await page.goto('');
  expect(await teQueda(page)).toBe(before - 120_000);

  // The form: "Sale la plata" opens "¿Cuándo sale la plata?". Only what's
  // still to pay moves (audit 2026-12-09, D4 a): today's debit is paid, so
  // it's ticked back to pending first.
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  await page.getByRole('button', { name: 'Marcar Mercado como pendiente' }).click();
  await expect(page.getByRole('button', { name: 'Marcar Mercado como pagado' })).toBeVisible();
  const row = page.locator('[data-testid="tx-row"]:not([data-echo])').filter({ hasText: 'Mercado' }).first();
  await row.getByRole('button', { name: /^Mercado/ }).click();
  await page.getByTestId('money-leaves').click();
  const sheet = page.getByTestId('move-sheet');
  // This quincena (now), then the next two, then "Otro día…".
  const radios = sheet.getByRole('radio');
  await expect(radios).toHaveCount(4);
  // One Tab stop and the arrows pick (FE-9).
  await expect(radios.nth(0)).toHaveAttribute('tabindex', '0');
  await expect(radios.nth(1)).toHaveAttribute('tabindex', '-1');
  await radios.nth(1).click();
  await expect(sheet.getByTestId('move-impact')).toContainText('Presupuestos no cambian');
  await sheet.getByRole('button', { name: 'Mover' }).click();
  await expect(page.getByText('Movido al 25 Oct')).toBeVisible();
  await expect(row.getByTestId('moved-chip')).toHaveText(/Del 20 Oct/);

  // A selection: "Mover" in the bar, to the quincena of 10 Nov (next pay-cycle month).
  await page.getByRole('button', { name: 'Seleccionar' }).first().click();
  await row.getByRole('button', { name: /^Mercado/ }).click();
  await page.getByRole('toolbar', { name: 'Acciones sobre lo seleccionado' }).getByRole('button', { name: 'Mover' }).click();
  await page.getByTestId('move-sheet').getByRole('radio').nth(2).click();
  await page.getByTestId('move-sheet').getByRole('button', { name: 'Mover' }).click();
  await expect(page.getByText('Movido al 10 Nov')).toBeVisible();
  await page.goto('');
  expect(await teQueda(page)).toBe(before);
});

test('Pagarla antes: a card statement moved to today comes out of this quincena', async ({ page }) => {
  // Bought on 20 Oct (after the cut on the 15th): the bank charges it on 2 Dic.
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00'));
  await add(page, 'Sueldo', '3000000', 'Débito', 'ingreso');
  await page.goto('');
  const before = await teQueda(page);
  await add(page, 'Compra con TC', '500000', 'Crédito');
  await page.goto('');
  expect(await teQueda(page)).toBe(before);

  await page.goto('tarjeta');
  await page.getByTestId('card-pay-early').first().click();
  const sheet = page.getByTestId('card-pay');
  await expect(sheet).toContainText('Vence el 2 Dic');
  // "¿Lo pagas antes?": today first.
  await sheet.getByRole('radio', { name: /El 20 Oct/ }).click();
  await expect(sheet.getByTestId('card-pay-impact')).toContainText('Sale de: Quincena del 10 (10 – 24 Oct). Antes: Quincena del 25');
  await sheet.getByTestId('card-pay-move').click();
  await expect(page.getByTestId('card-stamp')).toContainText('Lo pagas el 20 Oct');

  await page.goto('');
  expect(await teQueda(page)).toBe(before - 500_000);
});

test('Lo pagado no se mueve y un ingreso dice "Entró la plata" (audit 2026-12-09, D4 a, FE-2)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00'));
  await add(page, 'Sueldo', '3000000', 'Débito', 'ingreso');
  await add(page, 'Almuerzo', '20000', 'Débito');
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).click();

  const open = async (concept: string) => {
    const row = page.locator('[data-testid="tx-row"]:not([data-echo])').filter({ hasText: concept }).first();
    await row.getByRole('button', { name: new RegExp(`^${concept}`) }).click();
  };
  await open('Almuerzo');
  const paid = page.getByTestId('money-leaves');
  await expect(paid).toContainText('Salió la plata');
  await expect(paid).not.toHaveRole('button');
  await page.keyboard.press('Escape');

  await open('Sueldo');
  await expect(page.getByTestId('money-leaves')).toContainText('Entró la plata');
});

// Audit 2026-12-09, FE-1: a change not saved yet goes along with "Sale la plata".
test('Sale la plata with an unsaved amount saves it before moving', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00'));
  await add(page, 'Gasolina', '60000', 'Débito');
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  // Only what's still to pay moves (D4 a).
  await page.getByRole('button', { name: 'Marcar Gasolina como pendiente' }).click();
  await expect(page.getByRole('button', { name: 'Marcar Gasolina como pagado' })).toBeVisible();
  const row = page.locator('[data-testid="tx-row"]:not([data-echo])').filter({ hasText: 'Gasolina' }).first();
  await row.getByRole('button', { name: /^Gasolina/ }).click();
  const form = page.getByRole('dialog').filter({ has: page.getByTestId('money-leaves') });
  await form.getByLabel('Valor', { exact: true }).fill('99999');
  await form.getByTestId('money-leaves').click();
  const sheet = page.getByTestId('move-sheet');
  await sheet.getByRole('radio').nth(1).click();
  await sheet.getByRole('button', { name: 'Mover' }).click();
  await expect(page.getByText('Movido al 25 Oct')).toBeVisible();
  await expect(row).toContainText('99.999');
});
