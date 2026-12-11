import { test, expect, movementsMenu, verTodos } from './fixtures';

// Written against the phone layout (the + and its sheets, the Movimientos
// screen, the grouped Ajustes list). The default project is Desktop Chrome,
// which since phase 9 gets the desktop layout (§9g) — covered by
// 46-desktop-layout; this spec keeps checking the phone.
test.use({ viewport: { width: 390, height: 844 } });

// The sample data is relative to today, and which pay period is "Ahora" (and
// where Mercado or Cine land) depends on the day: from the 25th to the 9th
// these tests failed. A fixed mid-month day keeps the whole file stable.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00'));
});

/** Seeds the sample data FROM Transactions and waits for it to show. */
async function conDatos(page: import('@playwright/test').Page) {
  await page.goto('movimientos');
  // waitFor, not isVisible(): isVisible() asks at that instant, and the app
  // is still mounting right after the initial setup.
  const demo = page.getByRole('button', { name: 'Cargar datos de ejemplo' });
  await demo.waitFor({ state: 'visible', timeout: 15_000 });
  await demo.click();
  await verTodos(page);
  // Seeding is async: wait for the list to actually exist.
  await page.getByText('Mercado').first().waitFor({ state: 'visible', timeout: 15_000 });
}

/** Leaves the list populated and enters selection mode. */
async function enterSelectionMode(page: import('@playwright/test').Page) {
  await conDatos(page);
  await movementsMenu(page, 'Seleccionar');
}

test('marks several as paid at once', async ({ page }) => {
  await enterSelectionMode(page);

  await page.getByRole('button', { name: /^Seleccionar Mercado$/ }).click();
  // One picked speaks in singular (Root, 2026-12-11).
  await expect(page.getByRole('button', { name: 'Marcar pagado', exact: true })).toHaveText('Pagado');
  await page.getByRole('button', { name: /^Seleccionar Cine$/ }).click();
  await expect(page.getByRole('button', { name: 'Marcar pagados', exact: true })).toHaveText('Pagados');
  await expect(page.getByRole('heading', { name: '2 seleccionados' })).toBeVisible();

  await page.getByRole('button', { name: 'Marcar pagados', exact: true }).click();
  // Esencial: "¿Seguro?" with each one and the total before marking.
  const sure = page.getByRole('alertdialog', { name: '¿Seguro?' });
  await expect(sure).toContainText('Mercado');
  await expect(sure).toContainText('Total');
  await sure.getByRole('button', { name: 'Marcar 2 pagados' }).click();

  // It leaves selection mode and both end up paid.
  await expect(page.getByRole('heading', { name: 'Movimientos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marcar Mercado como pendiente' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marcar Cine como pendiente' })).toBeVisible();
});

test('deleting several asks for confirmation and says how much money they add up to', async ({ page }) => {
  await enterSelectionMode(page);

  await page.getByRole('button', { name: /^Seleccionar Mercado$/ }).click();
  await page.getByRole('button', { name: 'Eliminar' }).click();

  const dialogo = page.getByRole('alertdialog', { name: '¿Eliminar este movimiento?' });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByText(/No se puede deshacer/)).toBeVisible();
  // It says which ones go, not just how many, and what that does to the balance.
  await expect(dialogo).toContainText('Mercado');
  await expect(dialogo).toContainText('Gastos (1)');
  await expect(dialogo).toContainText('Efecto en tu saldo disponible');

  await dialogo.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByText('Mercado')).toBeHidden();
});

test('can be cancelled without touching anything', async ({ page }) => {
  await enterSelectionMode(page);
  await page.getByRole('button', { name: /^Seleccionar Mercado$/ }).click();

  await page.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('Mercado')).toBeVisible();

  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('heading', { name: 'Movimientos' })).toBeVisible();
  // And the circle goes back to marking paid, not selecting.
  await expect(page.getByRole('button', { name: 'Marcar Mercado como pagado' })).toBeVisible();
});

