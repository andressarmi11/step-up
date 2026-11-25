import { test as base, expect, type Page } from '@playwright/test';

// The welcome tour over the phone's Inicio (docs/TUTORIAL.md). Raw test,
// not the fixture: the fixture skips the tour, which is what's under test.
base.use({ viewport: { width: 390, height: 844 } });

async function setUp(page: Page, monthly = false) {
  await page.goto('');
  await page.getByLabel('Tu nombre').fill('Andrés');
  await page.getByRole('button', { name: 'Siguiente' }).click(); // currency
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how often
  if (monthly) await page.getByRole('button', { name: /Una vez al mes/ }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how much (skipped)
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how Inicio looks (Resumen)
  await page.getByRole('button', { name: 'Empezar' }).click();
}

const tour = (page: Page) => page.getByRole('dialog', { name: 'Recorrido de bienvenida' });

base('complete: every step points at its element, then "Registrar mi primer movimiento" opens the + sheet', async ({ page }) => {
  await setUp(page);
  const t = tour(page);
  // An empty Inicio, signed out of the cloud: no "Puedes gastar hoy" and no
  // Compartidas, so six steps.
  await expect(t.getByText('1 de 6')).toBeVisible();
  await expect(t.getByRole('heading', { name: 'Tu saldo disponible' })).toBeVisible();
  await expect(t.getByText(/la quincena activa va del \d+ al \d+\./)).toBeVisible();
  // Inicio is empty after the setup: the balance it points at is an example.
  await expect(page.getByText('Ejemplo', { exact: true }).first()).toBeVisible();

  // The highlight stays inside the screen.
  const box = (await page.getByTestId('tour-highlight').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);

  // The highlight sits on the element the step talks about.
  const lit = async (target: string) => {
    await page.waitForTimeout(450);
    const h = (await page.getByTestId('tour-highlight').boundingBox())!;
    const el = (await page.locator(`[data-tour="${target}"]`).first().boundingBox())!;
    expect(Math.abs(h.x + h.width / 2 - (el.x + el.width / 2))).toBeLessThan(4);
    expect(Math.abs(h.y + h.height / 2 - (el.y + el.height / 2))).toBeLessThan(4);
  };

  await t.getByRole('button', { name: 'Siguiente' }).click();
  await expect(t.getByRole('heading', { name: 'Anota un movimiento' })).toBeVisible();
  // The + stays visible under the tour (it hides behind other dialogs).
  await expect(page.locator('[data-tour="nuevo"]')).toBeVisible();
  await lit('nuevo');
  await t.getByRole('button', { name: 'Siguiente' }).click();
  // Signed out of the cloud there's no buzón button: it lights the example row.
  await expect(t.getByRole('heading', { name: 'Tu buzón' })).toBeVisible();
  await expect(t.getByText(/deslízalo a la derecha para anotarlo/)).toBeVisible();
  await expect(page.getByTestId('arrived-strip')).toContainText('Ejemplo');
  await t.getByRole('button', { name: 'Siguiente' }).click();
  await expect(t.getByRole('heading', { name: 'Todos tus movimientos' })).toBeVisible();
  await lit('movimientos');
  await t.getByRole('button', { name: 'Siguiente' }).click();
  await expect(t.getByRole('heading', { name: 'Análisis y Step up AI' })).toBeVisible();
  await expect(t.getByText('5 de 6')).toBeVisible();
  // The Análisis tab, not the whole bar.
  await lit('tab-analisis');
  await t.getByRole('button', { name: 'Siguiente' }).click();
  await expect(t.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
  await lit('tab-ajustes');
  // "Omitir" on every step.
  await expect(t.getByRole('button', { name: 'Omitir' })).toBeVisible();
  await t.getByRole('button', { name: 'Siguiente' }).click();

  await expect(t.getByRole('heading', { name: 'Todo listo' })).toBeVisible();
  await t.getByRole('button', { name: 'Registrar mi primer movimiento' }).click();
  await expect(page.getByRole('dialog', { name: 'Nuevo gasto' })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  // The examples go away with it.
  await expect(page.getByText('Ejemplo', { exact: true })).toHaveCount(0);

  // Once only.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hola, Andrés' })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
});

base('skip: "Omitir" closes it for good', async ({ page }) => {
  await setUp(page);
  await tour(page).getByRole('button', { name: 'Omitir' }).click();
  await expect(tour(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hola, Andrés' })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
});

base('replay from Ajustes, with the monthly wording', async ({ page }) => {
  await setUp(page, true);
  await expect(tour(page).getByText(/el mes activo va del .+ al .+\./)).toBeVisible();
  await tour(page).getByRole('button', { name: 'Omitir' }).click();

  await page.goto('ajustes');
  await page.getByRole('button', { name: 'Ver el recorrido otra vez' }).click();
  await expect(tour(page).getByText(/^1 de \d$/)).toBeVisible();
  await tour(page).getByRole('button', { name: 'Siguiente' }).click();
  await expect(tour(page).getByText(/^2 de \d$/)).toBeVisible();
});
