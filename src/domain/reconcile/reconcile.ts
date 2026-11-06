/**
 * Cuadre con el banco (auditoría 1.3.0, propuesta 6). Once a month the person
 * types what the bank says they have in an account; the app compares it with
 * the last cuadre plus everything paid in or out of that account since then.
 * The difference becomes a visible "Ajuste" movement: it surfaces what was
 * forgotten or entered twice instead of letting the numbers drift.
 *
 * The app keeps no account balance, so the first cuadre only sets the
 * starting point.
 */
import { isCashMove, type Id, type ISODate, type Transaction } from '../types';

export interface ReconcileMark {
  /** The day of the cuadre. */
  date: ISODate;
  /** When it was made (ISO datetime): rows typed later that same day still count. */
  at: string;
  /** What the bank said that day, in whole units of the main currency. */
  balance: number;
  /** The Ajuste row it created, if any: never counted again. */
  adjustId?: Id;
}

/** Money in minus money out of `methodId` since `mark`, from what was paid up to `today`. */
export function movedSince(txs: readonly Transaction[], methodId: Id, mark: ReconcileMark, today: ISODate): number {
  let net = 0;
  for (const t of txs) {
    if (t.paymentMethodId !== methodId || t.status !== 'paid' || (t.savingsOut && !isCashMove(t)) || t.id === mark.adjustId) continue;
    if (t.date > today || t.date < mark.date || (t.date === mark.date && t.createdAt <= mark.at)) continue;
    net += t.type === 'income' ? t.amount : -t.amount;
  }
  return net;
}

/** What the app expects the account to hold today, and how far the bank is from it (positive = more in the bank). */
export function reconcile(
  txs: readonly Transaction[], methodId: Id, mark: ReconcileMark | null, real: number, today: ISODate,
): { expected: number | null; diff: number } {
  if (!mark) return { expected: null, diff: 0 };
  const expected = mark.balance + movedSince(txs, methodId, mark, today);
  return { expected, diff: real - expected };
}
