import { SESSION_STORAGE_KEY } from '@/data/supabase/client';

/**
 * onboardingTourDone, per user ([DATO NUEVO], TUTORIAL.md §1), on this
 * device. 'false' = the tour is owed (the initial setup just finished, or
 * "Ver el recorrido otra vez"); 'true' = completed or skipped. No key = a
 * person who was already using the app: they never get it on their own.
 */
const PREFIX = 'stepup.onboardingTourDone:';

function userKey(): string {
  try {
    const raw = SESSION_STORAGE_KEY ? localStorage.getItem(SESSION_STORAGE_KEY) : null;
    const id = raw ? (JSON.parse(raw) as { user?: { id?: string } }).user?.id : undefined;
    return PREFIX + (id ?? 'local');
  } catch {
    return `${PREFIX}local`;
  }
}

function write(value: 'true' | 'false'): void {
  try { localStorage.setItem(userKey(), value); } catch { /* private mode: no tour then */ }
}

export function isTourPending(): boolean {
  try { return localStorage.getItem(userKey()) === 'false'; } catch { return false; }
}

export const requestTour = () => write('false');
export const markTourDone = () => write('true');
