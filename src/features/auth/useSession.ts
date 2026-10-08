import { useEffect, useState } from 'react';
import type { AuthError, Session } from '@supabase/supabase-js';
import { getSupabase, isSupabaseConfigured, SESSION_STORAGE_KEY } from '@/data/supabase/client';

export type SessionState = { loading: boolean; session: Session | null };

/**
 * The session to show after loading it. supabase-js answers "no session"
 * both when the account really signed out and when it couldn't renew an
 * expired token because there was no network (iPhone waking the app, the
 * subway, airplane mode). In that second case the session is still saved
 * and supabase-js renews it on its own once the network is back; showing
 * the sign-in screen meanwhile looked exactly like being signed out, and
 * signing in again is what people did. So a network failure keeps the
 * saved session. Pure, so it can be tested.
 */
export function sessionAfterLoad(
  session: Session | null,
  error: Pick<AuthError, 'name'> | null,
  saved: Session | null,
): Session | null {
  if (session) return session;
  if (error?.name === 'AuthRetryableFetchError' && saved?.refresh_token) return saved;
  return null;
}

function savedSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

/** If Supabase isn't configured, it resolves right away as "no session, not loading". */
export function useSession(): SessionState {
  // A saved session opens the app right away. Waiting for supabase-js
  // meant a blank screen while it renewed an expired token, and with a bad
  // network it keeps retrying for up to 30 s before giving up.
  const [state, setState] = useState<SessionState>(() => {
    if (!isSupabaseConfigured()) return { loading: false, session: null };
    const saved = savedSession();
    return saved?.refresh_token ? { loading: false, session: saved } : { loading: true, session: null };
  });

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let unsubscribe: (() => void) | undefined;
    // An event after the load (signed in, renewed, signed out) is newer
    // than what getSession() answers, if that one arrives late.
    let changed = false;

    void getSupabase().then((supabase) => {
      supabase.auth.getSession().then(({ data, error }) => {
        if (changed) return;
        setState({ loading: false, session: sessionAfterLoad(data.session, error, savedSession()) });
      });

      const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
        // INITIAL_SESSION is the same load as getSession() above, but it
        // comes as null on a network failure without saying why.
        if (event === 'INITIAL_SESSION') return;
        changed = true;
        setState({ loading: false, session });
      });
      unsubscribe = () => subscription.subscription.unsubscribe();
    });

    return () => unsubscribe?.();
  }, []);

  return state;
}
