/**
 * Colombia's public holidays (festivos), worked out with no network and no
 * table to keep up to date: the fixed ones, the ones Ley Emiliani (Ley 51 de
 * 1983) moves to the following Monday, and the ones that hang off Easter.
 *
 * Used to move a pay day that falls on a weekend or a holiday to the
 * business day before or after it (Root, 2026-10-26: paid on the 25th, on a
 * Sunday the money arrives on Friday the 23rd).
 */
import { addDays, parseISO, toISO, weekdayOf, type YMD } from './dates';
import type { ISODate } from './types';

/** Easter Sunday (anonymous Gregorian algorithm). */
export function easterSunday(y: number): YMD {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { y, m: month, d: day };
}

/** The same day if it's a Monday, else the next Monday. */
function nextMonday(ymd: YMD): YMD {
  const wd = weekdayOf(ymd); // 0 = Sunday
  return wd === 1 ? ymd : addDays(ymd, (8 - wd) % 7);
}

const cache = new Map<number, Set<ISODate>>();

/** Every holiday of year `y`, as ISO dates. */
export function colombianHolidays(y: number): Set<ISODate> {
  const hit = cache.get(y);
  if (hit) return hit;
  const easter = easterSunday(y);
  const days: YMD[] = [
    // Fixed.
    { y, m: 1, d: 1 }, { y, m: 5, d: 1 }, { y, m: 7, d: 20 }, { y, m: 8, d: 7 }, { y, m: 12, d: 8 }, { y, m: 12, d: 25 },
    // Ley Emiliani: to the following Monday.
    ...[[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]].map(([m, d]) => nextMonday({ y, m: m!, d: d! })),
    // Holy Thursday and Good Friday.
    addDays(easter, -3), addDays(easter, -2),
    // Ascension, Corpus Christi and Sacred Heart, moved to Monday.
    addDays(easter, 43), addDays(easter, 64), addDays(easter, 71),
  ];
  const set = new Set(days.map(toISO));
  cache.set(y, set);
  return set;
}

export function isBusinessDay(date: ISODate): boolean {
  const ymd = parseISO(date);
  const wd = weekdayOf(ymd);
  return wd !== 0 && wd !== 6 && !colombianHolidays(ymd.y).has(date);
}

/**
 * Where a pay day lands. 'same' leaves it; 'before' and 'after' walk to the
 * nearest business day in that direction.
 */
export type PayDayShift = 'same' | 'before' | 'after';

export function shiftToBusinessDay(date: ISODate, shift: PayDayShift): ISODate {
  if (shift === 'same') return date;
  const step = shift === 'before' ? -1 : 1;
  let ymd = parseISO(date);
  while (!isBusinessDay(toISO(ymd))) ymd = addDays(ymd, step);
  return toISO(ymd);
}
