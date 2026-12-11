import { test, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * The initial setup ("¿Cómo quieres que te llamemos?") only belongs to a
 * new account. An account that already did it used to see it flash for a
 * moment on every sign in, on the web and in the app, before its data came
 * down. A MutationObserver installed before the app loads records whether
 * the question was EVER on screen, however briefly.
 *
 * Runs in the cloud-sync project (fake `.test` Supabase answered here).
 */

const HOST = 'http://fake-supabase.test';
const USER_ID = '00000000-0000-4000-8000-000000000066';
const EMAIL = 'flash-test@example.test';
const QUESTION = '¿Cómo quieres que te llamemos?';

async function fakeBackend(context: BrowserContext, opts: { configured: boolean; delayMs: number }) {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const accessToken = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, role: 'authenticated', exp })}.sig`;
  const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const now = new Date().toISOString();
  const settingsRow = {
    user_id: USER_ID, display_name: 'Tester', currency: 'COP', locale: 'es-CO', quincena_start_days: [10, 25],
    default_payment_method_id: null, reminder_default_days_before: 1, theme: 'system',
    onboarded_at: now, updated_at: now,
  };

  await context.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.turnstile = {
      render: (el, o) => { setTimeout(() => o.callback('test-captcha-token-' + Math.random()), 50); return 'w1'; },
      reset: () => {}, remove: () => {},
    };`,
  }));
  await context.route(`${HOST}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range',
    };
    const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: 'application/json', headers: { ...cors, ...extra }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname.startsWith('/auth/v1/token')) {
      return json(200, { access_token: accessToken, token_type: 'bearer', expires_in: 3600 * 24, expires_at: exp, refresh_token: 'refresh', user });
    }
    if (url.pathname.startsWith('/auth/v1/user')) return json(200, user);
    if (url.pathname.startsWith('/auth/v1/logout')) return route.fulfill({ status: 204, headers: cors });
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (url.pathname.startsWith('/rest/v1/rpc/')) return json(200, null);
    const table = url.pathname.replace('/rest/v1/', '');
    if (req.method() === 'GET' || req.method() === 'HEAD') {
      // A slow network: the gap the flash lived in.
      await new Promise((r) => setTimeout(r, opts.delayMs));
      const rows = table === 'settings' && opts.configured ? [settingsRow] : table === 'consents' ? [{ id: 'c1' }] : [];
      return json(200, req.method() === 'HEAD' ? '' : rows, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    if (req.method() === 'POST') return route.fulfill({ status: 201, headers: cors, body: '' });
    if (req.method() === 'PATCH' || req.method() === 'DELETE') return route.fulfill({ status: 204, headers: cors, body: '' });
    return json(405, {});
  });
}

/** Sets window.__setupSeen as soon as the setup question is in the DOM, even for one frame. */
async function watchSetup(context: BrowserContext) {
  await context.addInitScript((question) => {
    const w = window as unknown as { __setupSeen?: boolean };
    w.__setupSeen = false;
    const check = () => { if (document.body?.innerText.includes(question)) w.__setupSeen = true; };
    new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true });
  }, QUESTION);
}

const setupSeen = (page: Page) => page.evaluate(() => (window as unknown as { __setupSeen?: boolean }).__setupSeen === true);

async function signIn(page: Page) {
  await page.goto('');
  await page.getByLabel('Correo').fill(EMAIL);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Contraseña', { exact: true }).fill('clave-actual-123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeHidden();
}

for (const delayMs of [0, 800]) {
  test(`a configured account never sees the setup on sign in (network ${delayMs} ms)`, async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
    await fakeBackend(context, { configured: true, delayMs });
    await watchSetup(context);
    const page = await context.newPage();

    // 1. A fresh device: nothing local yet.
    await signIn(page);
    await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible({ timeout: 15_000 });
    expect(await setupSeen(page)).toBe(false);

    // 2. Opening the app again with the saved session.
    await page.reload();
    await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible({ timeout: 15_000 });
    expect(await setupSeen(page)).toBe(false);

    // 3. Signing out erasing this phone, then back in: local data is gone again.
    await page.goto('ajustes/cuenta');
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    const sheet = page.getByRole('alertdialog', { name: '¿Cerrar sesión?' });
    await sheet.getByText('Borrar también de este teléfono').click();
    const reloaded = page.waitForEvent('load');
    await sheet.getByRole('button', { name: 'Cerrar sesión' }).click();
    await reloaded;
    await expect(page.getByLabel('Correo')).toBeVisible({ timeout: 15_000 });
    await signIn(page);
    await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible({ timeout: 15_000 });
    expect(await setupSeen(page)).toBe(false);
    await context.close();
  });
}

test('a new account still gets the setup', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, { configured: false, delayMs: 300 });
  const page = await context.newPage();
  await signIn(page);
  await expect(page.getByText(QUESTION)).toBeVisible({ timeout: 15_000 });
  await context.close();
});
