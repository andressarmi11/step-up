import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

/**
 * Análisis Índigo (§5) on the phone: the balance card, Ahorro apart from
 * Gastos, the default order, drawn charts with a pencil, the detail on
 * tap, editing (E1), creating (E3) and Organizar (Lista | Compacta |
 * Galería, drag by the handle).
 */
test.use({ viewport: { width: 390, height: 844 } });

async function sample(page: Page) {
  await page.goto('');
  await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
  await page.waitForTimeout(800);
  await page.goto('analisis');
  await expect(page.getByRole('heading', { name: /Gastos por categoría/ })).toBeVisible();
}

const cardTitles = (page: Page) => page.locator('.analytics-grid h2 button[aria-expanded]').evaluateAll(
  (els) => els.map((e) => (e.getAttribute('aria-label') ?? '').replace('Plegar o desplegar ', '')),
);

test('Ahorro is apart from Gastos, and the balance takes it', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  let sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByLabel('Valor', { exact: true }).fill('23000');
  await sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Pan');
  await sheet.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByRole('group', { name: 'Tipo de movimiento' }).getByRole('button', { name: 'Ahorro', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo ahorro' });
  await sheet.getByLabel('Valor', { exact: true }).fill('100000');
  await sheet.getByRole('button', { name: 'Ahorrar $ 100.000' }).click();
  await expect(sheet).toBeHidden();

  await page.goto('analisis');
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Balance de/ }) });
  await expect(card).toContainText(/Gastos\s*\$\s?23\.000/);
  await expect(card).toContainText('Ahorro $ 100.000 aparte, no cuenta como gasto.');
  await expect(page.getByTestId('analytics-balance')).toHaveText('-$ 123.000');
  // Gastos por categoría has no Ahorro row.
  await expect(page.getByRole('button', { name: /^Ahorro \$/ })).toHaveCount(0);
});

test('the default order, a pencil only on the drawn charts, and the detail on tap', async ({ page }) => {
  await sample(page);
  expect(await cardTitles(page)).toEqual(['Presupuestos', 'Gastos por categoría', 'Ingresos vs. gastos', 'Fijos vs. variables', 'Por método de pago']);
  await expect(page.getByRole('button', { name: /^Editar / })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Editar Ingresos vs. gastos' })).toBeVisible();

  const months = page.getByRole('button', { name: /, ver detalle$/ });
  await expect(months).toHaveCount(6);
  await months.last().click();
  await expect(page.getByTestId('chart-detail')).toContainText(/Ingresos \$.* · Gastos \$.* · Sobra/);
  await expect(page.getByTestId('chart-reading')).toContainText(/^Ingresos en /);
});

test('editing a chart (E1): live, saved, and back to the original', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: 'Editar Ingresos vs. gastos' }).click();
  const sheet = page.getByRole('dialog', { name: 'Editar Ingresos vs. gastos' });
  await expect(sheet.getByRole('group', { name: 'Vista previa' }).locator('svg')).toBeVisible();
  await sheet.getByRole('group', { name: 'Tipo' }).getByRole('button', { name: 'Línea' }).click();
  await sheet.getByRole('group', { name: 'Agrupar por' }).getByRole('button', { name: 'Semana' }).click();
  await expect(sheet.getByRole('button', { name: '8 semanas' })).toHaveAttribute('aria-pressed', 'true');
  // At least one series stays on.
  await sheet.getByRole('button', { name: 'Ingresos', exact: true }).click();
  await sheet.getByRole('button', { name: 'Gastos', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Gastos', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: 'Listo' }).click();

  await page.reload();
  await expect(page.getByRole('button', { name: /^Semana del .*, ver detalle$/ })).toHaveCount(8);
  await page.getByRole('button', { name: 'Editar Ingresos vs. gastos' }).click();
  await page.getByRole('button', { name: 'Restablecer el original' }).click();
  // Amber: it says what comes back (DIALOGOS.md 2f).
  const reset = page.getByRole('alertdialog', { name: '¿Restablecer "Ingresos vs. gastos"?' });
  await expect(reset).toContainText('Línea · Semana · 8');
  await expect(reset).toContainText('Barras · Mes · 6');
  await reset.getByRole('button', { name: 'Restablecer' }).click();
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('button', { name: /, ver detalle$/ })).toHaveCount(6);
});

