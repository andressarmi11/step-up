import { test, expect, type Page } from '@playwright/test';
import { fakeBackend, signIn } from './cloudFake';

/**
 * Dictado v2 on screen (audit 1.3.0 Q-3): the iPhone's home-screen app
 * records with MediaRecorder and the Worker's Whisper (/api/transcribe)
 * writes it. Mic button → recording → "Transcribiendo…" → the text fills
 * Nuevo movimiento; the daily limit and a server error say so; and the
 * microphone is always released.
 *
 * Runs in the cloud-sync project (its name matches CLOUD_SYNC): the recorder
 * needs a signed-in account (the token goes to the Worker).
 */

/** navigator.standalone, a fake microphone and a MediaRecorder that hands back a fixed clip. */
async function fakeRecorder(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__micOpen = 0;
    w.__micReleased = 0;
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const getUserMedia = async () => {
      (w.__micOpen as number)++;
      return { getTracks: () => [{ stop: () => { (w.__micReleased as number)++; } }] };
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    class FakeRecorder {
      static isTypeSupported(t: string) { return t === 'audio/webm'; }
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
        // Speaks for a moment, then stops on its own (silence).
        setTimeout(() => this.stop(), 300);
      }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['fake-audio'], { type: 'audio/webm' }) });
        this.onstop?.();
      }
    }
    w.MediaRecorder = FakeRecorder;
  });
}

/** Answers /api/transcribe; resolves `release` to let the answer go (to see "Transcribiendo…"). */
async function transcribeAnswers(page: Page, status: number, body: unknown) {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const calls: Array<{ auth: string | null; lang: unknown; audio: unknown }> = [];
  await page.route('**/api/transcribe', async (route) => {
    const req = route.request();
    const b = req.postDataJSON() as { lang?: unknown; audio?: unknown };
    calls.push({ auth: req.headers().authorization ?? null, lang: b.lang, audio: b.audio });
    await gate;
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { calls, release };
}

async function openNew(page: Page) {
  const skipTour = page.getByRole('dialog', { name: 'Recorrido de bienvenida' }).getByRole('button', { name: 'Omitir' });
  if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto' });
  await expect(sheet).toBeVisible();
  return sheet;
}

const released = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __micOpen: number; __micReleased: number };
  return w.__micOpen > 0 && w.__micOpen === w.__micReleased;
});

test('records, shows "Transcribiendo…" and fills the sheet with what Whisper wrote', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, []);
  const page = await context.newPage();
  await fakeRecorder(page);
  const api = await transcribeAnswers(page, 200, { text: ' veinte mil de almuerzo ' });
  await signIn(page);
  const sheet = await openNew(page);

  await sheet.getByRole('button', { name: 'Dictar el movimiento' }).click();
  await expect(sheet.getByTestId('move-heard')).toContainText('Transcribiendo…');
  await expect.poll(() => api.calls.length).toBe(1);
  expect(api.calls[0]!.auth).toMatch(/^Bearer .+/);
  expect(api.calls[0]!.lang).toBe('es');
  expect(typeof api.calls[0]!.audio).toBe('string');
  api.release();

  await expect(sheet.getByTestId('move-heard')).toContainText('veinte mil de almuerzo');
  await expect(sheet.getByLabel('Valor', { exact: true })).toHaveValue(/20/);
  await expect(sheet.getByPlaceholder('¿En qué fue? ej. Almuerzo')).toHaveValue(/almuerzo/i);
  await expect(sheet.getByRole('button', { name: 'Dictar el movimiento' })).toBeVisible();
  await expect.poll(() => released(page)).toBe(true);
  await context.close();
});

test('the daily limit (429) says so and offers the keyboard; the mic is released', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, []);
  const page = await context.newPage();
  await fakeRecorder(page);
  const api = await transcribeAnswers(page, 429, { limit: 'user' });
  api.release();
  await signIn(page);
  const sheet = await openNew(page);

  await sheet.getByRole('button', { name: 'Dictar el movimiento' }).click();
  await expect(sheet.getByTestId('move-heard')).toContainText('Hoy ya usaste todos los dictados. Escríbelo y listo.');
  await expect(sheet.getByLabel(/dicta con el teclado/)).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Dictar el movimiento' })).toBeVisible();
  await expect.poll(() => released(page)).toBe(true);
  await context.close();
});

test('a server error (500) says it could not listen; the mic is released', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-CO', viewport: { width: 390, height: 844 } });
  await fakeBackend(context, []);
  const page = await context.newPage();
  await fakeRecorder(page);
  const api = await transcribeAnswers(page, 500, { error: 'server' });
  api.release();
  await signIn(page);
  const sheet = await openNew(page);

  await sheet.getByRole('button', { name: 'Dictar el movimiento' }).click();
  await expect(sheet.getByTestId('move-heard')).toContainText('No pude escuchar. Escríbelo y listo.');
  await expect(sheet.getByRole('button', { name: 'Dictar el movimiento' })).toBeVisible();
  await expect.poll(() => released(page)).toBe(true);
  await context.close();
});
