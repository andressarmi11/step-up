import { test, expect } from './fixtures';
import { seedThreeMonths } from './savingsSeed';

/**
 * Step up AI's bubble (Índigo §6): it floats over Análisis only, can be
 * dragged anywhere, a tap opens the chat, and "Crear este plan" creates the
 * plan right there with a "Plan creado" card.
 */
test.use({ viewport: { width: 390, height: 844 } });

test('the bubble moves, opens the chat, and a plan is created inside it', async ({ page }) => {
  const now = new Date();
  await page.clock.setFixedTime(new Date(now.getFullYear(), now.getMonth(), 20, 12));
  await page.goto('analisis');
  await seedThreeMonths(page);
  await page.goto('analisis');

  const bubble = page.getByRole('button', { name: 'Abrir Step up AI' });
  await expect(bubble).toBeVisible();
  // The old entry card is gone on the phone.
  await expect(page.getByRole('button', { name: /^Ayúdame a ahorrar/ })).toHaveCount(0);

  // Dragging moves it and doesn't open it; it stays there after a reload.
  const before = (await bubble.boundingBox())!;
  await page.mouse.move(before.x + 27, before.y + 27);
  await page.mouse.down();
  await page.mouse.move(before.x - 80, before.y - 200, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Step up AI' })).toHaveCount(0);
  const after = (await bubble.boundingBox())!;
  expect(after.x).toBeLessThan(before.x - 60);
  expect(after.y).toBeLessThan(before.y - 150);
  await page.reload();
  const back = (await page.getByRole('button', { name: 'Abrir Step up AI' }).boundingBox())!;
  expect(Math.abs(back.y - after.y)).toBeLessThan(2);

  // Not in other tabs.
  await page.goto('');
  await expect(page.getByRole('button', { name: 'Abrir Step up AI' })).toHaveCount(0);
  await page.goto('analisis');

  // A short tap opens the chat; it only greets.
  await page.getByRole('button', { name: 'Abrir Step up AI' }).click();
  const chat = page.getByRole('region', { name: 'Step up AI' });
  await expect(chat.getByTestId('ai-welcome')).toBeVisible();
  await expect(chat.getByTestId('ai-reply')).toHaveCount(0);

  await chat.getByRole('group', { name: 'Preguntas sugeridas' }).getByRole('button', { name: 'Quiero ahorrar 3M en 6 meses' }).click();
  const cards = chat.getByRole('group', { name: 'Opciones de plan' });
  await expect(cards.getByRole('region')).toHaveCount(3);
  await cards.getByRole('region').filter({ hasText: 'Recomendado' }).getByRole('button', { name: 'Crear este plan' }).click();
  const created = chat.getByTestId('ai-plan-created');
  await expect(created).toContainText('Plan creado');
  await expect(created).toContainText(/al mes, del .+ al .+\. Los topes ya están en tus presupuestos\./);

  // "‹ Análisis" closes it; the plan is there.
  await chat.getByRole('button', { name: 'Análisis' }).click();
  await expect(chat).toHaveCount(0);
  await expect(page.getByTestId('plan-card')).toBeVisible();

  // "Ver presupuestos" goes to them.
  await page.getByRole('button', { name: 'Abrir Step up AI' }).click();
  await page.getByTestId('ai-plan-created').getByRole('button', { name: 'Ver presupuestos' }).click();
  await expect(page).toHaveURL(/\/ajustes\/presupuestos$/);
});

test('the bubble hides while a sheet is open', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
  await page.waitForTimeout(800);
  await page.goto('analisis');
  const bubble = page.getByRole('button', { name: 'Abrir Step up AI' });
  await expect(bubble).toBeVisible();
  await page.getByRole('button', { name: 'Editar Ingresos vs. gastos' }).click();
  await expect(bubble).toHaveCount(0);
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(bubble).toBeVisible();
});
