import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Paid on the 10th and the 25th, and the 25th of October 2026 is a Sunday
 * (Root, 2026-10-26): with "Día hábil antes" the salary of the 25th arrives
 * on Friday the 23rd. The periods don't move: the 23rd and 24th are still
 * the period of the 10th, but that salary counts in the period of the 25th.
 * Without the setting nothing changes.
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
      const now = new Date().toISOString();
      const store = tx.objectStore('transactions');
      const base = { categoryId: null, paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: now, updatedAt: now };
      store.put({ ...base, id: 'salario-10', type: 'income', concept: 'Salario', amount: 2_000_000, date: '2026-10-09' });
      // The salary of the 25th, a repeat's copy, arrived early on Friday the 23rd.
      store.put({ ...base, id: 'salario-25', type: 'income', concept: 'Salario', amount: 3_000_000, date: '2026-10-23', recurringRuleId: 'rule-salario', periodKey: '2026-10' });
      store.put({ ...base, id: 'mercado', type: 'expense', concept: 'Mercado', amount: 500_000, date: '2026-10-24' });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

test('a salary that arrives early counts in the period it pays, the periods stay', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-24T12:00:00'));
  await page.goto('');
  await seed(page);

  // Without the setting the salary of the 23rd counts where its date falls.
  // 1.42.0: the hero's ticks name the period's days; Resumen says what's left.
  await expect(page.getByTestId('today-allowance')).toContainText('10 de Octubre');
  await expect(page.getByTestId('home-left')).toHaveText(/\$\s?4\.500\.000/);

  await page.goto('ajustes/pagos');
  const group = page.getByRole('group', { name: 'Si cae en fin de semana o festivo' });
  await expect(group.getByRole('button', { name: 'Ese día' })).toHaveAttribute('aria-pressed', 'true');
  await group.getByRole('button', { name: 'Día hábil antes' }).click();
  await expect(group.getByRole('button', { name: 'Día hábil antes' })).toHaveAttribute('aria-pressed', 'true');
  // The periods keep their days.
  await expect(page.getByText(/Del 25 al 9/)).toBeVisible();

  // Still the period of the 10th, without the salary of the 25th; the
  // expense of the 24th stays in it.
  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByTestId('today-allowance')).toContainText('10 de Octubre');
  await expect(page.getByTestId('home-left')).toHaveText(/\$\s?1\.500\.000/);

  // Back to "Ese día": the 25th again.
  await page.goto('ajustes/pagos');
  const again = page.getByRole('group', { name: 'Si cae en fin de semana o festivo' }).getByRole('button', { name: 'Ese día' });
  await again.click();
  await expect(again).toHaveAttribute('aria-pressed', 'true');
  // In-app navigation: a page load right after the tap could abort the
  // settings write (as in 52 and 31), which made this test flaky.
  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByTestId('home-left')).toHaveText(/\$\s?4\.500\.000/);
});
