import type { Page } from '@playwright/test';
import { test, expect, switchLanguage } from './fixtures';

// 1.50.0 (ideas 2026-12-14, 5-7): Radar de gastos, metas con fecha in the
// pockets (and in Llegó tu pago) and Resumen para la renta. Phone layout,
// clock fixed on 15 Dec 2026, paid the 10th and the 25th.
test.use({ viewport: { width: 390, height: 844 } });

const NOW = new Date('2026-12-15T12:00:00');

/** Salary on the 14th, a pocket "Viaje" with a 3.000.000 goal, Rappi 6 times, Uber twice the same day. */
async function seed(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const old = '2026-12-01T12:00:00.000Z';
    const row = (id: string, type: string, concept: string, amount: number, date: string, categoryId: string) => ({
      id, type, concept, amount, date, categoryId, paymentMethodId: 'pm-debito', status: 'paid', quincenaKey: null, createdAt: old, updatedAt: old,
    });
    const rows = [
      row('salary', 'income', 'Salario', 4_000_000, '2026-12-14', 'cat-otros'),
      ...[1, 3, 5, 7, 9, 11].map((d) => row(`rappi${d}`, 'expense', 'Rappi', 25_000, `2026-12-${String(d).padStart(2, '0')}`, 'cat-alimentacion')),
      row('uber1', 'expense', 'Uber', 18_000, '2026-12-14', 'cat-transporte'),
      row('uber2', 'expense', 'Uber', 18_000, '2026-12-14', 'cat-transporte'),
    ];
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction(['transactions', 'savingsPockets'], 'readwrite');
      for (const r of rows) tx.objectStore('transactions').put(r);
      tx.objectStore('savingsPockets').put({ id: 'p-viaje', name: 'Viaje', goal: 3_000_000, color: 'q25', createdAt: old, updatedAt: old });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

async function start(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
}

test('Metas con fecha: the pocket says what to save each pay, and Llegó tu pago suggests it', async ({ page }) => {
  await start(page);
  await page.getByTestId('home-savings').click();
  const sheet = page.getByRole('dialog', { name: 'Mis ahorros' });
  const viaje = sheet.getByTestId('pocket-row').filter({ hasText: 'Viaje' });
  await expect(viaje).toContainText('Meta $ 3.000.000 · llevas 0 %');
  await expect(viaje.getByTestId('pocket-pace')).toHaveCount(0);

  await viaje.click();
  await sheet.getByRole('button', { name: 'Editar' }).click();
  await sheet.getByTestId('pocket-date').fill('2027-02-10');
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  // 25 Dic, 10 Ene, 25 Ene, 10 Feb: 4 pays for 3.000.000. Llegó tu pago counts
  // the pay it splits too (the 10th's, split on the 15th): 5, so 600.000.
  await expect(viaje.getByTestId('pocket-pace')).toHaveText('Guarda $ 750.000 en cada pago (4 pagos)');
  await expect(viaje).toContainText('para el');
  await page.keyboard.press('Escape');

  await page.getByTestId('pay-strip').click();
  const pay = page.getByRole('dialog', { name: 'Repartir tu pago' });
  await expect(pay.getByTestId('pay-goal')).toHaveText('Para tu meta: $ 600.000');
  await expect(pay.getByLabel('Cuánto ahorrar en Viaje')).toHaveValue('600.000');
});

test('Radar de gastos: Inicio says it once a week, Ya lo vi puts a finding away', async ({ page }) => {
  await start(page);
  const home = page.getByTestId('home-radar');
  await expect(home).toContainText('Uber: 2 cobros iguales');
  await home.click();
  await expect(page).toHaveURL(/analisis\/radar/);
  const rows = page.getByTestId('radar-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Rappi: 6 veces en 30 días');
  await expect(rows.nth(1)).toContainText('$ 150.000 en total');

  await rows.first().getByRole('button', { name: 'Ya lo vi' }).click();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('radar-row')).toHaveCount(1);

  // Opened this week: Inicio keeps quiet; Análisis still has the entry.
  await page.goto('');
  await expect(page.getByTestId('pay-strip')).toBeVisible();
  await expect(page.getByTestId('home-radar')).toHaveCount(0);
  await page.goto('analisis');
  await expect(page.getByTestId('radar-entry')).toContainText('1 cosa para revisar');
});

test('Resumen para la renta: the year against the DIAN limits, orientative', async ({ page }) => {
  await start(page);
  await page.goto('analisis');
  await expect(page.getByTestId('tax-entry')).toContainText('2026: vas en el 5 % del tope más cercano');
  await page.getByTestId('tax-entry').click();
  await expect(page).toHaveURL(/analisis\/renta/);
  const screen = page.getByTestId('tax-screen');
  await expect(screen.getByTestId('tax-line')).toHaveCount(3);
  await expect(screen.getByTestId('tax-line').first()).toContainText('$ 4.000.000');
  await expect(screen.getByTestId('tax-line').first()).toContainText('de $ 73.324.000');
  await expect(screen.getByTestId('tax-disclaimer')).toContainText('no es asesoría tributaria');
  await screen.getByRole('radio', { name: '2025' }).click();
  await expect(screen.getByTestId('tax-line').first()).toContainText('de $ 69.719.000');
  await expect(screen).toContainText('$ 224.096.000');
});

test('In English: the radar and the tax summary have no Spanish', async ({ page }) => {
  await start(page);
  await switchLanguage(page, 'English');
  await page.goto('analisis/radar');
  await expect(page.getByTestId('radar-row').first()).toContainText('Uber: 2 equal charges');
  await expect(page.getByRole('button', { name: 'Got it' }).first()).toBeVisible();
  await page.goto('analisis/renta');
  await expect(page.getByTestId('tax-screen')).toContainText('A guide: what you wrote down in 2026');
  await expect(page.getByTestId('tax-disclaimer')).toContainText('not tax advice');
  await expect(page.getByTestId('tax-screen')).not.toContainText(/Ingresos|Topes|asesoría/);
});
