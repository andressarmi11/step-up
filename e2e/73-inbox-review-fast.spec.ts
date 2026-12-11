import { test, expect } from '@playwright/test';
import { fakeBackend, inbox, signIn, type Entry } from './cloudFake';

/**
 * Buzón más rápido (audit 1.3.0, proposals 2 and 4): a ✓ on each row records
 * without swiping; a move between your own accounts is not recorded, and its
 * other half leaves with it; "Compartir a Step up" (?compartir=) lands in
 * Por revisar.
 */
test.use({ locale: 'es-CO', viewport: { width: 390, height: 844 } });

const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

test('the ✓ on a row records it without swiping', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { patches } = await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signIn(page);
  await page.getByRole('button', { name: /^Abrir movimientos por revisar/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  // Only the complete one gets a ✓; Uber still lacks the amount.
  await expect(sheet.getByTestId('inbox-row-record')).toHaveCount(1);
  await sheet.getByRole('button', { name: /^Anotar Restaurante el Cielo/ }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-cielo', status: 'done' });
});

test('"Es entre mis cuentas" records nothing and takes both halves away', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const entries: Entry[] = [
    { id: 'e-sent', texto: 'Bancolombia: Enviaste $1.000.000 a NEQUI desde tu cuenta *4521.', origen: 'sms', created_at: at(3), status: 'pending' },
    { id: 'e-got', texto: 'Nequi: Recibiste $1.000.000 de BANCOLOMBIA.', origen: 'sms', created_at: at(2), status: 'pending' },
  ];
  const { patches } = await fakeBackend(context, entries);
  const page = await context.newPage();
  await signIn(page);
  await page.getByRole('button', { name: /^Abrir movimientos por revisar/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await expect(sheet.getByText('Parece un movimiento entre tus cuentas')).toHaveCount(2);
  await sheet.getByTestId('inbox-row').first().click();
  await sheet.getByRole('button', { name: 'Es entre mis cuentas' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-sent', status: 'discarded' });
  await expect.poll(() => patches).toContainEqual({ id: 'e-got', status: 'discarded' });
  await expect(page.getByText(/Entre tus cuentas, no se anota/)).toBeVisible();
});

test('a retiro del cajero passes to efectivo: recorded as a move, not a spend', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const entries: Entry[] = [
    { id: 'e-atm', texto: 'Bancolombia: Retiraste $200.000 en ATM PARQUE LLERAS de tu cuenta *4521.', origen: 'sms', created_at: at(2), status: 'pending' },
  ];
  const { patches } = await fakeBackend(context, entries);
  const page = await context.newPage();
  await signIn(page);
  await page.getByRole('button', { name: /^Abrir movimientos por revisar/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await expect(sheet.getByText('Retiro: ¿pasarlo a efectivo?')).toBeVisible();
  await sheet.getByTestId('inbox-row').first().click();
  await expect(sheet.getByTestId('inbox-cash-hint')).toBeVisible();
  await sheet.getByRole('button', { name: 'Pasar a efectivo' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-atm', status: 'done' });
  await expect(page.getByText(/Pasado a efectivo/)).toBeVisible();
  const saved = await page.evaluate(async () => {
    const all = await new Promise<Array<{ concept: string; savingsOut?: boolean; categoryId: string | null }>>((resolve) => {
      const open = indexedDB.open('myfinance_v1');
      open.onsuccess = () => {
        const req = open.result.transaction('transactions').objectStore('transactions').getAll();
        req.onsuccess = () => resolve(req.result);
      };
    });
    return all.find((t) => t.savingsOut);
  });
  expect(saved).toMatchObject({ savingsOut: true, categoryId: null });
});

test('a retiro and a payment out of a savings pocket lower the pocket, not the month', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const entries: Entry[] = [
    { id: 'e-atm', texto: 'Bancolombia: Retiraste $200.000 en ATM PARQUE LLERAS de tu cuenta *4521.', origen: 'sms', created_at: at(3), status: 'pending' },
    { id: 'e-buy', texto: 'Bancolombia: Compraste $100.000,00 en RESTAURANTE EL CIELO con tu T.Deb *4521', origen: 'sms', created_at: at(2), status: 'pending' },
  ];
  const { patches } = await fakeBackend(context, entries);
  const page = await context.newPage();
  await signIn(page);
  // A pocket "Coomeva" holding 500.000.
  await page.evaluate(async () => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = new Date().toISOString();
    await new Promise<void>((resolve) => {
      const open = indexedDB.open('myfinance_v1');
      open.onsuccess = () => {
        const tx = open.result.transaction(['savingsPockets', 'transactions'], 'readwrite');
        tx.objectStore('savingsPockets').put({ id: 'p-coomeva', name: 'Coomeva', color: 'q10', createdAt: now, updatedAt: now });
        tx.objectStore('transactions').put({
          id: 's-1', type: 'expense', concept: 'Ahorro', amount: 500_000, date: today, categoryId: 'cat-ahorro', paymentMethodId: null,
          status: 'paid', quincenaKey: null, pocketId: 'p-coomeva', source: 'manual', createdAt: now, updatedAt: now,
        });
        tx.oncomplete = () => resolve();
      };
    });
  });
  // Written behind Dexie's back: a reload makes the app read it.
  await page.reload();
  await page.getByRole('button', { name: /^Abrir movimientos por revisar/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await sheet.getByTestId('inbox-row').filter({ hasText: 'Retiro' }).click();
  const pocket = sheet.getByTestId('inbox-pocket');
  await pocket.getByRole('radio', { name: 'Coomeva' }).click();
  await expect(sheet.getByTestId('inbox-pocket-note')).toContainText('200.000 de Coomeva');
  // The green line no longer says it counts in the pay period.
  await expect(sheet.getByTestId('inbox-pocket-note')).toContainText('de Coomeva. No baja lo que te queda');
  await expect(sheet.locator('[data-hint]')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Pasar a efectivo' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-atm', status: 'done' });
  // Mis ahorros already lost the 200.000 that went to the wallet.
  await expect(page.getByTestId('home-savings')).toContainText('$ 300.000');
  await sheet.getByTestId('inbox-row').filter({ hasText: 'Restaurante el Cielo' }).click();
  // A complete one opens its summary first; Editar goes to the detail.
  const summary = page.getByRole('alertdialog', { name: 'Restaurante el Cielo' });
  await expect(summary).toContainText('Llegó de');
  await summary.getByRole('button', { name: 'Editar' }).click();
  await sheet.getByTestId('inbox-pocket').getByRole('radio', { name: 'Coomeva' }).click();
  await sheet.getByRole('button', { name: 'Anotar', exact: true }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-buy', status: 'done' });
  const saved = await page.evaluate(async () => {
    const all = await new Promise<Array<{ id: string; savingsOut?: boolean; categoryId: string | null; pocketId?: string | null; fundedAmount?: number }>>((resolve) => {
      const open = indexedDB.open('myfinance_v1');
      open.onsuccess = () => {
        const req = open.result.transaction('transactions').objectStore('transactions').getAll();
        req.onsuccess = () => resolve(req.result);
      };
    });
    return all.filter((t) => t.id !== 's-1' && t.fundedAmount);
  });
  expect(saved).toHaveLength(2);
  expect(saved.find((t) => t.savingsOut)).toMatchObject({ categoryId: null, pocketId: 'p-coomeva', fundedAmount: 200_000 });
  expect(saved.find((t) => !t.savingsOut)).toMatchObject({ pocketId: 'p-coomeva', fundedAmount: 100_000 });
});

test('a shared SMS (?compartir=) lands in Por revisar and opens on it', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const entries: Entry[] = [];
  await fakeBackend(context, entries);
  const page = await context.newPage();
  await signIn(page);
  await page.goto(`?compartir=${encodeURIComponent('Bancolombia: Compraste $20.000,00 en EXITO con tu T.Deb')}`);
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await expect(sheet.getByLabel('Concepto')).toHaveValue(/Exito/i);
  expect(entries).toHaveLength(1);
  await expect(page).not.toHaveURL(/compartir=/);
});
