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
  await expect(sheet.getByText('Retiro del cajero: pásalo a efectivo')).toBeVisible();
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
