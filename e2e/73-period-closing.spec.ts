import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Cierre de quincena (novedades-producto plan, propuesta 4). Clock on 25 Oct
// 2026: the Quincena del 10 (10 – 24 Oct) just closed.
test.use({ viewport: { width: 390, height: 844 } });

const NOW = new Date('2026-10-25T12:00:00');

async function seed(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const at = '2026-10-11T12:00:00.000Z';
    const row = (id: string, type: string, amount: number, date: string, categoryId: string) => ({
      id, type, concept: id, amount, date, categoryId, paymentMethodId: 'pm-debito', status: 'paid', quincenaKey: null,
      createdAt: at, updatedAt: at,
    });
    const rows = [
      row('salary', 'income', 2_000_000, '2026-10-10', 'cat-otros'),
      row('mercado', 'expense', 700_000, '2026-10-11', 'cat-alimentacion'),
      row('bus', 'expense', 300_000, '2026-10-12', 'cat-transporte'),
      row('casa', 'expense', 200_000, '2026-10-13', 'cat-hogar'),
      // The Quincena del 25 of September: 1.000.000 spent.
      row('before', 'expense', 1_000_000, '2026-09-28', 'cat-alimentacion'),
    ];
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction(['transactions'], 'readwrite');
      for (const r of rows) tx.objectStore('transactions').put(r);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

test('Cierre de quincena: recap in three steps, and the leftover moves to savings', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  const strip = page.getByTestId('closing-strip');
  await expect(strip).toContainText('Quincena del 10 cerró');
  await strip.click();

  const sheet = page.getByRole('dialog', { name: 'Cierre del periodo' });
  await expect(sheet).toContainText('Quincena del 10 · Cerrada');
  await expect(sheet).toContainText(/Te sobraron.*800\.000/);
  await expect(sheet.getByTestId('closing-compare')).toHaveText('20% más gasto que la quincena pasada');

  await sheet.getByRole('button', { name: 'Siguiente' }).click();
  const top = sheet.getByTestId('closing-top');
  await expect(top).toContainText('Alimentación');
  await expect(top).toContainText('Transporte');
  await expect(top).toContainText('Hogar');

  await sheet.getByRole('button', { name: 'Siguiente' }).click();
  await expect(sheet).toContainText(/¿Qué hacemos con los .*800\.000\?/);
  await sheet.getByTestId('closing-move').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/800\.000 pasaron a Mis ahorros/)).toBeVisible();
  await expect(strip).toBeHidden();

  // The saving syncs as the decision: it doesn't come back.
  await page.reload();
  await expect(page.getByTestId('today-allowance')).toBeVisible();
  await expect(strip).toBeHidden();
});

test('Cierre de quincena: "Dejarlos como saldo a favor" closes it, and Ajustes has its switch', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  await page.getByTestId('closing-strip').click();
  const sheet = page.getByRole('dialog', { name: 'Cierre del periodo' });
  await sheet.getByRole('button', { name: 'Qué hacer' }).click();
  await sheet.getByRole('button', { name: 'Dejarlos como saldo a favor' }).click();
  await expect(page.getByTestId('closing-strip')).toBeHidden();

  await page.goto('ajustes/notificaciones');
  const toggle = page.getByTestId('closing-notice').getByRole('switch', { name: 'Avisarme al cerrar' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
});

test('Saldo a favor: the closing sheet and Resumen open it to type another amount (Root, 2026-12-11)', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await seed(page);
  // The app writes the Saldo a favor of the Quincena del 10 (800.000 left).
  await expect(page.getByTestId('home-carry')).toContainText('$ 800.000');

  await page.getByTestId('closing-strip').click();
  const sheet = page.getByRole('dialog', { name: 'Cierre del periodo' });
  await sheet.getByRole('button', { name: 'Qué hacer' }).click();
  await sheet.getByTestId('closing-edit-carry').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('closing-strip')).toBeHidden();
  await expect(page.getByTestId('carry-hint')).toContainText('Si no es lo que tienes, escribe tu cifra');
  await page.getByLabel('Valor', { exact: true }).fill('500000');
  await expect(page.getByTestId('carry-hint')).toContainText('Lo pusiste tú');
  await page.getByRole('button', { name: 'Guardar', exact: true }).last().click();
  await expect(page.getByTestId('home-carry')).toContainText('$ 500.000');

  // Resumen's row opens the same form.
  await page.getByTestId('home-carry').click();
  await expect(page.getByTestId('carry-hint')).toContainText('Lo pusiste tú');
});
