/**
 * "Marcar pagada" with the account it left (audit 2026-11-15, FIN-1b, Root's
 * D11 a): the movement that takes the statement's money out of that account.
 * See isCardPayment in ../types.ts for how every total treats it.
 */
import { CARD_PAYMENT_PREFIX, type Id, type ISODate, type Transaction } from '../types';

export function cardPaymentRow(
  { cardId, paymentDate, fromId, amount, concept, today, now }:
  { cardId: Id; paymentDate: ISODate; fromId: Id; amount: number; concept: string; today: ISODate; now: string },
): Transaction {
  return {
    // The suffix keeps an undone payment's tombstone from blocking the next one.
    id: `${CARD_PAYMENT_PREFIX}${cardId}:${paymentDate}:${Date.parse(now).toString(36)}`,
    type: 'expense', concept, amount, date: today, categoryId: null, paymentMethodId: fromId,
    status: 'paid', savingsOut: true, quincenaKey: null, createdAt: now, updatedAt: now,
  };
}
