/**
 * Groups transactions by period for the list. Presentation (labels,
 * colors), not business logic — the math lives in domain/periodo/*.
 *
 * It used to only know about two windows per month: the label was
 * "Quincena del {10|25}" and the color came from a ternary over Q1/Q2.
 * Now it depends on how many pay days there are, which is what tells
 * monthly apart from biweekly.
 */
import { compareISO } from '@/domain/dates';
import { calculatePeriodBalance, type PeriodBalance } from '@/domain/period/balance';
import { calculatePeriod, rangeFromKey, normalizePayDays, DEFAULT_PAY_DAYS, type PayDays } from '@/domain/period/period';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { chargeDate } from '@/domain/period/chargeDate';
import type { ISODate, PeriodKey, Transaction } from '@/domain/types';
import { monthName } from '@/components/ui/MonthNav';
import { monthFromLabel, payPeriodLabel } from '@/i18n/periodLabels';
import { shortRange } from '@/lib/formatShortDate';

export function formatRangeLabel(start: string, end: string): string {
  return shortRange(start, end);
}

/**
 * Period colors. There were two tokens from when the app only knew about
 * biweekly periods; with a single pay day the first one is used, and if
 * there are ever more than two they cycle through instead of running out
 * of color.
 */
const PERIOD_COLORS = ['--period-10', '--q25'] as const;
const SOFT = ['--period-10-soft', '--q25-soft'] as const;

/**
 * A card purchase lives in TWO periods (Root, 2026-11-23): where it was
 * bought, as a grey "echo" that can't be ticked and adds to nothing, and
 * where its statement is paid, as a normal row under the payment day. It's
 * the same movement drawn twice; no number changes (the Restante already
 * counted it in the payment period, see domain/period/resolve.ts).
 */
export type ListTx = Transaction & {
  /** The purchase-period copy: no circle, not in any total. */
  echo?: boolean;
  /** The payment-period copy: listed on this day (chargeDate: payOn or cyclePaymentDate), not on the purchase day. */
  listDate?: ISODate;
};

/** The day a row is drawn under. */
export const listDateOf = (tx: ListTx): ISODate => tx.listDate ?? tx.date;

/**
 * Bought in one period and paid in another: the only rows that split. A
 * card purchase, or anything moved by hand to another day (payOn, "Mover
 * a…", 2026-12-08): its echo stays where it was, its row goes where the
 * money leaves.
 */
export function splitsAcrossPeriods(tx: Transaction & { recordPeriodKey: PeriodKey; chargePeriodKey: PeriodKey }): boolean {
  return Boolean(tx.cyclePaymentDate || tx.payOn) && tx.recordPeriodKey !== tx.chargePeriodKey;
}

/** The echo's line: where it was moved to, or the statement that pays it. */
export function echoTextKey(tx: Transaction): 'transactions.echoMoved' | 'transactions.echoPaid' | 'transactions.echoDue' {
  return tx.payOn ? 'transactions.echoMoved' : tx.status === 'paid' ? 'transactions.echoPaid' : 'transactions.echoDue';
}

export interface PeriodGroup {
  key: PeriodKey;
  label: string;
  rangeLabel: string;
  start: string;
  end: string;
  colorVar: (typeof PERIOD_COLORS)[number];
  softVar: (typeof SOFT)[number];
  balance: PeriodBalance;
  transactions: ListTx[];
}

/**
 * What a period is called on screen.
 *
 * With two or more pay days it's still "Quincena del 10" — the word the
 * person already uses. With just one, calling it a "pay period" would be
 * a lie: if the month starts on day 1 it's called by its name
 * ("Septiembre"), and if it starts on the pay day it says since when,
 * because their September isn't the calendar's.
 */
