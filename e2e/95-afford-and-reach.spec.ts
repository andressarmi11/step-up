import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// 1.48.0: ¿Me alcanza? and Cómo llegas al 25. Phone at 360 px, clock on
// 15 Oct 2026 (Quincena del 10: 10 – 24 Oct, 10 days with today).
test.use({ viewport: { width: 360, height: 780 } });

const NOW = new Date('2026-10-15T12:00:00');

/**
 * Salary 2.000.000, groceries 500.000 paid, rent 500.000 still to pay, lunch
 * 40.000 today: free 960.000, 100.000 a day, 60.000 left today. An income on
 * 3 Sep starts the history: usual spending 500.000 / 42 days = 11.905.
 */
async function seed(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const old = '2026-10-11T12:00:00.000Z';
    const row = (id: string, type: string, concept: string, amount: number, date: string, status: string, categoryId: string, createdAt = old) => ({
      id, type, concept, amount, date, categoryId, paymentMethodId: 'pm-debito', status, quincenaKey: null, createdAt, updatedAt: createdAt,
    });
    const rows = [
      row('start', 'income', 'Saldo inicial', 1, '2026-09-03', 'paid', 'cat-otros', '2026-09-03T12:00:00.000Z'),
      row('salary', 'income', 'Salario', 2_000_000, '2026-10-14', 'paid', 'cat-otros'),
      row('groceries', 'expense', 'Mercado', 500_000, '2026-10-11', 'paid', 'cat-alimentacion'),
      row('rent', 'expense', 'Arriendo', 500_000, '2026-10-20', 'pending', 'cat-hogar'),
      row('lunch', 'expense', 'Almuerzo', 40_000, '2026-10-15', 'paid', 'cat-alimentacion', new Date().toISOString()),
    ];
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction('transactions', 'readwrite');
      for (const r of rows) tx.objectStore('transactions').put(r);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

async function noSideScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

test('Inicio: a card purchase paid in a later period leaves the big figure alone and shows apart (option B)', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const now = new Date().toISOString();
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction('transactions', 'readwrite');
      tx.objectStore('transactions').put({
        id: 'shoes', type: 'expense', concept: 'Zapatos', amount: 300_000, date: '2026-10-15', categoryId: 'cat-compras',
        paymentMethodId: 'pm-tc', status: 'pending', cyclePaymentDate: '2026-11-02', quincenaKey: null, createdAt: now, updatedAt: now,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.getByTestId('today-amount')).toHaveText(/60\.000/);
  await expect(page.getByTestId('today-label')).not.toHaveText('Te pasaste hoy');
  await expect(page.getByTestId('today-card')).toHaveText(/Con tarjeta hoy \$\s?300\.000 · Se paga el 2 Nov/i);
  await noSideScroll(page);
});

test('Inicio offers both, and nothing else on Inicio changes', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await expect(page.getByTestId('today-amount')).toHaveText(/60\.000/);
  await expect(page.getByTestId('home-afford')).toContainText('¿Me alcanza?');
  await expect(page.getByTestId('home-reach')).toContainText('Llegas tranquilo al 25');
  await noSideScroll(page);
});

