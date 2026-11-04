import { describe, expect, it } from 'vitest';
import { closingKey, periodClosing } from './closing';
import { DEFAULT_PAY_DAYS } from './period';
import { withResolvedPeriods } from './resolve';
import { SAVINGS_CATEGORY_ID, type Transaction } from '../types';

const tx = (over: Partial<Transaction>): Transaction => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  type: 'expense', concept: 'x', amount: 0, date: '2026-10-15', categoryId: 'cat-alimentacion',
  paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '',
  ...over,
});

describe('closingKey', () => {
  it('is the running period on its last day and the closed one for 3 days after', () => {
    expect(closingKey('2026-10-23', DEFAULT_PAY_DAYS)).toBeNull();
    expect(closingKey('2026-10-24', DEFAULT_PAY_DAYS)).toBe('2026-10-Q1');
    expect(closingKey('2026-10-25', DEFAULT_PAY_DAYS)).toBe('2026-10-Q1');
    expect(closingKey('2026-10-27', DEFAULT_PAY_DAYS)).toBe('2026-10-Q1');
    expect(closingKey('2026-10-28', DEFAULT_PAY_DAYS)).toBeNull();
  });

  it('works for a monthly pay', () => {
    expect(closingKey('2026-10-31', [1])).toBe('2026-10-Q1');
    expect(closingKey('2026-11-02', [1])).toBe('2026-10-Q1');
    expect(closingKey('2026-11-04', [1])).toBeNull();
  });
});

describe('periodClosing', () => {
  const list = [
    tx({ type: 'income', amount: 2_000_000, date: '2026-10-10', categoryId: null }),
    tx({ amount: 500_000, date: '2026-10-11', categoryId: 'mercado' }),
    tx({ amount: 300_000, date: '2026-10-12', categoryId: 'transporte' }),
    tx({ amount: 100_000, date: '2026-10-13', categoryId: 'salidas' }),
    tx({ amount: 50_000, date: '2026-10-14', categoryId: 'otros' }),
    tx({ amount: 200_000, date: '2026-10-20', categoryId: SAVINGS_CATEGORY_ID }),
    tx({ amount: 400_000, date: '2026-10-22', status: 'pending', categoryId: 'arriendo' }),
    // The period before: 1.000.000 spent.
    tx({ amount: 1_000_000, date: '2026-09-28', categoryId: 'mercado' }),
    // What the period left, passed on: still counts as left over.
    tx({ id: 'carry:2026-10-Q1', type: 'income', amount: 450_000, date: '2026-10-25', categoryId: null }),
  ];

  it('left over, spending against the period before and the top 3', () => {
    const c = periodClosing(withResolvedPeriods(list), '2026-10-Q1', '2026-10-25', DEFAULT_PAY_DAYS);
    expect(c.leftover).toBe(450_000);
    expect(c.spent).toBe(1_350_000);
    expect(c.previousSpent).toBe(1_000_000);
    expect(c.changePct).toBe(35);
    expect(c.endsToday).toBe(false);
    expect(c.top.map((x) => x.categoryId)).toEqual(['mercado', 'arriendo', 'transporte']);
  });

  it('no comparison without spending before', () => {
    const c = periodClosing(withResolvedPeriods(list.slice(0, 3)), '2026-10-Q1', '2026-10-24', DEFAULT_PAY_DAYS);
    expect(c.changePct).toBeNull();
    expect(c.endsToday).toBe(true);
  });
});
