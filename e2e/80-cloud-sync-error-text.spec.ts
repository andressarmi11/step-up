import { test, expect } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';

// Audit 2026-11-15 FE-12: with the network down, "Sincronizar ahora" says
// it in Spanish, never "Failed to fetch".
test('Sincronizar ahora without network shows a plain message', async ({ page, context }) => {
  await fakeBackend(context, []);
  await signIn(page);
  await page.goto('ajustes/cuenta');
  const button = page.getByRole('button', { name: 'Sincronizar ahora' });
  await expect(button).toBeVisible();
  await context.route('http://fake-supabase.test/rest/**', (route) => route.abort('internetdisconnected'));
  await button.click();
  await expect(page.getByText('No se pudo sincronizar.', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Failed to fetch/)).toHaveCount(0);
});
