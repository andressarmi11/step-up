import { describe, expect, it } from 'vitest';
import { closesStatement } from './closesStatement';
import { CARD_PAYMENT_PREFIX, type Transaction } from '../types';

const base = { type: 'expense', categoryId: null, quincenaKey: null, createdAt: '2026-11-12T10:00:00Z', updatedAt: '2026-11-12T10:00:00Z' } as const;
const buy = (id: string, amount: number, status: Transaction['status'] = 'pending', paymentDate = '2026-12-02'): Transaction => ({
  ...base, id, concept: id, amount, date: '2026-11-12', status, paymentMethodId: 'mc', cyclePaymentDate: paymentDate, cycleCutoffDate: '2026-11-15',
});

describe('closesStatement', () => {
  it('the last pending purchase of a statement closes it, for the whole statement', () => {
    const sf = buy('sf', 86_460);
    const other = buy('other', 83_325, 'paid');
    expect(closesStatement(sf, [sf, other])).toEqual({ cardId: 'mc', paymentDate: '2026-12-02', amount: 169_785 });
  });

  it('one before the last does not ask', () => {
    const sf = buy('sf', 86_460);
    const other = buy('other', 83_325);
    expect(closesStatement(sf, [sf, other])).toBeNull();
  });

  it('another statement of the same card does not count', () => {
    const sf = buy('sf', 86_460);
    const ps = buy('ps', 304_129, 'pending', '2027-01-02');
    expect(closesStatement(sf, [sf, ps])?.amount).toBe(86_460);
  });

  it('a statement with its payment already recorded does not ask again', () => {
    const sf = buy('sf', 86_460);
    const pay = { ...base, id: `${CARD_PAYMENT_PREFIX}mc:2026-12-02:abc`, concept: 'Pago tarjeta', amount: 86_460, date: '2026-12-02', status: 'paid', paymentMethodId: 'bank' } as Transaction;
    expect(closesStatement(sf, [sf, pay])).toBeNull();
  });

  it('unticking, or a purchase that is not on a card, never asks', () => {
    expect(closesStatement(buy('sf', 1, 'paid'), [buy('sf', 1, 'paid')])).toBeNull();
    const cash = { ...buy('x', 1), cyclePaymentDate: undefined };
    expect(closesStatement(cash, [cash])).toBeNull();
  });
});
