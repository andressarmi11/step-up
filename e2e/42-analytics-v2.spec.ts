import { test, expect } from './fixtures';

/**
 * Redesign §6/§9c: the balance is the hero, every card folds (and stays
 * folded), a category row opens its detail, and an empty budgets card
 * offers "Definir". "Ingresos vs. egresos" came back in Índigo (§5) as a
 * drawn chart with a pencil (e2e 61).
 */
test.beforeEach(async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
  await page.waitForTimeout(600);
  await page.goto('analisis');
});

test('balance card, and income vs. expenses is a drawn chart', async ({ page }) => {
  const heading = page.getByRole('heading', { name: /^Balance de/ });
  await expect(heading).toBeVisible();
  // Income and expenses under the balance (prototype: two labelled amounts;
  // on desktop, from 1100px, they sit in the balance card).
  const hero = page.locator('section').filter({ has: heading });
  await expect(hero).toContainText(/Ingresos\s*\$/);
  await expect(hero).toContainText(/Egresos\s*\$/);
  // On the phone it's a drawn chart; desktop's rows (from 1100px) don't have it yet.
  const wide = (page.viewportSize()?.width ?? 0) >= 1100;
  await expect(page.getByRole('heading', { name: /Ingresos vs\. gastos/ })).toHaveCount(wide ? 0 : 1);
});

test('a card folds and stays folded after a reload', async ({ page }) => {
  const toggle = page.getByRole('button', { name: 'Plegar o desplegar Por método de pago' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Plegar o desplegar Por método de pago' })).toHaveAttribute('aria-expanded', 'false');
});

test('tapping a category row opens its detail', async ({ page }) => {
  // Whichever category tops the month: the sample data is dated around
  // today, so on the 1st the month may only hold one or two of them.
  const row = page.getByRole('button', { name: /^.+ \$\s[\d.]+ \d+%$/ }).first();
  const name = (await row.getAttribute('aria-label') ?? await row.innerText()).split(' $')[0]!.split('\n')[0]!.trim();
  await row.click();
  await expect(page.getByRole('dialog', { name })).toBeVisible();
  // It opens at the top, not scrolled down to "Ver N más" (focus doesn't scroll).
  await page.waitForTimeout(400);
  expect(await page.getByRole('dialog', { name }).locator('[data-sheet]').evaluate((el) => el.scrollTop)).toBe(0);
});

test('no budgets: "Definir" goes to the budgets screen', async ({ page }) => {
  await page.getByRole('button', { name: 'Definir' }).click();
  await expect(page).toHaveURL(/\/ajustes\/presupuestos$/);
});
