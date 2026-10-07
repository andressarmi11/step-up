import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Root's report: the budgets card in Análisis showed the same month under
 * Quincena, Trimestre and Año. Now a quarter or a year adds up the budgets
 * of its months (each against its own month's spending), and a pay period
 * shows no budgets at all: they're monthly. Paid on the 10th, the year
 * ends on 9 January and says so.
 */
test.use({ viewport: { width: 390, height: 900 } });

async function seed(page: Page, payDays: number[]) {
  await page.evaluate((payDays) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction(['settings', 'transactions', 'budgets'], 'readwrite');
      const now = new Date().toISOString();
      const settings = tx.objectStore('settings');
      const get = settings.get('singleton');
      get.onsuccess = () => settings.put({ ...get.result, payDays, updatedAt: now });
      for (const [id, date, amount] of [['jul', '2026-07-15', 100_000], ['ago', '2026-08-15', 300_000]] as const) {
        tx.objectStore('transactions').put({
          id, type: 'expense', concept: `Hogar ${id}`, amount, date, categoryId: 'cat-hogar', paymentMethodId: null,
          status: 'paid', quincenaKey: null, createdAt: now, updatedAt: now,
        });
      }
      for (const month of [7, 8]) {
        tx.objectStore('budgets').put({ id: `hogar-${month}`, categoryId: 'cat-hogar', year: 2026, month, amount: 200_000, kind: 'limit', updatedAt: now });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }), payDays);
  await page.reload();
}

const budgetsCard = (page: Page) => page.getByRole('button', { name: /Presupuestos/ });

test('the budgets card follows Mes, Trimestre and Año, and hides under Quincena', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-08-20T12:00:00'));
  await page.goto('');
  await seed(page, [10, 25]);
  await page.getByRole('link', { name: 'Análisis' }).click();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });

  // August alone: 300K of 200K.
  await expect(budgetsCard(page)).toContainText('Gastos 150%');

  // A pay period: no budgets.
  await page.getByRole('button', { name: 'Quincena', exact: true }).click();
  await expect(budgetsCard(page)).toHaveCount(0);

  // July + August: 400K of 400K.
  await page.getByRole('button', { name: 'Trimestre', exact: true }).click();
  await expect(budgetsCard(page)).toContainText('Gastos 100%');
  await page.getByRole('button', { name: 'Año', exact: true }).click();
  await expect(budgetsCard(page)).toContainText('Gastos 100%');

  // Back on the month, August again.
  await page.getByRole('button', { name: 'Mes', exact: true }).click();
  await expect(budgetsCard(page)).toContainText('Gastos 150%');
});

test('paid on the 10th, the year reads 10 Ene – 9 Ene 2027', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-07T12:00:00'));
  await page.goto('');
  await seed(page, [10]);
  await page.getByRole('link', { name: 'Análisis' }).click();
  await page.getByRole('button', { name: 'Año', exact: true }).click();
  await expect(page.getByTestId('range-days')).toHaveText('10 Ene – 9 Ene 2027');
});
