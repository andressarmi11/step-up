import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Savings pockets (docs/BOLSILLOS.md): the "Mis ahorros" sheet from Inicio and the row in the +.
test.use({ viewport: { width: 390, height: 844 } });

async function newSaving(page: Page) {
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  await page.getByRole('dialog', { name: 'Nuevo gasto' }).getByRole('group', { name: 'Tipo de movimiento' }).getByRole('button', { name: 'Ahorro', exact: true }).click();
  return page.getByRole('dialog', { name: 'Nuevo ahorro' });
}

/** 900.000 "ya tenía ahorrado" + 100.000 saved: 1.000.000, all in Sin asignar (from before pockets). */
async function startWithSavings(page: Page) {
  await page.goto('');
  let sheet = await newSaving(page);
  await sheet.getByTestId('savings-welcome').getByRole('button', { name: 'Ya tenía ahorrado' }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('900000');
  await sheet.getByRole('button', { name: 'Guardar lo que ya tenías' }).click();
  await expect(sheet).toBeHidden();
  sheet = await newSaving(page);
  await sheet.getByLabel('Valor', { exact: true }).fill('100000');
  await sheet.getByRole('button', { name: 'Ahorrar $ 100.000' }).click();
  await expect(sheet).toBeHidden();
}

async function openPockets(page: Page) {
  await page.getByTestId('home-savings').click();
  const sheet = page.getByRole('dialog', { name: 'Mis ahorros' });
  await expect(sheet).toBeVisible();
  return sheet;
}

async function createPocket(page: Page, name: string, goal?: string) {
  const sheet = page.getByRole('dialog', { name: 'Mis ahorros' });
  await sheet.getByRole('button', { name: '+ Nuevo bolsillo' }).click();
  await sheet.getByLabel('Nombre').fill(name);
  if (goal) {
    const field = sheet.getByLabel('Meta (opcional)');
    await field.fill(goal);
    await expect(field).toHaveValue('3.000.000');
  }
  await sheet.getByRole('button', { name: 'Crear bolsillo' }).click();
  await expect(page.getByText('Bolsillo creado')).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole('dialog', { name: 'Mis ahorros' }).getByTestId('pocket-row').filter({ hasText: name });

test('create, put in, move, take out and delete a pocket without leaving the sheet', async ({ page }) => {
  await startWithSavings(page);
  const sheet = await openPockets(page);
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.000.000');
  await expect(row(page, 'Sin asignar')).toContainText('$ 1.000.000');

  // Crear
  await createPocket(page, 'Viaje', '3000000');
  await expect(row(page, 'Viaje')).toContainText('Meta $ 3.000.000 · llevas 0 %');
  // 1.42.0: Inicio's Mis ahorros row counts the pockets.
  await expect(page.getByTestId('home-savings')).toContainText('1 bolsillo');

  // Ingresar: grouped as typed, no suggested amounts.
  await sheet.getByRole('button', { name: 'Ingresar', exact: true }).click();
  const amount = sheet.getByLabel('Valor', { exact: true });
  await amount.fill('200000');
  await expect(amount).toHaveValue('200.000');
  await expect(sheet.getByRole('button', { name: /mil$/ })).toHaveCount(0);
  await sheet.getByRole('radiogroup', { name: 'Bolsillo' }).getByRole('radio', { name: 'Viaje' }).click();
  await expect(sheet.getByTestId('pocket-preview')).toContainText('$ 0→$ 200.000');
  await sheet.getByRole('button', { name: 'Ingresar $ 200.000' }).click();
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.200.000');
  await expect(row(page, 'Viaje')).toContainText('$ 200.000');
  await expect(row(page, 'Viaje')).toContainText('llevas 7 %');

  // Mover: never more than the source has; the total stays.
  await sheet.getByRole('button', { name: 'Mover', exact: true }).click();
  await sheet.getByRole('radiogroup', { name: 'De' }).getByRole('radio', { name: 'Sin asignar' }).click();
  await sheet.getByRole('radiogroup', { name: 'A' }).getByRole('radio', { name: 'Viaje' }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('1500000');
  await expect(sheet.getByRole('button', { name: 'Mover $ 1.500.000' })).toBeDisabled();
  await sheet.getByLabel('Valor', { exact: true }).fill('300000');
  await expect(sheet.getByText('No cambia el total de tus ahorros ni tu saldo disponible.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Mover $ 300.000' }).click();
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.200.000');
  await expect(row(page, 'Viaje')).toContainText('$ 500.000');
  await expect(row(page, 'Sin asignar')).toContainText('$ 700.000');

  // Sacar: never more than the pocket has, and asked first. "Solo de mis ahorros" is the old Sacar (1.54.0).
  await sheet.getByRole('button', { name: 'Sacar', exact: true }).click();
  await sheet.getByRole('radio', { name: /^Solo de mis ahorros/ }).click();
  await sheet.getByRole('radiogroup', { name: 'Bolsillo' }).getByRole('radio', { name: 'Viaje' }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('600000');
  await expect(sheet.getByText('No puedes sacar más de lo que hay en Viaje ($ 500.000).')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Sacar $ 600.000' })).toBeDisabled();
  await sheet.getByLabel('Valor', { exact: true }).fill('100000');
  await sheet.getByRole('button', { name: 'Sacar $ 100.000' }).click();
  const confirm = page.getByRole('alertdialog', { name: '¿Sacar $ 100.000 de tus ahorros?' });
  await expect(confirm).toContainText('$ 500.000 → $ 400.000');
  await confirm.getByRole('button', { name: 'Sacar $ 100.000' }).click();
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.100.000');
  await expect(row(page, 'Viaje')).toContainText('$ 400.000');

  // Movimientos (1.11.0): every movement of Mis ahorros, with a filter by kind.
  const history = sheet.getByTestId('savings-history');
  await expect(history.getByTestId('history-row').first()).toContainText('Saqué de Viaje');
  await expect(history).toContainText('Moví de Sin asignar a Viaje');
  await expect(history).toContainText('Ingresé a Viaje');
  await history.getByRole('radio', { name: 'Moví' }).click();
  await expect(history.getByTestId('history-row')).toHaveCount(1);

  // Tapping a pocket shows its own movements, adding up to its balance.
  await row(page, 'Viaje').click();
  const one = sheet.getByTestId('pocket-view');
  await expect(one.getByTestId('pocket-balance')).toHaveText('$ 400.000');
  await expect(one.getByTestId('history-row')).toHaveCount(3);
  await expect(one).toContainText('Llegó de Sin asignar');
  await expect(one).toContainText('$ 500.000Ingresado');
  await expect(one).toContainText('$ 100.000Sacado, movido o pagado');

  // Eliminar, from Editar: after confirming, its balance goes to Sin asignar and the total stays.
  await one.getByRole('button', { name: 'Editar', exact: true }).click();
  await sheet.getByRole('button', { name: 'Eliminar bolsillo' }).click();
  const del = page.getByRole('alertdialog', { name: '¿Eliminar Viaje?' });
  await expect(del).toContainText('$ 400.000');
  await del.getByRole('button', { name: 'Eliminar bolsillo' }).click();
  await expect(row(page, 'Viaje')).toHaveCount(0);
  await expect(row(page, 'Sin asignar')).toContainText('$ 1.100.000');
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.100.000');
});

test('the + Ahorro picks the pocket and "Tu ahorro" follows it', async ({ page }) => {
  await startWithSavings(page);
  await openPockets(page);
  await createPocket(page, 'Moto');
  await page.getByRole('dialog', { name: 'Mis ahorros' }).getByRole('button', { name: 'Cerrar' }).click();

  let sheet = await newSaving(page);
  // The pocket is a pill that opens its own page (Root, 2026-12-11: Ahorro was too tall).
  await expect(sheet.getByTestId('move-pocket')).toHaveText('Sin asignar');
  await sheet.getByLabel('Valor', { exact: true }).fill('50000');
  await expect(sheet.getByTestId('savings-preview')).toContainText('$ 1.000.000');
  await sheet.getByTestId('move-pocket').click();
  const pick = sheet.getByRole('radiogroup', { name: 'Ingresar en el bolsillo' });
  await expect(pick.getByRole('radio', { name: 'Sin asignar' })).toHaveAttribute('aria-checked', 'true');
  await pick.getByRole('radio', { name: 'Moto' }).click();
  await expect(sheet.getByTestId('move-pocket')).toHaveText('Moto');
  await expect(sheet.getByTestId('savings-preview')).toContainText('$ 0');
  await expect(sheet.getByTestId('savings-preview')).toContainText('$ 50.000');
  await sheet.getByRole('button', { name: 'Ahorrar $ 50.000' }).click();
  await expect(sheet).toBeHidden();

  // Sacar del bolsillo: limited to that pocket.
  sheet = await newSaving(page);
  await sheet.getByRole('button', { name: 'Sacar', exact: true }).click();
  await sheet.getByTestId('move-pocket').click();
  await sheet.getByRole('radiogroup', { name: 'Sacar del bolsillo' }).getByRole('radio', { name: 'Moto' }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('80000');
  await expect(sheet.getByRole('button', { name: 'Sacar $ 80.000' })).toBeDisabled();
  await sheet.getByLabel('Valor', { exact: true }).fill('');
  await sheet.getByRole('button', { name: 'Cancelar' }).first().click();
  await expect(sheet).toBeHidden();

  await openPockets(page);
  await expect(row(page, 'Moto')).toContainText('$ 50.000');
  await expect(page.getByRole('dialog', { name: 'Mis ahorros' }).getByTestId('pockets-total')).toHaveText('$ 1.050.000');
});

test('a backup brings back pockets, "Sacar" and what you already had, as they were (audit D-1)', async ({ page }) => {
  await startWithSavings(page);
  let sheet = await openPockets(page);
  await createPocket(page, 'Viaje');
  await sheet.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('200000');
  await sheet.getByRole('radiogroup', { name: 'Bolsillo' }).getByRole('radio', { name: 'Viaje' }).click();
  await sheet.getByRole('button', { name: 'Ingresar $ 200.000' }).click();
  await sheet.getByRole('button', { name: 'Sacar', exact: true }).click();
  await sheet.getByRole('radio', { name: /^Solo de mis ahorros/ }).click();
  await sheet.getByRole('radiogroup', { name: 'Bolsillo' }).getByRole('radio', { name: 'Viaje' }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('50000');
  await sheet.getByRole('button', { name: 'Sacar $ 50.000' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sacar $ 50.000' }).click();
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.150.000');

  // Export the JSON and restore that same file.
  await page.goto('ajustes/datos');
  await page.evaluate(() => {
    const original = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      (window as unknown as { __export?: Blob }).__export = obj as Blob;
      return original(obj);
    };
  });
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^JSON/ }).click()]);
  await page.evaluate(async () => {
    const text = await (window as unknown as { __export: Blob }).__export.text();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = new DataTransfer();
    files.items.add(new File([text], 'backup.json', { type: 'application/json' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.getByRole('alertdialog', { name: 'Confirmar importación' }).getByRole('button', { name: 'Sí, reemplazar mis datos' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Confirmar importación' })).toBeHidden();

  await page.goto('');
  sheet = await openPockets(page);
  // Before the fix the Sacar came back as an Ingresar (+100.000) and the pocket and "ya tenía" were gone.
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.150.000');
  await expect(row(page, 'Viaje')).toContainText('$ 150.000');
  await expect(row(page, 'Sin asignar')).toContainText('$ 1.000.000');
});

test('Sacar · A tu disponible: lowers Mis ahorros, raises Te queda, asks first and can be undone (1.54.0)', async ({ page }) => {
  await startWithSavings(page);
  const sheet = await openPockets(page);
  await sheet.getByRole('button', { name: 'Sacar', exact: true }).click();
  // Root's option A (2026-12-15): Sacar asks where it goes, back to the available by default.
  await expect(sheet.getByRole('radio', { name: /^A tu disponible/ })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByLabel('Valor', { exact: true }).fill('1200000');
  await expect(sheet.getByRole('button', { name: 'Sacar $ 1.200.000' })).toBeDisabled();
  await sheet.getByLabel('Valor', { exact: true }).fill('300000');
  await sheet.getByRole('button', { name: 'Sacar $ 300.000' }).click();
  const confirm = page.getByRole('alertdialog', { name: '¿Seguro?' });
  await expect(confirm).toContainText('$ 1.000.000 → $ 700.000');
  await expect(confirm).toContainText('Te queda');
  await expect(confirm).toContainText('Puedes gastar hoy');
  await confirm.getByRole('button', { name: 'Pasar', exact: true }).click();
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 700.000');
  await expect(sheet.getByTestId('savings-history').getByTestId('history-row').first()).toContainText('De Sin asignar a tu disponible');

  // Deshacer brings it back.
  await expect(page.getByText('Pasaste $ 300.000 a tu disponible')).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(sheet.getByTestId('pockets-total')).toHaveText('$ 1.000.000');
});
