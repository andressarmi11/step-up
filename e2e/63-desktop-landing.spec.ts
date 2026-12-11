import { test, expect } from '@playwright/test';

/**
 * Desktop landing (docs/LANDING.md): on desktop every route shows it, in
 * Spanish or English, with the ten-step tutorial; phones keep the app.
 * Runs against its own dev server, the only one with the landing on.
 */

test('desktop shows only the landing, on any route, with no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('ajustes');
  await expect(page.getByRole('heading', { level: 1, name: 'Step up' })).toBeVisible();
  await expect(page.getByText('Tu plata,', { exact: true })).toBeVisible();
  await expect(page.getByText('Próximamente en')).toHaveCount(2);
  await expect(page.getByRole('link', { name: /stepup-finance\.com/ })).toHaveAttribute('href', 'https://stepup-finance.com/');
  // The store badges are not links yet.
  await expect(page.getByRole('link', { name: /App Store|Google Play/ })).toHaveCount(0);
  await expect(page).toHaveTitle('Step up · Tu plata, quincena a quincena');
  expect(errors).toEqual([]);
});

test('ES/EN translates the page and the phone', async ({ page }) => {
  await page.goto('');
  await expect(page.getByText('Entra o crea tu cuenta')).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('Your money,', { exact: true })).toBeVisible();
  await expect(page.getByText('Sign in or create your account')).toBeVisible();
  await expect(page.getByText('Step 1 of 10')).toBeVisible();
  await page.getByRole('button', { name: 'Step 8' }).click();
  await expect(page.getByText('Hi, Vicent. You have left in October')).toBeVisible();
  await expect(page.getByText('$ 2,348,600')).toBeVisible();
  // The choice is remembered.
  await page.reload();
  await expect(page.getByText('Your money,', { exact: true })).toBeVisible();
});

test('the tutorial plays every 5 s, and arrows, dots and pause work', async ({ page }) => {
  await page.clock.install();
  await page.goto('');
  await expect(page.getByText('Paso 1 de 10')).toBeVisible();
  await page.clock.runFor(5100);
  await expect(page.getByText('Paso 2 de 10')).toBeVisible();

  await page.getByRole('button', { name: 'Paso siguiente' }).click();
  await expect(page.getByText('Paso 3 de 10')).toBeVisible();
  await page.getByRole('button', { name: 'Paso anterior' }).click();
  await page.getByRole('button', { name: 'Paso anterior' }).click();
  await page.getByRole('button', { name: 'Paso anterior' }).click();
  await expect(page.getByText('Paso 10 de 10')).toBeVisible();

  await page.getByRole('button', { name: 'Paso 8', exact: true }).click();
  await expect(page.getByText('Hola, Vicent. Te queda en Octubre')).toBeVisible();
  await expect(page.getByText('$ 2.348.600')).toBeVisible();

  await page.getByRole('button', { name: 'Pausar' }).click();
  await page.clock.runFor(12_000);
  await expect(page.getByText('Paso 8 de 10')).toBeVisible();
  await page.getByRole('button', { name: 'Reanudar' }).click();
  await page.clock.runFor(5100);
  await expect(page.getByText('Paso 9 de 10')).toBeVisible();
});

test('the footer opens the legal pages in the landing look', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'Privacidad' }).click();
  await expect(page).toHaveURL(/\/legal\/privacidad$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Política de privacidad' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contacto' })).toHaveAttribute('href', 'mailto:andresarmi11@gmail.com');
  await page.goBack();
  await expect(page.getByText('Tu plata,', { exact: true })).toBeVisible();
});

test('a phone still gets the app, not the landing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('');
  await expect(page.locator('#root')).not.toBeEmpty();
  await expect(page.locator('.lnd-page')).toHaveCount(0);
});

test('an invite link or a password-reset email opens the app, not the landing (audit D-4)', async ({ page }) => {
  for (const url of ['u/ABC123', '#access_token=x&type=recovery']) {
    await page.goto(url);
    await expect(page.locator('#root')).not.toBeEmpty();
    await expect(page.locator('.lnd-page')).toHaveCount(0);
  }
});
