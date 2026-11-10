import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Producto II (auditoría 1.3.0, propuestas 5 a 7), on the phone layout.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

async function add(page: Page, concept: string, amount: string, method: string, type?: 'ingreso') {
  await page.goto(`movimientos?nuevo=1${type ? `&tipo=${type}` : ''}`);
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill(concept);
  await dialog.getByLabel('Valor', { exact: true }).fill(amount);
  await dialog.getByRole('button', { name: method, exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
}

test('tarjeta: una devolución resta del extracto y el pago parcial pasa el resto al siguiente', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-05T12:00:00'));
  await add(page, 'Compra TC', '500000', 'Crédito');
  await add(page, 'Devolución tienda', '100000', 'Crédito', 'ingreso');

  await page.goto('tarjeta');
  await expect(page.getByText('− $ 100.000').or(page.getByText('− $100.000'))).toBeVisible();
  await expect(page.getByText(/\$\s?400\.000/).first()).toBeVisible();

  await page.getByTestId('partial-pay').click();
  await page.getByTestId('partial-amount').fill('150000');
  await expect(page.getByText(/Pasan \$\s?250\.000 al siguiente extracto/)).toBeVisible();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Saldo del extracto anterior')).toBeVisible();
  await expect(page.getByText(/\$\s?250\.000/).first()).toBeVisible();
});

test('cuadre con el banco: lo que escribes es tu saldo de hoy y no crea ningún ajuste', async ({ page }) => {
  await page.goto('ajustes/cuadre');
  const input = page.getByLabel('¿Cuánto tienes hoy en Débito?');
  // The Cuadrar button fits inside the screen, next to the field (1.11.1).
  const box = await page.getByRole('button', { name: 'Guardar saldo de hoy' }).first().boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390 - 16);
  await input.fill('1000000');
  await page.getByRole('button', { name: 'Guardar saldo de hoy' }).first().click();
  await expect(page.getByText(/tu saldo de hoy es \$\s?1\.000\.000/)).toBeVisible();

  await add(page, 'Mercado', '120000', 'Débito');
  await page.goto('ajustes/cuadre');
  await page.getByLabel('¿Cuánto tienes hoy en Débito?').fill('850000');
  await expect(page.getByText(/La app tenía \$\s?880\.000\. Desde hoy cuenta \$\s?850\.000/)).toBeVisible();
  await page.getByRole('button', { name: 'Guardar saldo de hoy' }).first().click();
  await expect(page.getByText(/tu saldo de hoy es \$\s?850\.000/)).toBeVisible();

  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(page.getByText('Ajuste de cuadre')).toHaveCount(0);
});

test('repetidos: sugeridos para Colombia abren el formulario lleno', async ({ page }) => {
  await page.goto('ajustes/recurrentes');
  await page.getByTestId('tpl-prima').click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo recurrente' });
  await expect(dialog.getByRole('textbox', { name: 'Valor' })).toHaveValue('');
  await expect(dialog.locator('input[value="Prima"]')).toBeVisible();
});