test('with nothing selected, the actions are disabled', async ({ page }) => {
  await enterSelectionMode(page);
  await expect(page.getByRole('button', { name: 'Marcar pagados', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Eliminar' })).toBeDisabled();
});

test('the 10th pay period reads before the 25th', async ({ page }) => {
  // In the period of the 10th: from the 25th to the 9th the running period
  // of the 25th is listed first ("Ahora"), so the order depended on the day
  // the suite ran. The clock is fixed for the whole file (beforeEach).
  await conDatos(page);
  const titles = await page.getByText(/^Quincena del \d+$/).allInnerTexts();
  expect(titles.length).toBeGreaterThan(0);
  if (titles.length > 1) {
    const payDays = titles.map((t) => Number(t.replace(/\D/g, '')));
    expect(payDays).toEqual([...payDays].sort((a, b) => a - b));
  }
});

test('"Todos" selects every visible transaction', async ({ page }) => {
  await enterSelectionMode(page);
  // The first "Todos" is the header's (as in Fotos); the filter chips have one too.
  await page.getByRole('button', { name: 'Todos', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /^0 seleccionados/ })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Marcar pagados', exact: true })).toBeEnabled();
});

test('a period group folds, shows its summary, and stays folded after a reload', async ({ page }) => {
  await conDatos(page);
  const header = page.getByRole('button', { name: /^Plegar o desplegar Quincena del/ }).first();
  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  // Folded, the header keeps what came in and went out; the days go.
  await expect(header).toContainText('+$');

  await page.reload();
  await expect(page.getByRole('button', { name: /^Plegar o desplegar Quincena del/ }).first())
    .toHaveAttribute('aria-expanded', 'false');
});

/** Copies Mercado as a shared-account row, straight into IndexedDB. */
async function addSharedRow(page: import('@playwright/test').Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const store = open.result.transaction('transactions', 'readwrite').objectStore('transactions');
      const all = store.getAll();
      all.onsuccess = () => {
        const base = (all.result as Array<Record<string, unknown>>).find((r) => r.concept === 'Mercado')!;
        store.put({ ...base, id: 'shared-test-row', concept: 'Cena compartida', sharedKind: 'share', sharedGroupId: 'g-test' });
        store.transaction.oncomplete = () => resolve();
      };
    };
  }));
  await page.reload();
  await page.getByText('Cena compartida').first().waitFor({ state: 'visible', timeout: 15_000 });
}

test('a shared account row is not promised away: the dialog says where it is deleted', async ({ page }) => {
  await conDatos(page);
  await addSharedRow(page);
  await movementsMenu(page, 'Seleccionar');

  // Only the shared row: nothing to delete here, and no "Sí, eliminar".
  await page.getByRole('button', { name: /^Seleccionar Cena compartida$/ }).click();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  // Nothing is asked: a notice says where it is deleted.
  await expect(page.getByRole('status').filter({ hasText: 'se eliminan desde su cuenta compartida' })).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // With a normal one too: that one goes, the shared one stays, and it says so.
  await page.getByRole('button', { name: /^Seleccionar Mercado$/ }).click();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  const dialogo = page.getByRole('alertdialog', { name: '¿Eliminar este movimiento?' });
  await expect(dialogo).toContainText('Mercado');
  await expect(dialogo).toContainText('1 movimiento viene de una cuenta compartida');
  await dialogo.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByText('Mercado')).toBeHidden();
  await expect(page.getByText('Cena compartida').first()).toBeVisible();
});

test('a shared row of an account the user left can be deleted here', async ({ page }) => {
  await conDatos(page);
  await addSharedRow(page);
  // The last snapshot no longer has "g-test": the user left that account.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('myfinance_v1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('shared', 'readwrite');
      tx.objectStore('shared').put({
        id: 'snapshot', data: { groups: [], invites: [] }, available: true, fetchedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
    };
  }));
  await page.reload();
  await page.getByText('Cena compartida').first().waitFor({ state: 'visible', timeout: 15_000 });

  await movementsMenu(page, 'Seleccionar');
  await page.getByRole('button', { name: /^Seleccionar Cena compartida$/ }).click();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  const dialogo = page.getByRole('alertdialog', { name: '¿Eliminar este movimiento?' });
  await expect(dialogo).not.toContainText('cuenta compartida');
  await dialogo.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByText('Cena compartida')).toBeHidden();
});
