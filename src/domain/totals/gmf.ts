/**
 * 4×1000 (GMF), opcional (auditoría 1.3.0, propuesta 7): an estimate of the
 * tax on what left a bank account (debit or transfer) in a range, for whoever
 * has no exempt account. Cash and card purchases don't pay it at the till.
 */
import type { Id, PaymentMethodType, Transaction } from '../types';

export const GMF_RATE = 0.004;

export function gmfEstimate(spend: readonly Transaction[], methodTypeById: ReadonlyMap<Id, PaymentMethodType>): number {
  let base = 0;
  for (const t of spend) {
    const type = t.paymentMethodId ? methodTypeById.get(t.paymentMethodId) : undefined;
    if (t.type === 'expense' && (type === 'debit' || type === 'transfer')) base += t.amount;
  }
  return Math.round(base * GMF_RATE);
}
