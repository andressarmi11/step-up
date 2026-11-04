import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const body = { snapshot: 'Moneda: COP', history: [{ role: 'user', text: '¿Cómo voy?' }], language: 'es' };
const post = (b: unknown = body, auth = 'Bearer tok') =>
  new Request('https://stepup-finance.com/api/assistant', { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(b) });

function env(run: (model: string) => Promise<unknown>) {
  return {
    ASSETS: { fetch: vi.fn(async () => new Response('asset')) },
    AI: { run: vi.fn(run) },
    SUPABASE_URL: 'https://x.supabase.co',
    SUPABASE_ANON_KEY: 'anon',
  };
}
const quota = (answer: string, status = 200) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(answer), { status })));

afterEach(() => vi.unstubAllGlobals());

describe('worker /api/assistant', () => {
  it('other paths are the app files', async () => {
    const e = env(async () => ({}));
    const r = await worker.fetch(new Request('https://stepup-finance.com/analisis'), e);
    expect(await r.text()).toBe('asset');
  });

  it('answers with the first model that gives text', async () => {
    quota('ok');
    const e = env(async (m) => (m.includes('gpt-oss') ? { choices: [{ message: { content: 'Vas bien' } }] } : {}));
    const r = await worker.fetch(post(), e);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ text: 'Vas bien' });
  });

  it('falls back to the second model when the first fails', async () => {
    quota('ok');
    const e = env(async (m) => { if (m.includes('gpt-oss')) throw new Error('down'); return { response: 'Desde Llama' }; });
    expect(await (await worker.fetch(post(), e)).json()).toMatchObject({ text: 'Desde Llama' });
  });

  it('no token, a bad body, or no quota: no model call', async () => {
    const e = env(async () => ({ response: 'x' }));
    expect((await worker.fetch(post(body, ''), e)).status).toBe(401);
    quota('ok');
    expect((await worker.fetch(post({ snapshot: 1 }), e)).status).toBe(400);
    quota('user');
    const r = await worker.fetch(post(), e);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ limit: 'user' });
    quota('', 401);
    expect((await worker.fetch(post(), e)).status).toBe(401);
    expect(e.AI.run).not.toHaveBeenCalled();
  });

  it('both models down: tells the app to use its rules', async () => {
    quota('ok');
    const e = env(async () => { throw new Error('neurons'); });
    const r = await worker.fetch(post(), e);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ limit: 'global' });
  });
});
