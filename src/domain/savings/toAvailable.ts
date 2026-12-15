/**
 * "Sacar · A tu disponible" (1.54.0, Root 2026-12-15): the row it writes and
 * what it does to the running period, for the "¿Seguro?" before saving.
 * The money is spread over the days left, like any other money of the
 * period (Root's choice), so "Puedes gastar hoy" goes up by a share of it.
 */
import { calculatePeriodBalance } from '../period/balance';
import { dailyAllowance, todayLeft } from '../period/today';
import type { ResolvedPeriods } from '../period/resolve';
import { FROM_SAVINGS_PREFIX, SAVINGS_CATEGORY_ID, type ISODate, type PeriodKey, type Transaction } from '../types';

export function fromSavingsRow(
  { amount, date, pocketId, concept, now, uuid }: { amount: number; date: ISODate; pocketId: string | null; concept: string; now: string; uuid: string },
): Transaction {
  return {
    id: `${FROM_SAVINGS_PREFIX}${uuid}`, type: 'income', concept, amount, date,
    categoryId: SAVINGS_CATEGORY_ID, paymentMethodId: null, status: 'paid', quincenaKey: null,
    ...(pocketId ? { pocketId } : {}),
    createdAt: now, updatedAt: now,
  };
}

export interface AvailableChange {
  /** Te queda of the running period, before and after. */
  left: [number, number];
  /** Inicio's big figure (what's still free today), before and after. */
  today: [number, number];
}

/** What adding `amount` back to the period `key` (running today, ending `end`) changes. */
export function availableChange(
  rows: Array<Transaction & ResolvedPeriods>, key: PeriodKey, today: ISODate, end: ISODate, amount: number,
  repeating: ReadonlySet<string> = new Set(),
): AvailableChange {
  const { remainder } = calculatePeriodBalance(rows, key);
  const figure = (r: number) => todayLeft(dailyAllowance(rows, key, r, today, end, repeating)).amount;
  return { left: [remainder, remainder + amount], today: [figure(remainder), figure(remainder + amount)] };
}
