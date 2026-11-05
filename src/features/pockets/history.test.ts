import { describe, expect, it } from 'vitest';
import { SAVINGS_CATEGORY_ID, type Transaction } from '@/domain/types';
import { historyTotals, savingsHistory } from './history';
import type { SavingsMove } from './types';

const tx = (o: Partial<Transaction>): Transaction => ({
  id: crypto.randomUUID(), type: 'expense', concept: 'Ahorro', amount: 100, date: '2026-10-10', categoryId: SAVINGS_CATEGORY_ID,
  paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '2026-10-10T00:00:00Z', updatedAt: '2026-10-10T00:00:00Z', ...o,
} as Transaction);
const move = (o: Partial<SavingsMove>): SavingsMove => ({ id: crypto.randomUUID(), fromPocketId: null, toPocketId: 'a', amount: 50, date: '2026-10-12', updatedAt: '2026-10-12T00:00:00Z', ...o });

describe('savingsHistory', () => {
  const rows = [
    tx({ pocketId: 'a', amount: 300, date: '2026-10-01' }),
    tx({ pocketId: 'a', amount: 80, savingsOut: true, date: '2026-10-20' }),
    tx({ pocketId: 'b', amount: 40, date: '2026-10-05' }),
    tx({ pocketId: 'a', amount: 999, date: '2026-12-01' }), // future: not yet
    tx({ categoryId: 'food', amount: 200, fundedAmount: 120, pocketId: 'b', date: '2026-10-15', concept: 'Tiquetes' }),
    tx({ categoryId: 'food', amount: 200 }), // a plain expense: not savings
  ];
  const moves = [move({ fromPocketId: 'b', toPocketId: 'a', amount: 30 }), move({ deletedAt: '2026-10-13T00:00:00Z' })];

  it('lists everything up to today, newest first', () => {
    const h = savingsHistory(rows, moves, '2026-11-05');
    expect(h.map((i) => [i.kind, i.amount, i.sign])).toEqual([
      ['out', 80, -1], ['paid', 120, -1], ['move', 30, 0], ['in', 40, 1], ['in', 300, 1],
    ]);
  });

  it('one pocket: its rows and moves in or out, adding up to its balance', () => {
    const a = savingsHistory(rows, moves, '2026-11-05', 'a');
    expect(a.map((i) => [i.kind, i.sign])).toEqual([['out', -1], ['move', 1], ['in', 1]]);
    expect(historyTotals(a)).toEqual({ in: 330, out: 80 });
    const b = savingsHistory(rows, moves, '2026-11-05', 'b');
    expect(historyTotals(b)).toEqual({ in: 40, out: 150 });
  });
});
