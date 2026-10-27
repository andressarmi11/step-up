import { test as base } from '@playwright/test';
import { test, expect } from './fixtures';

// Gaps the total audit's QA table found (F-5, F-6, F-9, F-10): confirmations
// that were never asserted, and the public account-deletion page.
test.use({ viewport: { width: 390, height: 844 } });

test('F-6: deleting a payment method asks first, and Cancelar keeps it', async ({ page }) => {
  await page.goto('ajustes/metodos');
  const card = page.getByRole('group', { name: 'Débito', exact: true });
  await card.getByRole('button', { name: /Débito/ }).first().click();
  await expect(card).toHaveAttribute('data-open', 'true');
  await card.getByRole('button', { name: /Débito/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Editar método de pago' });
  await sheet.getByRole('button', { name: 'Eliminar' }).click();
  const sure = page.getByRole('alertdialog', { name: '¿Eliminar Débito?' });
  await sure.getByRole('button', { name: 'Cancelar' }).click();
  await expect(sure).toBeHidden();
  await sheet.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('alertdialog', { name: '¿Eliminar Débito?' }).getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByRole('group', { name: 'Débito', exact: true })).toHaveCount(0);
});

test('F-10: leaving the + with an amount typed asks, and "Seguir editando" keeps it', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByLabel('Valor', { exact: true }).fill('25000');
  await page.keyboard.press('Escape');
  const sure = page.getByRole('alertdialog', { name: '¿Salir sin guardar?' });
  await expect(sure).toBeVisible();
  await sure.getByRole('button', { name: 'Seguir editando' }).click();
  await expect(sheet.getByLabel('Valor', { exact: true })).toHaveValue(/25/);
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog', { name: '¿Salir sin guardar?' }).getByRole('button', { name: 'Salir' }).click();
  await expect(sheet).toBeHidden();
});

test('F-10: changing the main currency asks, and Cancelar leaves it as it was', async ({ page }) => {
  await page.route('https://open.er-api.com/**', (route) => route.fulfill({ json: { result: 'success', base_code: 'COP', rates: { COP: 1, USD: 0.00025 } } }));
  await page.goto('ajustes/moneda');
  const main = page.locator('.currency-main');
  await main.getByRole('button', { name: /Dólar estadounidense/ }).click();
  const sure = page.getByRole('alertdialog', { name: '¿Cambiar la moneda a USD?' });
  await expect(sure).toBeVisible();
  await sure.getByRole('button', { name: 'Cancelar' }).click();
  await expect(sure).toBeHidden();
  await expect(main.getByRole('button', { name: /Peso colombiano/ })).toHaveAttribute('aria-pressed', 'true');
});

// The plain test: no onboarding, nobody signed in.
base('F-9: the account-deletion page is public, with no session', async ({ page }) => {
  await page.goto('legal/eliminar-cuenta');
  await expect(page.getByRole('heading', { name: 'Eliminar tu cuenta' })).toBeVisible();
});

test('F-5: a trip that no longer exists says so instead of "no trips yet"', async ({ page }) => {
  await page.goto('viajes/no-existe');
  await expect(page.getByText('Este viaje ya no existe')).toBeVisible();
  await expect(page.getByText('Aún no tienes viajes')).toHaveCount(0);
});
