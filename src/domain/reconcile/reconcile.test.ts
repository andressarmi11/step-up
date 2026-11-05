import { describe, expect, it } from 'vitest';
import { reconcile, type ReconcileMark } from './reconcile';
import type { Transaction } from '../types';

const row = (o: Partial<Transaction>): Transaction => ({
  id: crypto.randomUUID(), type: 'expense', concept: 'x', amount: 10_000, date: '2026-10-10', categoryId: null,
  paymentMethodId: 'bc', status: 'paid', quincenaKey: null, createdAt: '2026-10-10T12:00:00Z', updatedAt: '', ...o,
});
const mark: ReconcileMark = { date: '2026-10-01', at: '2026-10-01T15:00:00Z', balance: 1_000_000 };

describe('cuadre con el banco', () => {
  it('el primer cuadre solo fija el punto de partida', () => {
    expect(reconcile([], 'bc', null, 500_000, '2026-10-31')).toEqual({ expected: null, diff: 0 });
  });

  it('compara con lo pagado desde el último cuadre en esa cuenta', () => {
    const txs = [
      row({ amount: 200_000 }),
      row({ type: 'income', amount: 1_500_000 }),
      row({ amount: 99_000, paymentMethodId: 'nequi' }),
      row({ amount: 50_000, status: 'pending' }),
      row({ amount: 70_000, date: '2026-09-30' }),
      row({ amount: 30_000, date: '2026-10-01', createdAt: '2026-10-01T10:00:00Z' }),
      row({ amount: 40_000, date: '2026-10-01', createdAt: '2026-10-01T18:00:00Z' }),
    ];
    const r = reconcile(txs, 'bc', mark, 2_200_000, '2026-10-31');
    expect(r.expected).toBe(1_000_000 - 200_000 + 1_500_000 - 40_000);
    expect(r.diff).toBe(2_200_000 - 2_260_000);
  });

  it('no vuelve a contar su propio ajuste', () => {
    const adjust = row({ id: 'adj', amount: 60_000, date: '2026-10-01', createdAt: '2026-10-01T15:00:01Z' });
    expect(reconcile([adjust], 'bc', { ...mark, adjustId: 'adj' }, 1_000_000, '2026-10-31').diff).toBe(0);
  });
});
