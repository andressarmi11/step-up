/**
 * Ticking a card purchase where its statement is paid (Movimientos, Root's
 * D2, 2026-11-23): the LAST pending purchase of a statement closes it, so
 * the app asks which account the payment left, like "Marcar pagado" in
 * Tarjetas (D11 a). The ones before it are ticked without asking.
 */
import { CARD_PAYMENT_PREFIX, type ISODate, type Transaction } from '../types';
import { statementTotal } from './partialPayment';

export interface ClosedStatement {
  cardId: string;
  paymentDate: ISODate;
  /** What the statement asks for: the amount of its "Pago tarjeta" movement. */
  amount: number;
}

/** null unless ticking `tx` paid leaves its statement with nothing pending and no payment recorded yet. */
export function closesStatement(tx: Transaction, all: readonly Transaction[]): ClosedStatement | null {
  const cardId = tx.paymentMethodId;
  const paymentDate = tx.cyclePaymentDate;
  if (!cardId || !paymentDate || tx.status === 'paid' || tx.status === 'cancelled') return null;
  const paidAlready = `${CARD_PAYMENT_PREFIX}${cardId}:${paymentDate}:`;
  if (all.some((t) => t.id.startsWith(paidAlready))) return null;
  const rows = all.filter((t) => t.paymentMethodId === cardId && t.cyclePaymentDate === paymentDate && t.status !== 'cancelled');
  if (rows.some((t) => t.id !== tx.id && t.status !== 'paid')) return null;
  const amount = statementTotal(cardId, paymentDate, rows.some((t) => t.id === tx.id) ? rows : [...rows, tx]);
  return amount > 0 ? { cardId, paymentDate, amount } : null;
}
