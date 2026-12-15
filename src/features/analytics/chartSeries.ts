/**
 * The money series behind the drawn charts (Índigo §5): income, expenses,
 * savings and balance per day, week or month. Read-only sums of what's
 * already stored; nothing here changes how the app counts money.
 *
 *  - Expenses leave Ahorro out: it's counted apart, never as spending
 *    (Root, 2026-10-15).
 *  - Balance = income − expenses − what was set aside (it left the money
 *    of that period).
 *  - Ahorro is what you had at the end of each bucket (Mis ahorros), never
 *    past today.
 *  - The Saldo a favor and shared-account loans never get here
 *    (countsInAnalytics).
 */
import { addDays, parseISO, toISO } from '@/domain/dates';
import { displayMonthOf } from '@/domain/period/display';
import type { PayDays } from '@/domain/period/period';
import { savingsDelta, savingsTotal } from '@/domain/savings/total';
import { isFromSavings, SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '@/domain/types';
import { filterByRange, rangeBounds, shiftAnchor } from './periodAggregate';
import type { ChartGroup, ChartSpec, SeriesKey } from './chartSpec';

export interface Bucket {
  from: ISODate;
  to: ISODate;
  /** Display month for a month bucket; the day itself for a day; the first day for a week. */
  month: number;
  day: number;
}

/** The last `count` days, weeks or months up to `end`, oldest first. */
export function chartBuckets(group: ChartGroup, count: number, end: ISODate, payDays: PayDays): Bucket[] {
  const out: Bucket[] = [];
  if (group === 'month') {
    let anchor = end;
    for (let i = 0; i < count; i++) {
      const { from, to } = rangeBounds('mes', anchor, payDays);
      out.push({ from, to, month: displayMonthOf(from, payDays).m, day: parseISO(from).d });
      anchor = shiftAnchor('mes', anchor, -1, payDays);
    }
  } else {
    const span = group === 'week' ? 7 : 1;
    const last = parseISO(end);
    for (let i = 0; i < count; i++) {
      const to = toISO(addDays(last, -i * span));
      const from = toISO(addDays(last, -i * span - span + 1));
      const f = parseISO(from);
      out.push({ from, to, month: f.m, day: f.d });
    }
  }
  return out.reverse();
}

export type SeriesValues = Record<SeriesKey, number[]>;

/**
 * `transactions`: the ones that count in Análisis. `savingsRows`: every
 * Ahorro row, "Sacar" included, for the running total.
 */
export function chartSeries(
  spec: Pick<ChartSpec, 'group' | 'count'>,
  end: ISODate,
  today: ISODate,
  transactions: readonly Transaction[],
  savingsRows: readonly Transaction[],
  savingsOpening: number,
  payDays: PayDays,
): { buckets: Bucket[]; values: SeriesValues } {
  const buckets = chartBuckets(spec.group, spec.count, end, payDays);
  const values: SeriesValues = { income: [], expense: [], saving: [], balance: [] };
  const all = transactions as Transaction[];
  for (const b of buckets) {
    // A month counts like the rest of Análisis (by when it's charged); a
    // day or a week, by its date.
    const inside = spec.group === 'month'
      ? filterByRange(all, 'mes', b.from, payDays)
      : all.filter((t) => t.date >= b.from && t.date <= b.to);
    let income = 0;
    let expense = 0;
    let setAside = 0;
    for (const t of inside) {
      if (t.status === 'cancelled') continue;
      if (t.type === 'income') income += t.amount;
      else if (t.categoryId === SAVINGS_CATEGORY_ID) setAside += Math.max(0, savingsDelta(t));
      else expense += t.amount;
    }
    // Net (Root, 2026-12-15): back to the available from savings lowers what was set aside.
    const back = savingsRows.filter(isFromSavings);
    const backInside = spec.group === 'month' ? filterByRange(back, 'mes', b.from, payDays) : back.filter((t) => t.date >= b.from && t.date <= b.to);
    for (const t of backInside) if (t.status !== 'cancelled') setAside -= t.amount;
    values.income.push(income);
    values.expense.push(expense);
    values.balance.push(income - expense - setAside);
    values.saving.push(savingsTotal(savingsRows, savingsOpening, b.to < today ? b.to : today));
  }
  return { buckets, values };
}

/** Change from the previous bucket, in whole percent; null when there's nothing to compare with. */
export function changePct(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const prev = values[values.length - 2]!;
  const last = values[values.length - 1]!;
  if (prev === 0) return null;
  return Math.round(((last - prev) / Math.abs(prev)) * 100);
}

export function average(values: readonly number[]): number {
  return values.length ? Math.round(values.reduce((a, v) => a + v, 0) / values.length) : 0;
}
