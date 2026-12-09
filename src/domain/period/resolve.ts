/**
 * The bridge between "which period does this transaction belong to" and
 * "add up by period". It lives apart from balance.ts so that one can be
 * tested with fixture data without depending on date arithmetic.
 *
 * A transaction falls into TWO different periods, and confusing them was
 * the bug:
 *
 *   RECORD — when you made it. This is what orders the list and the
 *            calendar. It comes from tx.date.
 *   CHARGE — when the money leaves. This is what comes off the remainder.
 *            For a credit-card purchase it's the day the statement gets
 *            paid, which can be two months later.
 *
 * For everything that isn't a card the two coincide, which is why the
 * distinction wasn't needed until now.
 */
import { calculatePeriod, DEFAULT_PAY_DAYS, earlyPayPeriod, normalizePeriodKey, type PayDays } from './period';
import { isBusinessDay } from '../holidays';
import type { PeriodKey, Transaction } from '../types';

/**
 * Where it is RECORDED: the pay period or month in which you made it.
 *
 * tx.quincenaKey wins if it was set by hand; otherwise it's calculated.
 *
 * The field is still called quincenaKey because that's the column's name in
 * Postgres, and renaming it would need a migration for no gain: its content
 * is, and always was, the period key.
 */
export function resolveRecordPeriod(tx: Transaction, payDays: PayDays = DEFAULT_PAY_DAYS): PeriodKey {
  if (tx.quincenaKey) return normalizePeriodKey(tx.quincenaKey, payDays);
  return earlyPay(tx, payDays) ?? calculatePeriod(tx.date, payDays).key;
}

/**
 * A scheduled income (a recurring rule's copy, like the salary) that came
 * on the business day before its pay day belongs to the period it pays
 * (see earlyPayPeriod). Only on the business day the pay moved to: the
 * days between it and the pay day are all non-business days, so a repeat
 * income dated on one of them (rent on Saturday the 24th) is not the pay
 * and stays on its own date, like anything else.
 */
function earlyPay(tx: Transaction, payDays: PayDays): PeriodKey | null {
  return tx.type === 'income' && tx.recurringRuleId && isBusinessDay(tx.date) ? earlyPayPeriod(tx.date, payDays) : null;
}

/**
 * Where it is CHARGED: the period the money comes out of.
 *
 * A card purchase doesn't touch your pocket the day you make it, but the
 * day you pay the statement — which is why it resolves over
 * cyclePaymentDate, already calculated and stored on the transaction from
 * the moment it's created (see domain/credit-card/cycle.ts). The period
 * comes out of the SAME calculatePeriod as always, so the edge rule was
 * already right: a payment on November 2nd falls in the October 25th pay
 * period, which runs from the 25th to the 9th; if you get paid once a
 * month, it falls in November as a whole.
 *
 * payOn wins: the day picked with "Mover a…" or by paying a card early is
 * the newest decision. Next comes quincenaKey: a period pinned by hand (a
 * repeat's copy paid early) outweighs the card's cycle, and it stays under a
 * move, so moving back to the natural day returns the row to its pinned
 * period (audit 2026-12-09, FIN-6).
 */
export function resolveChargePeriod(tx: Transaction, payDays: PayDays = DEFAULT_PAY_DAYS): PeriodKey {
  if (tx.payOn) return calculatePeriod(tx.payOn, payDays).key;
  if (tx.quincenaKey) return normalizePeriodKey(tx.quincenaKey, payDays);
  return earlyPay(tx, payDays) ?? calculatePeriod(tx.cyclePaymentDate ?? tx.date, payDays).key;
}

export interface ResolvedPeriods {
  /** Where it gets listed. */
  recordPeriodKey: PeriodKey;
  /** Where the money comes from. Differs from the above only for card purchases. */
  chargePeriodKey: PeriodKey;
}

export function withResolvedPeriods<T extends Transaction>(
  transactions: T[],
  payDays: PayDays = DEFAULT_PAY_DAYS,
): Array<T & ResolvedPeriods> {
  return transactions.map((tx) => ({
    ...tx,
    recordPeriodKey: resolveRecordPeriod(tx, payDays),
    chargePeriodKey: resolveChargePeriod(tx, payDays),
  }));
}

/**
 * A repeat's copy moved to another day keeps counting in the period it was
 * scheduled for (Root, 2026-10-26): the rent of the 25th paid on the 23rd,
 * or the salary of the 25th that arrived on the 23rd, still belong to the
 * period of the 25th. The move pins it there with quincenaKey. A card
 * purchase follows its statement instead, and a period chosen by hand wins.
 */
export function keepScheduledPeriod(prev: Transaction | null | undefined, next: Transaction, payDays: PayDays): Transaction {
  if (!prev?.recurringRuleId || next.quincenaKey || next.payOn || next.cyclePaymentDate || prev.date === next.date) return next;
  const was = resolveChargePeriod(prev, payDays);
  return resolveChargePeriod(next, payDays) === was ? next : { ...next, quincenaKey: was };
}