test('Organizar: Galería adds a chart, the wizard (E3) makes one second, and it can be deleted', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: 'Organizar gráficos' }).click();
  let sheet = page.getByRole('dialog', { name: 'Organizar gráficos' });
  await sheet.getByRole('group', { name: 'Vista' }).getByRole('button', { name: 'Galería' }).click();
  await sheet.getByRole('button', { name: 'Agregar Tendencia del gasto' }).click();
  await expect(sheet.getByRole('button', { name: 'Quitar Tendencia del gasto' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('group', { name: 'Vista' }).getByRole('button', { name: 'Compacta' }).click();
  await expect(sheet.getByTestId('organize-row').filter({ hasText: 'Tendencia del gasto' })).toContainText('Línea · Mes');
  await expect(sheet.getByTestId('organize-row').filter({ hasText: 'Presupuestos' })).toContainText('Formato fijo');

  await sheet.getByRole('button', { name: '+ Crear gráfico propio' }).click();
  const wizard = page.getByRole('dialog', { name: 'Crear gráfico' });
  await wizard.getByRole('radio', { name: 'Solo mis gastos' }).click();
  await wizard.getByRole('button', { name: 'Siguiente' }).click();
  await wizard.getByRole('group', { name: 'Agrupar por' }).getByRole('button', { name: 'Día' }).click();
  await wizard.getByRole('button', { name: 'Siguiente' }).click();
  await wizard.getByLabel('Nombre del gráfico').fill('Mi día a día');
  await wizard.getByRole('button', { name: 'Crear gráfico' }).click();
  await expect(wizard).toBeHidden();

  expect((await cardTitles(page)).slice(0, 2)).toEqual(['Presupuestos', 'Mi día a día']);
  await expect(page.getByRole('heading', { name: /Tendencia del gasto/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Día \d+, ver detalle$/ })).toHaveCount(14);

  await page.getByRole('button', { name: 'Editar Mi día a día' }).click();
  await page.getByRole('button', { name: 'Eliminar gráfico' }).click();
  await page.getByRole('alertdialog', { name: '¿Eliminar "Mi día a día"?' }).getByRole('button', { name: 'Eliminar gráfico' }).click();
  await expect(page.getByRole('heading', { name: /Mi día a día/ })).toHaveCount(0);

  // Organizar still counts only what the user hid.
  await page.getByRole('button', { name: 'Organizar gráficos' }).click();
  sheet = page.getByRole('dialog', { name: 'Organizar gráficos' });
  await sheet.getByRole('button', { name: 'Ocultar Fijos vs. variables' }).click();
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('button', { name: 'Organizar gráficos · 1 oculto' })).toBeVisible();
});

test('Organizar: a chart is dragged by its handle', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: 'Organizar gráficos' }).click();
  const sheet = page.getByRole('dialog', { name: 'Organizar gráficos' });
  const handle = sheet.getByRole('button', { name: 'Arrastrar Fijos vs. variables' });
  const box = (await handle.boundingBox())!;
  const rowH = (await sheet.getByTestId('organize-row').first().boundingBox())!.height;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - rowH, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - rowH * 3, { steps: 6 });
  await page.mouse.up();
  await expect(sheet.getByTestId('organize-row').first()).toContainText('Fijos vs. variables');
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  expect((await cardTitles(page))[0]).toBe('Fijos vs. variables');
});

test('"Dónde más gastas" starts hidden, comes from the Galería, and has no pencil', async ({ page }) => {
  await sample(page);
  await expect(page.getByRole('heading', { name: /Dónde más gastas/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Organizar gráficos' }).click();
  const sheet = page.getByRole('dialog', { name: 'Organizar gráficos' });
  await sheet.getByRole('group', { name: 'Vista' }).getByRole('button', { name: 'Galería' }).click();
  await sheet.getByRole('button', { name: 'Agregar Dónde más gastas' }).click();
  await sheet.getByRole('group', { name: 'Vista' }).getByRole('button', { name: 'Compacta' }).click();
  await expect(sheet.getByTestId('organize-row').filter({ hasText: 'Dónde más gastas' })).toContainText('Formato fijo');
  await sheet.getByRole('button', { name: 'Cerrar' }).click();

  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: /Dónde más gastas/ }) });
  await expect(card).toContainText(/\d+ compras?/);
  await expect(page.getByRole('button', { name: 'Editar Dónde más gastas' })).toHaveCount(0);
});
