import { test, expect, type Page } from '@playwright/test';
import { verTodos } from './fixtures';
import { fakeBackend, inbox, signIn, signInDesktop } from './cloudFake';

/**
 * Bandeja v2 (BANDEJA.md): what arrives on its own is reviewed one at a
 * time. A missing amount keeps "Anotar" off until it's typed; recording
 * leaves a 5 s "Deshacer" that puts the entry back and removes what was
 * recorded. And a notification's /?revisar=<id> opens the review on it.
 *
 * Runs in the cloud-sync project (see playwright.config.ts): a build pointed
 * at a fake Supabase that this spec answers, inbox included.
 */

/** Transactions saved in the app's IndexedDB, read without going through the app. */
function saved(page: Page) {
  return page.evaluate(() => new Promise<Array<{ concept: string; amount: number; source?: string; sourceLabel?: string }>>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onsuccess = () => {
      const req = open.result.transaction('transactions').objectStore('transactions').getAll();
      req.onsuccess = () => { open.result.close(); resolve(req.result); };
      req.onerror = () => reject(req.error);
    };
    open.onerror = () => reject(open.error);
  }));
}

test('review one by one: type the missing amount, record, undo', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { patches } = await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signIn(page);

  // Inicio only shows the buzón's count now (1.3.1); Por revisar is its own page.
  await expect(page.getByTestId('arrived-strip')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Abrir movimientos por revisar: 2' })).toBeVisible();
  await page.goto('revisar');
  await expect(page.getByRole('heading', { name: 'Por revisar' })).toBeVisible();
  const card = page.getByRole('region', { name: 'Por revisar' });
  await expect(card).toContainText('Falta el monto');

  // Uber lacks the amount: "Completar" opens the sheet on it.
  await card.getByTestId('review-row').filter({ hasText: 'Uber' }).getByRole('button', { name: 'Completar' }).click();
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await expect(sheet).toContainText('2 de 2');
  await expect(sheet).toContainText('No pude leer el monto');
  const record = sheet.getByRole('button', { name: 'Anotar', exact: true });
  await expect(record).toBeDisabled();

  await sheet.getByLabel('Monto').fill('18000');
  await expect(sheet).toContainText('Monto escrito por ti');
  await expect(record).toBeEnabled();
  await record.click();

  const toast = page.getByRole('status').filter({ hasText: 'Anotado · Uber' });
  await expect(toast).toBeVisible();
  await expect.poll(() => patches).toContainEqual({ id: 'e-uber', status: 'done' });
  await expect.poll(async () => (await saved(page)).find((t) => t.concept === 'Uber'))
    .toMatchObject({ amount: 18_000, source: 'sms', sourceLabel: 'Bancolombia' });
  // Recorded, the sheet goes back to the Buzón list (Esencial); a tap opens the next one.
  await sheet.getByRole('button', { name: /^Restaurante el Cielo/ }).click();
  await expect(sheet.getByLabel('Concepto')).toHaveValue(/Restaurante/i);
  // The undo toast doesn't cover the open one's buttons: the sheet makes room.
  await expect.poll(async () => {
    const button = (await record.boundingBox())!;
    const bar = (await toast.boundingBox())!;
    return button.y + button.height <= bar.y;
  }).toBe(true);

  // The concept takes spaces between words, as typed.
  const concept = sheet.getByLabel('Concepto');
  await concept.fill('');
  await concept.pressSequentially('Pago de arriendo');
  await expect(concept).toHaveValue('Pago de arriendo');

  await toast.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-uber', status: 'pending' });
  await expect.poll(async () => (await saved(page)).some((t) => t.concept === 'Uber')).toBe(false);
  // Back on Uber, pending again, keeping what was typed (as the prototype does).
  await expect(sheet.getByLabel('Concepto')).toHaveValue('Uber');
  await expect(sheet.getByLabel('Monto')).toHaveValue('18.000');

  // Record it for real and find its trace in Movimientos.
  await record.click();
  await expect(page.getByRole('status').filter({ hasText: 'Anotado · Uber' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Cerrar' }).first().click();
  await expect(sheet).toBeHidden();

  await page.goto('movimientos');

  await verTodos(page);
  const row = page.getByRole('button', { name: /^Uber/ }).first();
  await expect(row.getByRole('img', { name: 'Llegó solo' })).toBeVisible();
  await row.click();
  await expect(page.getByText('Origen: SMS Bancolombia')).toBeVisible();
  await context.close();
});

test("a notification's ?revisar=<id> opens the review on that entry", async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signIn(page);

  await page.goto('?revisar=e-uber');
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel('Concepto')).toHaveValue('Uber');
  await expect(page).not.toHaveURL(/revisar=/);
  await context.close();
});

test('desktop: the side panel, where ⌫ discards and ⏎ records', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 1440, height: 900 } });
  const { patches } = await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signInDesktop(page);

  await page.getByRole('button', { name: 'Abrir movimientos por revisar: 2' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Por revisar' });
  // Measured once the entry animation has settled.
  await expect.poll(async () => Math.round((await page.getByTestId('inbox-panel').boundingBox())!.width)).toBe(480);

  // The newest first: Restaurante, complete. ⌫ discards it, after "Solo este movimiento" (DIALOGOS.md 1c).
  await expect(dialog.getByLabel('Concepto')).toHaveValue(/Restaurante/i);
  await expect(dialog.getByRole('button', { name: /^Anotar/ })).toBeFocused();
  await page.keyboard.press('Backspace');
  const ask = page.getByRole('alertdialog', { name: /^¿Descartar Restaurante/i });
  await expect(ask).toContainText('No se tiene en cuenta este movimiento.');
  // Its keys stay in the confirmation: another ⌫ doesn't discard behind it.
  await page.keyboard.press('Backspace');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Solo este movimiento' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Descartado · Restaurante' })).toBeVisible();
  await expect.poll(() => patches).toContainEqual({ id: 'e-cielo', status: 'discarded' });

  // Uber: the amount field takes the focus; type it and ⏎ records.
  await expect(dialog.getByLabel('Monto')).toBeFocused();
  await page.keyboard.type('18000');
  await page.keyboard.press('Enter');
  await expect.poll(() => patches).toContainEqual({ id: 'e-uber', status: 'done' });
  await expect(dialog).toContainText('Todo revisado');
  await expect(dialog).toContainText('1 anotado · 1 descartado');
  await context.close();
});

