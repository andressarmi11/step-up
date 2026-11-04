import { getSupabase, isSupabaseConfigured } from '@/data/supabase/client';
import type { LlmRequest } from '@/domain/savings/chat/llm';
import { IS_NATIVE } from '@/lib/native';

/** The Worker's route (worker/index.ts). The Android/iOS app serves its files from the same domain, so it calls it natively. */
const PATH = '/api/assistant';
const ORIGIN = 'https://stepup-finance.com';
const TIMEOUT_MS = 25_000;

export type LlmAnswer = { text: string } | { limit: 'user' | 'global' } | null;

/** The signed-in user's token, or null (no account: the rules answer). */
export async function accessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await getSupabase();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/**
 * Asks Step up AI's model. Null on anything unexpected (offline, timeout,
 * server error): the caller answers with the rules, so the chat never shows
 * a technical error.
 */
export async function askLlm(req: LlmRequest, token: string): Promise<LlmAnswer> {
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  try {
    let status: number;
    let body: unknown;
    if (IS_NATIVE) {
      // A WebView fetch to stepup-finance.com would be served from the app's
      // own files; CapacitorHttp goes out to the network.
      const { CapacitorHttp } = await import('@capacitor/core');
      const r = await CapacitorHttp.post({ url: `${ORIGIN}${PATH}`, headers, data: req, connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
      status = r.status;
      body = r.data;
    } else {
      const r = await fetch(PATH, { method: 'POST', headers, body: JSON.stringify(req), signal: AbortSignal.timeout(TIMEOUT_MS) });
      status = r.status;
      body = await r.json().catch(() => null);
    }
    const b = (body ?? {}) as { text?: unknown; limit?: unknown };
    if (status === 200 && typeof b.text === 'string' && b.text.trim()) return { text: b.text.trim() };
    if (status === 429) return { limit: b.limit === 'user' ? 'user' : 'global' };
    return null;
  } catch {
    return null;
  }
}
