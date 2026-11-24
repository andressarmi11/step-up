import { test, expect } from './fixtures';

// Avisos diarios (1.35.0): the Buzón summary at 10 a. m. and "¿Anotaste lo
// de hoy?" at 8 p. m. come from the server, on by default, one switch each
// in Ajustes › Notificaciones, saved in the account (it survives a reload).
test.use({ viewport: { width: 390, height: 844 } });

test('Avisos diarios: both on by default, and turning one off sticks', async ({ page }) => {
  await page.goto('');
  await page.goto('ajustes/notificaciones');
  const digest = page.getByTestId('inbox-digest').getByRole('switch', { name: 'Avisarme cada mañana' });
  const nudge = page.getByTestId('daily-nudge').getByRole('switch', { name: 'Recordármelo cada día' });
  await expect(digest).toHaveAttribute('aria-checked', 'true');
  await expect(nudge).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('A las 10 a. m., solo si tienes movimientos por confirmar')).toBeVisible();

  await digest.click();
  await expect(digest).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(page.getByTestId('inbox-digest').getByRole('switch', { name: 'Avisarme cada mañana' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('daily-nudge').getByRole('switch', { name: 'Recordármelo cada día' })).toHaveAttribute('aria-checked', 'true');
});
