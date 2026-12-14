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

/**
 * Claves de los Atajos (audit 2026-12-14, SEC-3; Root's D9): each key with
 * its last use, and "Borrar" (after "¿Seguro?") for the one no longer used.
 */
test('the Shortcut keys show their last use and can be deleted', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, []);
  let rows = [
    { label: 'Atajo · SMS', last_used_at: new Date().toISOString(), created_at: '2026-11-01T10:00:00Z' },
    { label: 'Atajo · Dictado', last_used_at: null, created_at: '2026-11-02T10:00:00Z' },
  ];
  const deleted: string[] = [];
  await context.route('http://fake-supabase.test/rest/v1/ingest_tokens**', (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' };
    if (req.method() === 'GET' && new URL(req.url()).searchParams.get('select')?.includes('last_used_at')) {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(rows) });
    }
    if (req.method() === 'DELETE') {
      const label = new URL(req.url()).searchParams.get('label')!.replace(/^eq\./, '');
      deleted.push(label);
      rows = rows.filter((r) => r.label !== label);
      return route.fulfill({ status: 204, headers: cors, body: '' });
    }
    return route.fallback();
  });
  const page = await context.newPage();
  await signIn(page);
  await page.goto('ajustes/atajos');

  const keys = page.getByTestId('shortcut-key');
  await expect(keys).toHaveCount(2);
  await expect(keys.nth(0)).toContainText('Step Up SMS');
  await expect(keys.nth(0)).toContainText('Usada hoy');
  await expect(keys.nth(1)).toContainText('Step Up Dictado');
  await expect(keys.nth(1)).toContainText('Nunca se ha usado');

  await page.getByRole('button', { name: 'Borrar la clave de Step Up Dictado' }).click();
  const sheet = page.getByRole('alertdialog', { name: '¿Borrar la clave de Step Up Dictado?' });
  await expect(sheet).toContainText('deja de funcionar hasta que lo instales otra vez');
  await sheet.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect(sheet).toBeHidden();
  expect(deleted).toEqual(['Atajo · Dictado']);
  await expect(keys).toHaveCount(1);
  await context.close();
});
