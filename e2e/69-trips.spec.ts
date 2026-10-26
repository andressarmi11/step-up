import { test, expect } from './fixtures';

// Viajes (docs/VIAJES.md): from Movimientos, paid by a pocket, an expense in the + goes to the trip.
test.use({ viewport: { width: 390, height: 844 } });

test('a trip paid by savings takes the expense from the pocket, not from the month', async ({ page }) => {
  // 1.000.000 already saved, in Sin asignar.
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  await page.getByRole('dialog', { name: 'Nuevo gasto' }).getByRole('group', { name: 'Tipo de movimiento' }).getByRole('button', { name: 'Ahorro', exact: true }).click();
  let sheet = page.getByRole('dialog', { name: 'Nuevo ahorro' });
  await sheet.getByTestId('savings-welcome').getByRole('button', { name: 'Ya tenía ahorrado' }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('1000000');
  await sheet.getByRole('button', { name: 'Guardar lo que ya tenías' }).click();
  await expect(sheet).toBeHidden();
  // Something in Movimientos, so its search row (and Viajes) shows.
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByLabel('Valor', { exact: true }).fill('5000');
  await sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Pan');
  await sheet.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(sheet).toBeHidden();

  // Movimientos → Viajes → Nuevo viaje, paid by the whole pocket.
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Viajes', exact: true }).click();
  await page.getByRole('button', { name: '+ Nuevo viaje' }).first().click();
  const trip = page.getByRole('dialog', { name: 'Nuevo viaje' });
  await trip.getByLabel('Nombre').fill('Cartagena');
  await trip.getByRole('group', { name: '¿De dónde sale la plata?' }).getByRole('button', { name: 'Un bolsillo' }).click();
  await trip.getByRole('button', { name: 'Todo el bolsillo' }).click();
  await expect(trip.getByTestId('trip-fund-preview')).toContainText('$ 1.000.000');
  await trip.getByRole('button', { name: 'Crear viaje' }).click();
  await expect(page.getByText('Viaje creado')).toBeVisible();
  await expect(page.getByTestId('trip-card').filter({ hasText: 'Cartagena' })).toBeVisible();

  // The + knows the trip and pays with the pocket.
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  const rows = sheet.getByTestId('trip-rows');
  await expect(rows).toContainText('Cartagena');
  await sheet.getByLabel('Valor', { exact: true }).fill('200000');
  await expect(rows).toContainText('Quedan $ 800.000 para el viaje');
  await sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Hotel');
  await sheet.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(sheet).toBeHidden();

  // The trip's summary: it came from savings.
  await page.getByTestId('trip-card').filter({ hasText: 'Cartagena' }).click();
  const summary = page.getByTestId('trip-summary');
  await expect(summary).toContainText('$ 200.000');
  await expect(summary).toContainText('Del bolsillo');

  // Inicio: the trip card, and Mis ahorros went down.
  await page.goto('');
  await expect(page.getByTestId('trip-card').filter({ hasText: 'Cartagena' })).toBeVisible();
  await expect(page.getByTestId('home-savings')).toContainText('$ 800.000');
});

// Root's iPhone report: Desde/Hasta overlapped and the sheet ran off the right edge. It fits any width.
for (const width of [320, 390, 768, 1024]) {
  test(`the new trip sheet fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('viajes');
    await page.getByRole('button', { name: '+ Nuevo viaje' }).first().click();
    const trip = page.getByRole('dialog', { name: 'Nuevo viaje' });
    await trip.getByRole('group', { name: '¿De dónde sale la plata?' }).getByRole('button', { name: 'Un bolsillo' }).click();
    const box = async (label: string) => (await trip.getByLabel(label, { exact: true }).boundingBox())!;
    const from = await box('Desde');
    const to = await box('Hasta');
    // Side by side without touching, or stacked; never on top of each other.
    expect(from.x + from.width <= to.x || from.y + from.height <= to.y).toBe(true);
    expect(to.x + to.width).toBeLessThanOrEqual(width);
    const overflow = await trip.evaluate((el) => Array.from(el.querySelectorAll('*')).some((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX === 'visible' && n.getBoundingClientRect().right > window.innerWidth));
    expect(overflow).toBe(false);
  });
}

// Root: the budget is optional, so it hides behind "+ Agregar presupuesto"; dates read centred like the other fields.
test('the trip budget hides until asked for and dates show a readable label', async ({ page }) => {
  await page.goto('viajes');
  await page.getByRole('button', { name: '+ Nuevo viaje' }).first().click();
  const trip = page.getByRole('dialog', { name: 'Nuevo viaje' });
  await expect(trip.getByLabel('Presupuesto del viaje (opcional)')).toHaveCount(0);
  await trip.getByRole('button', { name: '+ Agregar presupuesto' }).click();
  await expect(trip.getByLabel('Presupuesto del viaje (opcional)')).toBeVisible();
  const name = (await trip.getByLabel('Nombre').boundingBox())!;
  const from = (await trip.getByLabel('Desde', { exact: true }).boundingBox())!;
  expect(Math.abs(from.height - name.height)).toBeLessThanOrEqual(2);
  await trip.getByLabel('Desde', { exact: true }).fill('2026-03-14');
  await expect(trip).toContainText('14 Mar 2026');
});
