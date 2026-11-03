/**
 * "Puedes gastar hoy" and "Llegó tu pago" (novedades-producto plan, 1.4.0).
 *
 * Both start from the period's remainder (balance.ts): its income minus ALL
 * its expenses, paid or not. What's still to pay is already taken out, so
 * dividing it by the days left gives what can go on each day without
 * leaving anything that's due unpaid.
 */
import { addDays, parseISO, toISO } from '../dates';
import { daysLeft } from './display';
import type { ResolvedPeriods } from './resolve';
import { balanceAmount, carriedFrom, SAVINGS_CATEGORY_ID, type ISODate, type PeriodKey, type Transaction } from '../types';

export interface DailyAllowance {
  /** What can go on today, never below 0. */
  perDay: number;
  /** Expenses dated today that take this period's money (no savings). */
  spentToday: number;
  /** Days still to cover, today included. */
  days: number;
  /** The period is already at or below 0: nothing to spend. */
  short: boolean;
}

/** Counts in "Hoy llevas": an everyday expense of this period, dated today. */
function spentOnDay(tx: Transaction & ResolvedPeriods, key: PeriodKey, day: ISODate): number {
  if (tx.type !== 'expense' || tx.status === 'cancelled' || tx.savingsOut) return 0;
  if (tx.categoryId === SAVINGS_CATEGORY_ID || tx.chargePeriodKey !== key || tx.date !== day) return 0;
  return balanceAmount(tx);
}

/**
 * Today's spending is added back to the remainder before dividing, so what
 * was spent today doesn't shrink today's own allowance: the bar fills up
 * instead, and tomorrow's figure is recalculated from what's left. A
 * saving made today does shrink it (it isn't spending, it's money set aside).
 */
export function dailyAllowance(
  transactions: Array<Transaction & ResolvedPeriods>,
  key: PeriodKey,
  remainder: number,
  today: ISODate,
  periodEnd: ISODate,
): DailyAllowance {
  const spentToday = transactions.reduce((sum, tx) => sum + spentOnDay(tx, key, today), 0);
  const days = daysLeft(today, periodEnd) + 1;
  const available = remainder + spentToday;
  return {
    perDay: available > 0 ? Math.floor(available / days) : 0,
    spentToday,
    days,
    short: available <= 0,
  };
}

/** How many days back a received pay still offers to be split. */
export const PAY_SPLIT_DAYS = 3;
/** A pay is an income worth at least this share of the period's income. */
const PAY_SHARE = 0.25;

/**
 * The pay that just arrived, if any: a received income of the running
 * period, from the last few days, big enough to be the salary (or the
 * prima), not a carried balance or a shared refund, and not handled yet.
 */
export function payToSplit(
  transactions: Array<Transaction & ResolvedPeriods>,
  key: PeriodKey,
  periodIncome: number,
  today: ISODate,
  handled: ReadonlySet<string>,
): Transaction | null {
  const since = toISO(addDays(parseISO(today), -PAY_SPLIT_DAYS));
  let best: Transaction | null = null;
  for (const tx of transactions) {
    if (tx.type !== 'income' || tx.status !== 'paid' || tx.chargePeriodKey !== key) continue;
    if (carriedFrom(tx) !== null || tx.sharedKind || handled.has(tx.id)) continue;
    if (tx.date > today || tx.date < since || tx.amount <= 0 || tx.amount < periodIncome * PAY_SHARE) continue;
    if (!best || tx.date > best.date || (tx.date === best.date && tx.amount > best.amount)) best = tx;
  }
  return best;
}
