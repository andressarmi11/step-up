import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Written against the phone layout (the + and its sheets, the Movimientos
// screen, the grouped Ajustes list). The default project is Desktop Chrome,
// which since phase 9 gets the desktop layout (§9g) — covered by
// 46-desktop-layout; this spec keeps checking the phone.
test.use({ viewport: { width: 390, height: 844 } });

/**
 * A credit-card purchase does NOT take your money the day you make it: it
 * takes it the day you pay the statement, which can land two months later.
 * It used to be deducted right away, so the month of the purchase showed
 * less money than you actually had.
 *
 * The transaction IS still recorded in the month of the purchase — what
 * moves is the deduction, not the record. That's why this test checks both.
 */

// With no animation, the hero's number reads immediately instead of counting up.
test.use({ reducedMotion: 'reduce' });

/** The hero's "te queda" number, in pesos: the element right after the greeting heading. */
async function teQueda(page: Page): Promise<number> {
  // Wait for the populated hero: while the data loads, Inicio briefly shows
  // its empty state, whose heading has no number next to it.
  const heading = page.getByRole('heading', { level: 1, name: /Te queda en/ });
  await heading.waitFor();
  const value = heading.locator('xpath=following-sibling::*[1]');
  const text = (await value.textContent()) ?? '';
  const digitos = text.replace(/[^\d-]/g, '');
  return Number(digitos);
}

// The type is chosen by query param; the Expense/Income toggle no longer exists.
async function agregar(page: Page, concept: string, amount: string, method?: string, type?: 'ingreso') {
  await page.goto(`movimientos?nuevo=1${type ? `&tipo=${type}` : ''}`);
  const dialog = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await dialog.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill(concept);
  await dialog.getByLabel('Valor', { exact: true }).fill(amount);
  if (method) await dialog.getByRole('button', { name: method, exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
}

/** An empty dashboard draws no hero, so something always has to be seeded. */
async function conSueldo(page: Page) {
  await agregar(page, 'Sueldo', '3000000', 'Débito', 'ingreso');
}

test('a card expense is not deducted from the month it was bought in', async ({ page }) => {
  // A fixed day whose card payment (cutoff 15 Nov, paid 2 Dec) falls after
  // this pay month (10 Oct–9 Nov): bought on the 12th it'd be paid on 2 Nov,
  // inside the same month, and rightly deducted.
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00'));
  await conSueldo(page);
  await page.goto('');
  const antes = await teQueda(page);

  await agregar(page, 'Compra con TC', '500000', 'Crédito');

  await page.goto('');
  expect(await teQueda(page)).toBe(antes);

  // "Falta pagar" doesn't move either: that money doesn't leave this month.
  const leftToPay = page.getByText('Falta pagar').locator('xpath=following-sibling::*[1]');
  await expect(leftToPay).toHaveText(/\$\s?0/);
});

test('an expense without a card is deducted right away', async ({ page }) => {
  await conSueldo(page);
  await page.goto('');
  const antes = await teQueda(page);

  await agregar(page, 'Mercado', '120000', 'Débito');

  await page.goto('');
  expect(await teQueda(page)).toBe(antes - 120_000);
});

test('the card purchase still appears in the list for the month it was made', async ({ page }) => {
  // A fixed day after the cut: bought in November, paid in December's view.
  await page.clock.setFixedTime(new Date('2026-11-20T12:00:00'));
  await agregar(page, 'Compra con TC', '500000', 'Crédito');

  await page.goto('movimientos');
  await expect(page.getByText('Compra con TC')).toBeVisible();
  await expect(page.getByText(/se paga el/i)).toBeVisible();
});

// Root, 2026-11-23: the purchase shows where it was bought as a grey echo
// that can't be ticked, and where it's paid as a row that can. Ticking it
// there (the last of its statement) asks the account, and it stops being
// pending in both periods.
test('a card purchase is ticked where it is paid, and its echo leads there', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T12:00:00'));
  await conSueldo(page);
  await agregar(page, 'Smart Fit', '86460', 'Crédito');
  await page.goto('movimientos');

  const echo = page.locator('[data-testid="tx-row"][data-echo]').filter({ hasText: 'Smart Fit' });
  const payRow = page.locator('[data-testid="tx-row"]:not([data-echo])').filter({ hasText: 'Smart Fit' });
  await expect(echo).toBeVisible();
  await expect(echo.getByTestId('echo-label')).toHaveText(/Se paga el 2 Dic/);
  await expect(echo.getByRole('button', { name: /Marcar/ })).toHaveCount(0);
  // The purchase day doesn't add it to its net: it says it apart.
  await expect(page.getByTestId('day-header').filter({ has: page.getByTestId('day-on-card') })).toContainText('En tarjeta');

  // Where it's paid: under 2 Dic, named after the card, with the purchase day.
  await expect(payRow).toContainText('Compra del 12 Nov');
  await expect(page.getByTestId('day-header').filter({ hasText: 'Pago Tarjeta de crédito' })).toBeVisible();

  // The echo's card takes you to the payment row.
  await echo.getByTestId('echo-go').click();
  await expect(payRow).toBeInViewport();

  // Ticked there: the last of its statement asks which account paid it.
  await payRow.locator('button').first().click();
  await expect(page.getByTestId('pay-from')).toBeVisible();
  await page.getByTestId('pay-from').getByRole('button', { name: 'Débito' }).click();
  // Paid on 12 Nov, before its 2 Dic (2026-12-08, Root's C): the money left
  // today, so the purchase comes out of this quincena and says where it was.
  await expect(page.getByText('La pagaste antes del 2 Dic: la plata sale de esta quincena')).toBeVisible();
  await expect(page.getByText('Smart Fit')).toHaveCount(0);

  // Under Todos it's one paid row (no echo: bought and paid in the same quincena), "Del 2 Dic".
  await page.getByRole('button', { name: 'Todos', exact: true }).first().click();
  await expect(echo).toHaveCount(0);
  await expect(payRow.getByTestId('moved-chip')).toHaveText(/Del 2 Dic/);
});
