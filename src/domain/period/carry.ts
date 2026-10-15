/**
 * Saldo a favor (Índigo §2, Root 2026-10-15): when a pay period closes with
 * money left, that money passes to the next one as income. Only when there
 * is something left: a period that ended short carries no debt. Works the
 * same for a fortnight and for a month — a period is whatever the pay days
 * make it.
 *
 * Only the period that just closed is looked at, never older ones: opening
 * the app after months away doesn't fill the history with carries.
 */
import { addDays, parseISO, toISO } from '../dates';
import { CARRY_PREFIX, type ISODate, type PeriodKey, type Transaction } from '../types';
import { calculatePeriodBalance } from './balance';
import { calculatePeriod, type PayDays } from './period';
import type { ResolvedPeriods } from './resolve';

export interface CarryPlan {
  /** `carry:<from>`: one per period on every device. */
  id: string;
  from: PeriodKey;
  /** The first day of the running period: where the income lands. */
  date: ISODate;
  amount: number;
}

/** The period right before the one `today` falls in. */
export function previousPeriodKey(today: ISODate, payDays: PayDays): PeriodKey {
  const start = calculatePeriod(today, payDays).start;
  return calculatePeriod(toISO(addDays(parseISO(start), -1)), payDays).key;
}

/**
 * What to create now, or null. `existing` holds ids already present or
 * deleted (tombstones): a carry the person removed doesn't come back.
 */
export function carryToCreate(
  transactions: Array<Transaction & ResolvedPeriods>,
  today: ISODate,
  payDays: PayDays,
  existing: ReadonlySet<string>,
): CarryPlan | null {
  const from = previousPeriodKey(today, payDays);
  const id = `${CARRY_PREFIX}${from}`;
  if (existing.has(id)) return null;
  const { remainder } = calculatePeriodBalance(transactions, from);
  if (remainder <= 0) return null;
  return { id, from, date: calculatePeriod(today, payDays).start, amount: remainder };
}