test('Por revisar: pick a category and record from the list, discard the other, see it under Anotados', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { patches } = await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signIn(page);

  await page.goto('revisar');
  const card = page.getByRole('region', { name: 'Por revisar' });
  const restaurant = card.getByTestId('review-row').filter({ hasText: /Restaurante/i });
  await restaurant.getByRole('button', { name: /▾$/ }).click();
  await restaurant.getByRole('group', { name: 'Categoría' }).getByRole('button', { name: /Alimentación/ }).click();
  await expect(restaurant.getByRole('button', { name: /^Alimentación ▾$/ })).toBeVisible();
  await restaurant.getByRole('button', { name: 'Anotar', exact: true }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-cielo', status: 'done' });

  await card.getByTestId('review-row').filter({ hasText: 'Uber' }).getByRole('button', { name: 'Descartar' }).click();
  // "Descartar siempre" takes a second, red step; Cancelar there discards nothing.
  await page.getByRole('alertdialog', { name: '¿Descartar Uber?' }).getByRole('button', { name: 'Descartar siempre' }).click();
  const always = page.getByRole('alertdialog', { name: '¿Descartar Uber siempre?' });
  await expect(always).toContainText('la app no volverá a preguntar por este comercio');
  await always.getByRole('button', { name: 'Cancelar' }).click();
  await expect(always).toBeHidden();
  expect(patches).not.toContainEqual({ id: 'e-uber', status: 'discarded' });
  await card.getByTestId('review-row').filter({ hasText: 'Uber' }).getByRole('button', { name: 'Descartar' }).click();
  await page.getByRole('alertdialog', { name: '¿Descartar Uber?' }).getByRole('button', { name: 'Descartar siempre' }).click();
  await always.getByRole('button', { name: 'Descartar siempre' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-uber', status: 'discarded' });
  await expect(card).toContainText('Todo al día');
  await expect(page.getByText(/Step up recuerda el comercio/)).toBeVisible();

  await page.getByRole('button', { name: 'Anotados' }).click();
  await expect(page.getByRole('region', { name: 'Anotados' })).toContainText(/Restaurante/i);

  // Back on Inicio the strip is gone.
  await page.getByRole('button', { name: /Inicio/ }).first().click();
  await expect(page.getByTestId('arrived-strip')).toBeHidden();
  await context.close();
});

test('an SMS reviewed days later keeps its own date; a plain "Transferencia" offers no "Descartar siempre" (audit 2026-10-26)', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const arrived = new Date(Date.now() - 3 * 86_400_000);
  const day = `${String(arrived.getDate()).padStart(2, '0')}/${String(arrived.getMonth() + 1).padStart(2, '0')}`;
  const iso = `${arrived.getFullYear()}-${String(arrived.getMonth() + 1).padStart(2, '0')}-${String(arrived.getDate()).padStart(2, '0')}`;
  const { patches } = await fakeBackend(context, [
    { id: 'e-rappi', texto: `Bancolombia: Compraste $44.000,00 en Rappi con tu T.Deb *1111, el ${day}`, origen: 'sms', created_at: arrived.toISOString(), status: 'pending' },
    { id: 'e-transfer', texto: `Bancolombia: Transferiste $10,000 desde tu cuenta *2222 a la cuenta *4444 el ${day}`, origen: 'sms', created_at: arrived.toISOString(), status: 'pending' },
  ]);
  const page = await context.newPage();
  await signIn(page);

  await page.goto('revisar');
  const card = page.getByRole('region', { name: 'Por revisar' });
  await card.getByTestId('review-row').filter({ hasText: 'Rappi' }).getByRole('button', { name: 'Anotar', exact: true }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-rappi', status: 'done' });
  await expect.poll(async () => (await saved(page) as Array<{ concept: string; date?: string; status?: string }>).find((t) => t.concept === 'Rappi'))
    .toMatchObject({ date: iso, status: 'paid' });

  await card.getByTestId('review-row').filter({ hasText: 'Transferencia' }).getByRole('button', { name: 'Descartar' }).click();
  const ask = page.getByRole('alertdialog', { name: '¿Descartar Transferencia?' });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole('button', { name: 'Descartar siempre' })).toHaveCount(0);
  await context.close();
});

/**
 * The Buzón list of 1.2.1 (InboxList, audit 1.3.0 Q-5): a row swiped right
 * records it alone (with Deshacer); swiped left it shows Editar and
 * Descartar; "Anotar los N que están completos" leaves the incomplete one.
 */

/** A horizontal mouse drag across a row of the Buzón list. */
async function swipeRow(page: Page, concept: RegExp, dx: number) {
  const box = (await page.getByTestId('inbox-row').filter({ hasText: concept }).boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(x + (dx * i) / 6, y);
  await page.mouse.up();
}

/** The Editar and Descartar behind one row. */
function rowAction(page: Page, concept: RegExp, name: 'Editar' | 'Descartar') {
  // Each action names its movement ("Editar Uber", F-4), and it's in the tree only once swiped.
  return page.getByTestId('inbox-row').filter({ hasText: concept }).locator('../..').getByRole('button', { name: new RegExp(`^${name} `) });
}

async function openMailbox(page: Page, n: number) {
  await page.getByRole('button', { name: `Abrir movimientos por revisar: ${n}` }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Por revisar' });
  await expect(sheet.getByTestId('inbox-list')).toBeVisible();
  return sheet;
}

test('Buzón list: swipe a row right records it alone, with Deshacer; one without amount does not', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { patches } = await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signIn(page);
  const sheet = await openMailbox(page, 2);
  const rows = sheet.getByTestId('inbox-row');
  await expect(rows).toHaveCount(2);

  // Uber has no amount: swiping right can't record it.
  await swipeRow(page, /Uber/, 140);
  await expect(rows).toHaveCount(2);
  expect(patches).toEqual([]);

  await swipeRow(page, /Restaurante/i, 140);
  await expect.poll(() => patches).toContainEqual({ id: 'e-cielo', status: 'done' });
  await expect(rows).toHaveCount(1);
  await expect.poll(async () => (await saved(page)).some((t) => /Restaurante/i.test(t.concept))).toBe(true);
  const toast = page.getByRole('status').filter({ hasText: /Anotado · /i });
  await toast.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-cielo', status: 'pending' });
  await expect(rows).toHaveCount(2);
  await expect.poll(async () => (await saved(page)).some((t) => /Restaurante/i.test(t.concept))).toBe(false);
  await context.close();
});

test('Buzón list: swipe a row left shows Editar (opens it) and Descartar (asks first)', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { patches } = await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signIn(page);
  const sheet = await openMailbox(page, 2);

  await swipeRow(page, /Uber/, -160);
  await rowAction(page, /Uber/, 'Editar').click();
  await expect(sheet.getByLabel('Concepto')).toHaveValue('Uber');
  await sheet.getByRole('button', { name: /Buzón/ }).click();
  await expect(sheet.getByTestId('inbox-list')).toBeVisible();

  await swipeRow(page, /Restaurante/i, -160);
  await rowAction(page, /Restaurante/i, 'Descartar').click();
  const ask = page.getByRole('alertdialog', { name: /¿Descartar .*\?/i });
  await expect(ask).toBeVisible();
  expect(patches).toEqual([]);
  await ask.getByRole('button', { name: 'Solo este movimiento' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-cielo', status: 'discarded' });
  await expect(sheet.getByTestId('inbox-row')).toHaveCount(1);
  await expect(sheet.getByTestId('inbox-row')).toContainText('Uber');
  await context.close();
});

test('Buzón list: "Anotar los 2 que están completos" leaves the one without amount', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { patches } = await fakeBackend(context, [
    ...inbox(),
    { id: 'e-juan', texto: 'Nequi: Recibiste $120.000 de JUAN PEREZ.', origen: 'atajo', created_at: new Date(Date.now() - 6 * 60_000).toISOString(), status: 'pending' },
  ]);
  const page = await context.newPage();
  await signIn(page);
  const sheet = await openMailbox(page, 3);

  await sheet.getByRole('button', { name: 'Anotar los 2 que están completos' }).click();
  await expect.poll(() => patches).toContainEqual({ id: 'e-cielo', status: 'done' });
  await expect.poll(() => patches).toContainEqual({ id: 'e-juan', status: 'done' });
  expect(patches.some((p) => p.id === 'e-uber')).toBe(false);
  await expect(sheet.getByTestId('inbox-row')).toHaveCount(1);
  await expect(sheet.getByTestId('inbox-row')).toContainText('Uber');
  await expect(page.getByRole('status').filter({ hasText: '2 anotados' })).toBeVisible();
  await context.close();
});

test('Buzón list: the ✓ on a complete row records it in one tap, no swipe (F-4)', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { patches } = await fakeBackend(context, inbox());
  const page = await context.newPage();
  await signIn(page);
  const sheet = await openMailbox(page, 2);

  // Uber has no amount: no ✓ for it. Restaurante is complete.
  await expect(sheet.getByRole('button', { name: /^Anotar Uber/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: /^Anotar Restaurante/i }).click();
  await expect.poll(() => patches.some((p) => (p as { id?: string }).id === 'e-cielo')).toBe(true);
  await expect(sheet.getByTestId('inbox-row')).toHaveCount(1);
  await expect(sheet.getByTestId('inbox-row')).toContainText('Uber');
  await context.close();
});

