import { test, expect, switchLanguage } from './fixtures';
import type { Locator, Page } from '@playwright/test';

/**
 * Análisis on desktop (docs/ANALISIS-DESKTOP.md, prototype 4a): from 1100px
 * the same cards go in rows — Balance + Ayúdame a ahorrar, Presupuestos
 * across the width, Categorías in 2 columns with Fijos/variables and
 * Métodos beside it — and "Organizar gráficos" is an icon in the header.
 * Below 1100px nothing changes.
 */

async function seed(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const tx = open.result.transaction(['settings', 'transactions', 'budgets'], 'readwrite');
      const now = new Date().toISOString();
      const settings = tx.objectStore('settings');
      const get = settings.get('singleton');
      get.onsuccess = () => settings.put({ ...get.result, payDays: [10, 25], updatedAt: now });
      const rows: Array<[string, string, string | null, number]> = [
        ['income', 'Salario', null, 8_000_000],
        ['expense', 'Arriendo', 'cat-hogar', 2_500_000],
        ['expense', 'Mercado', 'cat-alimentacion', 900_000],
        ['expense', 'Uber', 'cat-transporte', 200_000],
        ['expense', 'Cine', 'cat-entretenimiento', 150_000],
        ['expense', 'Netflix', 'cat-suscripciones', 45_000],
        ['expense', 'Ropa', 'cat-compras', 300_000],
        ['expense', 'Farmacia', 'cat-salud', 120_000],
        ['expense', 'Ahorro', 'cat-ahorro', 500_000],
      ];
      rows.forEach(([type, concept, categoryId, amount], i) => tx.objectStore('transactions').put({
        id: `d-${i}`, type, concept, amount, date: '2026-08-15', categoryId, paymentMethodId: 'pm-debito',
        status: 'paid', quincenaKey: null, createdAt: now, updatedAt: now,
      }));
      const budgets: Array<[string, number, string]> = [
        ['cat-hogar', 2_500_000, 'limit'],
        ['cat-alimentacion', 800_000, 'limit'],
        ['cat-transporte', 400_000, 'limit'],
        ['cat-ahorro', 1_000_000, 'goal'],
      ];
      for (const [categoryId, amount, kind] of budgets) {
        tx.objectStore('budgets').put({ id: `b-${categoryId}`, categoryId, year: 2026, month: 8, amount, kind, updatedAt: now });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
}

async function openAnalytics(page: Page, width: number) {
  await page.setViewportSize({ width, height: 1000 });
  await page.clock.setFixedTime(new Date('2026-08-20T12:00:00'));
  await page.goto('');
  await seed(page);
  await page.goto('analisis');
  await expect(page.getByRole('heading', { level: 1, name: 'Análisis' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });
}

async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error('not visible');
  return b;
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('desktop: the rows of prototype 4a, with the organise icon in the header', async ({ page }) => {
  await openAnalytics(page, 1440);

  // One organise button, the icon, on the title's line.
  const organize = page.getByRole('button', { name: /Organizar gráficos/ });
  await expect(organize).toHaveCount(1);
  await expect(organize).toHaveAttribute('title', 'Elige qué gráficos ver y en qué orden');
  const title = await box(page.getByRole('heading', { level: 1, name: 'Análisis' }));
  const icon = await box(organize);
  expect(icon.width).toBe(38);
  expect(Math.abs((icon.y + icon.height / 2) - (title.y + title.height / 2))).toBeLessThan(20);

  // Row 1: balance and plan side by side, same height.
  const balance = page.getByTestId('balance-card');
  const plan = page.getByTestId('plan-entry');
  await expect(balance).toContainText('Te sobra');
  // Ahorro is apart from Gastos (Índigo §5): the sample's 500.000 set aside.
  await expect(balance).toContainText('$ 4.215.000');
  await expect(balance).toContainText('Ahorro $ 500.000 aparte, no cuenta como gasto.');
  await expect(balance).toContainText('41 %');
  await expect(plan.getByRole('button', { name: 'Ver mi plan' })).toBeVisible();
  const [b, p] = [await box(balance), await box(plan)];
  expect(Math.abs(b.y - p.y)).toBeLessThan(1);
  expect(Math.abs(b.height - p.height)).toBeLessThan(1);
  expect(b.width).toBeGreaterThan(p.width * 1.4);

  // Row 2: budgets across the whole width, one over its limit.
  const budgets = page.getByTestId('budgets-card');
  const bu = await box(budgets);
  expect(Math.abs(bu.width - (p.x + p.width - b.x))).toBeLessThan(2);
  expect(bu.y).toBeGreaterThan(b.y + b.height);
  await expect(page.getByTestId('budgets-exceeded')).toHaveText('1 excedido');
  await expect(budgets.getByRole('button', { name: 'Editar presupuestos' })).toBeVisible();
  const columns = page.getByTestId('budget-columns-wide').getByRole('button');
  await expect(columns).toHaveCount(4);
  for (const c of await columns.all()) {
    const cb = await box(c);
    expect(cb.x + cb.width).toBeLessThanOrEqual(bu.x + bu.width);
  }
  // The same columns as Ajustes › Presupuestos: fixed width, not stretched
  // across the card, and taller for a bigger budget.
  const hogar = await box(columns.filter({ hasText: 'Hogar' }));
  const transporte = await box(columns.filter({ hasText: 'Transporte' }));
  expect(hogar.width).toBeLessThan(140);
  expect(hogar.height).toBeGreaterThan(transporte.height);
  // Over the limit it says by how much, not only in red.
  await expect(page.getByTestId('budget-over-by')).toHaveCount(1);
  await expect(columns.filter({ hasText: 'Alimentación' }).getByTestId('budget-over-by')).toHaveText('+100K de más');
  // Tapping a column opens its movements (the Egresos por categoría sheet), not the editor.
  await columns.filter({ hasText: 'Alimentación' }).click();
  const detail = page.getByRole('dialog', { name: 'Alimentación' });
  await expect(detail.getByTestId('budget-detail-line')).toContainText('Presupuesto:');
  await expect(page).toHaveURL(/\/analisis/);
  await detail.getByRole('button', { name: 'Cerrar' }).click();
  await expect(detail).toHaveCount(0);

  // Row 3: categories in 2 columns; fixed/variable and methods stacked to the right.
  const cats = page.getByTestId('category-columns');
  const halves = cats.locator('.insights-cat-col');
  await expect(halves).toHaveCount(2);
  const [h1, h2] = [await box(halves.nth(0)), await box(halves.nth(1))];
  expect(h2.x).toBeGreaterThan(h1.x + h1.width - 1);
  expect(Math.abs(h1.y - h2.y)).toBeLessThan(1);
  const fixed = await box(page.getByRole('button', { name: 'Plegar o desplegar Fijos vs. variables' }));
  const methods = await box(page.getByRole('button', { name: 'Plegar o desplegar Por método de pago' }));
  expect(fixed.x).toBeGreaterThan(h2.x + h2.width);
  expect(methods.y).toBeGreaterThan(fixed.y);
  // Methods at $ 0 fade.
  await expect(page.getByTestId('method-row-credit')).toHaveCSS('opacity', '0.55');
  await expect(page.getByTestId('method-row-debit')).toHaveCSS('opacity', '1');
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('desktop: folding and hiding leave no gaps', async ({ page }) => {
  await openAnalytics(page, 1440);
  // Fold the budgets: the columns go, the header stays.
  await page.getByRole('button', { name: 'Plegar o desplegar Presupuestos' }).click();
  await expect(page.getByTestId('budget-columns-wide')).toHaveCount(0);
  await expect(page.getByTestId('budgets-exceeded')).toBeVisible();

  // Hide both side cards: Categorías takes the whole row.
  await page.getByRole('button', { name: /Organizar gráficos/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Organizar gráficos' });
  await sheet.getByRole('button', { name: 'Ocultar Fijos vs. variables' }).click();
  await sheet.getByRole('button', { name: 'Ocultar Por método de pago' }).click();
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('button', { name: 'Organizar gráficos · 2 ocultos' })).toBeVisible();
  const cats = await box(page.getByRole('button', { name: 'Plegar o desplegar Egresos por categoría' }));
  const budgets = await box(page.getByTestId('budgets-card'));
  expect(Math.abs(cats.width - budgets.width)).toBeLessThan(40);

  // Hide the budgets too: row 3 moves up under row 1.
  await page.getByRole('button', { name: /Organizar gráficos/ }).click();
  await sheet.getByRole('button', { name: 'Ocultar Presupuestos' }).click();
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByTestId('budgets-card')).toHaveCount(0);
  const balance = await box(page.getByTestId('balance-card'));
  const catsAfter = await box(page.getByRole('button', { name: 'Plegar o desplegar Egresos por categoría' }));
  expect(catsAfter.y - (balance.y + balance.height)).toBeLessThan(40);
});

test('desktop: adapts from 1100px to a wide monitor without cutting anything', async ({ page }) => {
  for (const width of [1100, 1280, 1920]) {
    await openAnalytics(page, width);
    expect(await noHorizontalScroll(page)).toBe(true);
    const budgets = await box(page.getByTestId('budgets-card'));
    for (const c of await page.getByTestId('budget-columns-wide').getByRole('button').all()) {
      const cb = await box(c);
      expect(cb.x + cb.width).toBeLessThanOrEqual(budgets.x + budgets.width);
    }
    // Every card inside the content area.
    for (const id of ['balance-card', 'plan-entry', 'budgets-card']) {
      const cb = await box(page.getByTestId(id));
      expect(cb.x + cb.width).toBeLessThanOrEqual(width);
    }
  }
});

test('below 1100px Análisis is the phone one: organise beside Tus gráficos, on the right', async ({ page }) => {
  for (const width of [1099, 390]) {
    await openAnalytics(page, width);
    await expect(page.getByTestId('balance-card')).toHaveCount(0);
    await expect(page.getByTestId('budget-columns-wide')).toHaveCount(0);
    const organize = page.getByRole('button', { name: /Organizar gráficos/ });
    await expect(organize).toHaveCount(1);
    // 1.53.0: the rows above (Resumen para la renta) arrive a moment later and
    // push the heading down; measure once they're in.
    await expect(page.getByTestId('tax-entry')).toBeVisible();
    const range = await box(page.getByRole('group', { name: 'Periodo' }));
    const o = await box(organize);
    expect(o.y).toBeGreaterThan(range.y + range.height - 1);
    // 1.42.0 (prototype): "Editar" on the right of "Tus gráficos", on its line.
    const head = await box(page.getByRole('heading', { name: 'Tus gráficos' }));
    expect(o.x).toBeGreaterThan(head.x + head.width);
    expect(Math.abs((o.y + o.height / 2) - (head.y + head.height / 2))).toBeLessThan(4);
  }
});

test('in English: the new words', async ({ page }) => {
  await openAnalytics(page, 1440);
  await switchLanguage(page, 'English');
  await page.goto('analisis');
  await expect(page.getByRole('heading', { level: 1, name: 'Analytics' })).toBeVisible();
  await expect(page.getByTestId('balance-card')).toContainText('Left over');
  await expect(page.getByTestId('budgets-exceeded')).toHaveText('1 over budget');
  await expect(page.getByRole('button', { name: /Organize charts/ })).toHaveAttribute('title', 'Choose which charts to show and in what order');
});

test('an ad blocker hides nothing: no class looks like an ad slot', async ({ page }) => {
  // Root's report (1.16.1): with AdBlock Plus only the header showed —
  // EasyList hides `.ad-root`, `.ad-row`… Same kind of rules, here by hand.
  await page.addInitScript(() => {
    const style = () => {
      const s = document.createElement('style');
      s.textContent = '[class^="ad-"], [class*=" ad-"], [class^="ad_"], [class*="-ad-"], .ad, .ads { display: none !important; }';
      document.head.appendChild(s);
    };
    if (document.head) style(); else document.addEventListener('DOMContentLoaded', style);
  });
  await openAnalytics(page, 1440);
  await expect(page.getByTestId('balance-card')).toBeVisible();
  await expect(page.getByTestId('budgets-card')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plegar o desplegar Egresos por categoría' })).toBeVisible();
});
