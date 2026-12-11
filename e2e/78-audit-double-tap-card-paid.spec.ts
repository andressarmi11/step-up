import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Audit 2026-11-15 (T-03): the cuadre doesn't charge the card twice, and a
// double tap on Guardar writes once.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

const QUESTION = '¿Cuánto tienes hoy entre cuentas y efectivo?';

async function add(page: Page, concept: string, amount: string, method: string) {
  await page.goto('movimientos?nuevo=1');
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill(concept);
  await dialog.getByLabel('Valor', { exact: true }).fill(amount);
  await dialog.getByRole('button', { name: method, exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
}

async function square(page: Page, amount: string) {
  await page.goto('ajustes/cuadre');
  await page.getByLabel(QUESTION).fill(amount);
  await page.getByRole('button', { name: 'Cuadrar saldo' }).click();
}

test('a double tap on Guardar in the cuadre writes one adjustment', async ({ page }) => {
  await square(page, '1000000');
  await expect(page.getByText(/desde hoy cuadramos/)).toBeVisible();
  await square(page, '950000');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Guardar' }).dblclick();
  await expect(page.getByText(/Ajuste de − \$\s?50\.000 anotado/)).toBeVisible();

  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(page.getByText('Ajuste de cuadre')).toHaveCount(1);
});

test('a double tap on Guardar recurrente saves one repeat', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByLabel('Valor', { exact: true }).fill('89000');
  await sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Internet casa');
  // Repetir is the square button beside Guardar; it opens its own page in the sheet.
  await sheet.getByTestId('move-repeat').click();
  await sheet.getByRole('radio', { name: 'Cada mes' }).click();
  const rec = page.getByRole('dialog', { name: 'Nuevo gasto recurrente' });
  await rec.getByLabel('Cada mes, el día').fill('5');
  await rec.getByRole('button', { name: 'Guardar recurrente' }).dblclick();
  await expect(rec).toBeHidden();

  await page.goto('ajustes/recurrentes');
  await expect(page.getByText('Internet casa')).toHaveCount(1);
});

test('paying the card since the last cuadre is not a shortfall', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-05T12:00:00'));
  await square(page, '1000000');
  await expect(page.getByText(/desde hoy cuadramos/)).toBeVisible();
  await add(page, 'Compra TC', '200000', 'Crédito');

  // Two months later the statement is paid: $200.000 left the account.
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
  await page.goto('tarjeta');
  await page.getByRole('button', { name: 'Marcar pagado' }).first().click();
  // 1.30.0 asks which account it left; without one, the notice covers it.
  await page.getByTestId('pay-from-none').click();
  await expect(page.getByRole('button', { name: 'Marcar pagado' })).toHaveCount(0);

  await square(page, '790000');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByTestId('reconcile-card-paid')).toContainText(/Pagaste la tarjeta por \$\s?200\.000/);
  await expect(dialog.getByText(/\$\s?800\.000/)).toBeVisible();
  await expect(dialog.getByText(/− \$\s?10\.000/).first()).toBeVisible();
});
