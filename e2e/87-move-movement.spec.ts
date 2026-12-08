import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// "Mover un movimiento" (Root, 2026-12-08): the glass menu of a long press
// moves a row to another quincena; "Pagarla antes" moves a whole card
// statement to the day you'll pay it. Only WHEN the money leaves changes.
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

async function longPress(page: Page, concept: string) {
  // The row itself, not its grey echo where it was.
  const row = page.locator('[data-testid="tx-row"]:not([data-echo])').filter({ hasText: concept }).first();
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  return page.getByTestId('row-menu');
}

test('Mover a…: an expense moved to the next quincena leaves this one', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00'));
  await add(page, 'Sueldo', '3000000', 'Débito', 'ingreso');
  await page.goto('');
  const before = await teQueda(page);
  await add(page, 'Mercado', '120000', 'Débito');
  await page.goto('');
  expect(await teQueda(page)).toBe(before - 120_000);

  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  const menu = await longPress(page, 'Mercado');
  await menu.getByTestId('menu-move').click();
  // Today, then the next two quincenas.
  const targets = menu.getByTestId('move-target');
  await expect(targets).toHaveCount(3);
  await targets.nth(1).click();
  await expect(page.getByText(/^Movido al/)).toBeVisible();
  await expect(page.getByTestId('moved-chip').first()).toBeVisible();

  // "Volver al…" undoes the move.
  const again = await longPress(page, 'Mercado');
  await again.getByTestId('menu-move').click();
  await again.getByTestId('move-back').click();
  await expect(page.getByTestId('moved-chip')).toHaveCount(0);

  // To the quincena of 10 Nov, the next pay-cycle month: October gets it back.
  const third = await longPress(page, 'Mercado');
  await third.getByTestId('menu-move').click();
  await third.getByTestId('move-target').nth(2).click();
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
  await expect(sheet.getByText('Vence el 2 Dic')).toBeVisible();
  // The ruler is a native slider: Home = today.
  await sheet.getByTestId('card-pay-ruler').focus();
  await page.keyboard.press('Home');
  await sheet.getByTestId('card-pay-move').click();
  await expect(page.getByTestId('card-stamp')).toContainText('Lo pagas el 20 Oct');

  await page.goto('');
  expect(await teQueda(page)).toBe(before - 500_000);
});
