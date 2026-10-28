import { test, expect } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';

/**
 * Pull-to-refresh reloads the whole app. Until the first sync answered, every
 * tab (Ajustes, Análisis, Movimientos) was covered by Inicio's skeleton. With
 * the account already on the phone, the tab you were on shows at once and the
 * circle spins on top until the sync is done.
 */
test('reloading on Ajustes keeps Ajustes while it syncs', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, []);
  const page = await context.newPage();
  await signIn(page);

  await page.getByRole('link', { name: 'Ajustes' }).click();
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();

  // A slow network: the pull's first answer takes its time.
  let slow = true;
  await page.route('http://fake-supabase.test/rest/v1/**', async (route) => {
    if (slow) {
      slow = false;
      await new Promise((r) => setTimeout(r, 2500));
    }
    await route.fallback();
  });
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible({ timeout: 2000 });
  await expect(page.getByRole('status', { name: 'Trayendo tus datos…' })).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Actualizando tus datos' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Actualizando tus datos' })).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
});
