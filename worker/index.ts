/**
 * The "step-up" Worker: the app's static files, plus POST /api/assistant
 * (Step up AI con modelo, 1.3.0). Workers AI on the free plan: 10.000
 * neurons a day for everyone; Supabase's ai_take_quota() keeps each person
 * to 8 answers a day and everyone to 30, under that. Nothing is stored here.
 *
 * No CORS headers: the web app calls from its own origin and the
 * Android/iOS app through CapacitorHttp, so no other site gets to use these
 * routes with a stolen token (audit SEC-5).
 */
import Anthropic from '@anthropic-ai/sdk';
import { LLM_MODELS, llmMessages, llmText, needsClaude, parseLlmRequest, type LlmRequest } from '../src/domain/savings/chat/llm';

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  AI: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  /**
   * Optional secret (`npx wrangler secret put ANTHROPIC_API_KEY`): Claude
   * answers the complex questions (needsClaude) within its own quota
   * (claude_take_quota, 0052); Workers AI the rest and as backup.
   */
  ANTHROPIC_API_KEY?: string;
}

/** Claude Haiku 5.5, when the key is set. '' on refusal or no text: the free models take over. */
async function askClaude(env: Env, req: LlmRequest): Promise<string> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 20_000 });
  const [system, ...rest] = llmMessages(req);
  const messages: Anthropic.MessageParam[] = rest
    .filter((m): m is { role: 'user' | 'assistant'; content: string } => m.role !== 'system');
  while (messages[0]?.role === 'assistant') messages.shift();
  const response = await client.messages.create({
    model: 'claude-haiku-5-5',
    // Short answers: the prepaid credit lasts longer.
    max_tokens: 1024,
    output_config: { effort: 'low' },
    system: system!.content,
    messages,
  });
  if (response.stop_reason === 'refusal') return '';
  return response.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

async function takeQuota(env: Env, auth: string, fn = 'ai_take_quota'): Promise<string> {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: auth, 'content-type': 'application/json' },
    body: '{}',
  });
  if (r.status === 401 || r.status === 403) return 'auth';
  if (!r.ok) throw new Error(`quota ${r.status}`);
  return String(await r.json());
}

async function assistant(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'auth' }, 401);
  const raw = await readJson(request, MAX_BODY);
  if (raw === TOO_BIG) return json({ error: 'too large' }, 413);
  const req = parseLlmRequest(raw);
  if (!req) return json({ error: 'bad request' }, 400);

  const quota = await takeQuota(env, auth);
  if (quota === 'auth') return json({ error: 'auth' }, 401);
  if (quota !== 'ok') return json({ limit: quota }, 429);

  if (env.ANTHROPIC_API_KEY && needsClaude(req)) {
    try {
      // Its own cap (per person, per day, per month): past it, Workers AI answers.
      if ((await takeQuota(env, auth, 'claude_take_quota')) === 'ok') {
        const text = await askClaude(env, req);
        if (text) return json({ text, model: 'claude-haiku-5-5' });
      }
    } catch (e) {
      console.error('claude', e instanceof Anthropic.APIError ? e.status : e instanceof Error ? e.message : e);
    }
  }
  const messages = llmMessages(req);
  for (const model of LLM_MODELS) {
    try {
      const text = llmText(await env.AI.run(model, { messages, max_tokens: 1200, temperature: 0.6 }));
      if (text) return json({ text, model });
    } catch (e) {
      console.error('workers-ai', model, e instanceof Error ? e.message : e);
    }
  }
  // Out of neurons or both models down: the app answers with its rules.
  return json({ limit: 'global' }, 429);
}

/** Whisper turbo first (base64, Spanish/English hint); the original Whisper (bytes) as backup. */
const WHISPER = '@cf/openai/whisper-large-v3-turbo';
const WHISPER_BACKUP = '@cf/openai/whisper';
/** About 37 s at 32 kbps, twice what the app records (15 s): keeps a dictation under ~30 neurons. */
const MAX_AUDIO_B64 = 200_000;

/**
 * POST /api/transcribe {audio: base64, lang: 'es' | 'en'} → {text}.
 * The iPhone's home-screen app can't use the browser's speech recognition,
 * so it records and sends the clip here (dictado v2). Its own daily quota
 * (dictation_take_quota). Nothing is stored.
 */
