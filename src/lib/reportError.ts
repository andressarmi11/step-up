/**
 * Tells the Worker's logs that the app broke for someone (POST /api/error,
 * worker/index.ts): a crash the ErrorBoundary caught or a promise nobody
 * handled. At most once per session and kind. Only the message, the first
 * lines of the stack, the version, the platform and the route, with
 * amounts, quoted text, emails and ids stripped (audit OPS-5). Never throws.
 */
import { IS_NATIVE } from './native';

export type ErrorKind = 'render' | 'rejection';

const PATH = '/api/error';
const ORIGIN = 'https://stepup-finance.com';
const SENT_KEY = 'stepup.errorReported.';
const sentHere = new Set<ErrorKind>();

/** Strips what could be personal: emails, ids, amounts and quoted text (a concept). */
export function scrub(text: string): string {
  return text
    .replace(/[^\s@'"]+@[^\s@'"]+\.[^\s@'"]+/g, '[email]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]')
    .replace(/"[^"\n]*"/g, '"…"')
    .replace(/\d[\d.,]{2,}/g, '#');
}

function platform(): string {
  if (!IS_NATIVE) return 'web';
  return /android/i.test(navigator.userAgent) ? 'android' : 'ios';
}

export function errorReport(kind: ErrorKind, error: unknown, route: string, version: string): Record<string, string> {
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Non-error rejection');
  const stack = (e.stack ?? '').split('\n').slice(1, 6).map((l) => l.trim()).join('\n');
  return {
    kind,
    message: scrub(`${e.name}: ${e.message}`).slice(0, 300),
    stack: scrub(stack).slice(0, 1200),
    version: version.slice(0, 20),
    platform: platform(),
    route: scrub(route.replace(/^\/u\/[^/]+/, '/u/[code]')).slice(0, 120),
  };
}

/** True the first time for this kind in this session. */
function firstTime(kind: ErrorKind): boolean {
  if (sentHere.has(kind)) return false;
  sentHere.add(kind);
  try {
    if (sessionStorage.getItem(SENT_KEY + kind)) return false;
    sessionStorage.setItem(SENT_KEY + kind, '1');
  } catch { /* the in-memory mark is enough */ }
  return true;
}

export async function reportError(kind: ErrorKind, error: unknown): Promise<void> {
  if (!import.meta.env.PROD || !firstTime(kind)) return;
  try {
    const body = errorReport(kind, error, window.location.pathname, String(import.meta.env.VITE_APP_VERSION ?? ''));
    if (IS_NATIVE) {
      // A WebView fetch to stepup-finance.com is served from the app's own files.
      const { CapacitorHttp } = await import('@capacitor/core');
      await CapacitorHttp.post({ url: `${ORIGIN}${PATH}`, headers: { 'content-type': 'application/json' }, data: body });
    } else {
      await fetch(PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
    }
  } catch { /* offline or blocked: nothing to do */ }
}

/** Once, at start-up: promises that failed with nobody listening. */
export function watchUnhandledRejections(): void {
  window.addEventListener('unhandledrejection', (ev) => { void reportError('rejection', ev.reason); });
}
