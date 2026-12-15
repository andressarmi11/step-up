import { test, expect } from './fixtures';

// Préstamos (docs/PRESTAMOS.md): Me deben / Debo, abonos and what stays out of Análisis.
test.use({ viewport: { width: 360, height: 780 } });

async function newLoan(page: import('@playwright/test').Page, kind: 'Me deben' | 'Debo', person: string, amount: string) {
  await page.getByRole('button', { name: '+ Nuevo préstamo' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo préstamo' });
  await sheet.getByRole('group', { name: 'Tipo' }).getByRole('button', { name: kind, exact: true }).click();
  await sheet.getByLabel('Quién').fill(person);
  await sheet.getByLabel('Cuánto').fill(amount);
  await expect(sheet.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Crear préstamo' }).click();
  await expect(sheet).toBeHidden();
}

test('lend, get paid back in two payments, and it never counts as spending', async ({ page }) => {
  await page.goto('prestamos');
  await expect(page.getByText('Nadie te debe')).toBeVisible();
  await newLoan(page, 'Me deben', 'Juan', '200000');
  await expect(page.getByTestId('loans-total')).toContainText('200.000');

  await page.getByTestId('loan-row').filter({ hasText: 'Juan' }).click();
  const sheet = page.getByRole('dialog', { name: 'Juan' });
  const amount = sheet.getByLabel('Abono', { exact: true });
  await amount.fill('50000');
  await sheet.getByRole('button', { name: 'Recibí' }).click();
  await expect(page.getByText('Abono anotado')).toBeVisible();
  await expect(sheet.getByTestId('loan-left')).toContainText('150.000');

  // More than what's left: blocked, with a button to put exactly that.
  await amount.fill('900000');
  await expect(sheet.getByText('Solo falta $ 150.000')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Recibí' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Poner $ 150.000' }).click();
  await sheet.getByRole('button', { name: 'Recibí' }).click();
  await expect(sheet.getByText('Saldado', { exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Recordarle por WhatsApp' })).toBeHidden();

  // The amount can't go below what was paid.
  await sheet.getByRole('button', { name: 'Editar préstamo' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar préstamo' });
  await edit.getByLabel('Cuánto').fill('100000');
  await expect(edit.getByText('Ya van $ 200.000 en abonos: no puede ser menos.')).toBeVisible();
  await expect(edit.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  await edit.getByRole('button', { name: 'Cerrar' }).click();

  // The three movements are in Movimientos; Análisis leaves them out.
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).first().click();
  await expect(page.getByText('Préstamo a Juan')).toBeVisible();
  await expect(page.getByText('Abono de Juan')).toHaveCount(2);
  await page.goto('analisis');
  await expect(page.getByText('Préstamo a Juan')).toHaveCount(0);
});

test('Debo: the loan comes in, a payment goes out; Inicio shows what is owed; delete keeps the movements', async ({ page }) => {
  await page.goto('prestamos');
  await page.getByRole('group', { name: 'Tipo' }).getByRole('button', { name: 'Debo' }).click();
  await expect(page.getByText('No le debes a nadie')).toBeVisible();
  await newLoan(page, 'Debo', 'Mamá', '500000');
  await expect(page.getByTestId('loans-total')).toContainText('500.000');
  await page.getByTestId('loan-row').filter({ hasText: 'Mamá' }).click();
  let sheet = page.getByRole('dialog', { name: 'Mamá' });
  await sheet.getByLabel('Abono', { exact: true }).fill('100000');
  await sheet.getByRole('button', { name: 'Pagué' }).click();
  await expect(sheet.getByTestId('loan-left')).toContainText('400.000');
  await expect(sheet.getByRole('button', { name: 'Recordarle por WhatsApp' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cerrar' }).click();

  await page.goto('');
  await expect(page.getByTestId('home-loans')).toContainText('Debes $ 400.000');
  await page.getByTestId('home-loans').click();
  await page.getByTestId('loan-row').filter({ hasText: 'Mamá' }).click();
  sheet = page.getByRole('dialog', { name: 'Mamá' });
  await sheet.getByRole('button', { name: 'Editar préstamo' }).click();
  // With payments the way round can't change.
  const edit = page.getByRole('dialog', { name: 'Editar préstamo' });
  await expect(edit.getByRole('group', { name: 'Tipo' })).toHaveCount(0);
  await edit.getByRole('button', { name: 'Eliminar préstamo' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar préstamo' }).click();
  await expect(page.getByText('Préstamo eliminado')).toBeVisible();
  await expect(page.getByTestId('loan-row')).toHaveCount(0);

  await page.goto('');
  await expect(page.getByTestId('home-loans')).toHaveCount(0);
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).first().click();
  await expect(page.getByText('Préstamo de Mamá')).toBeVisible();
  await expect(page.getByText('Abono a Mamá')).toBeVisible();
});

test('rate and term: fixed payment like a bank, payments counted against the total with interest', async ({ page }) => {
  await page.goto('prestamos');
  await page.getByRole('button', { name: '+ Nuevo préstamo' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo préstamo' });
  await form.getByLabel('Quién').fill('Laura');
  await form.getByLabel('Cuánto').fill('1000000');
  // Rate alone: only the month's interest.
  await form.getByLabel('Tasa (opcional)').fill('2');
  await expect(form.getByTestId('loan-plan')).toContainText('Intereses al mes');
  await expect(form.getByTestId('loan-plan')).toContainText('$ 20.000');
  await form.getByLabel('Meses (opcional)').fill('12');
  await expect(form.getByTestId('loan-plan')).toContainText('$ 94.560');
  await expect(form.getByTestId('loan-plan')).toContainText('$ 134.720');
  await expect(form.getByTestId('loan-plan')).toContainText('$ 1.134.720');
  // Efectiva anual gives a smaller month.
  await form.getByRole('group', { name: 'Tipo de tasa' }).getByRole('button', { name: 'Efectiva anual' }).click();
  await expect(form.getByTestId('loan-plan')).not.toContainText('$ 94.560');
  await form.getByRole('group', { name: 'Tipo de tasa' }).getByRole('button', { name: 'Mensual' }).click();
  await form.getByRole('button', { name: 'Crear préstamo' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByTestId('loans-total')).toContainText('1.134.720');

  await page.getByTestId('loan-row').filter({ hasText: 'Laura' }).click();
  const sheet = page.getByRole('dialog', { name: 'Laura' });
  await expect(sheet.getByText('2 % mensual · 12 meses')).toBeVisible();
  await expect(sheet.getByTestId('loan-installments')).toContainText('Cuota 1 de 12');
  await expect(sheet.getByLabel('Abono', { exact: true })).toHaveAttribute('placeholder', /94\.560/);
  await sheet.getByLabel('Abono', { exact: true }).fill('94560');
  await sheet.getByRole('button', { name: 'Recibí' }).click();
  await expect(sheet.getByTestId('loan-left')).toContainText('1.040.160');
  await expect(sheet.getByTestId('loan-installments')).toContainText('Cuota 2 de 12');
  // The WhatsApp reminder asks for the installment that's due, not the whole loan.
  const popup = page.waitForEvent('popup');
  await sheet.getByRole('button', { name: 'Recordarle por WhatsApp' }).click();
  expect(decodeURIComponent((await popup).url()).replace(/\+/g, ' ')).toContain('la cuota 2 de 12 por $');
  await sheet.getByRole('button', { name: 'Ver las 12 cuotas' }).click();
  await expect(sheet.getByTestId('loan-installments')).toContainText('Pagada');
});

test('lent from a pocket: savings pay it, Te queda stays, and a payment can go back to the pocket', async ({ page }) => {
  // 1.000.000 already saved, in Sin asignar.
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  await page.getByRole('dialog', { name: 'Nuevo gasto' }).getByRole('group', { name: 'Tipo de movimiento' }).getByRole('button', { name: 'Ahorro', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Nuevo ahorro' });
  await save.getByTestId('savings-welcome').getByRole('button', { name: 'Ya tenía ahorrado' }).click();
  await save.getByLabel('Valor', { exact: true }).fill('1000000');
  await save.getByRole('button', { name: 'Guardar lo que ya tenías' }).click();
  await expect(save).toBeHidden();

  await page.goto('prestamos');
  await page.getByRole('button', { name: '+ Nuevo préstamo' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo préstamo' });
  await form.getByLabel('Quién').fill('Pedro');
  await form.getByLabel('Cuánto').fill('2000000');
  await form.getByRole('group', { name: '¿De dónde salió la plata?' }).getByRole('button', { name: 'Un bolsillo' }).click();
  await form.getByRole('radio', { name: /Sin asignar/ }).click();
  await expect(form.getByText('El bolsillo tiene $ 1.000.000')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Crear préstamo' })).toBeDisabled();
  await form.getByLabel('Cuánto').fill('300000');
  await expect(form.getByText('Baja el bolsillo y Mis ahorros. Te queda no cambia.')).toBeVisible();
  await expect(form.getByRole('group', { name: 'Los abonos van a' }).getByRole('button', { name: 'Preguntar' })).toHaveAttribute('aria-pressed', 'true');
  await form.getByRole('button', { name: 'Crear préstamo' }).click();
  await expect(form).toBeHidden();

  // Asked on each payment, the pocket by default.
  await page.getByTestId('loan-row').filter({ hasText: 'Pedro' }).click();
  const sheet = page.getByRole('dialog', { name: 'Pedro' });
  await expect(sheet.getByRole('button', { name: 'A Sin asignar' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByLabel('Abono', { exact: true }).fill('100000');
  await sheet.getByRole('button', { name: 'Recibí' }).click();
  await expect(sheet.getByTestId('loan-left')).toContainText('200.000');

  // 1.000.000 − 300.000 lent + 100.000 back.
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Todos', exact: true }).first().click();
  await expect(page.getByText('Abono de Pedro a Sin asignar')).toBeVisible();
  await page.goto('');
  await expect(page.getByTestId('home-savings')).toContainText('800.000');
});
