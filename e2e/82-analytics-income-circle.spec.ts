import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

/**
 * Análisis X5 (Root 2026-11-24): the "Balance de <periodo>" card is first,
 * a circle of what came in with only "Libre N%" in the middle and the sum
 * under it. Tapping a part says what it is and "Ver movimientos" opens it.
 * Nothing breaks going through Quincena, Mes, Trimestre and Año.
 */
test.use({ viewport: { width: 390, height: 844 } });

const money = (s: string) => Number(s.replace(/\u2212/g, '-').replace(/[^\d-]/g, ''));

async function sample(page: Page) {
  await page.goto('');
  await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
  await page.waitForTimeout(800);
  await page.goto('analisis');
  await expect(page.getByRole('heading', { name: /Balance de / })).toBeVisible();
}

/** A real tap on the ring, just past 12 o'clock: the first part. */
async function tapFirstPart(page: Page) {
  const box = (await page.getByTestId('donut').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const r = box.width / 2 - 18; // on the stroke (w 22, inset 7)
  const a = (6 * Math.PI) / 180;
  await page.mouse.click(cx + r * Math.sin(a), cy - r * Math.cos(a));
}

/** Once the period has loaded: the circle and its sum, or "Sin datos". */
async function settled(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Balance de / })).toBeVisible();
  if (await page.getByText('Sin datos en este periodo').count()) return;
  await sumCloses(page);
}

/** The sum under the circle closes: Ingresos − Egresos − Ahorro (+ Pagado con ahorros) = Balance. */
async function sumCloses(page: Page) {
  const card = page.getByTestId('income-circle');
  const text = await card.innerText();
  const line = (label: string) => {
    const m = text.match(new RegExp(`${label}\\s*([+−])\\s*(\\$\\s?[\\d.]+)`));
    return m ? (m[1] === '−' ? -1 : 1) * money(m[2]!) : 0;
  };
  const balance = money(await page.getByTestId('analytics-balance').innerText());
  expect(line('Ingresos') + line('Egresos') + line('Ahorro') + line('Pagado con ahorros')).toBe(balance);
}

test('the Balance circle is the first card, with Libre in the middle and the sum under it', async ({ page }) => {
  await sample(page);
  const first = page.locator('.analytics-grid h2 button[aria-expanded]').first();
  await expect(first).toHaveAttribute('aria-label', /Plegar o desplegar Balance de /);
  await expect(page.getByRole('heading', { name: /Egresos por categoría/ })).toHaveCount(0);
  const circle = page.getByTestId('income-circle');
  await expect(circle).toBeVisible();
  // Whole pesos, never "M".
  await expect(circle).not.toContainText(/\d M\b/);
  await sumCloses(page);
});

test('tapping a part says what it is, and "Ver movimientos" opens its movements', async ({ page }) => {
  await sample(page);
  await expect(page.getByText('Toca una parte para ver qué es')).toBeVisible();
  await tapFirstPart(page);
  const open = page.getByTestId('donut-open');
  await expect(open).toBeVisible();
  await expect(page.getByRole('button', { name: 'Parte siguiente' })).toBeVisible();
  // The hint is gone once the circle was used, also after a reload.
  await expect(page.getByText('Toca una parte para ver qué es')).toHaveCount(0);
  await open.click();
  await expect(page.getByRole('dialog').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByTestId('income-circle')).toBeVisible();
  await expect(page.getByText('Toca una parte para ver qué es')).toHaveCount(0);
});

test('the arrows go through every part and back to the first', async ({ page }) => {
  await sample(page);
  const parts = await page.getByTestId('income-circle').locator('[data-slice]').count();
  expect(parts).toBeGreaterThan(1);
  // The arrows are there before any part is picked, so the thin ones can be reached (audit 2026-12-05, FE-4).
  await expect(page.getByRole('button', { name: 'Parte siguiente' })).toBeVisible();
  await tapFirstPart(page);
  const center = page.getByTestId('income-circle');
  const firstText = await center.innerText();
  for (let i = 0; i < parts; i += 1) await page.getByRole('button', { name: 'Parte siguiente' }).click();
  expect(await center.innerText()).toBe(firstText);
});

test('nothing breaks going through Quincena, Mes, Trimestre and Año, and back and forth', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await sample(page);
  // A part picked before changing the period must not break anything.
  await tapFirstPart(page);
  const range = page.getByRole('group', { name: 'Periodo' });
  for (const name of ['Quincena', 'Mes', 'Trimestre', 'Año', 'Mes']) {
    await range.getByRole('button', { name, exact: true }).click();
    await settled(page);
    for (const dir of ['anterior', 'anterior', 'siguiente']) {
      await page.getByRole('button', { name: new RegExp(`^(Mes|Período) ${dir}$`) }).first().click();
      await settled(page);
    }
  }
  expect(errors).toEqual([]);
});

test('spending more than came in: Balance in red in the middle, no Libre part', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByLabel('Valor', { exact: true }).fill('50000');
  await sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Mercado');
  await sheet.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(sheet).toBeHidden();
  await page.goto('analisis');
  const circle = page.getByTestId('income-circle');
  await expect(circle).toContainText('Salió más de lo que entró');
  await expect(circle.locator('[data-slice="__free__"]')).toHaveCount(0);
  await expect(page.getByTestId('analytics-balance')).toHaveText('−$ 50.000');
});
