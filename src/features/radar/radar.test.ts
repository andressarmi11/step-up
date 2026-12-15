import { describe, expect, it } from 'vitest';
import type { RecurringRule, Transaction } from '@/domain/types';
import { radarFindings } from './radar';

let n = 0;
const tx = (concept: string, amount: number, date: string, extra: Partial<Transaction> = {}) =>
  ({ id: `t${n++}`, type: 'expense', concept, amount, date, categoryId: 'cat-x', paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '', ...extra }) as Transaction;
const TODAY = '2026-12-15';

describe('radarFindings', () => {
  it('finds a gasto hormiga: 6 times or more in 30 days', () => {
    const rows = [1, 3, 5, 7, 9, 11].map((d) => tx('Rappi', 20_000, `2026-12-${String(d).padStart(2, '0')}`));
    const out = radarFindings(rows, [], TODAY);
    expect(out).toEqual([expect.objectContaining({ kind: 'ant', name: 'Rappi', count: 6, amount: 120_000 })]);
    expect(radarFindings(rows.slice(1), [], TODAY)).toEqual([]);
  });

  it('leaves out repeatings, cuotas, savings and what is older than 30 days', () => {
    const rows = [
      ...[1, 2, 3, 4, 5].map((d) => tx('Rappi', 1, `2026-12-0${d}`)),
      tx('Rappi', 1, '2026-11-10'),
      tx('Rappi', 1, '2026-12-06', { recurringRuleId: 'r' }),
      tx('Rappi', 1, '2026-12-07', { installmentGroupId: 'g' }),
      tx('Rappi', 1, '2026-12-08', { categoryId: 'cat-ahorro' }),
      tx('Rappi', 1, '2026-12-09', { status: 'cancelled' }),
    ];
    expect(radarFindings(rows, [], TODAY).filter((f) => f.kind === 'ant')).toEqual([]);
  });

  it('finds the same charge twice the same day, first', () => {
    const rows = [tx('Netflix', 38_900, '2026-12-10'), tx('netflix', 38_900, '2026-12-10'), tx('Netflix', 38_900, '2026-12-11')];
    const out = radarFindings(rows, [], TODAY);
    expect(out[0]).toMatchObject({ kind: 'twice', name: 'Netflix', amount: 38_900, date: '2026-12-10' });
    expect(out).toHaveLength(1);
  });

  it('finds a repeating that went up in the last 60 days', () => {
    const rule = { id: 'r1', name: 'Spotify', type: 'expense', amount: 21_900, categoryId: 'c', paymentMethodId: null, frequency: 'monthly', dayOfMonth: 5, startDate: '2026-01-05', isActive: true, pocketId: null, updatedAt: '' } as RecurringRule;
    const rows = [
      tx('Spotify', 19_900, '2026-10-05', { recurringRuleId: 'r1' }),
      tx('Spotify', 21_900, '2026-11-05', { recurringRuleId: 'r1' }),
      tx('Spotify', 21_900, '2026-12-05', { recurringRuleId: 'r1' }),
    ];
    expect(radarFindings(rows, [rule], TODAY)).toEqual([expect.objectContaining({ kind: 'rise', name: 'Spotify', by: 2_000, since: '2026-11-05' })]);
    expect(radarFindings(rows, [rule], '2027-02-10')).toEqual([]);
  });

  it('drops what the person already saw', () => {
    const rows = [tx('Uber', 9_000, '2026-12-14'), tx('Uber', 9_000, '2026-12-14')];
    const [f] = radarFindings(rows, [], TODAY);
    expect(radarFindings(rows, [], TODAY, new Set([f!.key]))).toEqual([]);
  });
});

describe('radarFindings, audit 2026-12-15', () => {
  it('a planned bill twice the same day is not a double charge', () => {
    const rows = [tx('Gas', 50_000, '2026-12-14', { status: 'pending' }), tx('Gas', 50_000, '2026-12-14', { status: 'pending' })];
    expect(radarFindings(rows, [], TODAY)).toEqual([]);
  });
});

describe('gasto hormiga, only small purchases (Root, 2026-12-15)', () => {
  it('leaves out purchases over 50.000 in pesos, and has no cap for other money', () => {
    const rows = [1, 3, 5, 7, 9, 11].map((d) => tx('Exito', 180_000, `2026-12-${String(d).padStart(2, '0')}`));
    expect(radarFindings(rows, [], TODAY)).toEqual([]);
    expect(radarFindings(rows, [], TODAY, new Set(), Infinity)).toHaveLength(1);
  });
});
