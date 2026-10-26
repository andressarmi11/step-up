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
import { CARRY_PREFIX, carriedFrom, type ISODate, type PeriodKey, type Transaction } from '../types';
import { calculatePeriodBalance } from './balance';
import { calculatePeriod, rangeFromKey, type PayDays } from './period';
import { withResolvedPeriods, type ResolvedPeriods } from './resolve';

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

/** A carry to write: create it, or bring its amount/date up to date. */
export type CarryWrite = CarryPlan;

/** The closed periods before `today`, oldest first, at most `count`. */
function closedPeriods(today: ISODate, payDays: PayDays, count: number): PeriodKey[] {
  const keys: PeriodKey[] = [];
  let day = today;
  for (let i = 0; i < count; i++) {
    const start = calculatePeriod(day, payDays).start;
    day = toISO(addDays(parseISO(start), -1));
    keys.unshift(calculatePeriod(day, payDays).key);
  }
  return keys;
}

/**
 * Every carry that has to change now (audit A1 and A2, 2026-10-26).
 *
 * A carry used to be written once, with the remainder of that moment. An
 * SMS confirmed the next day with a date in the closed period, an edit, a
 * shared repeat the server wrote, data from another device: the closed
 * period went negative and the running one kept the old Saldo a favor, so
 * that money counted twice. Now a carry is derived: each run recomputes it
 * from its period and rewrites it when it changed (0 when the period ended
 * short; the lists hide those).
 *
 * The chain: from the oldest carry that still exists among the last
 * `maxBack` closed periods (or only the one that just closed, when there's
 * none) up to the newest, oldest first, so a fixed carry feeds the next
 * period's remainder. A period nobody opened the app in gets its carry too
 * instead of losing it, but nothing older than the first carry is ever
 * invented. Deleted (tombstoned) and cancelled carries are left alone: that
 * is the person's decision.
 */
export function planCarries<T extends Transaction>(
  transactions: readonly T[],
  today: ISODate,
  payDays: PayDays,
  deleted: ReadonlySet<string>,
  maxBack = 6,
): CarryWrite[] {
  const closed = closedPeriods(today, payDays, maxBack);
  const byId = new Map(transactions.filter((t) => carriedFrom(t) !== null).map((t) => [t.id, t]));
  let first = closed.findIndex((key) => byId.has(`${CARRY_PREFIX}${key}`));
  if (first < 0) first = closed.length - 1;

  let working: Transaction[] = [...transactions];
  const writes: CarryWrite[] = [];
  for (const from of closed.slice(first)) {
    const id = `${CARRY_PREFIX}${from}`;
    const existing = byId.get(id);
    if (deleted.has(id) || existing?.status === 'cancelled') continue;
    const others = working.filter((t) => t.id !== id);
    const { remainder } = calculatePeriodBalance(withResolvedPeriods(others, payDays), from);
    const amount = Math.max(0, remainder);
    const date = calculatePeriod(toISO(addDays(parseISO(rangeFromKey(from, payDays).end), 1)), payDays).start;
    if (!existing && amount === 0) continue;
    if (existing && existing.amount === amount && existing.date === date) continue;
    writes.push({ id, from, date, amount });
    const row = { ...(existing ?? { type: 'income', status: 'paid' }), id, amount, date } as Transaction;
    working = [...others, row];
  }
  return writes;
}
