import { test, expect } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';

/**
 * Audit 2026-11-15 (BE-1): deleting a card left its synced movements without
 * a new updatedAt, so the next push never sent them with the card gone and
 * the server's FK broke every later push. Now they go up again, without it.
 */
test('deleting a card sends its movements again, without the card', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await fakeBackend(context, []);
  const pushed: Array<Record<string, unknown>> = [];
  context.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/rest/v1/transactions')) {
      const body = req.postDataJSON() as unknown;
      pushed.push(...(Array.isArray(body) ? body : [body]) as Array<Record<string, unknown>>);
    }
  });
  const page = await context.newPage();
  await signIn(page);

  await page.goto('movimientos?nuevo=1');
  const nuevo = page.getByRole('dialog', { name: 'Agregar movimiento' });
  await nuevo.getByPlaceholder('¿En qué fue? ej. Almuerzo').fill('Compra huérfana');
  await nuevo.getByLabel('Valor', { exact: true }).fill('90000');
  await nuevo.getByRole('button', { name: 'Crédito', exact: true }).click();
  await nuevo.getByRole('button', { name: 'Guardar' }).click();
  await expect(nuevo).toBeHidden();
  await expect.poll(() => pushed.some((r) => r.concept === 'Compra huérfana' && r.payment_method_id === 'pm-tc'), { timeout: 20_000 }).toBe(true);

  await page.goto('ajustes/metodos');
  const card = page.getByRole('group', { name: 'Tarjeta de crédito' });
  await card.getByRole('button', { name: /^Tarjeta de crédito/ }).click();
  await expect(card).toHaveAttribute('data-open', 'true');
  await card.getByRole('button', { name: /^Tarjeta de crédito/ }).click();
  const editar = page.getByRole('dialog', { name: 'Editar método de pago' });
  await editar.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('alertdialog', { name: '¿Eliminar Tarjeta de crédito?' }).getByRole('button', { name: 'Eliminar' }).click();
  await expect(editar).toBeHidden();

  await expect.poll(() => pushed.some((r) => r.concept === 'Compra huérfana' && r.payment_method_id === null), { timeout: 20_000 }).toBe(true);
  await context.close();
});
