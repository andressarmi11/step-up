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

test('paid on the 10th, a saving on 3 October is September\'s, in the month and the quarter', async ({ page }) => {
  // Root's report (1.10.0): on 7 October, "Septiembre" showed Ahorro 175K
  // but the quarter Jul – Sep said Ahorro $0. The month was using October's
  // budgets and calendar dates; the quarter, September's.
  await page.clock.setFixedTime(new Date('2026-10-07T12:00:00'));
  await page.goto('');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction(['settings', 'transactions', 'budgets'], 'readwrite');
      const now = new Date().toISOString();
      const settings = tx.objectStore('settings');
      const get = settings.get('singleton');
      get.onsuccess = () => settings.put({ ...get.result, payDays: [10], updatedAt: now });
      tx.objectStore('transactions').put({
        id: 'ahorro-oct', type: 'expense', concept: 'Ahorro', amount: 300_000, date: '2026-10-03', categoryId: 'cat-ahorro',
        paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: now, updatedAt: now,
      });
      tx.objectStore('budgets').put({ id: 'ahorro-9', categoryId: 'cat-ahorro', year: 2026, month: 9, amount: 1_000_000, kind: 'goal', updatedAt: now });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();

  await page.getByRole('link', { name: 'Análisis' }).click();
  await expect(page.getByRole('heading', { name: 'Balance de Septiembre' })).toBeVisible();
  await expect(budgetsCard(page)).toContainText('Ahorro 30%');

  // Quarters are calendar ones: on 7 October it's Oct – Dic, by the date,
  // with no days line; one back is Jul – Sep, holding September's budget.
  await page.getByRole('button', { name: 'Trimestre', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Balance de Oct – Dic 2026' })).toBeVisible();
  await expect(page.getByTestId('range-days')).toHaveCount(0);
  await expect(page.getByText('Todavía no tienes presupuestos en este periodo.')).toBeVisible();
  await page.getByRole('button', { name: 'Período anterior' }).click();
  await expect(page.getByRole('heading', { name: 'Balance de Jul – Sep 2026' })).toBeVisible();
  await expect(budgetsCard(page)).toContainText('Ahorro 30%');
});
