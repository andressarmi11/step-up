import { test, expect } from './fixtures';

// Written against the phone layout (the + and its sheets, the Movimientos
// screen, the grouped Ajustes list). The default project is Desktop Chrome,
// which since phase 9 gets the desktop layout (§9g) — covered by
// 46-desktop-layout; this spec keeps checking the phone.
test.use({ viewport: { width: 390, height: 844 } });

test('shows the dashboard with sample data', async ({ page }) => {
  await page.goto('');
  await expect(page.getByText('Todavía no hay movimientos')).toBeVisible();

  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();

  // 1.42.0 (prototype): Resumen with Recibido, Gastado and Te queda, then
  // Falta pagar and the recent movements, with a way to see them all.
  const summary = page.getByTestId('home-summary');
  await expect(summary.getByText('Recibido', { exact: true })).toBeVisible();
  await expect(summary.getByText('Gastado', { exact: true })).toBeVisible();
  await expect(page.getByTestId('home-left')).toContainText('Te queda');
  await expect(page.getByTestId('home-to-pay').getByRole('heading')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver todo', exact: true })).toBeVisible();
  // The old duplicated cards and the separate breakdown button are gone.
  await expect(page.getByText('Esperas recibir')).toHaveCount(0);
  await expect(page.getByText('Desglose de lo que falta pagar')).toHaveCount(0);
});

test('Resumen opens Análisis for the detail', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await page.getByRole('button', { name: /^Resumen/ }).click();
  await expect(page).toHaveURL(/\/analisis$/);
});

test('"Ver todos" goes to Movimientos, which leads back to Inicio', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await page.getByRole('button', { name: 'Ver todo', exact: true }).click();
  await expect(page).toHaveURL(/\/movimientos$/);
  await page.getByRole('link', { name: 'Inicio' }).first().click();
  await expect(page.getByTestId('home-summary')).toBeVisible();
});

test('Inicio has no month arrows: it is always today (1.42.0)', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await expect(page.getByTestId('home-summary')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mes anterior' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Volver al mes actual' })).toHaveCount(0);
});
