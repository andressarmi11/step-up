import { describe, expect, it } from 'vitest';
import type { Transaction } from '../types';
import { cashInWallet } from './cashWallet';
import { movedSince } from '../reconcile/reconcile';

const tx = (p: Partial<Transaction>): Transaction => ({
  id: crypto.randomUUID(), type: 'expense', concept: 'x', amount: 0, date: '2026-11-02', categoryId: 'cat-comida',
  paymentMethodId: 'pm-cash', status: 'paid', quincenaKey: null, createdAt: '2026-11-02T10:00:00Z', updatedAt: '', ...p,
});
const cash = new Set(['pm-cash']);

describe('cashInWallet', () => {
  it('is null until a retiro is passed to efectivo', () => {
    expect(cashInWallet([tx({ amount: 5000 })], cash, '2026-11-06')).toBeNull();
  });

  it('adds retiros, takes cash spends, from the first retiro on', () => {
    const txs = [
      tx({ amount: 9000, date: '2026-11-01' }), // before: ignored
      tx({ amount: 200000, savingsOut: true, categoryId: null, paymentMethodId: 'pm-debit', date: '2026-11-02' }),
      tx({ amount: 30000 }),
      tx({ amount: 10000, type: 'income' }),
      tx({ amount: 5000, status: 'cancelled' }),
      tx({ amount: 7000, paymentMethodId: 'pm-debit' }),
    ];
    expect(cashInWallet(txs, cash, '2026-11-06')).toBe(180000);
  });
});

describe('cuadre', () => {
  it('counts a retiro passed to efectivo as money out of the account', () => {
    const mark = { date: '2026-11-01', at: '2026-11-01T00:00:00Z', balance: 0 };
    const txs = [
      tx({ amount: 200000, savingsOut: true, categoryId: null, paymentMethodId: 'pm-debit' }),
      tx({ amount: 50000, savingsOut: true, categoryId: 'cat-ahorro', paymentMethodId: 'pm-debit' }),
    ];
    expect(movedSince(txs, 'pm-debit', mark, '2026-11-06')).toBe(-200000);
  });
});
