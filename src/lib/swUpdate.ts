/**
 * Registers the service worker at start, on every screen (login and legal
 * included), in 'prompt' mode: a new deploy waits until the user taps
 * "Recargar" in UpdateNotice, instead of swapping files under an open sheet
 * (audit T-10). Never in the Android/iOS app, which has no service worker.
 */
type Listener = (reload: () => void) => void;

let pending: (() => void) | null = null;
const listeners = new Set<Listener>();

export function startServiceWorker() {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      onNeedRefresh: () => {
        pending = () => void update(true);
        listeners.forEach((l) => l(pending!));
      },
      // An installed PWA can stay open for days: look for a deploy every hour.
      onRegisteredSW: (_url, r) => { if (r) setInterval(() => void r.update().catch(() => {}), 60 * 60 * 1000); },
    });
  }).catch(() => {});
}

/** Calls `l` when a new deploy is waiting (at once if one already is). */
export function onNewVersion(l: Listener): () => void {
  if (pending) l(pending);
  listeners.add(l);
  return () => { listeners.delete(l); };
}
