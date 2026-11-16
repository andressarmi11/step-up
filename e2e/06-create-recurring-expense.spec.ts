import { test, expect, openEditMenu } from './fixtures';

test('creates a recurring (fixed) expense and shows its instance in transactions', async ({ page }) => {
  // A fixed mid-month day: from the 29th on, the clicks below ran into the next month (audit F-1).
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00'));
  await page.goto('ajustes/recurrentes');
  await page.getByRole('button', { name: '+ Nuevo recurrente' }).click();

  const dialog = page.getByRole('dialog', { name: 'Nuevo recurrente' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Gimnasio E2E');
  await dialog.getByLabel('Valor', { exact: true }).fill('100000');
  // On today's day: Movimientos opens on today's pay-period month, which the
  // next 1st (the default day) falls outside of from the 2nd to the pay day.
  for (let d = 1; d < 15; d++) await dialog.getByRole('button', { name: 'Un día después' }).click();
  await dialog.getByRole('button', { name: 'Débito' }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Gimnasio E2E').first()).toBeVisible();

  // The rule materializes into a real instance when saved.
  await page.goto('movimientos');
  await expect(page.getByText('Gimnasio E2E').first()).toBeVisible();
});

test.describe('on the phone', () => {
test.use({ viewport: { width: 390, height: 844 } });
test('duplicating a recurring occurrence makes a copy instead of doing nothing', async ({ page }) => {
  // A fixed mid-month day: from the 29th on, the clicks below ran into the next month (audit F-1).
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00'));
  await page.goto('ajustes/recurrentes');
  await page.getByRole('button', { name: '+ Nuevo recurrente' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo recurrente' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Gimnasio E2E');
  await dialog.getByLabel('Valor', { exact: true }).fill('100000');
  for (let d = 1; d < 15; d++) await dialog.getByRole('button', { name: 'Un día después' }).click();
  await dialog.getByRole('button', { name: 'Débito' }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();

  await page.goto('movimientos');
  await page.getByText('Gimnasio E2E').first().click();
  const editar = page.getByRole('dialog', { name: 'Editar movimiento' });
  await openEditMenu(editar);
  await editar.getByRole('button', { name: 'Duplicar' }).click();
  await expect(editar).toBeHidden();
  await expect(page.getByText('Gimnasio E2E')).toHaveCount(2);
});
});

test('"Dos veces al mes" saves two monthly repeats on fixed days (audit FIN-4, D12)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00'));
  await page.goto('ajustes/recurrentes');
  await page.getByRole('button', { name: '+ Nuevo recurrente' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo recurrente' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Arriendo E2E');
  await dialog.getByLabel('Valor', { exact: true }).fill('600000');
  await dialog.getByRole('button', { name: 'Más opciones' }).click();
  await dialog.getByRole('button', { name: 'Dos veces al mes' }).click();
  await dialog.getByLabel('Primer pago, el día').fill('10');
  await dialog.getByLabel('Segundo pago, el día').fill('25');
  await expect(dialog.getByText('Cada pago es por este valor', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Arriendo E2E')).toHaveCount(2);
});
