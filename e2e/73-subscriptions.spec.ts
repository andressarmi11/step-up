import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Suscripciones (novedades-producto §6): the fixed repeating expenses with
// their totals, a price rise, and charges that repeat but aren't a repeating
// yet. Clock fixed on 4 Nov 2026.
test.use({ viewport: { width: 390, height: 844 } });

const NOW = new Date('2026-11-04T12:00:00');

/** Netflix as a repeating that went up in September, and Spotify typed by hand three months. */
async function seed(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const old = '2026-08-01T12:00:00.000Z';
    const row = (id: string, concept: string, amount: number, date: string, extra: Record<string, unknown> = {}) => ({
      id, type: 'expense', concept, amount, date, categoryId: 'cat-suscripciones', paymentMethodId: 'pm-debito', status: 'paid',
      quincenaKey: null, createdAt: old, updatedAt: old, ...extra,
    });
    const netflix = (p: string, amount: number) => row(`r-netflix:${p}`, 'Netflix', amount, `${p}-12`, { recurringRuleId: 'r-netflix', periodKey: p });
    const rows = [
      netflix('2026-08', 34_900), netflix('2026-09', 44_900), netflix('2026-10', 44_900),
      row('s1', 'Spotify', 16_900, '2026-08-08'), row('s2', 'Spotify', 16_900, '2026-09-08'), row('s3', 'Spotify', 16_900, '2026-10-08'),
      // Twice a month: shopping, not a subscription.
      row('m1', 'Exito', 90_000, '2026-09-03'), row('m2', 'Exito', 95_000, '2026-09-20'), row('m3', 'Exito', 92_000, '2026-10-05'), row('m4', 'Exito', 92_000, '2026-08-05'),
    ];
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction(['transactions', 'recurringRules'], 'readwrite');
      for (const r of rows) tx.objectStore('transactions').put(r);
      tx.objectStore('recurringRules').put({
        id: 'r-netflix', name: 'Netflix', type: 'expense', amount: 44_900, categoryId: 'cat-suscripciones', paymentMethodId: 'pm-debito',
        frequency: 'monthly', dayOfMonth: 12, startDate: '2026-08-01', isActive: true, pocketId: null, updatedAt: old,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

async function open(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await page.goto('analisis');
  await page.getByTestId('subs-entry').click();
  await expect(page).toHaveURL(/analisis\/suscripciones/);
}

test('Suscripciones: totals, next charge, a price rise, and Hacerlos repetidos', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('subs-month')).toHaveText(/44\.900/);
  await expect(page.getByTestId('subs-year')).toHaveText(/538\.800/);
  await expect(page.getByText('Subió $ 10.000 en Septiembre')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Encontramos 1 cobro que se repite' })).toBeVisible();
  await expect(page.getByText('Cada mes · Día 8')).toBeVisible();
  await expect(page.getByText('Exito')).toHaveCount(0);

  await page.getByRole('button', { name: 'Hacerlos repetidos' }).click();
  await expect(page.getByRole('heading', { name: 'Encontramos 1 cobro que se repite' })).toBeHidden();
  await expect(page.getByTestId('subs-month')).toHaveText(/61\.800/);
  await expect(page.getByText('Próximo cobro 8 Nov')).toBeVisible();
});

test('Suscripciones: Ignorar is remembered', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Ignorar' }).click();
  await expect(page.getByRole('heading', { name: 'Encontramos 1 cobro que se repite' })).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('subs-month')).toBeVisible();
  await expect(page.getByText('Spotify')).toHaveCount(0);
  await expect(page.getByTestId('subs-month')).toHaveText(/44\.900/);
});
