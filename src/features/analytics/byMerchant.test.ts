import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/domain/types';
import { merchantGroups, spendByMerchant } from './byMerchant';

const tx = (concept: string, amount: number, extra: Partial<Transaction> = {}) =>
  ({ id: concept + amount, type: 'expense', concept, amount, date: '2026-10-10', categoryId: null, paymentMethodId: null, status: 'paid', ...extra }) as Transaction;

describe('spendByMerchant', () => {
  it('groups by merchant, ignoring case and accents, biggest first', () => {
    expect(spendByMerchant([tx('Rappi', 10), tx('Uber', 30), tx('rappi', 5), tx('Éxito', 1), tx('Exito', 1)])).toEqual([
      { name: 'Uber', amount: 30, count: 1 },
      { name: 'Rappi', amount: 15, count: 2 },
      { name: 'Éxito', amount: 2, count: 2 },
    ]);
  });

  it('puts a branch into its chain, word by word', () => {
    const out = spendByMerchant([tx('Exito Laureles', 40), tx('Exito', 10), tx('Exitosa', 5)]);
    expect(out).toEqual([{ name: 'Exito', amount: 50, count: 2 }, { name: 'Exitosa', amount: 5, count: 1 }]);
  });

  it('a name in another category is not a branch (audit A-7)', () => {
    const out = spendByMerchant([tx('Uber', 20, { categoryId: 'transport' }), tx('Uber Eats', 30, { categoryId: 'food' })]);
    expect(out).toEqual([{ name: 'Uber Eats', amount: 30, count: 1 }, { name: 'Uber', amount: 20, count: 1 }]);
  });

  it('leaves out income, cancelled, empty and generic concepts', () => {
    expect(spendByMerchant([
      tx('Nómina', 100, { type: 'income' }), tx('Rappi', 9, { status: 'cancelled' }),
      tx('', 5), tx('Pago QR', 5), tx('Transferencia', 5), tx('Retiro', 5),
    ])).toEqual([]);
  });
});

describe('merchantGroups', () => {
  it("keeps each merchant's movements, branches included, for its detail sheet", () => {
    const [exito] = merchantGroups([tx('Exito Laureles', 40), tx('Exito', 10), tx('Uber', 5)]);
    expect(exito!.name).toBe('Exito');
    expect(exito!.transactions.map((t) => t.concept).sort()).toEqual(['Exito', 'Exito Laureles']);
  });
});
