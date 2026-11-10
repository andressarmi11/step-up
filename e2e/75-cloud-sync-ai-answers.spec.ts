import { test, expect, type Page } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';
import { seedThreeMonths } from './savingsSeed';

/**
 * Step up AI with the model (audit 1.3.0 Q-4): "Un Step up AI más listo"
 * asks once; "Acepto" records consent ai.1 and open questions go to
 * /api/assistant, answered with the "Con IA" footer; a 429 falls back to
 * the rules with the limit note; "Ahora no" sends nothing; and Ajustes ›
 * Tus datos turns it on later (recording the consent then).
 *
 * Runs in the cloud-sync project (its name matches CLOUD_SYNC): it needs a
 * signed-in account. The bubble only shows over Análisis with data, so three
 * months are seeded first.
 */

type Answer = { status: number; body: unknown };

/** Answers /api/assistant with the queued answers, in order; counts the calls. */
async function assistantAnswers(page: Page, answers: Answer[]) {
  const calls: unknown[] = [];
  await page.route('**/api/assistant', async (route) => {
    const req = route.request();
    calls.push({ auth: req.headers().authorization ?? null, ...(req.postDataJSON() as object) });
    const a = answers[Math.min(calls.length - 1, answers.length - 1)] ?? { status: 500, body: {} };
    await route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body) });
  });
  return calls;
}

async function openChat(page: Page) {
  await page.goto('analisis');
  const skipTour = page.getByRole('dialog', { name: 'Recorrido de bienvenida' }).getByRole('button', { name: 'Omitir' });
  if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
  await page.getByRole('button', { name: 'Abrir Step up AI' }).click();
  const chat = page.getByRole('region', { name: 'Step up AI' });
  await expect(chat.getByTestId('ai-welcome')).toBeVisible();
  return chat;
}

async function ask(chat: ReturnType<Page['getByRole']>, text: string) {
  await chat.getByLabel('Escribe tu pregunta…').fill(text);
  await chat.getByRole('button', { name: 'Enviar' }).click();
}

const aiConsents = (consents: Array<Record<string, unknown>>) => consents.filter((c) => c.version === 'ai.2');

test('"Acepto": consent ai.2, the model answers with its footer, and a 429 falls back to the rules', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { consents } = await fakeBackend(context, []);
  const page = await context.newPage();
  const calls = await assistantAnswers(page, [
    { status: 200, body: { text: 'Vas **bien** este mes.' } },
    { status: 429, body: { limit: 'user' } },
  ]);
  await signIn(page);
  await seedThreeMonths(page);
  const chat = await openChat(page);

  const consent = chat.getByTestId('ai-cloud-consent');
  await expect(consent).toContainText('Un Step up AI más listo');
  // Short first: the four points wait behind "Saber más".
  await expect(consent.getByText(/Ni Cloudflare ni Anthropic entrenan/)).toHaveCount(0);
  await consent.getByRole('button', { name: 'Saber más' }).click();
  await expect(consent.getByText(/Ni Cloudflare ni Anthropic entrenan/)).toBeVisible();
  await consent.getByRole('button', { name: 'Acepto, activar' }).click();
  await expect(consent).toBeHidden();
  await expect.poll(() => aiConsents(consents).length).toBe(1);
  expect(aiConsents(consents)[0]).toMatchObject({ adult: true });

  await ask(chat, '¿Cómo voy con mi plata?');
  await expect(chat.getByText('Vas bien este mes.')).toBeVisible();
  await expect(chat.locator('b', { hasText: 'bien' })).toBeVisible();
  await expect(chat.getByText(/^Con IA · /)).toHaveCount(1);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ auth: expect.stringMatching(/^Bearer .+/), language: 'es' });

  // Out of quota: the rules answer, with the note, and no "Con IA" footer on it.
  await ask(chat, 'Dame un resumen de mis finanzas');
  await expect(chat.getByText(/mientras tanto te respondo lo básico/)).toBeVisible();
  await expect(chat.getByText(/^Con IA · /)).toHaveCount(1);
  expect(calls).toHaveLength(2);
  await expect(chat.getByTestId('ai-cloud-consent')).toHaveCount(0);
  await context.close();
});

test('"Ahora no" sends nothing; Ajustes › Step up AI turns it on and records the consent', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  const { consents } = await fakeBackend(context, []);
  const page = await context.newPage();
  const calls = await assistantAnswers(page, [{ status: 200, body: { text: 'Respuesta del modelo.' } }]);
  await signIn(page);
  await seedThreeMonths(page);
  let chat = await openChat(page);

  await chat.getByTestId('ai-cloud-consent').getByRole('button', { name: 'Ahora no' }).click();
  await expect(chat.getByTestId('ai-cloud-consent')).toBeHidden();
  await ask(chat, '¿Cómo voy con mi plata?');
  await expect(chat.getByTestId('ai-reply').last()).toBeVisible();
  // The rules answered on the phone: nothing went out, no consent recorded.
  await expect(chat.getByText(/^Con IA · /)).toHaveCount(0);
  expect(calls).toHaveLength(0);
  expect(aiConsents(consents)).toHaveLength(0);

  await page.goto('ajustes/ai');
  const cloudSwitch = page.getByRole('switch', { name: 'Respuestas con IA' });
  await expect(cloudSwitch).toHaveAttribute('aria-checked', 'false');
  await cloudSwitch.click();
  await expect(cloudSwitch).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => aiConsents(consents).length).toBe(1);

  chat = await openChat(page);
  await expect(chat.getByTestId('ai-cloud-consent')).toHaveCount(0);
  await ask(chat, 'Dame un resumen de mis finanzas');
  await expect(chat.getByText('Respuesta del modelo.')).toBeVisible();
  expect(calls).toHaveLength(1);
  await context.close();
});
