/**
 * Cuadre con el banco (auditoría 1.3.0, propuesta 6; rehecho en 1.25.0).
 * Once in a while the person types what they really have between accounts
 * and cash. The app compares it with what the movements say they should
 * have: the balance of the last cuadre plus what moved since.
 *
 * "What moved since" is a difference of two running totals, not a list of
 * rows dated after the cuadre: `implied` is the net of everything paid when
 * the cuadre was saved, so marking an old pending row as paid later, or
 * editing a row, moves the expected figure by exactly that much.
 *
 * Accounts and cash are ONE pot: a cash withdrawal leaves an account and
 * enters the wallet, net zero. Credit cards and savings pockets are not in
 * it (cards have their own screen; pockets are Mis ahorros).
 */
import { balanceAmount, carriedFrom, CARD_REST_PREFIX, type Id, type ISODate, type Transaction } from '../types';

export interface ReconcileMark {
  /** The day of the cuadre. */
  date: ISODate;
  /** When it was made (ISO datetime). */
  at: string;
  /** What the person said they had, in whole units of the main currency. */
  balance: number;
  /** What the movements added up to (`impliedBalance`) at that moment. */
  implied: number;
  /** The Ajuste row it created, if any (already inside `implied`). */
  adjustId?: Id;
}

/** Paid income minus paid expenses up to `today`, outside credit cards and savings moves. */
export function impliedBalance(txs: readonly Transaction[], creditIds: ReadonlySet<Id>, today: ISODate): number {
  let net = 0;
  for (const t of txs) {
    if (t.status !== 'paid' || t.savingsOut || t.date > today) continue;
    if (t.paymentMethodId && creditIds.has(t.paymentMethodId)) continue;
    if (carriedFrom(t) !== null || t.id.startsWith(CARD_REST_PREFIX)) continue;
    net += t.type === 'income' ? t.amount : -balanceAmount(t);
  }
  return net;
}

/** What the app expects the person to hold today. */
export function expectedBalance(
  txs: readonly Transaction[], creditIds: ReadonlySet<Id>, mark: ReconcileMark, today: ISODate,
): number {
  return mark.balance + impliedBalance(txs, creditIds, today) - mark.implied;
}
