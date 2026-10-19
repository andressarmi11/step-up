import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/domain/types';
import { average, changePct, chartBuckets, chartSeries } from './chartSeries';
import { cleanSpec, toggleSeries, withGroup } from './chartSpec';

const PAY = [1];
function tx(p: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amount' | 'date'>): Transaction {
  return {
    concept: p.id, categoryId: null, paymentMethodId: null, status: 'paid', isRecurring: false,
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...p,
  } as Transaction;
}

describe('chartBuckets', () => {
  it('months, oldest first, by the pay cycle', () => {
    const b = chartBuckets('month', 3, '2026-10-15', PAY);
    expect(b.map((x) => x.month)).toEqual([8, 9, 10]);
    expect(b[2]).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
  });

  it('days and weeks end on the given day', () => {
    expect(chartBuckets('day', 2, '2026-10-15', PAY).map((x) => x.from)).toEqual(['2026-10-14', '2026-10-15']);
    expect(chartBuckets('week', 2, '2026-10-15', PAY)).toEqual([
      { from: '2026-10-02', to: '2026-10-08', month: 10, day: 2 },
      { from: '2026-10-09', to: '2026-10-15', month: 10, day: 9 },
    ]);
  });
});

describe('chartSeries', () => {
  const rows = [
    tx({ id: 'sal', type: 'income', amount: 1000, date: '2026-10-02' }),
    tx({ id: 'food', type: 'expense', amount: 300, date: '2026-10-05' }),
    tx({ id: 'save', type: 'expense', amount: 200, date: '2026-10-06', categoryId: 'cat-ahorro' }),
    tx({ id: 'gone', type: 'expense', amount: 999, date: '2026-10-07', status: 'cancelled' }),
    tx({ id: 'sep', type: 'expense', amount: 50, date: '2026-09-20' }),
  ];
  const out = tx({ id: 'out', type: 'expense', amount: 80, date: '2026-10-08', categoryId: 'cat-ahorro', savingsOut: true });

  it('Ahorro is apart from Gastos, and the balance takes what was set aside', () => {
    const { values } = chartSeries({ group: 'month', count: 2 }, '2026-10-15', '2026-10-15', rows, [rows[2]!, out], 100, PAY);
    expect(values.income).toEqual([0, 1000]);
    expect(values.expense).toEqual([50, 300]);
    expect(values.balance).toEqual([-50, 500]);
    // What you had at the end of each month: 100 opening, +200, −80.
    expect(values.saving).toEqual([100, 220]);
  });

  it('by day, by date', () => {
    const { values } = chartSeries({ group: 'day', count: 3 }, '2026-10-07', '2026-10-15', rows, [], 0, PAY);
    expect(values.expense).toEqual([300, 0, 0]);
  });
});

describe('helpers', () => {
  it('change and average', () => {
    expect(changePct([100, 103])).toBe(3);
    expect(changePct([0, 5])).toBeNull();
    expect(average([1, 2])).toBe(2);
  });

  it('a spec keeps at least one series, and its period fits the grouping', () => {
    const s = { kind: 'bar' as const, series: ['expense' as const], group: 'month' as const, count: 12 };
    expect(toggleSeries(s, 'expense')).toEqual(s);
    expect(toggleSeries(s, 'income').series).toEqual(['income', 'expense']);
    expect(withGroup(s, 'day').count).toBe(14);
    expect(cleanSpec({ kind: 'line', series: ['nope'], group: 'day', count: 14 })).toBeNull();
    expect(cleanSpec({ kind: 'line', series: ['saving'], group: 'week', count: 99 })).toEqual({ kind: 'line', series: ['saving'], group: 'week', count: 8 });
  });
});
