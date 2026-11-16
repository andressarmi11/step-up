import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Audit 2026-11-15 (T-07, FIN-1b, Root's D11 a): "Marcar pagado" asks which
// account the payment left and records it as a movement that isn't spending.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

const QUESTION = '¿Cuánto tienes hoy entre cuentas y efectivo?';

async function square(page: Page, amount: string) {
  await page.goto('ajustes/cuadre');
  await page.getByLabel(QUESTION).fill(amount);
  await page.getByRole('button', { name: 'Cuadrar saldo' }).click();
}

test('paying the card from Débito: the cuadre matches with no adjustment', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-05T12:00:00'));
  await square(page, '1000000');
  await expect(page.getByText(/desde hoy cuadramos/)).toBeVisible();

  await page.goto('movimientos?nuevo=1');
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Compra TC');
  await dialog.getByLabel('Valor', { exact: true }).fill('200000');
  await dialog.getByRole('button', { name: 'Crédito', exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();

  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00'));
  await page.goto('tarjeta');
  await page.getByRole('button', { name: 'Marcar pagado' }).first().click();
  const sheet = page.getByRole('dialog', { name: '¿De qué cuenta salió el pago?' });
  await sheet.getByRole('button', { name: 'Débito', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: 'Marcar pagado' })).toHaveCount(0);

  // $1.000.000 − the $200.000 payment: exact, and no "Pagaste la tarjeta" on top.
  await square(page, '800000');
  await expect(page.getByText('Cuadra exacto. Nada que ajustar')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(page.getByText(/^Pago tarjeta /)).toHaveCount(1);
  await expect(page.getByText('Ajuste de cuadre')).toHaveCount(0);
});
