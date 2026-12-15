/**
 * Metas con fecha (ideas 2026-12-14, idea 6): a pocket with a goal and a
 * date says how much it needs per pay to get there, counting the pay days
 * left from today (today's included, so "Llegó tu pago" counts the pay it
 * is splitting) to the goal's day. Worked out on the phone, never stored.
 */
import { addDays, parseISO, toISO } from '@/domain/dates';
import { calculatePeriod, type PayDays } from '@/domain/period/period';
import type { ISODate } from '@/domain/types';

/** Pay days from today (included when it is one) to `target` (included). */
export function paysUntil(today: ISODate, target: ISODate, payDays: PayDays): number {
  if (target < today) return 0;
  const first = calculatePeriod(today, payDays);
  let start = first.start === today ? first.start : toISO(addDays(parseISO(first.end), 1));
  let n = 0;
  // 400 pays is ~16 years twice a month: enough for any goal, and a bound.
  while (start <= target && n < 400) {
    n += 1;
    start = toISO(addDays(parseISO(calculatePeriod(start, payDays).end), 1));
  }
  return n;
}

export type GoalPace =
  | { kind: 'reached' }
  | { kind: 'late'; missing: number }
  | { kind: 'pace'; perPay: number; pays: number; missing: number };

/**
 * What a dated goal needs. Rounded up to the thousand in pesos, so the
 * suggested amounts reach the goal instead of falling a few pesos short.
 */
export function goalPace(goal: number, balance: number, target: ISODate, today: ISODate, payDays: PayDays, currency = 'COP'): GoalPace {
  const missing = Math.max(0, goal - Math.max(0, balance));
  if (missing === 0) return { kind: 'reached' };
  const pays = paysUntil(today, target, payDays);
  if (pays === 0) return { kind: 'late', missing };
  const raw = missing / pays;
  const perPay = currency === 'COP' ? Math.ceil(raw / 1000) * 1000 : Math.ceil(raw);
  return { kind: 'pace', perPay, pays, missing };
}
