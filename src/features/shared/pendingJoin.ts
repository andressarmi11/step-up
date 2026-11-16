import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * An invite link (/u/:code) opened before signing in: the code waits in
 * localStorage. Apart from JoinScreen so the app shell doesn't load the
 * screen itself (audit FE-10).
 */
export const KEY = 'stepup.pendingJoin';
export const CODE_RE = /^[A-Za-z0-9]{6,12}$/;

/** At start-up, before the sign-in screen can take the URL's place. */
export function rememberPendingJoin(): void {
  try {
    const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
    const m = window.location.pathname.match(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}u/([^/]+)/?$`));
    if (m?.[1] && CODE_RE.test(m[1])) localStorage.setItem(KEY, m[1]);
  } catch { /* no storage: the link still works when already signed in */ }
}

function takePending(): string | null {
  try {
    const code = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    return code && CODE_RE.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** In the app shell: after signing in somewhere else, go back to the invite. */
export function usePendingJoin(): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith('/u/')) return;
    const code = takePending();
    if (code) navigate(`/u/${code}`, { replace: true });
    // Only once, when the shell first mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

