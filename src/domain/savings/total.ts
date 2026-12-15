/**
 * Mis ahorros (Índigo §2, Root's rule 2026-10-15): what you already had,
 * plus what you put in, minus what you took out.
 *
 *  - "Ingresar" is an expense in the fixed Ahorro category: it leaves the
 *    pay period's money ("Te queda") and adds here.
 *  - "Sacar" is an Ahorro row with `savingsOut`: it only lowers this total
 *    and never comes back to "Te queda".
 *  - "Sacar · A tu disponible" (1.54.0) is an income `fromsav:`: it lowers
 *    this total and comes back to "Te queda" (types.ts, isFromSavings).
 *  - A future date never counts until it arrives; cancelled never counts.
 */
import { fundedPart, isFromSavings, SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '../types';

type Row = Pick<Transaction, 'type' | 'amount' | 'date' | 'status' | 'categoryId' | 'savingsOut' | 'fundedAmount'> & Partial<Pick<Transaction, 'payOn' | 'id'>>;

/** The rows that move Mis ahorros: Ahorro ones, and expenses a pocket paid (VIAJES.md). */
export function isSavingsRow(t: Pick<Transaction, 'categoryId' | 'fundedAmount'> & { id?: string }): boolean {
  return t.categoryId === SAVINGS_CATEGORY_ID || !!t.fundedAmount || isFromSavings(t);
}

/** + for "Ingresar", − for "Sacar" (also "A tu disponible") and for what a pocket paid of an expense, 0 for anything else. */
export function savingsDelta(t: Row): number {
  if (t.status === 'cancelled') return 0;
  if (t.type !== 'expense') return isFromSavings(t) ? -t.amount : 0;
  if (t.categoryId !== SAVINGS_CATEGORY_ID) return t.fundedAmount ? -fundedPart(t) : 0;
  return t.savingsOut ? -t.amount : t.amount;
}

/** The day the money moves: an "Ingresar" moved to another day counts there, like in Te queda (audit 2026-12-09, FIN-12). */
function dayOf(t: Row): ISODate {
  return t.payOn ?? t.date;
}

export function savingsTotal(transactions: readonly Row[], opening: number, today: ISODate): number {
  let total = opening;
  for (const t of transactions) if (dayOf(t) <= today) total += savingsDelta(t);
  return total;
}

/** What moved in [from, to] (both inclusive, never past today): "+ $175.094 este mes". */
export function savingsChange(transactions: readonly Row[], from: ISODate, to: ISODate, today: ISODate): number {
  const end = to < today ? to : today;
  let change = 0;
  for (const t of transactions) { const d = dayOf(t); if (d >= from && d <= end) change += savingsDelta(t); }
  return change;
}

/**
 * Mis ahorros as it would be at the end of a month still to come (Root,
 * 2026-10-19): what you have plus everything planned up to `until`, paid
 * or not. Like "Falta pagar", it previews; cancelled never counts.
 */
export function savingsPlannedTotal(transactions: readonly Row[], opening: number, until: ISODate): number {
  let total = opening;
  for (const t of transactions) if (dayOf(t) <= until) total += savingsDelta(t);
  return total;
}

/** What is planned to move in [from, to] (both inclusive), future dates included. */
export function savingsPlannedChange(transactions: readonly Row[], from: ISODate, to: ISODate): number {
  let change = 0;
  for (const t of transactions) { const d = dayOf(t); if (d >= from && d <= to) change += savingsDelta(t); }
  return change;
}
