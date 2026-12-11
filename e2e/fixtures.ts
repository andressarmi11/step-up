import { test as base, expect, type Locator, type Page } from '@playwright/test';

/**
 * Every Playwright test already runs in its own isolated browser context
 * (separate storage/IndexedDB), so there's no need to clear the database by
 * hand between tests — each one starts from scratch.
 *
 * But "from scratch" now includes the initial setup, which shows up the
 * first time. This fixture completes it with default values so each test
 * still starts on the screen it cares about. The flow itself is tested
 * separately, in 10-initial-setup.spec.ts.
 */
export async function completeOnboarding(page: Page): Promise<void> {
  // waitFor, not isVisible(): isVisible() asks at that instant, and on
  // WebKit the app takes longer to mount than goto() takes to resolve, so
  // it returned false and the fixture skipped the whole setup.
  const name = page.getByLabel('Tu nombre');
  await name.waitFor({ state: 'visible', timeout: 15_000 });

  await name.fill('Tester');

  // Advance UNTIL "Empezar" appears, instead of firing three blind clicks
  // in a row. That was a race: between one click and the next React can
  // re-render the step, and the click landed on a button that was no longer
  // mounted. With few tests it almost never showed; with a file of ten, in
  // parallel, it failed ~1 in 8.
  //
  // It also stops depending on the steps being exactly four.
  const startButton = page.getByRole('button', { name: 'Empezar' });
  for (let i = 0; i < 8 && !(await startButton.isVisible().catch(() => false)); i++) {
    await page.getByRole('button', { name: 'Siguiente' }).click();
  }
  await startButton.click();
  // Wait for the button, not for the name field: Settings has its own
  // "Tu nombre" input, so a test that starts on /ajustes found it visible
  // right after the setup closed and failed on a race.
  await expect(startButton).toBeHidden();
  // "Empezar" turns into "Guardando…" while the setup saves: a test that
  // reloads right away found the setup again (17-dictation, 2026-12-06).
  await expect(page.getByRole('button', { name: /^(Empezar|Guardando…)$/ })).toHaveCount(0, { timeout: 15_000 });
  // The welcome tour follows the setup (64-guided-tour tests it). Marked
  // done for every user key, so it doesn't show up later on Inicio either,
  // and skipped if it's already on screen (phone, starting on Inicio).
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('stepup.onboardingTourDone:')) localStorage.setItem(key, 'true');
    }
  });
  const skipTour = page.getByRole('dialog', { name: 'Recorrido de bienvenida' }).getByRole('button', { name: 'Omitir' });
  if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
}

/**
 * Ajustes → Idioma is a sheet now (redesign §7): open it from the grouped
 * list, pick the language and close it. Works from either language.
 */
export async function switchLanguage(page: Page, name: 'English' | 'Español'): Promise<void> {
  // Desktop (≥1100px, §9g 2c): Idioma and Tema share a panel beside the
  // settings list instead of opening sheets.
  if ((page.viewportSize()?.width ?? 0) >= 1100) {
    await page.goto('ajustes/preferencias');
    const panel = page.getByRole('region', { name: /^(Idioma|Language)$/ });
    await panel.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', name === 'English' ? 'en' : 'es-CO');
    return;
  }
  await page.goto('ajustes');
  await page.getByRole('button', { name: /^(Idioma|Language)/ }).click();
  const sheet = page.getByRole('dialog', { name: /^(Idioma|Language)$/ });
  await sheet.getByRole('button', { name, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', name === 'English' ? 'en' : 'es-CO');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
}

export const test = base.extend<object>({
  page: async ({ page }, use) => {
    const originalGoto = page.goto.bind(page);
    let firstNavigation = true;
    page.goto = async (url, options) => {
      const response = await originalGoto(url, options);
      if (firstNavigation) {
        firstNavigation = false;
        await completeOnboarding(page);
      }
      return response;
    };
    await use(page);
  },
});

export { expect };

/**
 * Movimientos > Lista opens on Pendientes (1.0.0); tests that look for
 * something already paid switch the list to Todos first.
 */
export async function verTodos(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Todos', exact: true }).first().click();
}

/**
 * Editing on the phone, Duplicar and Eliminar wait behind "⋯" (design review
 * 2026-11-10); the desktop dialog still shows them. Opens the menu when there is one.
 */
export async function openEditMenu(dialog: Locator): Promise<void> {
  await dialog.waitFor();
  const more = dialog.getByRole('button', { name: 'Más acciones' });
  if (await more.isVisible() && (await more.getAttribute('aria-expanded')) !== 'true') await more.click();
}

/**
 * Movimientos' ⋯ (1.42.0, prototype): Seleccionar and Viajes live in a menu
 * beside the lupa. Opens it and picks one.
 */
export async function movementsMenu(page: Page, item: 'Seleccionar' | 'Viajes' | 'En viaje'): Promise<void> {
  await page.getByRole('button', { name: 'Más opciones', exact: true }).first().click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Movimientos' lupa (1.42.0): opens the search with every filter in one row, and picks one. */
export async function movementsFilter(page: Page, chip: 'Pendientes' | 'Pagados' | 'Tarjeta' | 'Del buzón'): Promise<void> {
  const lupa = page.getByRole('button', { name: 'Buscar en todo el historial' });
  if ((await lupa.getAttribute('aria-pressed')) !== 'true') await lupa.click();
  await page.getByTestId('movements-filters').getByRole('button', { name: chip, exact: true }).click();
}
