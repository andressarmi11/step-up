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
import { balanceAmount, carriedFrom, countsInAnalytics, isFromSavings, isLoanTx, SAVINGS_CATEGORY_ID, type ISODate, type PeriodKey, type Transaction } from '../types';

export interface DailyAllowance {
  /** What can go on today, never below 0. */
  perDay: number;
  /** Everyday expenses dated today that take this period's money. */
  spentToday: number;
  /** Card purchases dated today: they leave on the statement's period, so they only show. */
  cardToday: number;
  /** When the first of those card purchases is paid (its statement's payment date), or null. */
  cardPayDate: ISODate | null;
  /** Days still to cover, today included. */
  days: number;
  /** The period's remainder without what a shared account still owes you. */
  free: number;
  /** The period is already at or below 0: nothing to spend. */
  short: boolean;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Counts in "Hoy llevas": an everyday expense dated today and written today.
 * Not a bill that falls due today (a repeat, or one written on an earlier
 * day, paid or not: it already came out of the remainder, audit F-1), not
 * a shared payment or a carry (they aren't spending, F-2/F-3), not savings.
 * A repeating shared expense written on its day (`repeating`: the ids of
 * those shared expenses) is a bill too, like a repeating one of your own
 * (1.21.0: the GitHub of a shared account showed up as "Hoy llevas").
 */
export function everyday(tx: Transaction, day: ISODate, repeating: ReadonlySet<string> = NONE): boolean {
  const made = createdDay(tx);
  // A card purchase stays pending until its statement is paid: still bought
  // today. So is anything written today for today, paid or not yet ticked:
  // ticking it later doesn't move "Puedes gastar hoy" (1.26.1).
  const done = tx.status === 'paid' || (tx.status === 'pending' && (!!tx.cyclePaymentDate || made === tx.date));
  // Written on an earlier day: a planned bill, already out of the remainder
  // since then. Ticked paid on its day it used to count as "Hoy llevas" and
  // lift "Puedes gastar hoy" by its whole amount (Root, 2026-11-10).
  const planned = made !== null && made < tx.date;
  return tx.type === 'expense' && done && !planned && tx.date === day && countsInAnalytics(tx)
    && !tx.recurringRuleId && tx.categoryId !== SAVINGS_CATEGORY_ID
    && !(tx.sharedExpenseId && repeating.has(tx.sharedExpenseId));
}

/**
 * A card row that already happened (Inicio › Recientes, audit 2026-12-14
 * FIN-5): not a planned one, written before its date (cuotas 2..N, a bill
 * set ahead), and not a repeat. A late entry (written after its date) counts.
 */
export function cardHappened(tx: Transaction): boolean {
  const made = createdDay(tx);
  return !tx.recurringRuleId && !(made !== null && made < tx.date);
}

/** The device's local day a row was written, or null when unknown. */
function createdDay(tx: Transaction): ISODate | null {
  const c = new Date(tx.createdAt);
  if (Number.isNaN(c.getTime())) return null;
  return `${c.getFullYear()}-${String(c.getMonth() + 1).padStart(2, '0')}-${String(c.getDate()).padStart(2, '0')}`;
}

/**
 * Today's spending is added back to the remainder before dividing, so what
 * was spent today doesn't shrink today's own allowance: the bar fills up
 * instead, and tomorrow's figure is recalculated from what's left. A
 * saving made today does shrink it (it isn't spending, it's money set aside).
 * What a shared account owes you isn't counted until it's paid (audit F-4):
 * money that hasn't arrived is no money to spend.
 */
export function dailyAllowance(
  transactions: Array<Transaction & ResolvedPeriods>,
  key: PeriodKey,
  remainder: number,
  today: ISODate,
  periodEnd: ISODate,
  repeating: ReadonlySet<string> = NONE,
): DailyAllowance {
  let spentToday = 0;
  let cardToday = 0;
  let cardPayDate: ISODate | null = null;
  let owedToYou = 0;
  for (const tx of transactions) {
    if (tx.type === 'income' && tx.sharedKind && tx.status !== 'paid' && tx.status !== 'cancelled' && tx.chargePeriodKey === key) {
      owedToYou += tx.amount;
    }
    if (!everyday(tx, today, repeating)) continue;
    if (tx.chargePeriodKey === key) spentToday += balanceAmount(tx);
    else if (tx.cyclePaymentDate) {
      cardToday += balanceAmount(tx);
      if (!cardPayDate || tx.cyclePaymentDate < cardPayDate) cardPayDate = tx.cyclePaymentDate;
    }
  }
  const days = daysLeft(today, periodEnd) + 1;
  const available = remainder - owedToYou + spentToday;
  return {
    perDay: available > 0 ? Math.floor(available / days) : 0,
    spentToday,
    cardToday,
    cardPayDate,
    days,
    free: remainder - owedToYou,
    short: available <= 0,
  };
}

/**
 * Day by day, what went on everyday spending from `start` to `end` (the bars
 * under "Puedes gastar hoy", Esencial). Same rule as spentToday, card
 * purchases included: the bars show what you bought, not what you paid.
 */
export function dailySpending(
  transactions: Transaction[],
  start: ISODate,
  end: ISODate,
  repeating: ReadonlySet<string> = NONE,
): Array<{ date: ISODate; amount: number }> {
  const out: Array<{ date: ISODate; amount: number }> = [];
  const byDay = new Map<ISODate, number>();
  for (const tx of transactions) {
    if (tx.date < start || tx.date > end || !everyday(tx, tx.date, repeating)) continue;
    byDay.set(tx.date, (byDay.get(tx.date) ?? 0) + balanceAmount(tx));
  }
  const d = new Date(`${start}T12:00:00Z`);
  for (let i = 0; i < 62; i++) {
    const iso = d.toISOString().slice(0, 10) as ISODate;
    if (iso > end) break;
    out.push({ date: iso, amount: byDay.get(iso) ?? 0 });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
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
  /** Dates of the savings "Repartir" wrote, from any device (they sync). */
  splitDates: readonly ISODate[] = [],
): Transaction | null {
  const since = toISO(addDays(parseISO(today), -PAY_SPLIT_DAYS));
  let best: Transaction | null = null;
  for (const tx of transactions) {
    if (tx.type !== 'income' || tx.status !== 'paid' || tx.chargePeriodKey !== key) continue;
    if (carriedFrom(tx) !== null || tx.sharedKind || isLoanTx(tx) || isFromSavings(tx) || handled.has(tx.id)) continue;
    if (tx.date > today || tx.date < since || tx.amount <= 0 || tx.amount < periodIncome * PAY_SHARE) continue;
    // Already split on this or another device (audit F-6): a split on or
    // after its day belongs to it. A later pay (the prima) is offered again.
    if (splitDates.some((d) => d >= tx.date)) continue;
    // Money moved from another of your accounts (A-3): an expense of the same
    // amount a day around it is the other half, not a pay.
    if (transactions.some((o) => o.type === 'expense' && o.status !== 'cancelled' && o.amount === tx.amount
      && Math.abs(Date.parse(o.date) - Date.parse(tx.date)) <= 86_400_000)) continue;
    if (!best || tx.date > best.date || (tx.date === best.date && tx.amount > best.amount)) best = tx;
  }
  return best;
}

/**
 * The big figure of Inicio (Root, 2026-12-13): what is still free today, the
 * day's allowance minus what already went today; past it, how much over.
 * A card purchase paid in a later period doesn't lower it (Root, 2026-12-14,
 * option B, D2 b -> c): no money leaves today, the card is paid with that
 * period's money (A-7). Inicio shows it apart, with its payment date.
 */
export function todayLeft({ perDay, spentToday, short }: Pick<DailyAllowance, 'perDay' | 'spentToday' | 'short'>): { over: boolean; amount: number } {
  const left = perDay - spentToday;
  return left < 0 && !short ? { over: true, amount: -left } : { over: false, amount: Math.max(left, 0) };
}
