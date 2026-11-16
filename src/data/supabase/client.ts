/**
 * Supabase client. The rest of the app asks isSupabaseConfigured() before
 * using this — without the env vars, the app keeps working 100% locally
 * (Phases 1-12 behavior).
 *
 * IMPORTANT: getSupabase() is async on purpose. @supabase/supabase-js
 * weighs ~240kB — if it were imported statically here, it would end up in
 * the main bundle for ALL users, even those who never configure Supabase.
 * The dynamic import() splits it into its own chunk, which only downloads
 * if this function actually gets called.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { clockedFetch } from './serverClock';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(url && anonKey);
}

/**
 * Where supabase-js keeps the session in localStorage. It is its own default
 * name (`sb-<project>-auth-token`), written out so useSession can read the
 * saved session when renewing it fails for lack of network. Changing it
 * would sign everyone out: their sessions live under this name.
 */
export const SESSION_STORAGE_KEY = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : '';

let client: SupabaseClient | null = null;

/** Throws if called without being configured — always check isSupabaseConfigured() first. */
export async function getSupabase(): Promise<SupabaseClient> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase no esta configurado (faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)');
  }
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(url!, anonKey!, { auth: { storageKey: SESSION_STORAGE_KEY }, global: { fetch: clockedFetch } });
  }
  return client;
}
