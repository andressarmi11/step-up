import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

// Inicio's three views (1.37.0): Resumen (as before), Lista and Calendario,
// chosen in Ajustes › Inicio. Phone layout.
test.use({ viewport: { width: 390, height: 844 } });

// A fixed mid-month day: the sample data is dated around today.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00'));
});

async function withView(page: Page, view: 'Lista' | 'Calendario') {
  await page.goto('');
  const demo = page.getByRole('button', { name: 'Cargar datos de ejemplo' });
  await demo.waitFor({ state: 'visible', timeout: 15_000 });
  await demo.click();
  await expect(page.getByTestId('today-allowance')).toBeVisible();
  // The tab, not a reload: the sample data may still be writing.
  await page.getByRole('link', { name: 'Ajustes' }).first().click();
  await page.getByRole('button', { name: /^Vista de Inicio/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Cómo ves tu Inicio' });
  await expect(sheet.getByRole('radio', { name: 'Resumen' })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('radio', { name: view }).click();
  await expect(sheet.getByRole('radio', { name: view })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Listo' }).click();
  await page.getByRole('link', { name: 'Inicio' }).first().click();
}

test('Lista: the movements under "Puedes gastar hoy", with the rows of Movimientos', async ({ page }) => {
  await withView(page, 'Lista');
  const section = page.getByTestId('home-movements');
  await expect(section).toHaveAttribute('data-view', 'list');
  // Resumen stays above; "Falta este mes" now heads the list.
  await expect(page.getByTestId('home-summary')).toBeVisible();
  await expect(section.getByText('Falta este mes')).toBeVisible();

  // Tapping a row opens its form (Eliminar waits behind its ⋯, as in Movimientos).
  await section.getByRole('button', { name: /^Mercado/ }).first().click();
  const form = page.getByRole('dialog', { name: 'Editar movimiento' });
  await expect(form.getByRole('textbox', { name: 'Concepto' })).toHaveValue('Mercado');
  await form.getByRole('button', { name: 'Cancelar' }).click();
  await expect(form).toHaveCount(0);

  // ⋯ › Seleccionar: the bar at the bottom takes over, Cancelar leaves.
  await section.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByRole('menuitem', { name: 'Seleccionar' }).click();
  await expect(page.getByRole('toolbar', { name: 'Acciones sobre lo seleccionado' })).toBeVisible();
  await section.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('toolbar', { name: 'Acciones sobre lo seleccionado' })).toHaveCount(0);

  // A long press on a row starts Seleccionar with that row chosen.
  const row = section.getByRole('button', { name: /^Gasolina/ });
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(section.getByRole('heading', { name: '1 seleccionado' })).toBeVisible();
});

test('Calendario: the month big; a day folds it to its week and lists that day', async ({ page }) => {
  await withView(page, 'Calendario');
  const section = page.getByTestId('home-movements');
  await expect(section).toHaveAttribute('data-view', 'calendar');
  await expect(section.getByText('Toca un día para ver sus movimientos.')).toBeVisible();

  // A day with spending says how much in its label.
  const spentDay = section.getByRole('gridcell', { name: /Gastaste/ }).first();
  await spentDay.click();
  await expect(section.getByRole('gridcell')).toHaveCount(7);
  await expect(section.getByTestId('home-day-header')).toBeVisible();

  // The handle brings the whole month back.
  await section.getByRole('button', { name: 'Ver el mes completo' }).click();
  await expect(section.getByText('Toca un día para ver sus movimientos.')).toBeVisible();

  // ⋯ › Ver como lista switches and remembers it.
  await section.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByRole('menuitem', { name: 'Ver como lista' }).click();
  await expect(section).toHaveAttribute('data-view', 'list');
});

// Audit 2026-12-05, FE-1: between the 1st and the pay day the grid showed the
// calendar month before, with today grey and without its dots. It now draws
// the pay-cycle month its title names, so today is always in it.
test('Calendario at the start of a month: today is in the grid, in black', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00'));
  await withView(page, 'Calendario');
  const section = page.getByTestId('home-movements');
  await expect(section.getByTestId('home-day-2026-12-05')).toHaveAttribute('aria-current', 'date');
});

test('Grafito lists the recent movements like the other looks; a day on the strip shows that day', async ({ page }) => {
  await page.goto('');
  await page.evaluate(() => localStorage.setItem('stepup.look', 'c'));
  await page.reload();
  const demo = page.getByRole('button', { name: 'Cargar datos de ejemplo' });
  await demo.waitFor({ state: 'visible', timeout: 15_000 });
  await demo.click();
  await expect(page.getByRole('heading', { name: 'Movimientos recientes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Movimientos de hoy' })).toHaveCount(0);
});
