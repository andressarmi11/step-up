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
import { balanceAmount, cardPaymentKey, carriedFrom, CARD_REST_PREFIX, isCardPayment, SAVINGS_CATEGORY_ID, type Id, type ISODate, type ReconcileMark, type Transaction } from '../types';

export type { ReconcileMark };

/**
 * Paid income minus paid expenses up to `today`, outside credit cards and
 * savings moves. A card payment (isCardPayment) does count: it is the
 * statement's money leaving an account.
 */
export function impliedBalance(txs: readonly Transaction[], creditIds: ReadonlySet<Id>, today: ISODate): number {
  let net = 0;
  for (const t of txs) {
    if (t.status !== 'paid' || (t.savingsOut && !isCardPayment(t)) || t.date > today) continue;
    if (t.paymentMethodId && creditIds.has(t.paymentMethodId)) continue;
    if (carriedFrom(t) !== null || t.id.startsWith(CARD_REST_PREFIX)) continue;
    net += t.type === 'income' ? t.amount : -balanceAmount(t);
  }
  return net;
}

/** After the last cuadre, up to today. */
const since = (d: ISODate | undefined, mark: ReconcileMark, today: ISODate) => !!d && d > mark.date && d <= today;

/**
 * Card statements paid since the last cuadre (audit 2026-11-15, FIN-1): card
 * purchases stay out of the pot, but paying the statement does take that
 * money out of an account. Without this the cuadre found it "missing" and
 * proposed an adjustment that took those purchases out of "Te queda" again.
 * Net of the statement's credits (refunds, the rest moved to next month).
 * Statements paid with a card payment row (1.30.0) are left out: that row
 * already takes the money out of `impliedBalance`, once.
 */
export function cardPaidSince(
  txs: readonly Transaction[], creditIds: ReadonlySet<Id>, mark: ReconcileMark, today: ISODate,
): number {
  const recorded = new Set(txs.filter((t) => t.status !== 'cancelled').map(cardPaymentKey).filter((k) => k !== null));
  let paid = 0;
  for (const t of txs) {
    if (t.status !== 'paid' || !t.paymentMethodId || !creditIds.has(t.paymentMethodId)) continue;
    if (!since(t.cyclePaymentDate, mark, today)) continue;
    if (recorded.has(`${t.paymentMethodId}:${t.cyclePaymentDate}`)) continue;
    paid += t.type === 'income' ? -t.amount : balanceAmount(t);
  }
  return Math.max(0, paid);
}

/**
 * Your part of a shared expense with no payment method, dated after the last
 * cuadre (FIN-9): it may have gone on a card, so it doesn't count until it
 * has a method. Then the running total takes it in (an account or cash) or
 * leaves it out (a card) on its own. Only rows after the mark: older ones are
 * already inside `mark.implied`, so excluding them would move the figure.
 */
export function sharedWithoutMethodSince(txs: readonly Transaction[], mark: ReconcileMark, today: ISODate): Transaction[] {
  return txs.filter((t) => t.sharedKind === 'share' && t.paymentMethodId === null && t.status === 'paid'
    && !t.savingsOut && since(t.date, mark, today));
}

/**
 * "Sacar" from savings since the last cuadre (audit 2026-11-15, FIN-11; Root
 * chose D10 a): the money comes back to an account or to cash, so the
 * expected figure adds it, the mirror of "Ahorrar" taking it out. Not when
 * it went to a credit card. Only rows after the mark, like
 * sharedWithoutMethodSince: older ones were never in `mark.implied`.
 */
export function savingsBackSince(
  txs: readonly Transaction[], creditIds: ReadonlySet<Id>, mark: ReconcileMark, today: ISODate,
): Transaction[] {
  return txs.filter((t) => t.savingsOut && t.categoryId === SAVINGS_CATEGORY_ID && t.status === 'paid'
    && !(t.paymentMethodId && creditIds.has(t.paymentMethodId)) && since(t.date, mark, today));
}

/** What the app expects the person to hold today. */
export function expectedBalance(
  txs: readonly Transaction[], creditIds: ReadonlySet<Id>, mark: ReconcileMark, today: ISODate,
): number {
  const shared = sharedWithoutMethodSince(txs, mark, today)
    .reduce((n, t) => n + (t.type === 'income' ? -t.amount : balanceAmount(t)), 0);
  const back = savingsBackSince(txs, creditIds, mark, today).reduce((n, t) => n + t.amount, 0);
  return mark.balance + impliedBalance(txs, creditIds, today) - mark.implied + shared + back - cardPaidSince(txs, creditIds, mark, today);
}
