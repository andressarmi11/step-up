/**
 * "¿Me alcanza?" and "Cómo llegas al 25" (1.48.0): two read-only looks at
 * the period's money, worked out on the phone from what's already written.
 * Nothing here saves anything, and nothing here changes how Inicio counts:
 * both start from the same remainder and the same `dailyAllowance` that
 * give "Puedes gastar hoy" (A-7: a card purchase leaves on its payment
 * date), so a purchase written after a simulation shows on Inicio exactly
 * what the simulation promised (mesa 2026-12-14, F1).
 */
import { addDays, parseISO, toISO } from '../dates';
import { calculateCreditCardCycle } from '../credit-card/cycle';
import { calculatePeriodBalance } from './balance';
import { chargeDate } from './chargeDate';
import { shiftToBusinessDay } from '../holidays';
import { calculatePeriod, rangeFromKey, shiftOf, type PayDays } from './period';
import type { ResolvedPeriods } from './resolve';
import { dailyAllowance, everyday } from './today';
import { balanceAmount, carriedFrom, type ISODate, type PaymentMethod, type PeriodKey, type Transaction } from '../types';

type Rows = Array<Transaction & ResolvedPeriods>;
const NONE: ReadonlySet<string> = new Set();

const nextDay = (d: ISODate) => toISO(addDays(parseISO(d), 1));

/** A period's money as Inicio counts it, for the period running today or one to come. */
export interface PeriodMoney {
  key: PeriodKey;
  start: ISODate;
  end: ISODate;
  /** The day the next pay arrives: the day after `end`, moved off weekends and holidays as Ajustes says. */
  payDay: ISODate;
  /** The remainder without what a shared account still owes you. */
  free: number;
  /** Days still to cover: from today, today included, or all of a period to come. */
  days: number;
  perDay: number;
  /** Only on the running period. */
  spentToday: number;
  /** Card purchases made today: they lower the big figure too (Root's D2 b, 1.48.0). Only on the running period. */
  cardToday: number;
  current: boolean;
  /** Some real income is written in it (not a Saldo a favor, not a shared refund). */
  hasIncome: boolean;
}

export function periodMoney(rows: Rows, key: PeriodKey, today: ISODate, payDays: PayDays, repeating: ReadonlySet<string> = NONE): PeriodMoney {
  const range = rangeFromKey(key, payDays);
  const current = range.start <= today && today <= range.end;
  const { remainder } = calculatePeriodBalance(rows, key);
  const a = dailyAllowance(rows, key, remainder, current ? today : range.start, range.end, repeating);
  const spentToday = current ? a.spentToday : 0;
  return {
    key, start: range.start, end: range.end, payDay: shiftToBusinessDay(nextDay(range.end), shiftOf(payDays)),
    free: a.free, days: a.days,
    perDay: current ? a.perDay : a.free > 0 ? Math.floor(a.free / a.days) : 0,
    spentToday, cardToday: current ? a.cardToday : 0, current,
    hasIncome: rows.some((tx) => tx.type === 'income' && tx.chargePeriodKey === key && tx.status !== 'cancelled'
      && !tx.savingsOut && !tx.sharedKind && carriedFrom(tx) === null && tx.amount > 0),
  };
}

/** The period after `key`. */
export function nextPeriodKey(key: PeriodKey, payDays: PayDays): PeriodKey {
  return calculatePeriod(nextDay(rangeFromKey(key, payDays).end), payDays).key;
}

// ── Cuotas ──────────────────────────────────────────────────────────────

/** Highest monthly rate the screen takes: above it, it's surely a typo or an annual rate. */
export const MAX_MONTHLY_RATE = 0.1;
/** Above this a monthly rate is suspicious: the statement usually shows the E.A. one. */
export const LOOKS_ANNUAL = 0.05;

/** "2,05" or "2.05" (percent) → 0.0205; null when empty, not a number, ≤ 0 or above the cap. */
export function parseRate(text: string): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(clean)) return null;
  const r = Number(clean) / 100;
  return Number.isFinite(r) && r > 0 && r <= MAX_MONTHLY_RATE * 10 ? r : null;
}

/** An effective annual rate (E.A.) as the monthly one: (1 + EA)^(1/12) − 1. */
export function monthlyFromAnnual(annual: number): number {
  return Math.pow(1 + annual, 1 / 12) - 1;
}

export interface InstallmentPlan {
  /** The first instalment: the one that leaves the period the verdict looks at. */
  first: number;
  /** Interest over the whole purchase; null when the rate is unknown. */
  interest: number | null;
}

