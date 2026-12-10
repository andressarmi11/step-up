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
import { balanceAmount, CARRY_PREFIX, carriedFrom, type ISODate, type PeriodKey, type Transaction } from '../types';
import { calculatePeriodBalance } from './balance';
import { calculatePeriod, normalizePeriodKey, rangeFromKey, type PayDays } from './period';
import { withResolvedPeriods, type ResolvedPeriods } from './resolve';

export interface CarryPlan {
  /** `carry:<from>`: one per period on every device. */
  id: string;
  /**
   * 'income' = Saldo a favor. 'expense' = what was spent past 0 after the
   * next pay arrived early (Root, 2026-10-26): it comes off that pay.
   */
  type?: 'income' | 'expense';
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
 * invented. Deleted (tombstoned), cancelled and typed (carryManual) carries
 * are left alone: that is the person's decision.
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
  // A carry from a period that no longer exists (the Q2 of someone now paid
  // once a month, audit 2026-12-09 FIN-3): its money is inside that month's
  // last period now, so it goes to 0 and that period's carry is recalculated.
  const orphans = [...byId.values()].filter((t) => {
    const from = carriedFrom(t)!;
    const now = normalizePeriodKey(from, payDays);
    return now !== from && closed.includes(now) && t.amount !== 0 && t.status !== 'cancelled' && !deleted.has(t.id);
  });
  let first = closed.findIndex((key) => byId.has(`${CARRY_PREFIX}${key}`)
    || orphans.some((t) => normalizePeriodKey(carriedFrom(t)!, payDays) === key));
  if (first < 0) first = closed.length - 1;

  const writes: CarryWrite[] = orphans.map((t) => ({ id: t.id, from: carriedFrom(t)!, date: t.date, amount: 0, ...(t.type === 'expense' ? { type: 'expense' as const } : {}) }));
  const zeroed = new Set(orphans.map((t) => t.id));
  let working: Transaction[] = transactions.map((t) => (zeroed.has(t.id) ? { ...t, amount: 0 } : t));
  for (const from of closed.slice(first)) {
    const id = `${CARRY_PREFIX}${from}`;
    const existing = byId.get(id);
    // Typed by the person (Root, 2026-12-10): theirs, never recounted.
    if (deleted.has(id) || existing?.status === 'cancelled' || existing?.carryManual) continue;
    const others = working.filter((t) => t.id !== id);
    const resolved = withResolvedPeriods(others, payDays);
    const { remainder } = calculatePeriodBalance(resolved, from);
    const range = rangeFromKey(from, payDays);
    const date = calculatePeriod(toISO(addDays(parseISO(range.end), 1)), payDays).start;
    const early = remainder < 0 ? spentAfterEarlyPay(resolved, from, range.end, calculatePeriod(date, payDays).key) : 0;
    const type = early > 0 ? 'expense' : 'income';
    const amount = early > 0 ? Math.min(-remainder, early) : Math.max(0, remainder);
    if (!existing && amount === 0) continue;
    if (existing && existing.amount === amount && existing.date === date && existing.type === type) continue;
    writes.push({ id, from, date, amount, ...(type === 'expense' ? { type } : {}) });
    const row = { ...(existing ?? { status: 'paid' }), type, id, amount, date } as Transaction;
    working = [...others, row];
  }
  return writes;
}

/**
 * What the closed period `from` spent from the day the next pay arrived
 * early (a scheduled income that counts in the next period, dated inside
 * `from`) to its end. 0 when no pay came early.
 */
function spentAfterEarlyPay(resolved: Array<Transaction & ResolvedPeriods>, from: PeriodKey, end: ISODate, next: PeriodKey): number {
  let arrived: ISODate | null = null;
  for (const t of resolved) {
    if (t.type === 'income' && t.status !== 'cancelled' && t.recurringRuleId && t.chargePeriodKey === next && t.date <= end
      && (arrived === null || t.date < arrived)) arrived = t.date;
  }
  if (arrived === null) return 0;
  let spent = 0;
  for (const t of resolved) {
    if (t.type === 'expense' && t.status !== 'cancelled' && !t.savingsOut && carriedFrom(t) === null
      && t.chargePeriodKey === from && t.date >= arrived) spent += balanceAmount(t);
  }
  return spent;
}
