import { test, expect } from './fixtures';

// Audit 2026-12-11 FE-11: an old or mistyped link lands on Inicio, not on
// the router's developer 404 page.
test.use({ viewport: { width: 390, height: 844 } });

test('an unknown route goes to Inicio', async ({ page }) => {
  await page.goto('tema');
  await expect(page.getByRole('button', { name: 'Agregar movimiento' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Unexpected Application Error')).toHaveCount(0);
});
