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

const QUESTION = '¿Cuánto tienes hoy entre cuentas y efectivo?';

test('cuadre con el banco: el diálogo muestra la diferencia y solo Guardar anota el ajuste', async ({ page }) => {
  await page.goto('ajustes/cuadre');
  // The button fits inside the screen.
  const box = await page.getByRole('button', { name: 'Cuadrar saldo' }).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390 - 16);
  await page.getByLabel(QUESTION).fill('1000000');
  await page.getByRole('button', { name: 'Cuadrar saldo' }).click();
  await expect(page.getByText(/desde hoy cuadramos/)).toBeVisible();

  await add(page, 'Mercado', '120000', 'Débito');
  await page.goto('ajustes/cuadre');
  await page.getByLabel(QUESTION).fill('850000');
  await page.getByRole('button', { name: 'Cuadrar saldo' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByText('Se esperaba')).toBeVisible();
  await expect(dialog.getByText(/\$\s?880\.000/)).toBeVisible();
  await expect(dialog.getByText('Faltante')).toBeVisible();
  await expect(dialog.getByText(/− \$\s?30\.000/).first()).toBeVisible();
  await expect(dialog.getByText(/Se anotará un gasto de \$\s?30\.000/)).toBeVisible();

  // Cancelar writes nothing.
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(page.getByText('Ajuste de cuadre')).toHaveCount(0);

  await page.goto('ajustes/cuadre');
  await page.getByLabel(QUESTION).fill('850000');
  await page.getByRole('button', { name: 'Cuadrar saldo' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(/Ajuste de − \$\s?30\.000 anotado/)).toBeVisible();

  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Pagados', exact: true }).click();
  await expect(page.getByText('Ajuste de cuadre').first()).toBeVisible();
});

test('cuadre con el banco: marcar un pendiente en el diálogo cambia lo esperado', async ({ page }) => {
  // A rent that was paid in real life but is still pending in the app.
  await page.goto('movimientos?nuevo=1');
  const form = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await form.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Arriendo');
  await form.getByLabel('Valor', { exact: true }).fill('800000');
  await form.getByRole('button', { name: /Más opciones/ }).click();
  await form.getByRole('button', { name: /Ya está pagado/ }).click();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  await page.goto('ajustes/cuadre');
  await page.getByLabel(QUESTION).fill('2000000');
  await page.getByRole('button', { name: 'Cuadrar saldo' }).click();
  await page.getByLabel(QUESTION).fill('1000000');
  await page.getByRole('button', { name: 'Cuadrar saldo' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByText(/− \$\s?1\.000\.000/).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Ya lo pagué' }).click();
  await expect(dialog.getByText(/\$\s?1\.200\.000/)).toBeVisible();
  await expect(dialog.getByText(/− \$\s?200\.000/).first()).toBeVisible();
});

test('repetidos: sugeridos para Colombia abren el formulario lleno', async ({ page }) => {
  await page.goto('ajustes/recurrentes');
  await page.getByTestId('tpl-prima').click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo recurrente' });
  await expect(dialog.getByRole('textbox', { name: 'Valor' })).toHaveValue('');
  await expect(dialog.locator('input[value="Prima"]')).toBeVisible();
});
