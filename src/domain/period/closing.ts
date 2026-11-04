/**
 * Cierre de quincena (novedades-producto plan, propuesta 4): the recap of a
 * pay period on its last day and the first days after it. What was left
 * comes from the same balance as "Puedes gastar hoy" and "Llegó tu pago"
 * (balance.ts), so the three figures always agree.
 */
import { addDays, parseISO, toISO } from '../dates';
import { calculatePeriodBalance } from './balance';
import { daysLeft } from './display';
import { calculatePeriod, rangeFromKey, type PayDays } from './period';
import type { ResolvedPeriods } from './resolve';
import { balanceAmount, countsInAnalytics, SAVINGS_CATEGORY_ID, type ISODate, type PeriodKey, type Transaction } from '../types';

/** Days into the next period the recap of the one that closed is still offered. */
export const CLOSING_DAYS = 3;

export interface PeriodClosing {
  key: PeriodKey;
  start: ISODate;
  end: ISODate;
  /** Today is its last day: still running. */
  endsToday: boolean;
  /** Its income minus all its expenses, before any Saldo a favor leaves: what's left (or missing, < 0). */
  leftover: number;
  /** Spending (no savings, no carries, no shared settling) in it and in the period before. */
  spent: number;
  previousSpent: number;
  /** Spending change against the period before, in whole %; null without one to compare. */
  changePct: number | null;
  /** Where the money went: the 3 biggest categories (null = no category). */
  top: Array<{ categoryId: string | null; amount: number }>;
}

/** The period whose recap is due today, if any: today's when it ends today, else the one that just closed. */
export function closingKey(today: ISODate, payDays: PayDays): PeriodKey | null {
  const running = calculatePeriod(today, payDays);
  if (daysLeft(today, running.end) === 0) return running.key;
  if (daysLeft(running.start, today) < CLOSING_DAYS) {
    return calculatePeriod(toISO(addDays(parseISO(running.start), -1)), payDays).key;
  }
  return null;
}

function spending(transactions: Array<Transaction & ResolvedPeriods>, key: PeriodKey): Map<string | null, number> {
  const byCategory = new Map<string | null, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.status === 'cancelled' || tx.chargePeriodKey !== key) continue;
    if (!countsInAnalytics(tx) || tx.categoryId === SAVINGS_CATEGORY_ID) continue;
    const id = tx.categoryId ?? null;
    byCategory.set(id, (byCategory.get(id) ?? 0) + balanceAmount(tx));
  }
  return byCategory;
}

const sum = (m: Map<string | null, number>) => [...m.values()].reduce((a, v) => a + v, 0);

export function periodClosing(
  transactions: Array<Transaction & ResolvedPeriods>,
  key: PeriodKey,
  today: ISODate,
  payDays: PayDays,
): PeriodClosing {
  const { start, end } = rangeFromKey(key, payDays);
  const previousKey = calculatePeriod(toISO(addDays(parseISO(start), -1)), payDays).key;
  const { income, expense } = calculatePeriodBalance(transactions, key);
  const byCategory = spending(transactions, key);
  const spent = sum(byCategory);
  const previousSpent = sum(spending(transactions, previousKey));
  return {
    key, start, end,
    endsToday: end === today,
    leftover: income - expense,
    spent,
    previousSpent,
    changePct: previousSpent > 0 ? Math.round(((spent - previousSpent) / previousSpent) * 100) : null,
    top: [...byCategory.entries()]
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([categoryId, amount]) => ({ categoryId, amount })),
  };
}
