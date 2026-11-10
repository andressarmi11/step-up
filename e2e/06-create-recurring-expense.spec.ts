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
