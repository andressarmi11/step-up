import { test, expect } from './fixtures';
import { seedThreeMonths } from './savingsSeed';

/**
 * Step up AI on the phone (AHORRO-AI.md): the "Asistente" step inside
 * "Ayúdame a ahorrar". It only greets on open, answers with the user's own
 * data by rules on the device, draws the three plan cards, and "Usar este
 * plan" only loads the plan: the user still creates it.
 */
test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('greets, builds a 3M-in-6-months plan with three cards, and "Usar este plan" only preloads it', async ({ page }) => {
    const now = new Date();
    await page.clock.setFixedTime(new Date(now.getFullYear(), now.getMonth(), 20, 12));
    await page.goto('analisis');
    await seedThreeMonths(page);
    await page.goto('analisis/ahorrar');
    const plan = page.getByRole('region', { name: 'Ayúdame a ahorrar' });
    await plan.getByRole('button', { name: /Pregúntale a Step up AI/ }).click();

    const chat = page.getByRole('region', { name: 'Step up AI' });
    await expect(chat.getByText('Asistente')).toBeVisible();
    await expect(chat.getByTestId('ai-welcome')).toHaveText(/^Hola Tester, soy Step up AI\. Pregúntame lo que quieras/);
    // Only the greeting: no data until the user asks.
    await expect(chat.getByTestId('ai-reply')).toHaveCount(0);

    await chat.getByRole('group', { name: 'Preguntas sugeridas' }).getByRole('button', { name: 'Quiero ahorrar 3M en 6 meses' }).click();
    await expect(chat.getByTestId('ai-user')).toHaveText('Quiero ahorrar 3M en 6 meses');
    await expect(chat.getByTestId('ai-reply')).toHaveCount(1);
    await expect(chat.getByTestId('ai-reply')).toContainText(/necesitas \$\s500\.000 al mes/);
    const cards = chat.getByRole('group', { name: 'Opciones de plan' });
    for (const name of ['Suave', 'Equilibrado', 'Intenso']) await expect(cards.getByRole('region', { name })).toBeVisible();
    await expect(cards.getByText('Recomendado')).toHaveCount(1);
    // Fixed and "No tocar" are never in a card.
    await expect(cards.getByText(/Hogar|Salud/)).toHaveCount(0);

    // Nothing is created from the chat: it loads the plan and goes back to it.
    const recommended = cards.getByRole('region').filter({ hasText: 'Recomendado' });
    await recommended.getByRole('button', { name: 'Usar este plan' }).click();
    await expect(plan.getByText('1 · Tu plan')).toBeVisible();
    await expect(plan.getByText('Para tu meta puedes ingresar a tus ahorros')).toBeVisible();
    await page.goto('ajustes/presupuestos');
    await expect(page.getByRole('button', { name: /Armar con Ayúdame a ahorrar/ })).toBeVisible();

    // The conversation stays; the plan is created only from the plan screen.
    await page.goto('analisis/ahorrar?ai=1');
    await expect(chat.getByTestId('ai-user')).toHaveText('Quiero ahorrar 3M en 6 meses');
    await chat.getByRole('group', { name: 'Opciones de plan' }).getByRole('region').filter({ hasText: 'Recomendado' })
      .getByRole('button', { name: 'Usar este plan' }).click();
    await plan.getByRole('button', { name: 'Crear presupuesto con este plan' }).click();
    await expect(plan.getByRole('heading', { name: 'Listo, tu presupuesto está armado' })).toBeVisible();
    await expect(plan.getByText(/Meta: tu meta · \$\s3\.000\.000 · hasta/)).toBeVisible();
  });

  test('answers money questions with real data, turns down other topics, and works offline', async ({ page, context }) => {
    await page.goto('analisis');
    await seedThreeMonths(page);
    await page.goto('analisis/ahorrar?ai=1');
    const chat = page.getByRole('region', { name: 'Step up AI' });
    const input = chat.getByRole('textbox', { name: 'Escribe tu pregunta…' });
    // The chips turn on once the user's data is loaded; until then a send waits.
    await expect(chat.getByRole('button', { name: '¿Dónde puedo ahorrar más?' })).toBeEnabled();

    await input.fill('¿Qué clima hace hoy en Bogotá?');
    await input.press('Enter');
    await expect(chat.getByTestId('ai-reply').last()).toHaveText(/^Solo puedo ayudarte con tus finanzas en Step up/);

    await input.fill('¿Debería invertir en bitcoin?');
    await input.press('Enter');
    await expect(chat.getByTestId('ai-reply').last()).toHaveText(/de inversiones no te puedo aconsejar/);

    // Mis ahorros is the total, not this month's saving (Root, 2026-11-04).
    await input.fill('El ahorro total que tengo en los bolsillos, el de todos');
    await input.press('Enter');
    await expect(chat.getByTestId('ai-reply').last()).toHaveText(/^En Mis ahorros tienes \$\s[\d.]+ en total/);
    await expect(chat.getByTestId('ai-reply').last()).not.toContainText('gasto fijo');

    // No network involved: the answers come from the device.
    await context.setOffline(true);
    await chat.getByRole('button', { name: '¿Dónde puedo ahorrar más?' }).click();
    await expect(chat.getByTestId('ai-reply').last()).toContainText(/lo más sensato es recortar .*Alimentación/);
    await expect(chat.getByTestId('ai-reply').last()).toContainText('No toco Hogar');
    await context.setOffline(false);
  });

  test('"Dónde recortar" rows open with the key fact, tips and a question for the AI', async ({ page }) => {
    // Mid-period: in the first days of a month (before the 10th) the seed's
    // last month is still the running one and the fact reads "este mes".
    await page.clock.setFixedTime(new Date('2026-10-15T12:00:00'));
    await page.goto('analisis');
    await seedThreeMonths(page);
    await page.goto('analisis/ahorrar');
    const plan = page.getByRole('region', { name: 'Ayúdame a ahorrar' });
    await plan.getByTestId('cut-cat-alimentacion').click();
    await expect(plan.getByTestId('cut-fact')).toHaveText(/domicilios al mes/);
    await expect(plan.getByText('Qué puedes hacer')).toBeVisible();
    await expect(plan.getByText('Fija un máximo de 2 noches de domicilio por semana.')).toBeVisible();
    await plan.getByRole('button', { name: '✦ Preguntar a la AI sobre alimentación' }).click();

    const chat = page.getByRole('region', { name: 'Step up AI' });
    await expect(chat.getByTestId('ai-user')).toHaveText('¿Cómo recorto alimentación sin comer peor?');
    await expect(chat.getByTestId('ai-reply').last()).toContainText(/Alimentación: promedio de/);
    await chat.getByRole('button', { name: 'Plan', exact: true }).click();
    await expect(plan.getByText('1 · Tu plan')).toBeVisible();
  });

  test('follow-ups change the last plan: "this month", another term, a category left alone', async ({ page }) => {
    await page.goto('analisis');
    await seedThreeMonths(page);
    await page.goto('analisis/ahorrar?ai=1');
    const chat = page.getByRole('region', { name: 'Step up AI' });
    const input = chat.getByRole('textbox', { name: 'Escribe tu pregunta…' });
    await expect(chat.getByRole('button', { name: '¿Dónde puedo ahorrar más?' })).toBeEnabled();
    const send = async (text: string) => {
      const before = await chat.getByTestId('ai-reply').count();
      await input.fill(text);
      await input.press('Enter');
      await expect(chat.getByTestId('ai-reply')).toHaveCount(before + 1);
      return chat.getByTestId('ai-reply').last();
    };

    await send('Quiero ahorrar 3M en 6 meses');
    // Root's message: it used to get the off-topic answer.
    await expect(await send('No lo quiero en 6 meses si no este mes')).toHaveText(/^Este mes (no )?alcanza|^Sí alcanza este mes|^Alcanza, pero no hoy/);
    await expect(await send('¿y en 1 año?')).toContainText(/necesitas \$\s250\.000 al mes/);
    await expect(await send('sin tocar comida')).toContainText('No toqué Alimentación');
    const cards = chat.getByRole('group', { name: 'Opciones de plan' }).last();
    await expect(cards.getByText(/Alimentación −/)).toHaveCount(0);

    // An amount a month, and just a term.
    await expect(await send('Quiero ahorrar 300 mil al mes por 6 meses')).toContainText(/300\.000 al mes/);
    await expect(await send('¿Cuánto puedo ahorrar en 6 meses?')).toHaveText(/^En 6 meses puedes juntar/);
  });

  test('with the keyboard open the chat fills what is visible, so the page behind does not show', async ({ page }) => {
    // A stand-in for iOS's visual viewport, which shrinks and scrolls when the keyboard opens.
    await page.addInitScript(() => {
      const vv = Object.assign(new EventTarget(), { offsetTop: 0, height: 844, width: 390 });
      Object.defineProperty(window, 'visualViewport', { value: vv });
    });
    await page.goto('analisis');
    await seedThreeMonths(page);
    await page.goto('analisis/ahorrar?ai=1');
    const chat = page.getByRole('region', { name: 'Step up AI' });
    await expect(chat.getByRole('textbox', { name: 'Escribe tu pregunta…' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('hidden');

    await page.evaluate(() => {
      const vv = window.visualViewport as unknown as { offsetTop: number; height: number } & EventTarget;
      vv.offsetTop = 120;
      vv.height = 480;
      vv.dispatchEvent(new Event('resize'));
    });
    await expect.poll(async () => (await chat.boundingBox())?.y).toBe(120);
    expect((await chat.boundingBox())?.height).toBe(480);
    const input = await chat.getByRole('textbox', { name: 'Escribe tu pregunta…' }).boundingBox();
    expect(input!.y + input!.height).toBeLessThanOrEqual(600);
    // iOS's keyboard is see-through: below the chat there is only the backdrop, never the page.
    expect(await page.evaluate(() => document.elementFromPoint(100, 700)?.getAttribute('data-testid'))).toBe('ai-backdrop');

    // Opened straight on the chat: back goes where it came from, not to the plan (Root, 2026-12-11).
    await chat.getByRole('button', { name: 'Análisis', exact: true }).click();
    await expect(page).toHaveURL(/\/analisis$/);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.overflow)).toBe('');
  });

  test('the AI button on Inicio opens the chat over Inicio and comes back to it', async ({ page }) => {
    await page.goto('');
    await page.getByTestId('home-ai').click();
    const chat = page.getByRole('region', { name: 'Step up AI' });
    await expect(chat.getByTestId('ai-welcome')).toBeVisible();
    await chat.getByRole('button', { name: 'Inicio', exact: true }).click();
    await expect(chat).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true });
    test('pull to refresh reloads the page, but not when scrolling the plan or the chat', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'synthetic touch events need Chromium');
      await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
      await page.goto('analisis');
      await seedThreeMonths(page);
      const pull = (selector: string) => page.evaluate((sel) => {
        const el = document.querySelector(sel)!;
        const at = (y: number) => new Touch({ identifier: 1, target: el, clientX: 100, clientY: y });
        el.dispatchEvent(new TouchEvent('touchstart', { touches: [at(150)], bubbles: true }));
        el.dispatchEvent(new TouchEvent('touchmove', { touches: [at(250)], bubbles: true }));
        el.dispatchEvent(new TouchEvent('touchmove', { touches: [at(450)], bubbles: true }));
        el.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true }));
      }, selector);
      const mark = () => page.evaluate(() => { (window as unknown as { pullMark?: number }).pullMark = 1; });
      const marked = () => page.evaluate(() => (window as unknown as { pullMark?: number }).pullMark === 1);

      await page.goto('analisis/ahorrar');
      await expect(page.getByRole('region', { name: 'Ayúdame a ahorrar' })).toBeVisible();
      await mark();
      await pull('#plan-scroll');
      await page.waitForTimeout(400);
      expect(await marked()).toBe(true);

      await page.goto('analisis');
      await expect(page.locator('main')).toBeVisible();
      await mark();
      const reloaded = page.waitForEvent('load');
      await pull('main');
      await reloaded;
      expect(await marked()).toBe(false);
    });
  });
});
