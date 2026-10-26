/**
 * What each pocket holds (BOLSILLOS.md §5): its Ahorro rows up to today
 * (in − out) plus what was moved in, minus what was moved out. "Sin
 * asignar" is the rest of Mis ahorros (total − pockets), so everything
 * saved before pockets, and a deleted pocket's balance, lands there by itself.
 */
import { savingsDelta } from '@/domain/savings/total';
import type { ISODate, Transaction } from '@/domain/types';
import type { SavingsMove, SavingsPocket } from './types';

type Row = Pick<Transaction, 'type' | 'amount' | 'date' | 'status' | 'categoryId' | 'savingsOut' | 'pocketId' | 'fundedAmount'>;

export interface PocketBalances {
  /** Live pockets only, by id. */
  byId: Map<string, number>;
  unassigned: number;
}

export function pocketBalances(
  pockets: readonly SavingsPocket[],
  rows: readonly Row[],
  moves: readonly SavingsMove[],
  total: number,
  today: ISODate,
): PocketBalances {
  const byId = new Map<string, number>(pockets.filter((p) => !p.deletedAt).map((p) => [p.id, 0]));
  const add = (id: string | null | undefined, n: number) => {
    if (id && byId.has(id)) byId.set(id, (byId.get(id) ?? 0) + n);
  };
  for (const t of rows) if (t.date <= today) add(t.pocketId, savingsDelta(t));
  for (const m of moves) {
    if (m.deletedAt || m.date > today) continue;
    add(m.fromPocketId, -m.amount);
    add(m.toPocketId, m.amount);
  }
  let inPockets = 0;
  for (const n of byId.values()) inPockets += n;
  return { byId, unassigned: total - inPockets };
}

/** A pocket's (or Sin asignar's, with null) balance. */
export function balanceOf(b: PocketBalances, id: string | null): number {
  return id === null ? b.unassigned : b.byId.get(id) ?? 0;
}

/** "llevas N %" toward the goal, 0-100. */
export function goalPercent(balance: number, goal: number | undefined): number {
  return goal ? Math.max(0, Math.min(100, Math.round((balance / goal) * 100))) : 0;
}
