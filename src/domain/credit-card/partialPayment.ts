/**
 * "Pagué otro monto" (auditoría 1.3.0, propuesta 5): paying part of a card
 * statement. Every row of the cycle is marked paid, and what wasn't paid
 * moves to the next statement as two rows:
 *  - a credit on THIS statement, so it totals what was really paid;
 *  - a pending charge on the NEXT one, so the debt stays on the card (cupo)
 *    and lands in the pay period when it will be paid ("Te queda").
 * Ids are deterministic (CARD_REST_PREFIX): paying the same statement again
 * rewrites the same two rows instead of piling up new ones.
 */
import { addDays, parseISO, toISO } from '../dates';
import { CARD_REST_PREFIX, cardPaymentKey, type ISODate, type PaymentMethod, type Transaction } from '../types';
import { cardAmount } from './availableCredit';
import { calculateCreditCardCycle } from './cycle';

export function restIds(cardId: string, paymentDate: ISODate): { here: string; next: string } {
  const base = `${CARD_REST_PREFIX}${cardId}:${paymentDate}`;
  return { here: base, next: `${base}:next` };
}

/** What the statement asks for, without the credit a previous partial payment left on it. */
export function statementTotal(cardId: string, paymentDate: ISODate, txs: readonly Transaction[]): number {
  const { here } = restIds(cardId, paymentDate);
  return txs.filter((t) => t.id !== here && t.status !== 'cancelled').reduce((a, t) => a + cardAmount(t), 0);
}

/**
 * The rows to save for paying `paid` of the statement due on `paymentDate`.
 * null when it isn't a partial payment (nothing paid, or all of it).
 * `txs` may include the statement's "Pago tarjeta" rows: what they already
 * paid comes off the rest too (audit 2026-12-09, FIN-8), the same rule as
 * statementOwed.
 */
export function partialPayment(
  card: PaymentMethod,
  paymentDate: ISODate,
  all: readonly Transaction[],
  paid: number,
  concepts: { here: string; next: string },
  now: string,
): Transaction[] | null {
  const key = `${card.id}:${paymentDate}`;
  const paidBefore = all.filter((t) => t.status !== 'cancelled' && cardPaymentKey(t) === key).reduce((a, t) => a + t.amount, 0);
  const txs = all.filter((t) => cardPaymentKey(t) === null);
  const total = statementTotal(card.id, paymentDate, txs);
  const rest = total - paidBefore - paid;
  if (paid <= 0 || rest <= 0) return null;
  const ids = restIds(card.id, paymentDate);
  const cutoff = txs.find((t) => t.cycleCutoffDate)?.cycleCutoffDate
    ?? calculateCreditCardCycle(paymentDate, card.cutoffDay, card.paymentDay).cycleStart;
  const next = calculateCreditCardCycle(toISO(addDays(parseISO(cutoff), 1)), card.cutoffDay, card.paymentDay);
  const base = {
    amount: rest, date: paymentDate, categoryId: null, paymentMethodId: card.id, quincenaKey: null,
    createdAt: now, updatedAt: now,
  } as const;
  const marked = txs
    .filter((t) => t.id !== ids.here && t.status !== 'paid' && t.status !== 'cancelled')
    .map((t) => ({ ...t, status: 'paid' as const, updatedAt: now }));
  return [
    ...marked,
    { ...base, id: ids.here, type: 'income', concept: concepts.here, status: 'paid', cycleCutoffDate: cutoff, cyclePaymentDate: paymentDate },
    { ...base, id: ids.next, type: 'expense', concept: concepts.next, status: 'pending', cycleCutoffDate: next.cycleCutoff, cyclePaymentDate: next.paymentDate },
  ];
}
