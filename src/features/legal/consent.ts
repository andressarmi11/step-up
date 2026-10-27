import type { SupabaseClient } from '@supabase/supabase-js';
import { IS_NATIVE } from '@/lib/native';
import { CONSENT_VERSION } from './documents';

/**
 * Proof of the authorisation (Decreto 1377 de 2013): which version of the
 * terms and privacy policy each account accepted, when, and that it said it
 * is 18 or older. Rows live in public.consents (0042), insert-only.
 *
 * Sign-up sends the same fields as user metadata and a trigger on
 * auth.users writes the row, because with email confirmation there is no
 * session yet to insert it. Everyone else accepts in ConsentGate.
 */

function platform(): 'web' | 'android' | 'ios' {
  if (!IS_NATIVE) return 'web';
  return /android/i.test(navigator.userAgent) ? 'android' : 'ios';
}

function row() {
  return {
    version: CONSENT_VERSION,
    adult: true,
    platform: platform(),
    app_version: import.meta.env.VITE_APP_VERSION as string,
  };
}

/** For supabase.auth.signUp's options.data. */
export function consentMetadata() {
  const r = row();
  return { consent_version: r.version, consent_adult: r.adult, consent_platform: r.platform, consent_app_version: r.app_version };
}

const cacheKey = (uid: string) => `stepup.consent:${uid}`;

/**
 * Has this account accepted the current version? Remembered per device once
 * it has. Any error (offline, table not there yet) counts as yes: the app
 * must never lock someone out over a failed check; it asks again next time.
 */
export async function hasConsented(supabase: SupabaseClient, uid: string): Promise<boolean> {
  try { if (localStorage.getItem(cacheKey(uid)) === CONSENT_VERSION) return true; } catch { /* private mode */ }
  const { data, error } = await supabase.from('consents').select('id').eq('version', CONSENT_VERSION).limit(1);
  if (error) return true;
  if (data.length) remember(uid);
  return data.length > 0;
}

export async function recordConsent(supabase: SupabaseClient, uid: string): Promise<void> {
  const { error } = await supabase.from('consents').insert({ user_id: uid, ...row() });
  if (error) throw error;
  remember(uid);
}

function remember(uid: string) {
  try { localStorage.setItem(cacheKey(uid), CONSENT_VERSION); } catch { /* asks again next time */ }
}