async function transcribe(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'auth' }, 401);
  const raw = await readJson(request, MAX_BODY);
  if (raw === TOO_BIG) return json({ error: 'too large' }, 413);
  const body = raw as { audio?: unknown; lang?: unknown } | null;
  const audio = typeof body?.audio === 'string' ? body.audio : '';
  if (!audio || audio.length > MAX_AUDIO_B64 || !/^[A-Za-z0-9+/=]+$/.test(audio)) return json({ error: 'bad request' }, 400);
  const language = body?.lang === 'en' ? 'en' : 'es';

  const quota = await takeQuota(env, auth, 'dictation_take_quota');
  if (quota === 'auth') return json({ error: 'auth' }, 401);
  if (quota !== 'ok') return json({ limit: quota }, 429);

  const textOf = (r: unknown) => (typeof (r as { text?: unknown })?.text === 'string' ? (r as { text: string }).text.trim() : '');
  try {
    return json({ text: textOf(await env.AI.run(WHISPER, { audio, language, task: 'transcribe', vad_filter: true })) });
  } catch (e) {
    console.error('whisper', e instanceof Error ? e.message : e);
  }
  try {
    const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
    return json({ text: textOf(await env.AI.run(WHISPER_BACKUP, { audio: [...bytes] })) });
  } catch (e) {
    console.error('whisper-backup', e instanceof Error ? e.message : e);
  }
  return json({ limit: 'global' }, 429);
}

/** The most any /api body may weigh: a dictation clip plus its JSON. */
const MAX_BODY = MAX_AUDIO_B64 + 1024;
const MAX_ERROR_BODY = 4096;

/** Refused before reading: the length the client declared is over the cap. */
function tooBig(request: Request, max: number): boolean {
  const n = Number(request.headers.get('content-length') ?? 0);
  return Number.isFinite(n) && n > max;
}

/**
 * The body as JSON, read up to `max` bytes (audit 2026-12-14, SEC-2): a body
 * sent in chunks (no content-length) is cut off at the cap instead of being
 * read whole first. TOO_BIG over the cap, null when it isn't JSON.
 */
const TOO_BIG = Symbol('too big');
async function readJson(request: Request, max: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return TOO_BIG;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

/** The fields a report may carry, and how long each may be. Anything else is refused. */
const ERROR_FIELDS: Record<string, number> = { kind: 12, message: 300, stack: 1200, version: 20, platform: 10, route: 120 };

/**
 * POST /api/error: the app reports a crash (ErrorBoundary) or an unhandled
 * promise rejection, at most once per session and kind (src/lib/reportError.ts).
 * It only goes to the Worker's logs (Workers Logs, free): no amounts,
 * concepts, email or ids — the app strips them before sending — and this
 * refuses any field it does not expect (audit OPS-5).
 */
async function reportError(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (tooBig(request, MAX_ERROR_BODY)) return json({ error: 'too large' }, 413);
  const raw = await request.text();
  if (raw.length > MAX_ERROR_BODY) return json({ error: 'too large' }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: 'bad request' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad request' }, 400);
  const entries = Object.entries(body as Record<string, unknown>);
  const ok = entries.length > 0 && entries.every(([k, v]) => k in ERROR_FIELDS && typeof v === 'string' && v.length <= ERROR_FIELDS[k]!);
  if (!ok || typeof (body as { message?: unknown }).message !== 'string') return json({ error: 'bad request' }, 400);
  console.error('app-error', JSON.stringify(body));
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') && tooBig(request, MAX_BODY)) return json({ error: 'too large' }, 413);
    if (url.pathname === '/api/error') return reportError(request);
    if (url.pathname === '/api/assistant') {
      try {
        return await assistant(request, env);
      } catch (e) {
        console.error('assistant', e instanceof Error ? e.message : e);
        return json({ error: 'server' }, 502);
      }
    }
    if (url.pathname === '/api/transcribe') {
      try {
        return await transcribe(request, env);
      } catch (e) {
        console.error('transcribe', e instanceof Error ? e.message : e);
        return json({ error: 'server' }, 502);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
