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
  const amount = sheet.getByLabel('Abono');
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
  await sheet.getByLabel('Abono').fill('100000');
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
