import type { ReconcileMark } from '@/domain/reconcile/reconcile';

/** Cuadre con el banco: the last cuadre of each account, on this device (like the other notice settings). */
const KEY = 'stepup.reconcile';

export function readMarks(): Record<string, ReconcileMark> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, ReconcileMark>; } catch { return {}; }
}

export function writeMark(methodId: string, mark: ReconcileMark | null): void {
  const all = readMarks();
  if (mark) all[methodId] = mark; else delete all[methodId];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: starts over next time */ }
}

/** Days since the oldest account was last squared; null = never. Ajustes says "Toca cuadrar" after 30. */
export function daysSinceReconcile(today: string): number | null {
  const dates = Object.values(readMarks()).map((m) => m.date);
  if (!dates.length) return null;
  const oldest = dates.sort()[0]!;
  return Math.round((Date.parse(today) - Date.parse(oldest)) / 86_400_000);
}
