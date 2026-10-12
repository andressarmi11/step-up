import { test, expect } from './fixtures';
import { seedThreeMonths } from './savingsSeed';

/**
 * Step up AI on desktop (AHORRO-AI.md §4): a 460 px panel on the right of
 * the plan page. "Usar este plan" loads Personalizar and leaves the chat
 * open; Esc closes it.
 */
test.describe('desktop', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('opens from Análisis, answers a category question, and "Usar este plan" updates Personalizar', async ({ page }) => {
    await page.goto('analisis');
    await seedThreeMonths(page);
    await page.getByTestId('plan-entry').getByRole('button', { name: '✦ Preguntar a la AI' }).click();

    const panel = page.getByTestId('ai-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('ai-welcome')).toHaveText(/^Hola Tester, soy Step up AI/);
    const box = await panel.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(460);
    // The page behind stays: the plan is there, with the AI's button per category.
    await expect(page.getByRole('heading', { name: 'Ayúdame a ahorrar', level: 1 })).toBeVisible();

    await page.getByRole('button', { name: '✦ Preguntar a la AI sobre alimentación' }).click();
    await expect(panel.getByTestId('ai-user')).toHaveText('¿Cómo recorto alimentación sin comer peor?');
    await expect(panel.getByTestId('ai-reply').last()).toContainText(/Alimentación: promedio de/);

    const input = panel.getByRole('textbox', { name: 'Escribe tu pregunta…' });
    await input.fill('Mi meta: 10M en 1 año');
    await input.press('Enter');
    const cards = panel.getByRole('group', { name: 'Opciones de plan' });
    await expect(cards.getByRole('region')).toHaveCount(3);
    await cards.getByRole('region', { name: 'Equilibrado' }).getByRole('button', { name: 'Usar este plan' }).click();

    // Personalizar now has the goal, and the chat is still open.
    const custom = page.getByRole('complementary', { name: 'Personalizar' });
    await expect(custom.getByRole('group', { name: 'Objetivo' }).getByRole('button', { name: 'Llegar a una meta' })).toHaveAttribute('aria-pressed', 'true');
    await expect(custom.getByLabel('Cuánto', { exact: true })).toHaveText('10M');
    await expect(custom.getByRole('group', { name: 'Intensidad' }).getByRole('button', { name: 'Equilibrado' })).toHaveAttribute('aria-pressed', 'true');
    await expect(panel).toBeVisible();

    // The header button toggles it, and Esc closes it.
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await page.getByRole('button', { name: '✦ Step up AI' }).click();
    await expect(page.getByTestId('ai-panel')).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar AI' }).click();
    await expect(page.getByTestId('ai-panel')).toHaveCount(0);
  });

  test('can be turned off in Ajustes → Tus datos', async ({ page }) => {
    await page.goto('ajustes/datos');
    await expect(page.getByText(/responde con reglas sobre tus propios datos, aquí en tu dispositivo/)).toBeVisible();
    await page.getByRole('switch', { name: 'Usar Step up AI' }).click();
    await expect(page.getByRole('switch', { name: 'Usar Step up AI' })).toHaveAttribute('aria-checked', 'false');
    await page.goto('analisis');
    await seedThreeMonths(page);
    await expect(page.getByRole('button', { name: 'Ver mi plan' })).toBeVisible();
    await expect(page.getByRole('button', { name: '✦ Preguntar a la AI' })).toHaveCount(0);
  });
});
