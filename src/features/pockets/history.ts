/**
 * Mis ahorros' movements (1.11.0): what went into which pocket, what came
 * out, what a pocket paid of an expense and what moved between pockets.
 * Up to today, newest first, like the balances in balance.ts.
 */
import { savingsDelta } from '@/domain/savings/total';
import { isFromSavings, SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '@/domain/types';
import type { SavingsMove } from './types';

type Row = Pick<Transaction, 'id' | 'type' | 'amount' | 'date' | 'status' | 'categoryId' | 'savingsOut' | 'pocketId' | 'fundedAmount' | 'concept' | 'updatedAt'>;

/** `back`: Sacar · A tu disponible (1.54.0). */
export type HistoryKind = 'in' | 'out' | 'back' | 'paid' | 'move';

export interface HistoryItem {
  key: string;
  kind: HistoryKind;
  date: ISODate;
  /** Always positive. */
  amount: number;
  /** +1 adds to the pocket (or to Mis ahorros), −1 takes away, 0 a move seen from the total. */
  sign: 1 | -1 | 0;
  /** The pocket of an Ahorro row, or the source of a move (null = Sin asignar). */
  pocketId: string | null;
  /** Where a move went. */
  toPocketId?: string | null;
  concept?: string;
  updatedAt: string;
}

/** `focus` undefined: every movement; a pocket id (or null for Sin asignar): only that pocket's. */
export function savingsHistory(rows: readonly Row[], moves: readonly SavingsMove[], today: ISODate, focus?: string | null): HistoryItem[] {
  const all = focus === undefined;
  const out: HistoryItem[] = [];
  for (const t of rows) {
    if (t.date > today) continue;
    const delta = savingsDelta(t);
    if (!delta) continue;
    const pocketId = t.pocketId ?? null;
    if (!all && pocketId !== focus) continue;
    const kind: HistoryKind = isFromSavings(t) ? 'back' : t.categoryId !== SAVINGS_CATEGORY_ID ? 'paid' : t.savingsOut ? 'out' : 'in';
    out.push({ key: t.id, kind, date: t.date, amount: Math.abs(delta), sign: delta > 0 ? 1 : -1, pocketId, concept: t.concept, updatedAt: t.updatedAt });
  }
  for (const m of moves) {
    if (m.deletedAt || m.date > today) continue;
    if (!all && m.fromPocketId !== focus && m.toPocketId !== focus) continue;
    out.push({
      key: m.id, kind: 'move', date: m.date, amount: m.amount, sign: all ? 0 : m.toPocketId === focus ? 1 : -1,
      pocketId: m.fromPocketId, toPocketId: m.toPocketId, updatedAt: m.updatedAt,
    });
  }
  return out.sort((a, b) => (a.date === b.date ? b.updatedAt.localeCompare(a.updatedAt) : b.date.localeCompare(a.date)));
}

/** What came in and what went out of a list (moves seen from the total count as neither). */
export function historyTotals(items: readonly HistoryItem[]): { in: number; out: number } {
  let inSum = 0;
  let outSum = 0;
  for (const i of items) {
    if (i.sign > 0) inSum += i.amount;
    else if (i.sign < 0) outSum += i.amount;
  }
  return { in: inSum, out: outSum };
}
