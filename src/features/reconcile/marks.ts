import type { ReconcileMark, Settings } from '@/domain/types';

/**
 * Cuadre con el banco: the last cuadre lives in Settings (migration 0054),
 * so every device starts from the same balance. 1.25.0 kept it in this
 * phone's localStorage: that one is still read once, until the first new
 * cuadre replaces it.
 */
const LEGACY_KEY = 'stepup.reconcile';

function legacyMark(): ReconcileMark | null {
  try {
    const all = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '{}') as Record<string, ReconcileMark>;
    return typeof all.total?.implied === 'number' ? all.total : null;
  } catch { return null; }
}

/** The mark that counts: the synced one; null in Settings means it was undone. */
export function markOf(settings: Pick<Settings, 'reconcileMark'>): ReconcileMark | null {
  return settings.reconcileMark === undefined ? legacyMark() : settings.reconcileMark;
}

/** The new settings after a cuadre (or its undo, with null). */
export function withMark(settings: Settings, mark: ReconcileMark | null, now: string): Settings {
  try { localStorage.removeItem(LEGACY_KEY); } catch { /* nothing to clean */ }
  return { ...settings, reconcileMark: mark, updatedAt: now };
}

/** Days since the last cuadre; null = never. Ajustes says "Toca cuadrar" after 30. */
export function daysSinceReconcile(mark: ReconcileMark | null, today: string): number | null {
  if (!mark) return null;
  return Math.round((Date.parse(today) - Date.parse(mark.date)) / 86_400_000);
}
