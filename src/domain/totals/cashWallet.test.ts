import { describe, expect, it } from 'vitest';
import type { Transaction } from '../types';
import { cardPaymentRow } from '../credit-card/cardPayment';
import { cashInWallet } from './cashWallet';
import { impliedBalance } from '../reconcile/reconcile';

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
  it('a retiro passed to efectivo is neutral: accounts and cash are one pot', () => {
    const txs = [
      tx({ amount: 200000, savingsOut: true, categoryId: null, paymentMethodId: 'pm-debit' }),
      tx({ amount: 50000, savingsOut: true, categoryId: 'cat-ahorro', paymentMethodId: 'pm-debit' }),
    ];
    expect(impliedBalance(txs, new Set(), '2026-11-06')).toBe(0);
  });

  it('paying the card in cash takes it out of the wallet (1.30.0)', () => {
    const retiro = tx({ amount: 200_000, savingsOut: true, categoryId: null, paymentMethodId: null });
    const pay = cardPaymentRow({ cardId: 'tc', paymentDate: '2026-11-02', fromId: 'pm-cash', amount: 50_000, concept: 'Pago tarjeta', today: '2026-11-03', now: '2026-11-03T10:00:00Z' });
    expect(cashInWallet([retiro, pay], cash, '2026-11-06')).toBe(150_000);
  });
});
