import { test, expect } from './fixtures';

// Audit 2026-12-09, FIN-4 (Root's D2 b): with a main currency that has cents,
// "4,99" is never saved as 499: it's kept as typed, saved rounded, and the
// sheet says so. Pesos don't change.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('dollars as the main currency: 4,99 is saved as 5, not 499', async ({ page }) => {
  await page.goto('ajustes/moneda');
  await page.getByRole('button', { name: /USD ·/ }).first().click();
  await page.getByRole('alertdialog').getByRole('button', { name: /USD/ }).click();
  await expect(page.getByRole('button', { name: /USD ·/ }).first()).toHaveAttribute('aria-pressed', 'true');

  await page.goto('movimientos?nuevo=1');
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Café');
  const amount = dialog.getByLabel('Valor', { exact: true });
  await amount.fill('4,99');
  // Shown the way dollars write it (miles y centavos al editar, audit 2026-12-11 FIN-5).
  await expect(amount).toHaveValue('4.99');
  await expect(dialog.getByTestId('amount-rounded')).toContainText('Se guarda como');
  await expect(dialog.getByTestId('amount-rounded')).toContainText('5');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();

  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  const row = page.locator('[data-testid="tx-row"]:not([data-echo])').filter({ hasText: 'Café' }).first();
  await expect(row).toBeVisible();
  await expect(row).not.toContainText('499');
});

test('pesos keep whole numbers: no rounding line', async ({ page }) => {
  await page.goto('movimientos?nuevo=1');
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });
  const amount = dialog.getByLabel('Valor', { exact: true });
  await amount.fill('4,99');
  await expect(dialog.getByTestId('amount-rounded')).toHaveCount(0);
});
