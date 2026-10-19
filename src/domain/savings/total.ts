/**
 * Mis ahorros (Índigo §2, Root's rule 2026-10-15): what you already had,
 * plus what you set aside, minus what you took out.
 *
 *  - "Apartar" is an expense in the fixed Ahorro category: it leaves the
 *    pay period's money ("Te queda") and adds here.
 *  - "Sacar" is an Ahorro row with `savingsOut`: it only lowers this total
 *    and never comes back to "Te queda".
 *  - A future date never counts until it arrives; cancelled never counts.
 */
import { SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '../types';

type Row = Pick<Transaction, 'type' | 'amount' | 'date' | 'status' | 'categoryId' | 'savingsOut'>;

/** + for "Apartar", − for "Sacar", 0 for anything else. */
export function savingsDelta(t: Row): number {
  if (t.status === 'cancelled' || t.categoryId !== SAVINGS_CATEGORY_ID || t.type !== 'expense') return 0;
  return t.savingsOut ? -t.amount : t.amount;
}

export function savingsTotal(transactions: readonly Row[], opening: number, today: ISODate): number {
  let total = opening;
  for (const t of transactions) if (t.date <= today) total += savingsDelta(t);
  return total;
}

/** What moved in [from, to] (both inclusive, never past today): "+ $175.094 este mes". */
export function savingsChange(transactions: readonly Row[], from: ISODate, to: ISODate, today: ISODate): number {
  const end = to < today ? to : today;
  let change = 0;
  for (const t of transactions) if (t.date >= from && t.date <= end) change += savingsDelta(t);
  return change;
}

/**
 * Mis ahorros as it would be at the end of a month still to come (Root,
 * 2026-10-19): what you have plus everything planned up to `until`, paid
 * or not. Like "Falta pagar", it previews; cancelled never counts.
 */
export function savingsPlannedTotal(transactions: readonly Row[], opening: number, until: ISODate): number {
  let total = opening;
  for (const t of transactions) if (t.date <= until) total += savingsDelta(t);
  return total;
}

/** What is planned to move in [from, to] (both inclusive), future dates included. */
export function savingsPlannedChange(transactions: readonly Row[], from: ISODate, to: ISODate): number {
  let change = 0;
  for (const t of transactions) if (t.date >= from && t.date <= to) change += savingsDelta(t);
  return change;
}
