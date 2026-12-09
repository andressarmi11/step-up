/**
 * Moving a movement to another day (Root, 2026-12-08): "Mover a…" on any
 * row, "Pagarla el…" on a card statement, and paying a statement early.
 *
 * The move is ONE field, payOn ("sale la plata"). It changes only WHEN the
 * money leaves (Te queda, Puedes gastar, Análisis, the list, reminders);
 * the purchase (budgets, A-7) and the statement owed to the bank
 * (cyclePaymentDate, closesStatement) never change. See chargeDate.ts.
 */
import { addDays, parseISO, toISO } from '../dates';
import { calculatePeriod, type PayDays, type Period } from './period';
import { chargeDate } from './chargeDate';
import { isCardPayment, type ISODate, type Transaction } from '../types';

/** Where the money would leave if nobody had moved it. */
export function naturalDate(tx: Transaction): ISODate {
  return tx.cyclePaymentDate ?? tx.date;
}

/**
 * The movement moved to `day`. Back on its own day clears the move. A
 * period pinned by hand (quincenaKey, a repeat's copy) stays stored but
 * payOn wins over it (resolveChargePeriod), so going back to the natural day
 * returns the row to the period it was pinned to (audit 2026-12-09, FIN-6).
 */
export function movedTo(tx: Transaction, day: ISODate, now: string): Transaction {
  return { ...tx, payOn: day === naturalDate(tx) ? null : day, updatedAt: now };
}

/**
 * The day a statement was moved to, only when every row given shares it
 * (audit 2026-12-09, FIN-10): one purchase moved alone doesn't stamp
 * "Lo pagas el …" on the whole statement.
 */
export function samePayOn(rows: readonly Transaction[]): ISODate | undefined {
  const first = rows[0]?.payOn;
  return first && rows.every((r) => r.payOn === first) ? first : undefined;
}

/** A card statement's movements (its purchases, refunds and partial-payment rows), without its "Pago tarjeta". */
export function statementRows(cardId: string, paymentDate: ISODate, all: readonly Transaction[]): Transaction[] {
  return all.filter((t) => t.paymentMethodId === cardId && t.cyclePaymentDate === paymentDate
    && t.status !== 'cancelled' && !isCardPayment(t));
}

/**
 * A statement paid before its day (Root's C): its money leaves today, so
 * each row whose money was still due later moves to today. Rows already
 * moved to today or earlier stay.
 */
export function paidEarly(rows: readonly Transaction[], today: ISODate, now: string): Transaction[] {
  return rows.filter((t) => chargeDate(t) > today).map((t) => movedTo(t, today, now));
}

export interface MoveTarget {
  period: Period;
  /** The day a move to this period lands on: today for the running one, else its first day. */
  day: ISODate;
  /** The running period. */
  now: boolean;
}

/** The running period and the next `ahead` ones, for the "Mover a…" pills. */
export function moveTargets(today: ISODate, payDays: PayDays, ahead = 2): MoveTarget[] {
  const out: MoveTarget[] = [];
  let period = calculatePeriod(today, payDays);
  for (let i = 0; i <= ahead; i++) {
    out.push({ period, day: i === 0 ? today : period.start, now: i === 0 });
    period = calculatePeriod(toISO(addDays(parseISO(period.end), 1)), payDays);
  }
  return out;
}

/** Every day from `from` to `to`, both included (the ruler of "Pagarla el…"). */
export function daysBetween(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to && out.length < 400; d = toISO(addDays(parseISO(d), 1))) out.push(d);
  return out;
}