/**
 * Fixed capital plus interest on what is still owed: what most Colombian
 * cards charge, so the FIRST instalment is the highest (capital/n + all of
 * it × r) and the verdict errs on the safe side (mesa F4). One instalment
 * never has interest. Whole pesos throughout.
 */
export function installmentPlan(amount: number, n: number, rate: number | null): InstallmentPlan {
  const count = Number.isInteger(n) && n > 1 ? n : 1;
  const r = rate !== null && rate > 0 && rate <= MAX_MONTHLY_RATE ? rate : null;
  if (count === 1) return { first: amount, interest: 0 };
  // Without interest the bank splits it evenly; the leftover pesos go on the first one (installments.ts).
  const even = amount - Math.floor(amount / count) * (count - 1);
  if (r === null) return { first: even, interest: rate === 0 ? 0 : null };
  return {
    first: Math.round(amount / count + amount * r),
    interest: Math.round((amount * r * (count + 1)) / 2),
  };
}

// ── ¿Me alcanza? ────────────────────────────────────────────────────────

export type Verdict = 'ok' | 'tight' | 'no' | 'unknown';

export interface AffordResult {
  verdict: Verdict;
  /** What leaves `base`: the price, or the card's first instalment. */
  out: number;
  /** "Te queda hoy", before and after; only on the running period. */
  today: { before: number; after: number } | null;
  /** What can go on each day, before and after (from tomorrow on, if it's bought today). Null on the last day. */
  perDay: { before: number; after: number } | null;
  /** The period's remainder after it. */
  left: number;
}

/**
 * The effect of spending `out` on `base`.
 *  - `spendsToday`: bought today in cash, so it counts in "Hoy llevas" and
 *    the big figure drops by all of it; from tomorrow on, what's left is
 *    spread over the days after today.
 *  - otherwise it is a bill of that period (a card's first instalment, or a
 *    cash purchase on the next pay day): it lowers every day's allowance.
 * `usual` is the everyday spending per day (usualDaily); `lowest` the
 * period's lowest projected balance (forecast), so money that hasn't come
 * in yet doesn't make a purchase look fine (mesa F6).
 */
export function afford({ out, base, spendsToday, usual, lowest, cardNow }: {
  out: number;
  base: PeriodMoney;
  spendsToday: boolean;
  usual: number;
  lowest?: number;
  /**
   * A card purchase made today: whatever period its instalment falls in, the
   * big figure of today drops by it (D2 b), as Inicio will show once written.
   */
  cardNow?: { today: PeriodMoney; amount: number };
}): AffordResult {
  const { free, days, perDay, spentToday, cardToday, current } = base;
  const left = free - out;
  let today: AffordResult['today'] = null;
  let per: AffordResult['perDay'] = null;
  if (cardNow) {
    const now = cardNow.today;
    const before = now.perDay - now.spentToday - now.cardToday;
    today = { before, after: before - cardNow.amount };
  }
  if (current) {
    const before = perDay - spentToday - cardToday;
    if (spendsToday) {
      today = { before, after: before - out };
      per = days > 1 ? { before: perDay, after: Math.max(0, Math.floor(left / (days - 1))) } : null;
    } else {
      const after = left + spentToday > 0 ? Math.floor((left + spentToday) / days) : 0;
      today = { before, after: after - spentToday - cardToday - (cardNow?.amount ?? 0) };
      per = { before: perDay, after };
    }
  } else {
    per = { before: perDay, after: left > 0 ? Math.floor(left / days) : 0 };
  }
  let verdict: Verdict;
  if (!current && !base.hasIncome) verdict = 'unknown';
  else if (left < 0 || perDay <= 0) verdict = 'no';
  // Over today's allowance it does fit the period, but not today (mesa review F1).
  else if ((today && today.after < 0 && today.after < today.before) || (per && (per.after < usual || per.after < per.before / 2))
    || (current && lowest !== undefined && lowest - out < 0)) verdict = 'tight';
  else verdict = 'ok';
  return { verdict, out, today, perDay: per, left };
}

/** Where a card purchase made today is paid: its first instalment's date, or null when the card has no cut-off and pay day. */
export function cardPaymentDate(card: Pick<PaymentMethod, 'cutoffDay' | 'paymentDay'>, today: ISODate): ISODate | null {
  if (!card.cutoffDay || !card.paymentDay) return null;
  return calculateCreditCardCycle(today, card.cutoffDay, card.paymentDay).paymentDate;
}

