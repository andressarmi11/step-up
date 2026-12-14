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

  const deep = { ...body, history: [{ role: 'user', text: 'Tengo una deuda de 8 millones en la tarjeta y 3 millones ahorrados. ¿Pago la deuda o invierto en un CDT? ¿Qué harías?' }] };
  const claudeOk = () => new Response(JSON.stringify({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', stop_sequence: null,
    content: [{ type: 'text', text: 'Hola desde Claude' }], usage: { input_tokens: 10, output_tokens: 5 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  /** Supabase quotas by RPC name, Anthropic by host. */
  function stub(claudeQuota: string, claude: () => Response = claudeOk) {
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url instanceof Request ? url.url : url);
      if (u.includes('anthropic.com')) return claude();
      return new Response(JSON.stringify(u.includes('claude_take_quota') ? claudeQuota : 'ok'), { status: 200 });
    });
    vi.stubGlobal('fetch', f);
    return f;
  }
  const calledAnthropic = (f: ReturnType<typeof stub>) => f.mock.calls.some(([u]) => String(u instanceof Request ? u.url : u).includes('anthropic.com'));

  it('with ANTHROPIC_API_KEY, a simple question stays on the free models', async () => {
    const f = stub('ok');
    const e = { ...env(async () => ({ response: 'Desde Workers AI' })), ANTHROPIC_API_KEY: 'sk-test' };
    expect(await (await worker.fetch(post(), e)).json()).toMatchObject({ text: 'Desde Workers AI' });
    expect(calledAnthropic(f)).toBe(false);
  });

  it('with ANTHROPIC_API_KEY, Claude answers the complex ones; if it fails, Workers AI', async () => {
    stub('ok');
    const e = { ...env(async () => ({ response: 'Desde Workers AI' })), ANTHROPIC_API_KEY: 'sk-test' };
    expect(await (await worker.fetch(post(deep), e)).json()).toMatchObject({ text: 'Hola desde Claude', model: 'claude-haiku-5-5' });
    expect(e.AI.run).not.toHaveBeenCalled();

    stub('ok', () => new Response('{"type":"error","error":{"type":"overloaded_error","message":"x"}}', { status: 529 }));
    expect(await (await worker.fetch(post(deep), e)).json()).toMatchObject({ text: 'Desde Workers AI' });
  });

  it('past Claude\'s own cap (day or month), Workers AI answers and Anthropic is not called', async () => {
    const f = stub('global');
    const e = { ...env(async () => ({ response: 'Desde Workers AI' })), ANTHROPIC_API_KEY: 'sk-test' };
    expect(await (await worker.fetch(post(deep), e)).json()).toMatchObject({ text: 'Desde Workers AI' });
    expect(calledAnthropic(f)).toBe(false);
  });
});

describe('worker /api/transcribe', () => {
  const tx = (b: unknown, auth = 'Bearer tok') =>
    new Request('https://stepup-finance.com/api/transcribe', { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(b) });

  it('transcribes with Whisper turbo, its own quota, Spanish hint', async () => {
    quota('ok');
    const e = env(async () => ({ text: ' gasté 20 mil en almuerzo ' }));
    const r = await worker.fetch(tx({ audio: 'AAAA', lang: 'es' }), e);
    expect(await r.json()).toEqual({ text: 'gasté 20 mil en almuerzo' });
    expect(e.AI.run).toHaveBeenCalledWith('@cf/openai/whisper-large-v3-turbo', expect.objectContaining({ audio: 'AAAA', language: 'es' }));
    expect(String((fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0])).toContain('dictation_take_quota');
  });

  it('falls back to the original Whisper with bytes', async () => {
    quota('ok');
    const e = env(async (m) => { if (m.includes('turbo')) throw new Error('down'); return { text: 'hola' }; });
    expect(await (await worker.fetch(tx({ audio: 'AAAA' }), e)).json()).toEqual({ text: 'hola' });
    expect(e.AI.run).toHaveBeenLastCalledWith('@cf/openai/whisper', { audio: [0, 0, 0] });
  });

  it('429 with the limit when the quota is spent; 401 without session; 400 on junk', async () => {
    quota('user');
    const e = env(async () => ({ text: 'x' }));
    const r = await worker.fetch(tx({ audio: 'AAAA' }), e);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ limit: 'user' });
    expect((await worker.fetch(tx({ audio: 'AAAA' }, ''), e)).status).toBe(401);
    expect((await worker.fetch(tx({ audio: '<script>' }), e)).status).toBe(400);
    expect(e.AI.run).not.toHaveBeenCalled();
  });
});

