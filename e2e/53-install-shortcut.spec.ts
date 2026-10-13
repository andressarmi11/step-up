import { test, expect } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';

/**
 * Ajustes > Atajos de iOS > Instalar con un toque: a key of its own for that
 * Shortcut (only that Shortcut's previous key is replaced), copied to the
 * clipboard, then the link that downloads the signed file. The SMS one also explains
 * the automation with the word of the bank the user picks.
 */
test('installing a Shortcut copies its own key and links to it', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await fakeBackend(context, []);
  const tokenCalls: Array<{ method: string; url: string; body: unknown }> = [];
  await context.route('http://fake-supabase.test/rest/v1/ingest_tokens**', (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fallback();
    if (req.method() === 'DELETE' || req.method() === 'POST') {
      tokenCalls.push({ method: req.method(), url: req.url(), body: req.postDataJSON() });
      return route.fulfill({ status: req.method() === 'POST' ? 201 : 204, headers: { 'access-control-allow-origin': '*' }, body: '' });
    }
    return route.fallback();
  });
  const page = await context.newPage();
  await signIn(page);
  await page.goto('ajustes/atajos');

  const sms = page.getByTestId('install-sms');
  await sms.getByRole('button', { name: 'Instalar' }).click();
  await expect(sms).toContainText('Clave copiada');
  await expect(sms.getByRole('link', { name: 'Descargar atajo' })).toHaveAttribute('href', 'https://files.test/atajos/sms.shortcut');
  await expect(sms).toContainText('entra a la carpeta donde lo guardaste');

  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/^mf_[0-9a-f]{48}$/);

  // Only the SMS Shortcut's old key goes: the dictation one keeps working.
  const del = tokenCalls.find((c) => c.method === 'DELETE')!;
  expect(new URL(del.url).searchParams.get('label')).toBe('eq.Atajo · SMS');
  expect(tokenCalls.find((c) => c.method === 'POST')!.body).toMatchObject({ label: 'Atajo · SMS' });

  // The automation listens for the bank's word, not for any "$".
  await expect(sms).toContainText('"Bancolombia"');
  await sms.getByLabel('¿De qué banco te llegan los SMS?').selectOption({ label: 'Davivienda' });
  await expect(sms).toContainText('"Davivienda"');
  await sms.getByLabel('¿De qué banco te llegan los SMS?').selectOption({ label: 'Otro' });
  await sms.getByLabel('Palabra que siempre trae el SMS de tu banco').fill('MiBanco');
  await expect(sms).toContainText('"MiBanco"');
  await expect(sms).toContainText('Skip Setup / Omitir configuración');
  await expect(sms).toContainText('Toca Automation / Automatización.');
  // Each iOS step comes with its screenshot: six to add it, six for the automation.
  await expect(sms.getByTestId('guide-shot')).toHaveCount(12);
  await expect(sms.getByRole('link', { name: 'Abrir Atajos' })).toHaveAttribute('href', 'shortcuts://');

  // Coming back later, the key this device made can be copied again.
  await page.reload();
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.getByTestId('install-sms').getByRole('button', { name: 'Copiar la clave que ya tiene' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(copied);

  // Dictation: its own button, its own link, no automation steps.
  const dictado = page.getByTestId('install-dictado');
  await expect(dictado.getByRole('button', { name: 'Copiar la clave que ya tiene' })).toHaveCount(0);
  await dictado.getByRole('button', { name: 'Instalar' }).click();
  await expect(dictado.getByRole('link', { name: 'Descargar atajo' })).toHaveAttribute('href', 'https://files.test/atajos/dictado.shortcut');
  await expect(dictado).not.toContainText('Automatización');
  await expect(dictado.getByTestId('guide-shot')).toHaveCount(6);
  await context.close();
});
