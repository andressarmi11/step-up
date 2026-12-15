import { test, expect } from './fixtures';

// "Nuevo movimiento" (Índigo §3): on the phone the + opens it straight away.
test.use({ viewport: { width: 390, height: 844 } });

test('the + opens Nuevo gasto and saves an expense', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await expect(sheet).toBeVisible();
  // The phone's own keyboard: numbers for the amount (focused), letters for the concept; no built-in keypad.
  const amount = sheet.getByLabel('Valor', { exact: true });
  await expect(amount).toBeFocused();
  await expect(amount).toHaveAttribute('inputmode', 'numeric');
  await expect(sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo')).not.toHaveAttribute('inputmode', /./);
  await expect(sheet.getByRole('group', { name: 'Teclado numérico' })).toHaveCount(0);
  // The category chips scroll only sideways: holding one and dragging doesn't wobble the row (1.11.2).
  const chips = sheet.locator('.chip-row').first();
  await expect(chips).toHaveCSS('overflow-y', 'hidden');
  await expect(chips).toHaveCSS('touch-action', 'pan-x');

  await amount.fill('23000');
  await sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Pan del barrio');
  await sheet.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(sheet).toBeHidden();

  // Lista opens on Todos (1.42.0, prototype); Pendientes waits behind the lupa.
  await page.goto('movimientos');
  await expect(page.getByText('Pan del barrio')).toBeVisible();
  await page.getByRole('button', { name: 'Buscar en todo el historial' }).click();
  await page.getByTestId('movements-filters').getByRole('button', { name: 'Pendientes', exact: true }).click();
  await expect(page.getByText('Pan del barrio')).toHaveCount(0);
});

test('currency and payment method are lists, and the capsule beside the amount says the currency (1.43.0)', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  // Root's 3B: "$ COP" in a capsule, always there, so it reads as something to tap.
  await expect(sheet.getByTestId('move-currency')).toHaveText(/\$\s*COP/);
  await sheet.getByTestId('move-currency').click();
  const list = sheet.getByTestId('currency-list');
  await expect(list.getByRole('radio', { name: /COP/ })).toHaveAttribute('aria-checked', 'true');
  await list.getByRole('searchbox').fill('dólar');
  await expect(list.getByRole('radio', { name: /MXN/ })).toHaveCount(0);
  await list.getByRole('radio', { name: /USD/ }).click();
  await expect(list).toHaveCount(0);
  await expect(sheet.getByTestId('move-currency')).toHaveText(/USD/);
  // Dollars group their thousands too, cents as typed (1.43.1).
  const amount = sheet.getByLabel('Valor', { exact: true });
  await amount.pressSequentially('20000,5');
  await expect(amount).toHaveValue('20,000.5');

  // Método de pago: grouped rows with a check, one tap picks and goes back.
  await sheet.getByTestId('move-method').click();
  const methods = sheet.getByTestId('method-list');
  await expect(methods.getByRole('radio', { checked: true })).toHaveCount(1);
  const cash = methods.getByRole('radio', { name: /Efectivo/ });
  await cash.click();
  await expect(methods).toHaveCount(0);
  await expect(sheet.getByTestId('move-method')).toHaveText(/Efectivo/);
});

