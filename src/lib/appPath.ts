/**
 * Whether a push's `url` is a path of this app, so tapping it may open it
 * (audit 2026-12-05, SEC-3): `/\otro.com` starts with "/" and not with "//",
 * yet a browser reads it as another site. Resolved against our own origin,
 * it must stay there.
 */
export function isAppPath(url: unknown, origin: string): url is string {
  if (typeof url !== 'string' || !url.startsWith('/')) return false;
  try {
    return new URL(url, origin).origin === origin;
  } catch {
    return false;
  }
}
