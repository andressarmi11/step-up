import { test, expect } from './fixtures';
import { seedThreeMonths } from './savingsSeed';

/**
 * Step up AI (Índigo §6): since 1.42.1 it opens from Inicio's header, over
 * Inicio, and no longer floats over Análisis. "Crear este plan" creates the
 * plan right there with a "Plan creado" card.
 */
test.use({ viewport: { width: 390, height: 844 } });

test('Análisis has no AI bubble; Inicio opens the chat and a plan is created inside it', async ({ page }) => {
  const now = new Date();
  await page.clock.setFixedTime(new Date(now.getFullYear(), now.getMonth(), 20, 12));
  await page.goto('analisis');
  await seedThreeMonths(page);
  await page.goto('analisis');

  // The floating bubble is gone from Análisis (Root, 2026-12-11): the AI lives in Inicio's header.
  await expect(page.getByTestId('ai-bubble')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Ayúdame a ahorrar/ })).toHaveCount(0);

  // Inicio's AI button opens the chat over Inicio; it only greets.
  await page.goto('');
  await page.getByTestId('home-ai').click();
  const chat = page.getByRole('region', { name: 'Step up AI' });
  await expect(chat.getByTestId('ai-welcome')).toBeVisible();
  await expect(chat.getByTestId('ai-reply')).toHaveCount(0);

  await chat.getByRole('group', { name: 'Preguntas sugeridas' }).getByRole('button', { name: 'Quiero ahorrar 3M en 6 meses' }).click();
  const cards = chat.getByRole('group', { name: 'Opciones de plan' });
  await expect(cards.getByRole('region')).toHaveCount(3);
  await cards.getByRole('region').filter({ hasText: 'Recomendado' }).getByRole('button', { name: 'Crear este plan' }).click();
  // Creating writes budgets: asked first, with goal, term and monthly amount (DIALOGOS.md 2g).
  const sure = page.getByRole('alertdialog', { name: '¿Crear este plan?' });
  await expect(sure).toContainText('Aporte mensual');
  await sure.getByRole('button', { name: 'Crear este plan' }).click();
  const created = chat.getByTestId('ai-plan-created');
  await expect(created).toContainText('Plan creado');
  await expect(created).toContainText(/al mes, del .+ al .+\. Los topes ya están en tus presupuestos\./);

  // "‹ Inicio" closes it and leaves you on Inicio; the plan is in Análisis.
  await chat.getByRole('button', { name: 'Inicio', exact: true }).click();
  await expect(chat).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await page.goto('analisis');
  await expect(page.getByTestId('plan-card')).toBeVisible();

  // "Ver presupuestos" goes to them.
  await page.goto('');
  await page.getByTestId('home-ai').click();
  await page.getByTestId('ai-plan-created').getByRole('button', { name: 'Ver presupuestos' }).click();
  await expect(page).toHaveURL(/\/ajustes\/presupuestos$/);
});

test('Análisis shows no AI bubble with a sheet open or closed', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
  await page.waitForTimeout(800);
  await page.goto('analisis');
  await expect(page.getByTestId('ai-bubble')).toHaveCount(0);
  await page.getByRole('button', { name: 'Editar Ingresos vs. egresos' }).click();
  await expect(page.getByTestId('ai-bubble')).toHaveCount(0);
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByTestId('ai-bubble')).toHaveCount(0);
});
