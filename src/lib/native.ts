/**
 * The Android/iOS app (Capacitor, docs/APP_NATIVA.md). The same web build,
 * made with VITE_NATIVE=1 and served from inside the app at
 * https://stepup-finance.com (capacitor.config.json), so sign-in, Turnstile
 * and the invite links see the real domain.
 */
export const IS_NATIVE = import.meta.env.VITE_NATIVE === '1';

const HANDLED_KEY = 'stepup.nativeLinkHandled';

/**
 * A stepup-finance.com link that opened the app (an invite /u/<code>, the
 * sign-up or new-password email): load it as a full page, so the router
 * resolves the path and supabase-js reads the session from the #hash.
 */
function openLink(url: string) {
  let link: URL;
  try { link = new URL(url); } catch { return; }
  if (link.host !== 'stepup-finance.com') return;
  // The launch link stays the same after the reload below: open it once.
  try {
    if (sessionStorage.getItem(HANDLED_KEY) === url) return;
    sessionStorage.setItem(HANDLED_KEY, url);
  } catch { /* no storage: worst case it opens again */ }
  // One leading slash: '//evil.com' would be read as another host.
  const target = '/' + link.pathname.replace(/^[/\\]+/, '') + link.search + link.hash;
  const samePage = link.pathname + link.search === window.location.pathname + window.location.search;
  window.location.assign(target);
  // Only the #hash changed: assign() doesn't reload, supabase-js wouldn't see it.
  if (samePage) window.location.reload();
}

export async function listenToAppLinks(): Promise<void> {
  if (!IS_NATIVE) return;
  const { App } = await import('@capacitor/app');
  void App.addListener('appUrlOpen', ({ url }) => openLink(url));
  const launch = await App.getLaunchUrl();
  if (launch?.url) openLink(launch.url);
}