test('Ahorro: set aside adds to what you had, and you cannot take out more than you have', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  let sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByRole('group', { name: 'Tipo de movimiento' }).getByRole('button', { name: 'Ahorro', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo ahorro' });
  await expect(sheet).toBeVisible();

  // A new user is asked first; "Ya tenía ahorrado" turns on the switch: 40 M.
  await sheet.getByTestId('savings-welcome').getByRole('button', { name: 'Ya tenía ahorrado' }).click();
  await expect(sheet.getByRole('switch', { name: /¿Ya lo tenías ahorrado\?/ })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByText(/No sale de tu disponible/)).toBeVisible();
  await sheet.getByLabel('Valor', { exact: true }).fill('40000000');
  await sheet.getByRole('button', { name: 'Guardar lo que ya tenías' }).click();
  await expect(sheet).toBeHidden();

  // The welcome doesn't come back, and the switch starts off.
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByRole('group', { name: 'Tipo de movimiento' }).getByRole('button', { name: 'Ahorro', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo ahorro' });
  await expect(sheet.getByTestId('savings-welcome')).toBeHidden();
  await expect(sheet.getByRole('switch', { name: /¿Ya lo tenías ahorrado\?/ })).toHaveAttribute('aria-checked', 'false');
  await sheet.getByLabel('Valor', { exact: true }).fill('3000000');
  const preview = sheet.getByTestId('savings-preview');
  await expect(preview).toContainText('$ 40.000.000');
  await expect(preview).toContainText('$ 43.000.000');
  await sheet.getByRole('button', { name: 'Ahorrar $ 3.000.000' }).click();
  await expect(sheet).toBeHidden();

  // Taking out more than 43 M is not allowed.
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByRole('group', { name: 'Tipo de movimiento' }).getByRole('button', { name: 'Ahorro', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'Nuevo ahorro' });
  await sheet.getByRole('button', { name: 'Sacar', exact: true }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('50000000');
  await expect(sheet.getByText(/No puedes sacar más de lo que tienes ahorrado/)).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Sacar \$/ })).toBeDisabled();

  // 1 M is fine, and it leaves 42 M. "Solo de mis ahorros" is the old Sacar (1.54.0).
  await sheet.getByRole('radio', { name: /^Solo de mis ahorros/ }).click();
  await sheet.getByLabel('Valor', { exact: true }).fill('1000000');
  await expect(sheet.getByTestId('savings-preview')).toContainText('$ 42.000.000');
  await sheet.getByRole('button', { name: 'Sacar $ 1.000.000' }).click();
  // Taking money out of Mis ahorros asks first, with the before → after (DIALOGOS.md 1b).
  const confirm = page.getByRole('alertdialog', { name: '¿Sacar $ 1.000.000 de tus ahorros?' });
  await expect(confirm).toContainText('$ 43.000.000 → $ 42.000.000');
  await confirm.getByRole('button', { name: 'Sacar $ 1.000.000' }).click();
  await expect(sheet).toBeHidden();

  // Inicio: Mis ahorros shows the total.
  await page.goto('');
  const card = page.getByTestId('home-savings');
  await expect(card).toContainText('$ 42.000.000');
  // Resumen keeps the saldo a favor row (1.42.0; Inicio has no month arrows).
  await expect(page.getByTestId('home-carry')).toContainText('Saldo a favor');
  // Tapping it opens the pockets sheet (BOLSILLOS.md), not another screen.
  await card.click();
  await expect(page.getByRole('dialog', { name: 'Mis ahorros' })).toBeVisible();
});

test('a monthly expense from the same sheet becomes a recurring rule', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByLabel('Valor', { exact: true }).fill('89000');
  await sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Internet casa');
  // Repetir is the square button beside Guardar; it opens its own page in the sheet.
  await sheet.getByTestId('move-repeat').click();
  await sheet.getByRole('radio', { name: 'Cada mes' }).click();
  const rec = page.getByRole('dialog', { name: 'Nuevo gasto recurrente' });
  await rec.getByLabel('Cada mes, el día').fill('5');
  await rec.getByRole('button', { name: 'Guardar recurrente' }).click();
  await expect(rec).toBeHidden();

  await page.goto('ajustes/recurrentes');
  await expect(page.getByText('Internet casa')).toBeVisible();
});

test('the mic dictates inside the sheet and the bell only turns the general reminder on or off', async ({ page }) => {
  // A fake recognizer: whatever is "said" arrives as one final result.
  await page.addInitScript(() => {
    class Fake {
      lang = ''; continuous = false; interimResults = true; maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          const r = Object.assign([{ transcript: 'veinte mil de almuerzo' }], { isFinal: true });
          this.onresult?.({ resultIndex: 0, results: Object.assign([r], { length: 1 }) });
          this.onend?.();
        }, 50);
      }
      stop() { this.onend?.(); }
      abort() { /* nothing to release */ }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = Fake;
  });
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });

  // Today has nothing to remind (audit 2026-12-14, FE-5): the bell shows up
  // for a later date.
  const bell = sheet.getByRole('button', { name: 'Recordatorio' });
  await expect(bell).toHaveCount(0);
  await sheet.getByTestId('move-date').click();
  await sheet.getByRole('button', { name: 'Mes siguiente' }).click();
  await sheet.getByRole('button', { name: /\b15\b/ }).click();
  // The bell starts on (the rule from Ajustes > Recordatorios) and only toggles.
  await expect(bell).toBeVisible();
  await expect(bell).toHaveAttribute('aria-pressed', 'true');
  await bell.click();
  await expect(bell).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Sin recordatorio para este movimiento.')).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);

  // The mic doesn't leave the sheet: what's heard fills it right there.
  await sheet.getByRole('button', { name: 'Dictar el movimiento' }).click();
  await expect(page.getByRole('dialog', { name: 'Contarle a la app' })).toHaveCount(0);
  await expect(sheet.getByTestId('move-heard')).toContainText('veinte mil de almuerzo');
  await expect(sheet.getByLabel('Valor', { exact: true })).toHaveValue(/20/);
  await expect(sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo')).toHaveValue(/almuerzo/i);
});

test('if the mic does not answer, the keyboard dictation fills the sheet', async ({ page }) => {
  // A recognizer that only fails: what the iPhone home-screen app does.
  await page.addInitScript(() => {
    class Mute {
      lang = ''; continuous = false; interimResults = true; maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() { setTimeout(() => { this.onerror?.({ error: 'network' }); this.onend?.(); }, 50); }
      stop() { this.onend?.(); }
      abort() { /* nothing to release */ }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = Mute;
  });
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await sheet.getByRole('button', { name: 'Dictar el movimiento' }).click();

  const typed = sheet.getByLabel(/dicta con el teclado/);
  await typed.fill('spent 35 thousand on uber yesterday');
  await typed.press('Enter');
  await expect(sheet.getByLabel('Valor', { exact: true })).toHaveValue(/35/);
  await expect(sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo')).toHaveValue(/uber/i);
  await expect(sheet.getByTestId('move-heard')).toContainText('spent 35 thousand on uber yesterday');
});