describe('worker /api/error and the /api guards (audit OPS-5, SEC-5)', () => {
  const report = (b: unknown, headers: Record<string, string> = {}) =>
    new Request('https://stepup-finance.com/api/error', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof b === 'string' ? b : JSON.stringify(b) });
  const ok = { kind: 'render', message: 'Cannot read properties of undefined', stack: 'at Home (Home.tsx)', version: '1.31.1', platform: 'web', route: '/movimientos' };

  it('logs an allowed report and answers 204, with no model or database call', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const e = env(async () => ({}));
    const r = await worker.fetch(report(ok), e);
    expect(r.status).toBe(204);
    expect(log).toHaveBeenCalledWith('app-error', JSON.stringify(ok));
    expect(f).not.toHaveBeenCalled();
    expect(e.AI.run).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('refuses fields it does not expect, long ones, non-strings and junk', async () => {
    const e = env(async () => ({}));
    expect((await worker.fetch(report({ ...ok, email: 'a@b.co' }), e)).status).toBe(400);
    expect((await worker.fetch(report({ ...ok, amount: 35000 }), e)).status).toBe(400);
    expect((await worker.fetch(report({ ...ok, message: 'x'.repeat(301) }), e)).status).toBe(400);
    expect((await worker.fetch(report({ kind: 'render' }), e)).status).toBe(400);
    expect((await worker.fetch(report('not json'), e)).status).toBe(400);
    expect((await worker.fetch(report([ok]), e)).status).toBe(400);
    expect((await worker.fetch(new Request('https://stepup-finance.com/api/error'), e)).status).toBe(405);
  });

  it('413 for a big report and for any /api body declared over the cap', async () => {
    const e = env(async () => ({ response: 'x' }));
    expect((await worker.fetch(report({ ...ok, stack: 'x'.repeat(5000) }), e)).status).toBe(413);
    const big = new Request('https://stepup-finance.com/api/assistant', { method: 'POST', headers: { authorization: 'Bearer tok', 'content-length': '300000' }, body: '{}' });
    expect((await worker.fetch(big, e)).status).toBe(413);
    expect(e.AI.run).not.toHaveBeenCalled();
  });

  it('413 for a body sent in chunks, without content-length, past the cap (audit 2026-12-14, SEC-2)', async () => {
    const e = env(async () => ({ response: 'x' }));
    const chunk = new TextEncoder().encode('x'.repeat(64 * 1024));
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) { if (sent++ < 20) c.enqueue(chunk); else c.close(); },
    });
    for (const path of ['assistant', 'transcribe']) {
      sent = 0;
      const body = path === 'assistant' ? stream : new ReadableStream<Uint8Array>({ pull(c) { if (sent++ < 20) c.enqueue(chunk); else c.close(); } });
      const r = new Request(`https://stepup-finance.com/api/${path}`, { method: 'POST', headers: { authorization: 'Bearer tok' }, body, duplex: 'half' } as RequestInit);
      expect(r.headers.get('content-length')).toBeNull();
      expect((await worker.fetch(r, e)).status).toBe(413);
    }
    expect(sent).toBeLessThan(20);
    expect(e.AI.run).not.toHaveBeenCalled();
  });

  it('sends no CORS header: other sites cannot call the API', async () => {
    quota('ok');
    const e = env(async () => ({ response: 'Hola' }));
    const r = await worker.fetch(post(), e);
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
    const pre = await worker.fetch(new Request('https://stepup-finance.com/api/assistant', { method: 'OPTIONS' }), e);
    expect(pre.headers.get('access-control-allow-origin')).toBeNull();
  });
});
