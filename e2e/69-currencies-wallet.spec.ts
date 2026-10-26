import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Phone layout, like the other Ajustes specs (MONEDAS-Y-METODOS.md, prototype 1a).
test.use({ viewport: { width: 390, height: 844 } });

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
  await quick.getByRole('button', { name: /EUR/ }).click();
  await quick.getByRole('button', { name: /JPY/ }).click();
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
  await expect(main(page).getByRole('button', { name: /Peso colombiano/ })).toContainText(/1 COP = \$ 0,000/);
});

test('wallet: each card opens, one at a time, starting on the default', async ({ page }) => {
  await page.goto('ajustes/metodos');
  const card = (name: string) => page.getByRole('group', { name, exact: true });
  await expect(card('Débito')).toHaveAttribute('data-open', 'true');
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
  await expect(card('Efectivo').getByRole('button', { name: /Cambiar la red/ })).toHaveCount(0);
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

test('a new method with Visa shows the logo and opens; the logo cycles; cash has no network', async ({ page }) => {
  await page.goto('ajustes/metodos');
  await page.getByRole('button', { name: '+ Nuevo método de pago' }).click();
  let sheet = page.getByRole('dialog', { name: 'Nuevo método' });
  await sheet.getByRole('button', { name: 'Débito', exact: true }).click();
  await sheet.getByRole('button', { name: 'Visa', exact: true }).click();
  await sheet.getByLabel('Nombre').fill('Cuenta Visa');
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(sheet).toBeHidden();
  const card = page.getByRole('group', { name: 'Cuenta Visa' });
  await expect(card).toHaveAttribute('data-open', 'true');
  await expect(card.getByRole('img', { name: 'Visa' })).toBeVisible();
  const net = card.getByRole('button', { name: 'Cambiar la red de Cuenta Visa' });
  await net.click();
  await expect(card.getByRole('img', { name: 'Mastercard' })).toBeVisible();
  await net.click();
  await expect(card.getByRole('img', { name: 'American Express' })).toBeVisible();
  await net.click();
  await expect(card.getByText('+ Red')).toBeVisible();

  await page.getByRole('button', { name: '+ Nuevo método de pago' }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo método' });
  await sheet.getByRole('button', { name: 'Efectivo', exact: true }).click();
  await expect(sheet.getByText('Red de la tarjeta · opcional')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Visa', exact: true })).toHaveCount(0);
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
