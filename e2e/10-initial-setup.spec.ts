import { test as base, expect } from '@playwright/test';

// Written against the phone layout (the + and its sheets, the Movimientos
// screen, the grouped Ajustes list). The default project is Desktop Chrome,
// which since phase 9 gets the desktop layout (§9g) — covered by
// 46-desktop-layout; this spec keeps checking the phone.
base.use({ viewport: { width: 390, height: 844 } });

/**
 * Uses Playwright's raw test, not the fixture: what's under test here is
 * precisely the screen the fixture skips.
 */
base('the initial setup asks for name, currency, pay periods and categories', async ({ page }) => {
  await page.goto('');

  // 1. Name — it won't let you continue empty.
  await expect(page.getByText('¿Cómo quieres que te llamemos?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
  await page.getByLabel('Tu nombre').fill('Andrés');
  await page.getByRole('button', { name: 'Siguiente' }).click();

  // 2. Currency.
  await expect(page.getByText('¿En qué moneda manejas tu plata?')).toBeVisible();
  await page.getByRole('button', { name: /Dólar/ }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();

  // 3. How often you get paid. Biweekly by default.
  await expect(page.getByText('¿Cada cuánto te entra la plata?')).toBeVisible();
  await expect(page.getByRole('button', { name: /Dos veces al mes/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Primer pago').fill('5');
  await page.getByRole('button', { name: 'Siguiente' }).click();

  // 4. How much comes in: optional, left empty here (the sample data below
  // needs an empty Inicio; "the pay asked in the setup" covers filling it).
  await expect(page.getByText('¿Cuánto te entra cada quincena?')).toBeVisible();
  await page.getByRole('button', { name: 'Siguiente' }).click();

  // 5. Categories — remove one and finish.
  await expect(page.getByText('¿Cuáles categorías usas?')).toBeVisible();
  await page.getByRole('button', { name: /Viajes/ }).click();
  // The count is in Spanish (it used to read "13 selectedIds").
  await expect(page.getByText(/^\d+ seleccionadas$/)).toBeVisible();
  await page.getByRole('button', { name: 'Siguiente' }).click();

  // 6. How Inicio looks: Resumen comes chosen (1.36.0).
  await expect(page.getByText('¿Cómo quieres ver tu Inicio?')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Resumen/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Empezar' }).click();

  // It's in the app, greets by name and already uses the chosen currency.
  await expect(page.getByRole('heading', { name: 'Hola, Andrés' })).toBeVisible();
  // The welcome tour comes right after (64-guided-tour covers it).
  await page.getByRole('button', { name: 'Omitir' }).click();
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Te queda en');
  // Dollars, written with a comma for thousands ("$593,000"), not pesos'
  // dot. Any amount: the sample is dated around today, so which ones show
  // changes with the date (a fixed "$2," broke on 7 Oct 2026).
  await expect(page.getByText(/\$\s?\d{1,3}(,\d{3})+/).first()).toBeVisible();

  // The chosen pay period wins (Home names only today's period now, so the
  // list is where both show), and the removed category is nowhere to be seen.
  // Whichever of the two holds today: the sample data is dated around it.
  await page.goto('movimientos');
  await expect(page.getByText(/^Quincena del (5|25)$/).first()).toBeVisible();
  await expect(page.getByText(/^Quincena del 10$/)).toHaveCount(0);
  await page.goto('movimientos?nuevo=1');
  // Inside the sheet: Movimientos has its own "Viajes" button in the header now.
  await expect(page.getByRole('dialog', { name: 'Agregar movimiento' }).getByRole('button', { name: /Viajes/ })).toHaveCount(0);
});

base('the pay asked in the setup fills "Puedes gastar hoy" from the first day', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00'));
  await page.goto('');
  await page.getByLabel('Tu nombre').fill('Andrés');
  for (let i = 0; i < 3; i += 1) await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByLabel('Lo que te entra').fill('2000000');
  await expect(page.getByLabel('Lo que te entra')).toHaveValue('2.000.000');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how Inicio looks (Resumen)
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: 'Omitir' }).click();
  // The 10th's pay already came in (received), so there's an allowance for today.
  await expect(page.getByTestId('today-amount')).toBeVisible();
  await expect(page.getByTestId('today-no-income')).toHaveCount(0);
});

base('it does not ask again once configured', async ({ page }) => {
  await page.goto('');
  await page.getByLabel('Tu nombre').fill('Andrés');
  for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how Inicio looks (Resumen)
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Andrés' })).toBeVisible();

  await page.reload();
  await expect(page.getByText('¿Cómo quieres que te llamemos?')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Hola, Andrés' })).toBeVisible();
});

/**
 * The monthly alternative. The app was born organizing money into
 * half-month pay periods and that was hard-wired everywhere: the days were
 * a fixed tuple of two, the screen always asked for the Q1 and Q2 keys, and
 * Home drew two boxes. For someone paid once a month that was useless.
 */
base('you can choose to be paid once a month', async ({ page }) => {
  // A fixed day: the month's name below came from the real date (audit F-2).
  const NOW = new Date('2026-10-15T12:00:00');
  await page.clock.setFixedTime(NOW);
  await page.goto('');
  await page.getByLabel('Tu nombre').fill('Andrés');
  await page.getByRole('button', { name: 'Siguiente' }).click(); // currency
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how often

  await page.getByRole('button', { name: /Una vez al mes/ }).click();
  await expect(page.getByRole('button', { name: /Una vez al mes/ })).toHaveAttribute('aria-pressed', 'true');

  // A single day field, not two.
  await expect(page.getByLabel('Día de pago')).toBeVisible();
  await expect(page.getByLabel('Primer pago')).toBeHidden();
  await expect(page.getByText(/Tu mes va del 1 al último día/)).toBeVisible();

  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('¿Cuánto te entra cada mes?')).toBeVisible();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how Inicio looks (Resumen)
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Andrés' })).toBeVisible();
  await page.getByRole('button', { name: 'Omitir' }).click();

  // Home shows ONE period, named after the month, not two pay periods.
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Te queda en');
  await expect(page.getByText(/Quincena del/)).toBeHidden();
  // Count the boxes, not just check they don't say "quincena": the real
  // bug was that TWO came out, both called after the month and the second at
  // zero, because the month balance wasn't given the pay days.
  // (named after the current month, whichever it is when this runs).
  const monthNow = NOW.toLocaleString('es-CO', { month: 'long' });
  // The hero names the period too (rediseño minimalista), so count the period pills.
  await expect(page.getByTestId('home-period')).toHaveCount(1);
  await expect(page.getByTestId('home-period')).toContainText(monthNow.charAt(0).toUpperCase() + monthNow.slice(1));

  // And the list groups by month, without mentioning pay periods.
  await page.goto('movimientos');
  await expect(page.getByText(/Quincena del/)).toBeHidden();
});

/**
 * Changing your mind later has to work just the same: it's a setting, not
 * an irreversible day-one decision.
 */
base('you can switch to monthly later, from Settings', async ({ page }) => {
  await page.goto('');
  await page.getByLabel('Tu nombre').fill('Andrés');
  for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click(); // how Inicio looks (Resumen)
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Andrés' })).toBeVisible();

  // Settings is a grouped list now (redesign §7): "Cómo te pagan" is its own screen.
  await page.goto('ajustes');
  await page.getByRole('link', { name: /^Cómo te pagan/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cómo te pagan' })).toBeVisible();
  await page.getByRole('button', { name: 'Una vez al mes' }).click();
  // Pay days reshape every period: asked first (DIALOGOS.md 2i).
  await page.getByRole('alertdialog', { name: '¿Cambiar tus días de pago?' }).getByRole('button', { name: 'Cambiar y recalcular' }).click();

  await expect(page.getByText('Tu mes empieza el día')).toBeVisible();
  await expect(page.getByText('Segundo pago, día')).toBeHidden();

  await page.goto('');
  await expect(page.getByText(/Quincena del/)).toBeHidden();
});
