/**
 * The app's version and the one published with the web (/version.json,
 * written by vite.config.ts on every build). The Android/iOS app carries its
 * files inside, so it stays on the version it was installed with: comparing
 * both tells it a newer one exists (audit 2026-11-15 T-10, resumed 2026-12-11 D3).
 */
export const APP_VERSION = import.meta.env.VITE_APP_VERSION as string;

/** Where the web publishes its version. The native app asks the network, not its own files. */
export const VERSION_URL = 'https://stepup-finance.com/version.json';

function parts(v: string): number[] {
  return v.split('.').slice(0, 3).map((p) => parseInt(p, 10) || 0);
}

/** Is `a` a later version than `b`? (1.45.0 > 1.4.1: numbers, not text.) */
export function isNewer(a: string, b: string): boolean {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

/** The published version when it's later than this app's, otherwise null (also on bad data). */
export function newerPublished(data: unknown, current = APP_VERSION): string | null {
  if (!data || typeof data !== 'object') return null;
  const { version } = data as Record<string, unknown>;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+/.test(version)) return null;
  return isNewer(version, current) ? version : null;
}
