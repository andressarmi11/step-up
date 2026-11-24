/**
 * "¿Anotaste lo de hoy?" (auditoría 1.3.0, propuesta 9): an optional daily
 * notice at the hour the person picks, only on a day nothing came in (typed or
 * from the Buzón). Off by default. A local notification of the phone app: the
 * week ahead is scheduled, and today's is dropped as soon as something lands.
 *
 * Retired in 1.35.0: the server sends it now at 8 p. m. to every device
 * (send-reminders, digest mode; Settings.dailyNudge). Kept for its tests.
 */
import type { Transaction } from '@/domain/types';

const KEY = 'stepup.dailyNudge';
export const NUDGE_DAYS = 7;

/** The chosen time 'HH:MM', or null = off (the default). */
export function readNudge(): string | null {
  try {
    const v = localStorage.getItem(KEY);
    return v && /^\d{2}:\d{2}$/.test(v) ? v : null;
  } catch { return null; }
}

export function writeNudge(time: string | null): void {
  try { if (time) localStorage.setItem(KEY, time); else localStorage.removeItem(KEY); } catch { /* stays off */ }
}

/** Whether anything was added today (local day), on this phone or synced from another. */
export function enteredToday(txs: readonly Pick<Transaction, 'createdAt'>[], now: Date): boolean {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return txs.some((t) => Date.parse(t.createdAt) >= start);
}

/** When to ring in the next NUDGE_DAYS days: at `time`, still ahead, skipping today if something came in. */
export function nudgeTimes(time: string, now: Date, skipToday: boolean): Date[] {
  const [h, m] = time.split(':').map(Number);
  const out: Date[] = [];
  for (let i = 0; i < NUDGE_DAYS; i += 1) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, h, m);
    if (at.getTime() <= now.getTime() || (i === 0 && skipToday)) continue;
    out.push(at);
  }
  return out;
}
