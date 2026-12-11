import { test, expect, verTodos } from './fixtures';

// Audit F-9: the Movimientos search starts at two letters (one letter keeps
// the month's list instead of matching the whole history) and still finds a
// movement by any part of its concept.
test.use({ viewport: { width: 390, height: 844 } });
test.use({ reducedMotion: 'reduce' });

async function agregar(page: import('@playwright/test').Page, concept: string, amount: string) {
  await page.goto('movimientos?nuevo=1');
  const d = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await d.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill(concept);
  await d.getByLabel('Valor', { exact: true }).fill(amount);
  await d.getByRole('button', { name: 'Débito' }).click();
  await d.getByRole('button', { name: 'Guardar' }).click();
  await expect(d).toBeHidden();
}

test('one letter does not search yet; two letters find by any part of the concept', async ({ page }) => {
  await agregar(page, 'Mercado', '200000');
  await agregar(page, 'Taxi', '15000');
  await page.goto('movimientos');
  await verTodos(page);

  await page.getByRole('button', { name: 'Buscar en todo el historial' }).click();
  const search = page.getByRole('searchbox', { name: 'Buscar en todo el historial' });
  await search.fill('x');
  // Still the month's list: both rows, no "no results".
  await expect(page.getByText('Mercado')).toBeVisible();
  await expect(page.getByText('Taxi')).toBeVisible();

  await search.fill('ax');
  await expect(page.getByText('Taxi')).toBeVisible();
  await expect(page.getByText('Mercado')).toBeHidden();
  await expect(page.getByTestId('search-see-more')).toHaveCount(0);
});
