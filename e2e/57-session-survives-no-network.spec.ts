import { test, expect } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';

/**
 * Opening the app with an expired access token and no network (the iPhone
 * waking the installed app, the subway) used to show the sign-in screen:
 * supabase-js couldn't renew the token and answered "no session", though the
 * session was still saved and would renew itself once online. It looked
 * like being signed out every so often.
 */
test('an expired session with no network keeps you in the app', async ({ browser }) => {
  // supabase-js keeps retrying the renewal for up to 30 s before giving up.
  test.setTimeout(90_000);
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, []);
  const page = await context.newPage();
  await signIn(page);

  // The access token ran out while the app was closed...
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))!;
    const saved = JSON.parse(localStorage.getItem(key)!) as { expires_at: number };
    saved.expires_at = Math.floor(Date.now() / 1000) - 60;
    localStorage.setItem(key, JSON.stringify(saved));
  });
  // ...and renewing it fails: no network.
  await page.route('http://fake-supabase.test/auth/v1/token**', (route) => route.abort('internetdisconnected'));

  await page.reload();
  // Not the sign-in screen while it retries: the app, from what's on the
  // phone, with the circle spinning on top...
  await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible();
  await expect(page.getByLabel('Correo')).toBeHidden();
  // ...and still the app once it gives up, with the session still saved.
  await expect(page.getByRole('status', { name: 'Actualizando tus datos' })).toBeHidden({ timeout: 45_000 });
  await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible();
  await expect(page.getByLabel('Correo')).toBeHidden();
});

test('a session the server rejects still signs you out', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, []);
  const page = await context.newPage();
  await signIn(page);

  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))!;
    const saved = JSON.parse(localStorage.getItem(key)!) as { expires_at: number };
    saved.expires_at = Math.floor(Date.now() / 1000) - 60;
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.route('http://fake-supabase.test/auth/v1/token**', (route) => route.fulfill({
    status: 400,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    body: JSON.stringify({ code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }),
  }));

  await page.reload();
  await expect(page.getByLabel('Correo')).toBeVisible({ timeout: 15_000 });
});
