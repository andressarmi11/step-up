import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Paid on the 10th and the 25th, and the 25th of October 2026 is a Sunday
 * (Root, 2026-10-26): with "Día hábil antes" the period starts on Friday the
 * 23rd, the day the money arrives. Without the setting nothing moves, so an
 * account that never answers the question keeps working as before.
 */
test.use({ viewport: { width: 390, height: 900 } });

async function seed(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction(['settings', 'transactions'], 'readwrite');
      const settings = tx.objectStore('settings');
      const get = settings.get('singleton');
      get.onsuccess = () => settings.put({ ...get.result, payDays: [10, 25], updatedAt: new Date().toISOString() });
      tx.objectStore('transactions').put({
        id: 'salario', type: 'income', concept: 'Salario', amount: 2_000_000, date: '2026-10-09',
        categoryId: null, paymentMethodId: null, status: 'paid', quincenaKey: null,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

test('a pay day on a Sunday starts the period on the Friday before', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-24T12:00:00'));
  await page.goto('');
  await seed(page);

  // As before: the 25th hasn't come, so the period of the 10th is still running.
  await expect(page.getByTestId('period-days')).toHaveText(/10 – 24 Oct/);

  await page.goto('ajustes/pagos');
  const group = page.getByRole('group', { name: 'Si cae en fin de semana o festivo' });
  await expect(group.getByRole('button', { name: 'Ese día' })).toHaveAttribute('aria-pressed', 'true');
  await group.getByRole('button', { name: 'Día hábil antes' }).click();
  await expect(group.getByRole('button', { name: 'Día hábil antes' })).toHaveAttribute('aria-pressed', 'true');
  // The preview names the period by its pay day and shows its real days.
  await expect(page.getByText('Quincena del 25')).toBeVisible();
  await expect(page.getByText(/Del 23 al 9/)).toBeVisible();

  await page.goto('');
  await expect(page.getByTestId('period-days')).toHaveText(/^Ahora: 23 Oct – 9 Nov/);

  // Back to "Ese día": the 25th again.
  await page.goto('ajustes/pagos');
  await page.getByRole('group', { name: 'Si cae en fin de semana o festivo' }).getByRole('button', { name: 'Ese día' }).click();
  await page.goto('');
  await expect(page.getByTestId('period-days')).toHaveText(/10 – 24 Oct/);
});