// ── Cómo llegas al 25 ───────────────────────────────────────────────────

/** How many days back the everyday average looks (about three fortnights). */
export const USUAL_DAYS = 42;

/**
 * What usually goes on a day: the everyday spending of the last 42 days
 * (fewer when the history is shorter) over those days. Same rule as "Hoy
 * llevas", without card purchases: those leave on their payment date and
 * are already a bill of that period (A-7). Today is left out, it isn't over.
 */
export function usualDaily(rows: Transaction[], today: ISODate, repeating: ReadonlySet<string> = NONE): number {
  const last = toISO(addDays(parseISO(today), -1));
  let from = toISO(addDays(parseISO(today), -USUAL_DAYS));
  let first: ISODate | null = null;
  for (const tx of rows) if (tx.status !== 'cancelled' && (first === null || tx.date < first)) first = tx.date;
  if (first === null || first > last) return 0;
  if (first > from) from = first;
  let sum = 0;
  for (const tx of rows) {
    if (tx.date < from || tx.date > last || tx.cyclePaymentDate || !everyday(tx, tx.date, repeating)) continue;
    sum += balanceAmount(tx);
  }
  const span = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  return Math.round(sum / span);
}

export interface ForecastItem {
  /** One row, or `card:<method>:<payment date>` for a card's statement. */
  id: string;
  date: ISODate;
  /** Positive: money that leaves. Negative: an income still to arrive. */
  amount: number;
  concept: string;
  /** A card statement: its rows' payment method. Can't be moved (that's a late payment). */
  cardId: string | null;
  categoryId: string | null;
}

export interface Forecast {
  /** What's in hand today for the period: its remainder plus what's still to pay, less what's still to come in. */
  start: number;
  points: Array<{ date: ISODate; balance: number }>;
  items: ForecastItem[];
  /** Balance at the end of the period's last day. */
  end: number;
  lowest: number;
  /** First day the balance goes below 0, or null. */
  shortOn: ISODate | null;
}

/**
 * The period's balance day by day from today to its last day: everyday
 * spending (`daily` a day; today only what's still to go of it), the bills
 * on the day they're charged (late ones today) and the incomes still to
 * arrive. `moved`: ids the person passed to the next period, only for the
 * simulation. Ends at free − daily spending + moved, the same "Te queda".
 */
export function forecast(rows: Rows, base: PeriodMoney, today: ISODate, daily: number, moved: ReadonlySet<string> = NONE): Forecast {
  const items = new Map<string, ForecastItem>();
  for (const tx of rows) {
    if (tx.chargePeriodKey !== base.key || tx.savingsOut) continue;
    if (tx.status !== 'pending' && tx.status !== 'scheduled') continue;
    // What a shared account owes you is already out of `free` (audit F-4).
    if (tx.type === 'income' && tx.sharedKind) continue;
    const amount = tx.type === 'income' ? -tx.amount : balanceAmount(tx);
    const due = chargeDate(tx) < today ? today : chargeDate(tx);
    const card = tx.type === 'expense' && tx.cyclePaymentDate && tx.paymentMethodId ? tx.paymentMethodId : null;
    const id = card ? `card:${card}:${tx.cyclePaymentDate}` : tx.id;
    const was = items.get(id);
    if (was) was.amount += amount;
    else items.set(id, { id, date: due, amount, concept: tx.concept, cardId: card, categoryId: tx.categoryId });
  }
  const list = [...items.values()].sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const start = base.free + list.reduce((a, i) => a + i.amount, 0);
  const points: Forecast['points'] = [];
  let balance = start;
  let lowest = start;
  let shortOn: ISODate | null = start < 0 ? today : null;
  for (let d = today, i = 0; d <= base.end && i < 62; d = nextDay(d), i++) {
    balance -= d === today ? Math.max(0, daily - base.spentToday) : daily;
    for (const item of list) if (item.date === d && !moved.has(item.id)) balance -= item.amount;
    points.push({ date: d, balance });
    if (balance < lowest) lowest = balance;
    if (balance < 0 && shortOn === null) shortOn = d;
  }
  return { start, points, items: list, end: balance, lowest, shortOn };
}

export type ForecastVerdict = 'already' | 'short' | 'tight' | 'calm';

/** Already short today, short on some day, arriving with under three usual days, or calm. */
export function forecastVerdict(f: Forecast, usual: number, today: ISODate): ForecastVerdict {
  if (f.shortOn === today) return 'already';
  if (f.shortOn) return 'short';
  return f.end < usual * 3 ? 'tight' : 'calm';
}
