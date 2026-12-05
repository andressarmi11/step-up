import { describe, expect, it } from 'vitest';
import { balanceTotals } from './balanceTotals';
import { SAVINGS_CATEGORY_ID, type Transaction } from '../types';

const tx = (p: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36), type: 'expense', concept: 'x', amount: 0, date: '2026-11-12', categoryId: 'c', paymentMethodId: null,
  status: 'paid', quincenaKey: null, createdAt: '2026-11-12T10:00:00Z', updatedAt: '2026-11-12T10:00:00Z', ...p,
});

describe('balanceTotals (audit 2026-12-05, FIN-3: the case of mesa A)', () => {
  it('counts the month as Análisis does: pending included, Ahorro apart, card payment out', () => {
    const totals = balanceTotals([
      tx({ type: 'income', amount: 4_000_000 }),
      tx({ type: 'income', amount: 4_000_000, status: 'pending' }),
      tx({ amount: 500_000 }),
      tx({ amount: 300_000, categoryId: SAVINGS_CATEGORY_ID }),
      tx({ amount: 1_200_000, status: 'pending' }),
      tx({ amount: 1_000_000, paymentMethodId: 'mc' }),
      tx({ id: 'cardpay:mc:2026-12-02:x', amount: 1_000_000, categoryId: null, savingsOut: true }),
      tx({ amount: 99, status: 'cancelled' }),
    ]);
    expect(totals).toEqual({ income: 8_000_000, expense: 2_700_000, saved: 300_000 });
  });
});
