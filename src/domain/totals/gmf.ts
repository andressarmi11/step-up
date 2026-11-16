/**
 * 4×1000 (GMF), opcional (auditoría 1.3.0, propuesta 7): an estimate of the
 * tax on what left a bank account (debit or transfer) in a range, for whoever
 * has no exempt account. Cash and card purchases don't pay it at the till.
 */
import type { Id, PaymentMethodType, Transaction } from '../types';

export const GMF_RATE = 0.004;

/**
 * `spend`: the range's spending rows. `moves`: money that left an account
 * without being spending (audit 2026-11-15, FIN-10): a withdrawal to cash
 * (isCashMove) or paying a card from an account; the bank taxes both.
 * Cancelled rows never count.
 */
export function gmfEstimate(
  spend: readonly Transaction[],
  methodTypeById: ReadonlyMap<Id, PaymentMethodType>,
  moves: readonly Transaction[] = [],
): number {
  let base = 0;
  for (const t of [...spend, ...moves]) {
    if (t.type !== 'expense' || t.status === 'cancelled') continue;
    const type = t.paymentMethodId ? methodTypeById.get(t.paymentMethodId) : undefined;
    if (type === 'debit' || type === 'transfer') base += t.amount;
  }
  return Math.round(base * GMF_RATE);
}
