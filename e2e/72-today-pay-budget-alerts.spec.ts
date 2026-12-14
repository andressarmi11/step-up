import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// 1.4.0 (novedades-producto plan): "Puedes gastar hoy", "Llegó tu pago" and
// the budget alerts. Phone layout, clock fixed on 15 Oct 2026 (Quincena del
// 10: 10 – 24 Oct, 10 days to cover with today).
test.use({ viewport: { width: 390, height: 844 } });

const NOW = new Date('2026-10-15T12:00:00');

/** Salary on the 14th, groceries paid on the 11th, rent still to pay, 40.000 spent today. */
async function seed(page: Page, budget = 0): Promise<void> {
  await page.evaluate((budgetAmount) => new Promise<void>((resolve, reject) => {
    const row = (id: string, type: string, concept: string, amount: number, date: string, status: string, categoryId: string, updatedAt: string) => ({
      id, type, concept, amount, date, categoryId, paymentMethodId: 'pm-debito', status, quincenaKey: null,
      createdAt: updatedAt, updatedAt,
    });
    const old = '2026-10-11T12:00:00.000Z';
    const rows = [
      row('salary', 'income', 'Salario', 2_000_000, '2026-10-14', 'paid', 'cat-otros', old),
      row('groceries', 'expense', 'Mercado', 500_000, '2026-10-11', 'paid', 'cat-alimentacion', old),
      row('rent', 'expense', 'Arriendo', 500_000, '2026-10-20', 'pending', 'cat-hogar', old),
      row('lunch', 'expense', 'Almuerzo', 40_000, '2026-10-15', 'paid', 'cat-alimentacion', new Date().toISOString()),
    ];
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const stores = budgetAmount ? ['transactions', 'budgets'] : ['transactions'];
      const tx = open.result.transaction(stores, 'readwrite');
      for (const r of rows) tx.objectStore('transactions').put(r);
      if (budgetAmount) {
        tx.objectStore('budgets').put({ id: 'b-food', categoryId: 'cat-alimentacion', year: 2026, month: 10, amount: budgetAmount, updatedAt: old });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }), budget);
  await page.reload();
}

test('Puedes gastar hoy: what is left after what is still to pay, over the days left', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  const card = page.getByTestId('today-allowance');
  await expect(card).toBeVisible();
  // 2.000.000 − 500.000 − 500.000 (pending) − 40.000 = 960.000; today's 40.000
  // goes back in: 1.000.000 / 10 days = 100.000 for today. The big figure is
  // what's still free today: 100.000 − 40.000 (Root, 2026-12-13).
  await expect(page.getByTestId('today-label')).toHaveText('Puedes gastar hoy');
  await expect(page.getByTestId('today-amount')).toHaveText(/60\.000/);
  await expect(page.getByTestId('today-spent')).toHaveText(/40\.000/);
  await expect(page.getByTestId('today-spent-button')).toContainText(/de \$\s?100\.000/);
  // Tapping "Hoy llevas" lists what it adds up (1.20.3).
  await page.getByTestId('today-spent-button').click();
  await expect(page.getByTestId('today-items')).toContainText('Almuerzo');
  await expect(page.getByTestId('today-items')).not.toContainText('Arriendo');

  // 1.42.0: Inicio has no month arrows; the card always speaks about today.
  await expect(page.getByRole('button', { name: 'Mes anterior' })).toHaveCount(0);

  // Past today's 100.000: the label says so and the figure is the excess.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction('transactions', 'readwrite');
      const now = new Date().toISOString();
      tx.objectStore('transactions').put({
        id: 'dinner', type: 'expense', concept: 'Cena', amount: 90_000, date: '2026-10-15', categoryId: 'cat-alimentacion',
        paymentMethodId: 'pm-debito', status: 'paid', quincenaKey: null, createdAt: now, updatedAt: now,
      });
      tx.oncomplete = () => resolve();
    };
  }));
  await page.reload();
  await expect(page.getByTestId('today-label')).toHaveText('Te pasaste hoy');
  await expect(page.getByTestId('today-amount')).toHaveText(/30\.000/);
  await expect(page.getByTestId('today-spent')).toHaveText(/130\.000/);
});

test('Llegó tu pago: splits the salary into savings, and Deshacer takes it back', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  const strip = page.getByTestId('pay-strip');
  await expect(strip).toContainText('Llegó tu pago');
  await strip.click();

  const sheet = page.getByRole('dialog', { name: 'Repartir tu pago' });
  await expect(sheet).toBeVisible();
  // What already has an owner: the rent still to pay.
  await expect(sheet.getByText('Arriendo')).toBeVisible();
  await sheet.getByLabel('Cuánto ahorrar en Mis ahorros').fill('300000');
  await expect(sheet.getByTestId('pay-free')).toContainText('660.000');
  await sheet.getByRole('button', { name: /^Repartir .*300\.000/ }).click();

  await expect(sheet).toBeHidden();
  await expect(strip).toBeHidden();
  await expect(page.getByText(/Ahorraste .*300\.000/)).toBeVisible();
  // The saving leaves less to spend: (660.000 + 40.000) / 10 − 40.000.
  await expect(page.getByTestId('today-amount')).toHaveText(/30\.000/);

  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(strip).toBeVisible();
  await expect(page.getByTestId('today-amount')).toHaveText(/60\.000/);

  // "Ahora no" keeps it from coming back, also after a reload.
  await strip.click();
  await page.getByRole('button', { name: 'Ahora no' }).click();
  await expect(strip).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('today-allowance')).toBeVisible();
  await expect(strip).toBeHidden();
});

