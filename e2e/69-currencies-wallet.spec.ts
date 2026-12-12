import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Phone layout, like the other Ajustes specs (MONEDAS-Y-METODOS.md, prototype 1a).
test.use({
  viewport: { width: 390, height: 844 },
  // WebKit: once the service worker controls the page, its fetches skip
  // page.route() and the real rates API answered (Phone run 2026-12-10).
  serviceWorkers: 'block',
});

/** The rates API, answered here: 1 USD = 4.000 COP, 1 BRL = 800, 1 JPY = 27. */
async function rates(page: Page) {
  await page.route('https://open.er-api.com/**', (route) => {
    const usdBase = { USD: 1, COP: 4000, EUR: 0.9, MXN: 18, ARS: 1000, CLP: 950, PEN: 3.7, BRL: 5, JPY: 148 };
    const base = route.request().url().split('/').pop()!;
    const per = usdBase[base as keyof typeof usdBase] ?? 1;
    const out = Object.fromEntries(Object.entries(usdBase).map(([k, v]) => [k, v / per]));
    return route.fulfill({ json: { result: 'success', base_code: base, rates: out } });
  });
}

const main = (page: Page) => page.locator('.currency-main');

test('currency search: "brazil" and "brasil" find BRL, "yen" finds Japan', async ({ page }) => {
  await rates(page);
  await page.goto('ajustes/moneda');
  // BRL is in the base list now.
  await expect(main(page).getByRole('button', { name: /Real brasileño/ })).toContainText('1 BRL = $ 800');
  await page.getByRole('button', { name: '+ Agregar moneda' }).click();
  const search = page.getByRole('searchbox', { name: /Busca un país/ });
  for (const q of ['brazil', 'BRASIL']) {
    await search.fill(q);
    const hit = page.getByRole('button', { name: /Brasil · Brazil/ });
    await expect(hit).toContainText('BRL');
    await expect(hit).toContainText('R$');
    await expect(hit).toContainText('Agregada');
  }
  await search.fill('yen');
  await expect(page.getByRole('button', { name: /Japón · Japan/ })).toContainText('1 JPY = $ 27,03');
  await search.fill('xq');
  await expect(page.getByText('No encontramos ese país. Prueba con otro nombre.')).toBeVisible();
});

