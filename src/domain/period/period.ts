/**
 * The PERIODS the app organizes money into.
 *
 * This generalizes what used to be "quincena" (a Colombian half-month pay
 * period). The underlying idea doesn't change: a period is the window from
 * one pay day to the next, not a division of the calendar. What changes is
 * how many pay days there are.
 *
 *   payDays = [10, 25]  ->  two periods a month (biweekly)
 *        10 -> 24  and  25 -> 9th of the next month
 *   payDays = [1]       ->  one a month, the calendar month
 *        1 -> end of month
 *   payDays = [30]      ->  one a month, starting on the pay day
 *        30 -> 29th of the next month
 *
 * THE NUMBER OF PAY DAYS IS THE MODE. There's no separate field saying
 * "biweekly" or "monthly" that could contradict the list: if you get paid
 * once a month there's one day; if you get paid twice, there are two. That
 * also avoids a migration —the column is already a variable-length array—
 * and leaves the door open to weekly without touching the model again.
 *
 * The month's last period ALWAYS crosses into the next month, just as the
 * 25th pay period used to. That's why "Rent", paid on October 1st, falls in
 * September's period: it's September's money.
 *
 * The key keeps the 'YYYY-MM-Qn' format already stored on transactions, so
 * nothing old stops being readable.
 */
import { addDays, clampDay, parseISO, shiftMonth, toISO } from '../dates';
import { shiftToBusinessDay, type PayDayShift } from '../holidays';
import type { ISODate, PeriodKey } from '../types';

/** The days of the month money comes in. One = monthly, two = biweekly. */
export type PayDays = number[];

export const DEFAULT_PAY_DAYS: PayDays = [10, 25];

export interface Period {
  key: PeriodKey;
  start: ISODate;
  end: ISODate;
  /** Which of the month's periods this is, starting at 1. */
  index: number;
}

/** You get paid just once a month. */
export function isMonthly(payDays: PayDays): boolean {
  return normalizePayDays(payDays).length === 1;
}

/**
 * Sorted, deduplicated and within 1..31. An empty list makes no sense
 * —there's always at least one pay day— and falls back to the default
 * instead of blowing up later with an out-of-range index.
 */
export function normalizePayDays(payDays: PayDays): PayDays {
  const clean = [...new Set(payDays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 31))]
    .sort((a, b) => a - b);
  return clean.length > 0 ? clean : [...DEFAULT_PAY_DAYS];
}

