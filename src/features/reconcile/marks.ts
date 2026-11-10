import type { ReconcileMark } from '@/domain/reconcile/reconcile';

/**
 * Cuadre con el banco: the last cuadre, on this device (like the other
 * notice settings). One for accounts and cash together since 1.25.0; marks
 * from before (one per account, no `implied`) are ignored.
 */
const KEY = 'stepup.reconcile';
export const TOTAL = 'total';

export function readMarks(): Record<string, ReconcileMark> {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, ReconcileMark>;
    return typeof all[TOTAL]?.implied === 'number' ? { [TOTAL]: all[TOTAL] } : {};
  } catch { return {}; }
}

export function writeMark(methodId: string, mark: ReconcileMark | null): void {
  const all = readMarks();
  if (mark) all[methodId] = mark; else delete all[methodId];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: starts over next time */ }
}

/** Days since the last cuadre; null = never. Ajustes says "Toca cuadrar" after 30. */
export function daysSinceReconcile(today: string): number | null {
  const mark = readMarks()[TOTAL];
  if (!mark) return null;
  return Math.round((Date.parse(today) - Date.parse(mark.date)) / 86_400_000);
}
