import { test, expect } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';
import { CONSENT_VERSION } from '../src/features/legal/documents';

/**
 * An account that hasn't accepted the current terms (created before the
 * age check) accepts them once, both boxes, before using the app; the
 * acceptance is stored as proof (public.consents, 0042).
 */
test('an account without the current acceptance confirms the terms and the age once', async ({ context, page }) => {
  const backend = await fakeBackend(context, [], { consented: false });
  await signIn(page);

  const cover = page.getByRole('dialog', { name: 'Actualizamos los términos' });
  await expect(cover).toBeVisible();
  const accept = cover.getByRole('button', { name: 'Aceptar y seguir' });
  await expect(accept).toBeDisabled();
  await cover.getByRole('checkbox', { name: /Acepto los Términos y la Política de privacidad/ }).check();
  await expect(accept).toBeDisabled();
  await cover.getByRole('checkbox', { name: 'Confirmo que tengo 18 años o más' }).check();
  await accept.click();

  await expect(cover).toBeHidden();
  expect(backend.consents.at(-1)).toMatchObject({ version: CONSENT_VERSION, adult: true, platform: 'web' });

  // Remembered: opening the app again doesn't ask twice.
  await page.reload();
  await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible({ timeout: 15_000 });
  await expect(cover).toBeHidden();
});