export function makePeriodKey(y: number, m: number, n: number): PeriodKey {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-Q${n}`;
}

/**
 * A pay day that falls on a weekend or a holiday (Root, 2026-10-26): the
 * setting travels INSIDE the pay-days list as a trailing marker (−1 = paid
 * the business day before, −2 = the one after), added by payDaysOf(settings).
 * So the hundred places that pass `payDays` along carry it without changing,
 * and normalizePayDays, which keeps only 1..31, drops it.
 *
 * The periods themselves never move (Root): spending on the 23rd and 24th
 * still belongs to the period of the 10th even when the pay of the 25th
 * already arrived. Only that pay counts where it belongs (earlyPayPeriod).
 */
export const SHIFT_BEFORE = -1;
export const SHIFT_AFTER = -2;

export function shiftOf(payDays: PayDays): PayDayShift {
  if (payDays.includes(SHIFT_BEFORE)) return 'before';
  if (payDays.includes(SHIFT_AFTER)) return 'after';
  return 'same';
}

/** The days plus the marker for `shift`. */
export function withShift(payDays: PayDays, shift: PayDayShift | undefined): PayDays {
  const days = normalizePayDays(payDays);
  if (shift === 'before') return [...days, SHIFT_BEFORE];
  if (shift === 'after') return [...days, SHIFT_AFTER];
  return days;
}

interface Anchor { key: PeriodKey; start: ISODate; index: number }

/**
 * Where each of the month's periods starts: its pay day (clamped to short
 * months), never moved by the weekend/holiday rule. Always strictly increasing,
 * also across months: two pay days that land on the same date (29 and 30 in
 * February, or a holiday between them) push the later one to the next day
 * instead of leaving a period with no days (audit A4).
 */
function anchorsAround(y: number, m: number, payDays: PayDays): Anchor[] {
  const days = normalizePayDays(payDays);
  const out: Anchor[] = [];
  for (let delta = -2; delta <= 2; delta++) {
    const ym = shiftMonth(y, m, delta);
    days.forEach((day, i) => {
      let start = toISO({ ...ym, d: clampDay(ym.y, ym.m, day) });
      const prev = out[out.length - 1];
      if (prev && start <= prev.start) start = toISO(addDays(parseISO(prev.start), 1));
      out.push({ key: makePeriodKey(ym.y, ym.m, i + 1), start, index: i + 1 });
    });
  }
  return out;
}

/**
 * The period a pay that arrived early belongs to, or null. Paid on the 25th
 * with "Día hábil antes" and the 25th a Sunday, the salary arrives on Friday
 * the 23rd: it is still the pay of the 25th, so it counts there, not in the
 * period of the 10th that is still running.
 */
export function earlyPayPeriod(date: ISODate, payDays: PayDays): PeriodKey | null {
  if (shiftOf(payDays) !== 'before') return null;
  const next = toISO(addDays(parseISO(calculatePeriod(date, payDays).end), 1));
  return shiftToBusinessDay(next, 'before') <= date ? calculatePeriod(next, payDays).key : null;
}

function periodAt(anchors: Anchor[], i: number): Period {
  const a = anchors[i]!;
  return { key: a.key, start: a.start, end: toISO(addDays(parseISO(anchors[i + 1]!.start), -1)), index: a.index };
}

export function calculatePeriod(date: ISODate, payDays: PayDays = DEFAULT_PAY_DAYS): Period {
  const { y, m } = parseISO(date);
  const anchors = anchorsAround(y, m, payDays);
  // The last period that has already started. The window spans two months
  // either side, so there's always one before and one after `date`.
  let i = 0;
  for (let k = 0; k < anchors.length - 1; k++) if (anchors[k]!.start <= date) i = k;
  return periodAt(anchors, i);
}

/** The keys of a month's periods, in order. */
export function periodsOfMonth(year: number, month: number, payDays: PayDays = DEFAULT_PAY_DAYS): PeriodKey[] {
  return normalizePayDays(payDays).map((_, i) => makePeriodKey(year, month, i + 1));
}

/**
 * The month whose periods hold `date`: the month the screens open on.
 *
 * Not always the calendar month. Paid on the 10th and the 25th, October
 * 1st–9th still belong to "the period of the 25th" of SEPTEMBER, so a
 * month view anchored on October showed them nowhere until the 10th: an
 * expense recorded on the 1st vanished from Movimientos and Inicio.
 */
export function periodMonthOf(date: ISODate, payDays: PayDays = DEFAULT_PAY_DAYS): { y: number; m: number } {
  const match = /^(\d{4})-(\d{2})-Q\d+$/.exec(calculatePeriod(date, payDays).key)!;
  return { y: Number(match[1]), m: Number(match[2]) };
}

/**
 * Rebuilds the range from a key, without needing a transaction in hand.
 * Used by the list headers and the calendar.
 *
 * A key saved when there were two periods a month can ask for the Q2 of
 * someone who now gets paid once: in that case the last one that exists is
 * returned, so a settings change doesn't blow up the screen.
 */
export function rangeFromKey(key: PeriodKey, payDays: PayDays = DEFAULT_PAY_DAYS): Period {
  const match = /^(\d{4})-(\d{2})-Q(\d+)$/.exec(key);
  if (!match) throw new Error(`Invalid period key: "${key}"`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const anchors = anchorsAround(y, m, payDays);
  return periodAt(anchors, anchors.findIndex((a) => a.key === normalizePeriodKey(key, payDays)));
}

/**
 * A saved key in the periods that exist now: the Q2 of someone who now gets
 * paid once a month is that month's last period. rangeFromKey, the balances
 * and the carries all read keys through here, so Inicio and Análisis keep
 * counting the same rows after a change of pay days (audit 2026-12-09, FIN-3).
 */
export function normalizePeriodKey(key: PeriodKey, payDays: PayDays = DEFAULT_PAY_DAYS): PeriodKey {
  const match = /^(\d{4})-(\d{2})-Q(\d+)$/.exec(key);
  if (!match) return key;
  const n = Math.min(Number(match[3]), normalizePayDays(payDays).length);
  return n === Number(match[3]) ? key : makePeriodKey(Number(match[1]), Number(match[2]), n);
}

const scheduleCache = new Map<string, PayDays>();

/**
 * The pay days every calculation should get: the configured days plus the
 * weekend/holiday rule. The same array for the same settings, so React memos
 * keyed on it don't recompute on every render.
 */
export function payDaysOf(settings: { payDays: PayDays; payDayShift?: PayDayShift }): PayDays {
  const key = `${settings.payDays.join(',')}|${settings.payDayShift ?? 'same'}`;
  let hit = scheduleCache.get(key);
  if (!hit) {
    hit = withShift(settings.payDays, settings.payDayShift);
    scheduleCache.set(key, hit);
  }
  return hit;
}
