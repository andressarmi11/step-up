import { test, expect } from './fixtures';

/**
 * Root's asks (1.24.0): a new category can apply to both expenses and
 * income; tapping a budget's name opens its sheet, not just the amount;
 * the amount groups its thousands as it's typed.
 */
test.use({ viewport: { width: 390, height: 900 } });

test('a new category can be "Ambos"', async ({ page }) => {
  await page.goto('ajustes/categorias');
  await page.getByRole('button', { name: /Nueva categoría|\+ Nueva/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nueva categoría' });
  const both = dialog.getByRole('group', { name: 'Aplica a' }).getByRole('button', { name: 'Ambos' });
  await both.click();
  await expect(both).toHaveAttribute('aria-pressed', 'true');
});

test('tapping a budget category opens its sheet, and the amount shows its thousands', async ({ page }) => {
  await page.goto('ajustes/presupuestos');
  await page.getByTestId('budget-row-cat-hogar').getByRole('button', { name: 'Hogar', exact: true }).click();
  const amount = page.getByLabel('Presupuesto mensual');
  await expect(amount).toBeVisible();
  await amount.fill('400000');
  await expect(amount).toHaveValue('400.000');
});
