import { test, expect, type Page } from '@playwright/test';

/**
 * The sign-in screen (redesign §9f, §9g 2d, §9h). It only exists in a build
 * with Supabase configured, so this runs in the cloud-sync project, against
 * the build that points at the fake `.test` host (playwright.config.ts).
 * Nothing here signs in: the screen itself is what's under test.
 */

const HOST = 'http://fake-supabase.test';

async function stubBackend(page: Page) {
  // Cloudflare Turnstile: hand the widget a token at once, offline.
  await page.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.turnstile = {
      render: (el, o) => { setTimeout(() => o.callback('test-captcha-token-' + Math.random()), 50); return 'w1'; },
      reset: () => {}, remove: () => {},
    };`,
  }));
  const recover: unknown[] = [];
  const signup: string[] = [];
  const signupBodies: Array<{ data?: Record<string, unknown> }> = [];
  await page.route(`${HOST}/**`, async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (new URL(req.url()).pathname.startsWith('/auth/v1/recover')) recover.push(req.postDataJSON());
    if (req.method() === 'POST' && new URL(req.url()).pathname.startsWith('/auth/v1/signup')) { signup.push(req.url()); signupBodies.push(req.postDataJSON()); }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{}' });
  });
  return { recover, signup, signupBodies };
}

const password = (page: Page) => page.getByLabel('Contraseña', { exact: true });

/** Step by step (Root, 2026-12-10): the email and Continuar, then the password. */
async function toPassword(page: Page, email = 'yo@example.test') {
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('button', { name: 'Continuar' }).click();
}
/** Then, on the same screen, a new account with that email. */
async function toCreate(page: Page, email = 'nueva@example.test') {
  await toPassword(page, email);
  await page.getByRole('button', { name: '¿Primera vez? Crear cuenta con este correo' }).click();
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('an expired confirmation link lands on the sign-in screen with an explanation', async ({ page }) => {
    await stubBackend(page);
    await page.goto('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');

    await expect(page.getByText('El enlace de confirmación venció o ya se usó', { exact: false })).toBeVisible();
    // The error is read once and taken off the address bar.
    await expect(page).not.toHaveURL(/error_code/);
  });

  test('step by step: the email, then the password or a new account, on the same page', async ({ page }) => {
    await stubBackend(page);
    await page.goto('');

    // The cover: the logo, the fifteen days and the line.
    await expect(page.getByTestId('login-cover')).toContainText('Sabe cuánto puedes gastar hoy.');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entra o crea tu cuenta');
    const next = page.getByRole('button', { name: 'Continuar' });
    await expect(next).toBeDisabled();
    await page.getByLabel('Correo').fill('yo@example.test');
    await next.click();

    // The email alone says nothing about an account (D1): the password comes next.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola de nuevo');
    await expect(page.getByTestId('login-email')).toContainText('yo@example.test');
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();

    await page.getByRole('button', { name: '¿Primera vez? Crear cuenta con este correo' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Crea tu cuenta');
    await expect(page.getByRole('button', { name: 'Crear mi cuenta' })).toBeVisible();
    await page.getByRole('button', { name: '¿Ya tienes cuenta? Entrar' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola de nuevo');

    // Cambiar goes back to the email, still typed.
    await page.getByRole('button', { name: 'Cambiar el correo' }).click();
    await expect(page.getByLabel('Correo')).toHaveValue('yo@example.test');

    // Phone: form only, no brand panel.
    await expect(page.getByText('Datos de ejemplo')).toHaveCount(0);
    await expect(page.getByText('Tus datos viven en tu teléfono y se respaldan en tu cuenta.')).toBeVisible();
  });

  test('creating an account waits for email, a long enough password, the terms and the age', async ({ page }) => {
    await stubBackend(page);
    await page.goto('');
    await toCreate(page);

    const submit = page.getByRole('button', { name: 'Crear mi cuenta' });
    const terms = page.getByRole('checkbox', { name: /Acepto los Términos y la Política de privacidad/ });
    const adult = page.getByRole('checkbox', { name: 'Confirmo que tengo 18 años o más' });
    const meter = page.getByRole('meter', { name: 'Fuerza de la contraseña' });
    // The captcha row turns ready on its own (the stub hands a token).
    await expect(page.getByText('Verificación de seguridad lista')).toBeVisible();
    await expect(submit).toBeDisabled();

    await password(page).fill('abc');
    await expect(meter).toHaveAttribute('aria-valuetext', 'Muy corta');
    await terms.check();
    await expect(submit).toBeDisabled();

    await password(page).fill('abcdefgh');
    await expect(meter).toHaveAttribute('aria-valuetext', 'Débil');
    // Both boxes, never pre-ticked: the terms alone aren't enough.
    await expect(adult).not.toBeChecked();
    await expect(submit).toBeDisabled();
    await adult.check();
    await expect(submit).toBeEnabled();

    await password(page).fill('Abcdef1!');
    await expect(meter).toHaveAttribute('aria-valuetext', 'Fuerte');
    await terms.uncheck();
    await expect(submit).toBeDisabled();
    await terms.check();
    await expect(submit).toBeEnabled();

    // The legal links open the documents, readable before having an account.
    await expect(page.getByRole('link', { name: 'Términos' })).toHaveAttribute('href', /\/legal\/terminos$/);
    await expect(page.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', /\/legal\/privacidad$/);

    // They open over the form and Volver comes straight back, boxes still ticked.
    await page.getByRole('link', { name: 'Términos' }).click();
    const doc = page.getByRole('dialog', { name: 'Términos y condiciones' });
    await expect(doc).toBeVisible();
    await doc.getByRole('button', { name: '← Volver' }).click();
    await expect(doc).toHaveCount(0);
    await expect(terms).toBeChecked();
    await expect(adult).toBeChecked();
    await page.getByRole('link', { name: 'Política de privacidad' }).click();
    await expect(page.getByRole('dialog', { name: 'Política de privacidad' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Política de privacidad' })).toHaveCount(0);
    await expect(terms).toBeChecked();

    // A wrong email can't go on: back to it, Continuar waits for a real one.
    await page.getByRole('button', { name: 'Cambiar el correo' }).click();
    await page.getByLabel('Correo').fill('no-es-un-correo');
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  });

  test('the confirmation email links back to the app, not to the bare domain', async ({ page }) => {
    const backend = await stubBackend(page);
    await page.goto('');
    await toCreate(page);
    await expect(page.getByText('Verificación de seguridad lista')).toBeVisible();
    await password(page).fill('Abcdef1!');
    await page.getByRole('checkbox', { name: /Acepto los Términos y la Política de privacidad/ }).check();
    await page.getByRole('checkbox', { name: 'Confirmo que tengo 18 años o más' }).check();
    await page.getByRole('button', { name: 'Crear mi cuenta' }).click();

    await expect.poll(() => backend.signup.length).toBe(1);
    // The acceptance travels with the sign-up: a trigger stores it as proof (0042).
    expect(backend.signupBodies[0]?.data).toMatchObject({ consent_adult: true, consent_platform: 'web' });
    expect(backend.signupBodies[0]?.data?.consent_version).toMatch(/^\d{4}-\d{2}-\d{2}(\.\d+)?$/);
    // Without it Supabase falls back to the page's origin (the Referer):
    // https://andressarmi11.github.io/, a 404.
    const redirect = new URL(backend.signup[0]!).searchParams.get('redirect_to');
    expect(redirect).toMatch(/^http:\/\/[^/]+\/step-up\/$/);
  });

  test('the eye shows and hides the password', async ({ page }) => {
    await stubBackend(page);
    await page.goto('');
    await toPassword(page);
    await password(page).fill('secreta-123');
    await expect(password(page)).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
    await expect(password(page)).toHaveAttribute('type', 'text');
    await expect(password(page)).toHaveValue('secreta-123');

    await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
    await expect(password(page)).toHaveAttribute('type', 'password');
  });

  test('signing in is disabled until there is an email and a password', async ({ page }) => {
    await stubBackend(page);
    await page.goto('');
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await toPassword(page);
    const submit = page.getByRole('button', { name: 'Entrar', exact: true });
    await expect(submit).toBeDisabled();
    await password(page).fill('x');
    await expect(submit).toBeEnabled();
  });

  test('forgot password: its own title, only the email, and the link goes out with the captcha', async ({ page }) => {
    const backend = await stubBackend(page);
    await page.goto('');
    await toPassword(page);
    await page.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recupera tu contraseña');
    await expect(password(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ya tengo cuenta' })).toHaveCount(0);

    const send = page.getByRole('button', { name: 'Enviar enlace' });
    // The email typed before comes along; without one, nothing goes out.
    await expect(page.getByLabel('Correo')).toHaveValue('yo@example.test');
    await page.getByLabel('Correo').fill('');
    await expect(send).toBeDisabled();
    await page.getByLabel('Correo').fill('olvido@example.test');
    await send.click();
    await expect(page.getByText('Te enviamos un enlace a olvido@example.test.')).toBeVisible();
    expect(backend.recover).toHaveLength(1);
    expect(JSON.stringify(backend.recover[0])).toContain('test-captcha-token-');

    await page.getByRole('button', { name: /Volver a entrar/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola de nuevo');
  });
});

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('split screen: brand panel with sample data that rotates, the same form on the right', async ({ page }) => {
    await stubBackend(page);
    await page.goto('');

    const panel = page.getByRole('complementary');
    await expect(panel.getByText('Step up™', { exact: true })).toBeVisible();
    await expect(panel.getByRole('heading', { level: 2 })).toContainText('Tu plata,');
    await expect(panel.getByText('Datos de ejemplo')).toBeVisible();
    await expect(panel.getByText('Funciona sin conexión')).toBeVisible();
    // The legal documents at the foot of the panel (prototype 2d).
    await expect(panel.getByRole('link', { name: 'Aviso legal' })).toHaveAttribute('href', /\/legal\/aviso$/);
    await expect(panel.getByText('Solo tú los ves')).toBeVisible();
    await expect(panel.getByText('Sin anuncios ni rastreo.')).toBeVisible();

    // The preview moves on to the next sample month every 3.4 s.
    await expect(panel.getByText('Te queda en Julio')).toBeVisible();
    await expect(panel.getByText('Te queda en Agosto')).toBeVisible({ timeout: 6000 });

    // The typewriter deletes and types: at some point the second phrase shows.
    await expect(page.getByTestId('typewriter')).toHaveText('mes a mes.', { timeout: 8000 });

    // The form is the phone's, at 400 px.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entra o crea tu cuenta');
    const box = await page.getByLabel('Correo').locator('xpath=ancestor::form').boundingBox();
    expect(Math.round(box!.width)).toBe(400);
    const panelBox = await panel.boundingBox();
    expect(box!.x).toBeGreaterThan(panelBox!.x + panelBox!.width);
  });

  test('with reduced motion: first phrase fixed, no rotation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await stubBackend(page);
    await page.goto('');
    await expect(page.getByTestId('typewriter')).toHaveText('quincena a quincena.');
    await expect(page.getByText('Te queda en Julio')).toBeVisible();
    await page.waitForTimeout(4000);
    await expect(page.getByText('Te queda en Julio')).toBeVisible();
    await expect(page.getByTestId('typewriter')).toHaveText('quincena a quincena.');
  });

  test('in English', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await stubBackend(page);
    await page.goto('');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in or create your account');
    await expect(page.getByTestId('typewriter')).toHaveText('paycheck by paycheck.');
    await expect(page.getByText('Sample data')).toBeVisible();
    await expect(page.getByText('Left for July')).toBeVisible();
    await expect(page.getByText('No ads, no tracking.').first()).toBeVisible();
    await context.close();
  });
});
