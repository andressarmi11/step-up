import { test, expect } from './fixtures';

// Written against the phone layout (the + and its sheets, the Movimientos
// screen, the grouped Ajustes list). The default project is Desktop Chrome,
// which since phase 9 gets the desktop layout (§9g) — covered by
// 46-desktop-layout; this spec keeps checking the phone.
test.use({ viewport: { width: 390, height: 844 } });

test('creates an expense on a credit card', async ({ page }) => {
  // On the 10th to the 15th the purchase is also paid inside the same month
  // view and shows twice (Root, 2026-11-23): a fixed day keeps it once.
  await page.clock.setFixedTime(new Date('2026-11-20T12:00:00'));
  await page.goto('movimientos?nuevo=1');
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });

  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Compra con TC');
  await dialog.getByLabel('Valor', { exact: true }).fill('150000');
  // Redesign §9b: the method is Débito | Crédito | Efectivo; with one card, Crédito picks it.
  await dialog.getByRole('button', { name: 'Crédito', exact: true }).click();

  // The "Corte … · se paga el …" preview has to appear BEFORE saving.
  await expect(dialog.getByText(/Corte 15 · se paga el/)).toBeVisible();

  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Compra con TC')).toBeVisible();
  await expect(page.getByText(/se paga el/i)).toBeVisible();
});