export function periodGroupLabel(payments: PayDays, index: number, key: PeriodKey): string {
  if (payments.length > 1) return `${payPeriodLabel()} ${payments[index - 1]}`;

  const day = payments[0]!;
  if (day === 1) {
    const month = Number(key.slice(5, 7));
    const name = monthName(month);
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return `${monthFromLabel()} ${day}`;
}

export function groupByPeriod(
  transactions: Transaction[],
  payDays: PayDays = DEFAULT_PAY_DAYS,
  /**
   * Where each header's remaining amount comes from. By default, the same
   * thing that's listed — but the caller usually passes the WHOLE
   * history, and has to: a September card purchase gets charged in
   * October, so October's remaining amount depends on a transaction that
   * October's list doesn't show. Without this the header said one number
   * and the dashboard another for the same pay period.
   */
  paraBalance: Transaction[] = transactions,
  /**
   * With today, a period that hasn't ended lists its days from the
   * nearest to the farthest (what's due next on top); a finished one stays
   * as history, newest first. Without it (search), always newest first.
   */
  today?: string,
  /**
   * The periods on screen. With them, a card purchase splits into its echo
   * (purchase period) and its payment row (payment period), each only if
   * that period is one of these. Without them (search, tests), every row
   * shows once, where it was recorded.
   */
  windowKeys?: readonly PeriodKey[],
): PeriodGroup[] {
  // The schedule (with its weekend/holiday rule) for the dates; the plain days for the names.
  const payments = normalizePayDays(payDays);
  const resolved = withResolvedPeriods(transactions, payDays);
  const resolvedForBalance = paraBalance === transactions
    ? resolved
    : withResolvedPeriods(paraBalance, payDays);

  const byKey = new Map<PeriodKey, ListTx[]>();
  const put = (key: PeriodKey, tx: ListTx) => {
    const list = byKey.get(key) ?? [];
    list.push(tx);
    byKey.set(key, list);
  };
  for (const tx of resolved) {
    if (!windowKeys || !splitsAcrossPeriods(tx)) {
      if (!windowKeys || windowKeys.includes(tx.recordPeriodKey)) put(tx.recordPeriodKey, tx);
      continue;
    }
    if (windowKeys.includes(tx.recordPeriodKey)) put(tx.recordPeriodKey, { ...tx, echo: true });
    if (windowKeys.includes(tx.chargePeriodKey)) put(tx.chargePeriodKey, { ...tx, listDate: chargeDate(tx) });
  }

  const groups: PeriodGroup[] = [];
  for (const key of byKey.keys()) {
    const range = rangeFromKey(key, payDays);
    const i = range.index;
    const ascending = today !== undefined && range.end >= today;
    const txs = (byKey.get(key) ?? []).slice()
      .sort((x, y) => (ascending ? compareISO(listDateOf(x), listDateOf(y)) : compareISO(listDateOf(y), listDateOf(x))));
    groups.push({
      key,
      label: periodGroupLabel(payments, i, key),
      rangeLabel: formatRangeLabel(range.start, range.end),
      start: range.start,
      end: range.end,
      colorVar: PERIOD_COLORS[(i - 1) % PERIOD_COLORS.length]!,
      softVar: SOFT[(i - 1) % SOFT.length]!,
      balance: calculatePeriodBalance(resolvedForBalance, key),
      transactions: txs,
    });
  }

  // Chronological: the 10th's pay period before the 25th's.
  //
  // It used to go the other way (most recent first), which is right for
  // an infinite feed but not for a month: the list opened on the 25th's
  // pay period and you had to scroll down to see how the month started.
  // With the month window already scoped, reading in order is the
  // natural thing.
  return groups.sort((x, y) => compareISO(x.start, y.start));
}

export interface DayGroup<T extends ListTx = ListTx> {
  date: string;
  transactions: T[];
  /** Incomes minus expenses of the day, leaving out the cancelled ones and the card echoes. */
  net: number;
  /** Card purchases made this day and paid later (echoes): shown apart, "En tarjeta $X". */
  onCard: number;
  /** Cards whose statement is paid this day ("2 Dic · Pago Mastercard Black"). */
  cardsPaid: string[];
}

/**
 * Splits a period's rows by day (Esencial: "HOY · +$219.100"), keeping
 * their order: consecutive rows with the same date make one day.
 */
export function groupByDay<T extends ListTx>(list: readonly T[]): DayGroup<T>[] {
  const days: DayGroup<T>[] = [];
  for (const tx of list) {
    const date = listDateOf(tx);
    let day = days[days.length - 1];
    if (!day || day.date !== date) {
      day = { date, transactions: [], net: 0, onCard: 0, cardsPaid: [] };
      days.push(day);
    }
    day.transactions.push(tx);
    if (tx.status === 'cancelled') continue;
    if (tx.echo) { day.onCard += tx.amount; continue; }
    // A card payment, a cash withdrawal or "Sacar" moves money between your own
    // places: listed, never summed (audit 2026-12-05, FIN-2: the day a card
    // is paid showed its purchases twice).
    if (tx.savingsOut) continue;
    day.net += tx.type === 'income' ? tx.amount : -tx.amount;
    if (tx.listDate && tx.paymentMethodId && !day.cardsPaid.includes(tx.paymentMethodId)) day.cardsPaid.push(tx.paymentMethodId);
  }
  return days;
}

/** The colour of the period a date falls in, as the lists paint it (even periods ochre). Movimientos and Inicio share it (FE-7). */
export function periodColorOf(date: ISODate, payDays: PayDays): string {
  return calculatePeriod(date, payDays).index % 2 === 0 ? 'var(--q25-text)' : 'var(--period-10-text)';
}