test('adding JPY: in Principal and Monedas rápidas, once, and usable in a new expense', async ({ page }) => {
  await rates(page);
  await page.goto('ajustes/moneda');
  await page.getByRole('button', { name: '+ Agregar moneda' }).click();
  await page.getByRole('searchbox', { name: /Busca un país/ }).fill('japon');
  await page.getByRole('button', { name: /Japón/ }).click();
  await expect(page.getByText('Yen japonés agregado')).toBeVisible();
  await expect(main(page).getByRole('button', { name: /Yen japonés/ })).toHaveCount(1);
  const quick = page.getByRole('group', { name: 'Monedas rápidas' });
  await expect(quick.getByRole('button', { name: /JPY/ })).toBeVisible();

  // Again: it says "Agregada" and nothing is duplicated.
  await page.getByRole('button', { name: '+ Agregar moneda' }).click();
  await page.getByRole('searchbox', { name: /Busca un país/ }).fill('japan');
  await expect(page.getByRole('button', { name: /Japón/ })).toContainText('Agregada');
  await page.getByRole('button', { name: /Japón/ }).click();
  await expect(main(page).getByRole('button', { name: /Yen japonés/ })).toHaveCount(1);
  await expect(quick.getByRole('button', { name: /JPY/ })).toHaveCount(1);

  // Make it a quick one and it shows in the new-movement sheet.
  // Each toggle saves before the next: a second click on a still-full list is ignored (flaked on main).
  await quick.getByRole('button', { name: /EUR/ }).click();
  await expect(quick.getByRole('button', { name: /EUR/ })).toHaveAttribute('aria-pressed', 'false');
  await quick.getByRole('button', { name: /JPY/ }).click();
  await expect(quick.getByRole('button', { name: /JPY/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('movimientos?nuevo=1');
  const chips = page.getByRole('dialog', { name: 'Agregar movimiento' }).getByRole('group', { name: 'Moneda' });
  await expect(chips.getByRole('button', { name: /JPY/ })).toBeVisible();
});

test('changing the main currency recalculates every row', async ({ page }) => {
  await rates(page);
  await page.goto('ajustes/moneda');
  const brl = main(page).getByRole('button', { name: /Real brasileño/ });
  await expect(brl).toContainText('1 BRL = $ 800');
  await main(page).getByRole('button', { name: /Dólar estadounidense/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /USD/ }).click();
  await expect(brl).toContainText('1 BRL = $ 0,2');
  await expect(main(page).getByRole('button', { name: /Peso colombiano/ })).toContainText(/1 COP = \$\s0,000/);
});

test('wallet: starts with every card closed; each card opens, one at a time', async ({ page }) => {
  await page.goto('ajustes/metodos');
  const card = (name: string) => page.getByRole('group', { name, exact: true });
  await expect(card('Débito')).toBeVisible();
  await expect(page.locator('[data-open="true"]')).toHaveCount(0);
  for (const name of ['Tarjeta de crédito', 'Efectivo', 'Débito']) {
    await card(name).getByRole('button', { name: new RegExp(name) }).first().click();
    await expect(card(name)).toHaveAttribute('data-open', 'true');
    await expect(page.locator('[data-open="true"]')).toHaveCount(1);
  }
  // The stack keeps its order.
  const names = await page.locator('.wallet-stack > [role="group"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(names).toEqual(['Débito', 'Tarjeta de crédito', 'Efectivo']);
  // Cash never offers a network; no card number, expiry or CVV anywhere.
  await card('Efectivo').getByRole('button', { name: /Efectivo/ }).first().click();
  await expect(card('Efectivo').getByText('+ Red')).toHaveCount(0);
  await expect(page.getByText(/CVV|vencimiento|número de tarjeta/i)).toHaveCount(0);
});

test('"Usar por defecto" moves the tag and leaves only one default', async ({ page }) => {
  await page.goto('ajustes/metodos');
  const credit = page.getByRole('group', { name: 'Tarjeta de crédito' });
  await credit.getByRole('button', { name: /Tarjeta de crédito/ }).first().click();
  await credit.getByRole('button', { name: 'Usar por defecto' }).click();
  await expect(credit.getByText('Por defecto', { exact: true })).toBeVisible();
  await expect(page.getByText('Por defecto', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Usar por defecto' })).toHaveCount(0);
});

test('a new method with Visa shows the logo and opens; network and color change only when editing; cash has no network', async ({ page }) => {
  await page.goto('ajustes/metodos');
  await page.getByRole('button', { name: '+ Nuevo método de pago' }).click();
  let sheet = page.getByRole('dialog', { name: 'Nuevo método' });
  await sheet.getByRole('button', { name: 'Débito', exact: true }).click();
  await sheet.getByRole('button', { name: 'Visa', exact: true }).click();
  await sheet.getByRole('radio', { name: 'Dorado' }).click();
  await sheet.getByLabel('Nombre').fill('Cuenta Visa');
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(sheet).toBeHidden();
  const card = page.getByRole('group', { name: 'Cuenta Visa' });
  await expect(card).toHaveAttribute('data-open', 'true');
  await expect(card).toHaveCSS('background-image', /rgb\(74, 52, 8\)/);
  // Tapping the logo opens the editor like the rest of the open card; it never cycles the network.
  await card.getByRole('img', { name: 'Visa' }).click();
  sheet = page.getByRole('dialog', { name: 'Editar método de pago' });
  await expect(sheet.getByRole('radio', { name: 'Dorado' })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Mastercard', exact: true }).click();
  await sheet.getByRole('radio', { name: 'Vino' }).click();
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(sheet).toBeHidden();
  await expect(card.getByRole('img', { name: 'Mastercard' })).toBeVisible();
  await expect(card).toHaveCSS('background-image', /rgb\(140, 47, 82\)/);
  await expect(card.getByText('+ Red')).toHaveCount(0);

  await page.getByRole('button', { name: '+ Nuevo método de pago' }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo método' });
  await sheet.getByRole('button', { name: 'Efectivo', exact: true }).click();
  await expect(sheet.getByText('Red de la tarjeta · opcional')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Visa', exact: true })).toHaveCount(0);
  // Cash is always the bill: no color picker in its editor.
  await expect(sheet.getByRole('radiogroup', { name: 'Color de la tarjeta' })).toHaveCount(0);
  await expect(sheet.getByText('El efectivo siempre se ve como billete, por eso no tiene color.')).toBeVisible();
});

test('the cash card is a green bill without a sub-line', async ({ page }) => {
  await page.goto('ajustes/metodos');
  const cash = page.getByRole('group', { name: 'Efectivo', exact: true });
  await cash.getByRole('button', { name: /Efectivo/ }).first().click();
  await expect(cash).toHaveCSS('background-image', /rgb\(11, 61, 38\)/);
  await expect(cash.getByText(/sin fechas/i)).toHaveCount(0);
  await expect(cash.locator('pattern')).toHaveCount(1);
});

test('the profile name is on every card, in capitals', async ({ page }) => {
  await page.goto('ajustes/metodos');
  await expect(page.getByText('TESTER', { exact: true })).toHaveCount(3);
  await page.goto('ajustes/cuenta');
  const name = page.locator('#perfil-nombre');
  await name.fill('Ana Gómez');
  await name.blur();
  await page.goto('ajustes/metodos');
  await expect(page.getByText('ANA GÓMEZ', { exact: true })).toHaveCount(3);
  await page.goto('ajustes');
  await expect(page.getByRole('link', { name: 'Métodos de pago 3' })).toBeVisible();
});

test('the credit card shows what has been used of it, with or without a limit', async ({ page }) => {
  await page.goto('movimientos?nuevo=1');
  const nuevo = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await nuevo.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Compra con tarjeta');
  await nuevo.getByLabel('Valor', { exact: true }).fill('90000');
  await nuevo.getByRole('button', { name: 'Crédito', exact: true }).click();
  await nuevo.getByRole('button', { name: 'Guardar' }).click();
  await expect(nuevo).toBeHidden();

  await page.goto('ajustes/metodos');
  const credit = page.getByRole('group', { name: 'Tarjeta de crédito' });
  await credit.getByRole('button', { name: /Tarjeta de crédito/ }).first().click();
  await expect(credit.getByText('Usado $ 90.000')).toBeVisible();
  await expect(credit.getByText('Sin cupo')).toBeVisible();

  await credit.getByRole('button', { name: /Tarjeta de crédito/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Editar método de pago' });
  await sheet.locator('#pm-cupo').fill('1000000');
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(sheet).toBeHidden();
  await expect(credit.getByText('Usado $ 90.000')).toBeVisible();
  await expect(credit.getByText('Cupo $ 1.000.000')).toBeVisible();
});