test('¿Me alcanza?: cash today, too much, and a card whose first instalment has no income yet', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await page.getByTestId('home-afford').click();
  await expect(page.getByRole('heading', { name: '¿Me alcanza?' })).toBeVisible();

  const amount = page.getByTestId('afford-amount');
  await expect(amount).toHaveAttribute('inputmode', 'numeric');
  await amount.fill('50000');
  await expect(amount).toHaveValue('50.000');
  const verdict = page.getByTestId('afford-verdict');
  await expect(verdict).toHaveAttribute('data-verdict', 'ok');
  await expect(verdict).toContainText('Te alcanza');
  // Past today's 60.000 it still fits the quincena, but not today: tight, and it says by how much.
  await amount.fill('150000');
  await expect(verdict).toHaveAttribute('data-verdict', 'tight');
  await expect(verdict).toContainText(/Hoy te pasas por \$\s?90\.000/);
  // Today 60.000 → −90.000, like Inicio would say once it's written; from tomorrow 810.000 / 9.
  const effect = page.getByTestId('afford-effect');
  await expect(effect).toContainText(/60\.000/);
  await expect(effect).toContainText(/−\$\s?90\.000/);
  await expect(effect).toContainText(/90\.000/);

  await amount.fill('900000');
  await expect(verdict).toHaveAttribute('data-verdict', 'tight');
  await amount.fill('1000000');
  await expect(verdict).toHaveAttribute('data-verdict', 'no');
  await expect(verdict).toContainText('No te alcanza');

  // Card cut on the 15th, paid on the 2nd: the first instalment is paid on 2 Nov, a period with no income written yet.
  await amount.fill('480000');
  await page.getByRole('button', { name: 'Con tarjeta' }).click();
  await page.getByRole('radio', { name: '12' }).click();
  await expect(verdict).toHaveAttribute('data-verdict', 'unknown');
  await page.getByTestId('afford-rate').fill('26,8');
  await expect(page.getByText('¿Es la tasa anual (E.A.)?')).toBeVisible();
  await page.getByRole('button', { name: /Usar .* % al mes/ }).click();
  await expect(page.getByTestId('afford-rate')).toHaveValue('2,00');
  // Paid in a later period: today doesn't move, the effect is on that period (Root, option B).
  await expect(page.getByTestId('afford-today')).toContainText(/Te queda hoy\s*\$\s?60\.000 · Sin cambio/);
  await expect(page.getByTestId('afford-pay-range')).toContainText('2 de Noviembre');
  await expect(page.getByTestId('afford-effect')).toContainText('Cuando pagues la tarjeta');
  await expect(page.getByText('Cálculo orientativo con lo que tienes anotado. No es asesoría financiera.')).toBeVisible();
  await noSideScroll(page);

  // Anotarlo opens Nuevo movimiento filled in, and saves nothing by itself.
  await page.getByTestId('afford-write').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('480.000');
  await expect(page.getByRole('dialog')).toContainText('12 cuotas');
  expect(await page.evaluate(() => new Promise<number>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const req = open.result.transaction('transactions').objectStore('transactions').count();
      req.onsuccess = () => resolve(req.result);
    };
  }))).toBe(5);
});

test('Cómo llegas al 25: the balance to the next pay, and moving a bill is only a simulation', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await page.getByTestId('home-reach').click();
  await expect(page.getByRole('heading', { name: 'Cómo llegas al 25' })).toBeVisible();
  await expect(page.getByTestId('reach-verdict')).toHaveAttribute('data-verdict', 'calm');
  await expect(page.getByTestId('reach-chart')).toBeVisible();
  await expect(page.getByTestId('reach-items')).toContainText('Arriendo');
  await expect(page.getByTestId('reach-overdue')).toHaveCount(0);

  // Spending 150.000 a day runs short before the 25th.
  await page.getByTestId('reach-daily').fill('150000');
  await expect(page.getByTestId('reach-verdict')).toHaveAttribute('data-verdict', 'short');
  // The verdict on "tight" follows the usual spending, the rent moved: back to enough.
  await page.getByRole('button', { name: 'Pasar al próximo pago' }).click();
  await expect(page.getByTestId('reach-items')).toContainText('Simulado: pasa al próximo pago');
  await page.getByTestId('reach-undo').click();
  await expect(page.getByTestId('reach-items')).not.toContainText('Simulado');
  await noSideScroll(page);

  // Nothing was saved: the rent is still pending on Inicio.
  await page.goto('');
  await expect(page.getByTestId('today-amount')).toHaveText(/60\.000/);
});

test('Cómo llegas al 25 also says what is overdue on a card from an earlier period', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction('transactions', 'readwrite');
      const at = '2026-09-10T12:00:00.000Z';
      tx.objectStore('transactions').put({
        id: 'old-card', type: 'expense', concept: 'Ropa', amount: 180_000, date: '2026-09-10', categoryId: 'cat-compras',
        paymentMethodId: 'pm-tc', status: 'pending', quincenaKey: null, cyclePaymentDate: '2026-10-02', cycleCutoffDate: '2026-09-15', createdAt: at, updatedAt: at,
      });
      tx.oncomplete = () => resolve();
    };
  }));
  await page.goto('como-llegas');
  await expect(page.getByTestId('reach-overdue')).toHaveText(/Además debes \$\s?180\.000 vencidos de tarjeta\./);
});

test('Texto grande at 360 px: both screens fit without sideways scrolling', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await page.evaluate(() => localStorage.setItem('stepup.textSize', 'large'));
  await seed(page);
  await expect(page.getByTestId('home-reach')).toBeVisible();
  await noSideScroll(page);
  await page.getByTestId('home-afford').click();
  await page.getByTestId('afford-amount').fill('150000');
  await page.getByRole('button', { name: 'Con tarjeta' }).click();
  await page.getByRole('radio', { name: '36' }).click();
  await noSideScroll(page);
  await page.goto('como-llegas');
  await expect(page.getByTestId('reach-chart')).toBeVisible();
  await noSideScroll(page);
});
