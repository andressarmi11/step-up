import { test, expect } from './fixtures';

// "Qué cambió" (audit 2026-12-05, PRD-2): once at the top of Inicio after the
// app moves to a new MINOR; never on a first open.
test.use({ viewport: { width: 390, height: 844 } });

test('after an update it shows once, and closing it keeps it closed', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('stepup.seenVersion', '1.37.3');
      sessionStorage.setItem('seeded', '1');
    }
  });
  await page.goto('');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Te queda en');
  const card = page.getByTestId('whats-new');
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading')).toContainText('Novedades de la versión 1.38');
  await card.getByRole('button', { name: 'Cerrar novedades' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('whats-new')).toHaveCount(0);
});

test('a first open shows nothing new', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Te queda en');
  await expect(page.getByTestId('whats-new')).toHaveCount(0);
});
