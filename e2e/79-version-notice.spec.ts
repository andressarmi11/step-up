import { test, expect } from './fixtures';

test.use({ viewport: { width: 390, height: 844 } });

/**
 * Audit 2026-11-15, T-10: "Qué cambió" once per MINOR, never on a first run,
 * and no link left to the old public APK. (The native "versión nueva" bar
 * compares with /version.json through CapacitorHttp: unit-tested in
 * appVersion.test.ts, since this build isn't the native one.)
 */
test('"Qué cambió" shows once after a MINOR, and not on a first run', async ({ page }) => {
  await page.goto('ajustes');
  await expect(page.getByRole('dialog', { name: 'Qué cambió' })).toHaveCount(0);

  // An earlier MINOR seen: the sheet shows once.
  await page.evaluate(() => localStorage.setItem('stepup.whatsNewSeen', '1.0'));
  await page.reload();
  const sheet = page.getByRole('dialog', { name: 'Qué cambió' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('La app de Android te avisa cuando hay una versión nueva.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Entendido' }).click();
  await expect(sheet).toBeHidden();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ajustes' }).first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Qué cambió' })).toHaveCount(0);
});

test('/version.json carries the version and no APK while there is no signed one', async ({ page, request }) => {
  const res = await request.get('version.json');
  expect(res.ok()).toBe(true);
  const data = await res.json() as { version: string; apk?: string };
  expect(data.version).toMatch(/^\d+\.\d+\.\d+/);
  expect(data.apk).toBeUndefined();
  await page.goto('');
  await expect(page.locator('a[href*="step-up.apk"]')).toHaveCount(0);
});
