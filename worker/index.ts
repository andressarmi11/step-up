/**
 * The "step-up" Worker: the app's static files, plus POST /api/assistant
 * (Step up AI con modelo, 1.3.0). Workers AI on the free plan: 10.000
 * neurons a day for everyone; Supabase's ai_take_quota() keeps each person
 * to 10 answers a day and everyone to 60, under that. Nothing is stored here.
 */
import Anthropic from '@anthropic-ai/sdk';
import { LLM_MODELS, llmMessages, llmText, needsClaude, parseLlmRequest, type LlmRequest } from '../src/domain/savings/chat/llm';

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  AI: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  /** Optional secret (`npx wrangler secret put ANTHROPIC_API_KEY`): Claude answers the complex questions (needsClaude), Workers AI the rest and as backup. */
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
    max_tokens: 2048,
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
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' },
  });

async function takeQuota(env: Env, auth: string): Promise<string> {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/ai_take_quota`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: auth, 'content-type': 'application/json' },
    body: '{}',
  });
  if (r.status === 401 || r.status === 403) return 'auth';
  if (!r.ok) throw new Error(`quota ${r.status}`);
  return String(await r.json());
}

async function assistant(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'authorization, content-type' } });
  }
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'auth' }, 401);
  const req = parseLlmRequest(await request.json().catch(() => null));
  if (!req) return json({ error: 'bad request' }, 400);

  const quota = await takeQuota(env, auth);
  if (quota === 'auth') return json({ error: 'auth' }, 401);
  if (quota !== 'ok') return json({ limit: quota }, 429);

  if (env.ANTHROPIC_API_KEY && needsClaude(req)) {
    try {
      const text = await askClaude(env, req);
      if (text) return json({ text, model: 'claude-haiku-5-5' });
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/assistant') {
      try {
        return await assistant(request, env);
      } catch (e) {
        console.error('assistant', e instanceof Error ? e.message : e);
        return json({ error: 'server' }, 502);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
