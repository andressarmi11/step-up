import { test, expect, type Page } from '@playwright/test';
import { fakeBackend, signIn, type Entry, type RuleRow } from './cloudFake';

/**
 * Reglas del Buzón (0074, ideas 2026-12-14 idea 3): "si el comercio dice
 * RAPPI, es Alimentación". A rule made from an entry fills it; with "Anotar
 * sin preguntar", what ingest marked records itself on opening with one
 * Deshacer, and Deshacer doesn't record it again (mesa C2). Over 3 times the
 * usual amount it waits in Por revisar (C1).
 */
test.use({ locale: 'es-CO', viewport: { width: 390, height: 844 } });

const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const today = () => new Date().toLocaleDateString('en-CA');
const rappi = (amount: string) => 'Bancolombia: Compraste $' + amount + ' en RAPPI*COLOMBIA con tu T.Deb *4521';

function saved(page: Page) {
  return page.evaluate(() => new Promise<Array<{ id: string; concept: string; amount: number; categoryId: string | null }>>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const req = open.result.transaction('transactions').objectStore('transactions').getAll();
      req.onsuccess = () => { open.result.close(); resolve(req.result); };
      req.onerror = () => reject(req.error);
    };
    open.onerror = () => reject(open.error);
  }));
}

/** A Rappi recorded before, pulled from the cloud: what the ceiling compares against. */
const before = (amount: number) => ({
  id: 'tx-rappi-old', user_id: '00000000-0000-0000-0000-000000000001', type: 'expense', concept: 'Rappi', amount, date: today(),
  category_id: 'cat-alimentacion', payment_method_id: null, status: 'paid', quincena_key: null, notes: null,
  cycle_cutoff_date: null, cycle_payment_date: null, recurring_rule_id: null, period_key: null, installment_group_id: null,
  installment_number: null, installment_count: null, purchase_date: null, created_at: at(600), updated_at: at(600),
});

test('a rule made from an entry fills its category, and lists itself under Tus reglas', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const entries: Entry[] = [{ id: 'e-rappi', texto: rappi('32.900'), origen: 'sms', created_at: at(2), status: 'pending' }];
  const { rules } = await fakeBackend(context, entries);
  const page = await context.newPage();
  await signIn(page);
  await page.getByRole('button', { name: /^Abrir movimientos por revisar/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  // A complete row opens its summary first; Editar opens the detail.
  await sheet.getByTestId('inbox-row').first().click();
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await sheet.getByTestId('inbox-rule-link').click();

  const ruleSheet = page.getByRole('dialog', { name: 'Nueva regla' });
  await expect(ruleSheet.getByTestId('rule-merchant')).toHaveValue('rappi');
  await ruleSheet.getByRole('button', { name: 'Compras' }).click();
  await expect(ruleSheet.getByTestId('rule-auto')).toHaveAttribute('aria-checked', 'false');
  await ruleSheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(ruleSheet).toBeHidden();
  await expect.poll(() => rules).toEqual([expect.objectContaining({ merchant: 'rappi', category_id: 'cat-compras', auto: false })]);
  await expect(sheet).toContainText('Lo llené con tu regla de RAPPI.');
});

test('Anotar sin preguntar records what ingest marked, once, and Deshacer brings it back for good', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const rule: RuleRow = { id: 'r-1', merchant: 'rappi', category_id: 'cat-alimentacion', payment_method_id: null, auto: true, hits: 4 };
  const entries: Entry[] = [
    { id: 'e-rappi', texto: rappi('32.900'), origen: 'sms', created_at: at(2), status: 'pending', rule_id: 'r-1' },
    // Far over 3 times the usual Rappi: waits in Por revisar, filled in.
    { id: 'e-big', texto: rappi('900.000'), origen: 'sms', created_at: at(1), status: 'pending', rule_id: 'r-1' },
  ];
  const { patches } = await fakeBackend(context, entries, { rules: [rule], transactions: [before(40_000)] });
  const page = await context.newPage();
  await signIn(page);

  const toast = page.getByRole('status').filter({ hasText: 'Anotado sin preguntar · Rappi' });
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => patches).toContainEqual({ id: 'e-rappi', status: 'done' });
  await expect.poll(async () => (await saved(page)).find((t) => t.id === 'e-rappi'))
    .toMatchObject({ amount: 32_900, categoryId: 'cat-alimentacion' });
  // The big one lost its mark and waits for the person.
  expect(entries.find((e) => e.id === 'e-big')).toMatchObject({ status: 'pending', rule_id: null });

  await toast.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-rappi', status: 'pending' });
  await expect.poll(async () => (await saved(page)).some((t) => t.id === 'e-rappi')).toBe(false);
  expect(entries.find((e) => e.id === 'e-rappi')?.rule_id).toBeNull();
  // Back in Por revisar, both of them, and nothing records itself again.
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await expect(sheet.getByTestId('inbox-row')).toHaveCount(2);
  await page.waitForTimeout(1500);
  expect(patches.filter((p) => p.id === 'e-rappi' && p.status === 'done')).toHaveLength(1);
});