test('Aviso de presupuesto: one notice at 80 %, and the setting in Presupuestos', async ({ page }) => {
  // Notifications allowed, and a service worker that records what it shows.
  await page.addInitScript(() => {
    const shown: Array<{ title: string; body?: string }> = [];
    (window as unknown as { __shown: typeof shown }).__shown = shown;
    const reg = { showNotification: (title: string, o?: { body?: string }) => { shown.push({ title, body: o?.body }); return Promise.resolve(); } };
    class FakeNotification { static permission = 'granted'; static requestPermission = () => Promise.resolve('granted'); }
    Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        ready: Promise.resolve(reg), controller: null,
        register: () => Promise.resolve(reg), getRegistration: () => Promise.resolve(undefined), getRegistrations: () => Promise.resolve([]),
        addEventListener: () => {}, removeEventListener: () => {},
      },
    });
  });
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  // Alimentación: 540.000 of 600.000 = 90 %, with an expense from today.
  await seed(page, 600_000);
  const shown = () => page.evaluate(() => (window as unknown as { __shown: Array<{ title: string; body?: string }> }).__shown);
  await expect.poll(async () => (await shown()).map((n) => n.title)).toEqual(['Alimentación va en 90 %']);
  expect((await shown())[0]!.body).toContain('60.000');

  // Once per level: a reload doesn't send it again.
  await page.reload();
  await expect(page.getByTestId('today-allowance')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await shown()).toHaveLength(0);

  await page.goto('ajustes/presupuestos');
  const mode = page.getByTestId('budget-alert-mode');
  await expect(mode.getByRole('button', { name: 'Al 80 % y 100 %' })).toHaveAttribute('aria-pressed', 'true');
  await mode.getByRole('button', { name: 'Solo al 100 %' }).click();
  await page.reload();
  await expect(page.getByTestId('budget-alert-mode').getByRole('button', { name: 'Solo al 100 %' })).toHaveAttribute('aria-pressed', 'true');
});

/** The "Reparto de tu pago" rows in IndexedDB. */
async function splitRows(page: Page): Promise<number> {
  return page.evaluate(() => new Promise<number>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const req = open.result.transaction('transactions').objectStore('transactions').getAll();
      req.onsuccess = () => resolve((req.result as Array<{ concept: string }>).filter((r) => r.concept === 'Reparto de tu pago').length);
    };
  }));
}

test('audit 1.4.0: a double tap on Repartir writes once, and a split from another device hides the strip', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await page.getByTestId('pay-strip').click();
  const sheet = page.getByRole('dialog', { name: 'Repartir tu pago' });
  // The sheet opens on its title, not with the keyboard over it (C-4).
  await expect(sheet.getByRole('heading', { level: 2 })).toBeFocused();
  await sheet.getByLabel('Cuánto ahorrar en Mis ahorros').fill('300000');
  await sheet.getByRole('button', { name: /^Repartir .*300\.000/ }).dblclick();
  await expect(sheet).toBeHidden();
  await expect.poll(() => splitRows(page)).toBe(1);

  // Another device: this one never split it, but the synced saving says it was.
  await page.evaluate(() => localStorage.removeItem('stepup.paySplit.done'));
  await page.reload();
  await expect(page.getByTestId('today-allowance')).toBeVisible();
  await expect(page.getByTestId('pay-strip')).toBeHidden();
});

test('audit 1.4.0: a bill due today does not raise today, and with no income it says how to get a figure', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  // The rent falls due today instead of the 20th: still 100.000 a day (F-1).
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const store = open.result.transaction('transactions', 'readwrite').objectStore('transactions');
      const get = store.get('rent');
      get.onsuccess = () => { store.put({ ...get.result, date: '2026-10-15' }); store.transaction.oncomplete = () => resolve(); };
    };
  }));
  await page.reload();
  await expect(page.getByTestId('today-amount')).toHaveText(/60\.000/);
  await expect(page.getByTestId('today-spent')).toHaveText(/40\.000/);

  // Ticked paid on its day, the rent (written days ago) still doesn't raise
  // today nor count as spent today (1.26.1, Root 2026-11-10).
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const store = open.result.transaction('transactions', 'readwrite').objectStore('transactions');
      const get = store.get('rent');
      get.onsuccess = () => { store.put({ ...get.result, status: 'paid' }); store.transaction.oncomplete = () => resolve(); };
    };
  }));
  await page.reload();
  await expect(page.getByTestId('today-amount')).toHaveText(/60\.000/);
  await expect(page.getByTestId('today-spent')).toHaveText(/40\.000/);

  // No income in the period at all (C-5).
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction('transactions', 'readwrite');
      tx.objectStore('transactions').delete('salary');
      tx.oncomplete = () => resolve();
    };
  }));
  await page.reload();
  await expect(page.getByTestId('today-no-income')).toContainText('Anota tu pago de la quincena');
  await expect(page.getByTestId('today-amount')).toHaveCount(0);
});

test('audit 1.4.0: "Solo al 100 %" stays quiet at 90 %', async ({ page }) => {
  await page.addInitScript(() => {
    const shown: string[] = [];
    (window as unknown as { __shown: string[] }).__shown = shown;
    const reg = { showNotification: (title: string) => { shown.push(title); return Promise.resolve(); } };
    class FakeNotification { static permission = 'granted'; static requestPermission = () => Promise.resolve('granted'); }
    Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        ready: Promise.resolve(reg), controller: null,
        register: () => Promise.resolve(reg), getRegistration: () => Promise.resolve(undefined), getRegistrations: () => Promise.resolve([]),
        addEventListener: () => {}, removeEventListener: () => {},
      },
    });
    localStorage.setItem('stepup.budgetAlerts', 'full');
  });
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page, 600_000);
  await expect(page.getByTestId('today-allowance')).toBeVisible();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as { __shown: string[] }).__shown)).toEqual([]);
});
