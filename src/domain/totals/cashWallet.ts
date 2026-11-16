/**
 * "En la billetera": what the cash method should hold. Every retiro passed to
 * efectivo adds, everything paid or received in cash moves it. Counted from
 * the first retiro passed to efectivo, so cash spent before that (with
 * billetes nobody recorded getting) doesn't make it negative. null when
 * there's none yet.
 */
import { isCardPayment, isCashMove, type Id, type ISODate, type Transaction } from '../types';

export function cashInWallet(txs: readonly Transaction[], cashMethodIds: ReadonlySet<Id>, today: ISODate): number | null {
  const live = txs.filter((t) => t.status !== 'cancelled' && t.date <= today);
  const moves = live.filter(isCashMove);
  if (moves.length === 0) return null;
  const from = moves.reduce((min, t) => (t.date < min ? t.date : min), moves[0]!.date);
  let total = 0;
  for (const t of live) {
    if (t.date < from) continue;
    if (isCashMove(t)) total += t.amount;
    else if (t.paymentMethodId && cashMethodIds.has(t.paymentMethodId) && t.status === 'paid' && (!t.savingsOut || isCardPayment(t))) {
      total += t.type === 'income' ? t.amount : -t.amount;
    }
  }
  return total;
}
