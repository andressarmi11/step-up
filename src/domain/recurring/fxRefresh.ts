/**
 * A repeating payment in dollars (audit 2026-11-15, FIN-8): each copy used to
 * keep forever the rate of the day the rule was created, so a US$15
 * subscription made with the dollar at 4.400 stayed at $66.000 every month.
 * When its day comes, a copy nobody has touched takes the rate of that day;
 * from then on it stays (paid or edited copies are never touched).
 */
import type { ISODate, Transaction } from '../types';

export type FxCopy = Pick<Transaction, 'date' | 'status' | 'recurringRuleId' | 'currency' | 'originalAmount' | 'fxRate' | 'amount' | 'updatedAt'> & Partial<Pick<Transaction, 'payOn'>>;

/**
 * Whether this copy still follows the market: generated, untouched, pending,
 * in another currency, its day here. Moving it to another day ("Mover a…")
 * touches it but isn't an edit of its amount: it keeps following the rate
 * (audit 2026-12-09, FIN-12).
 */
export function needsDayRate(t: FxCopy, today: ISODate, generatedAt: string): boolean {
  return t.status === 'pending' && !!t.recurringRuleId && !!t.currency && t.originalAmount != null
    && (t.updatedAt === generatedAt || !!t.payOn) && t.date <= today;
}

/** The new amount and rate at `rate` (main currency per unit), or null if nothing changes. */
export function atDayRate(t: FxCopy, rate: number | undefined): Pick<Transaction, 'amount' | 'fxRate'> | null {
  if (!rate || !Number.isFinite(rate) || rate <= 0 || t.originalAmount == null) return null;
  const amount = Math.round(t.originalAmount * rate);
  return amount === t.amount && rate === t.fxRate ? null : { amount, fxRate: rate };
}
