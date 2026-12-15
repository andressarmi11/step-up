import { describe, expect, it } from 'vitest';
import { availableChange, fromSavingsRow } from './toAvailable';
import { savingsDelta, savingsTotal, isSavingsRow } from './total';
import { calculatePeriod } from '../period/period';
import { calculatePeriodBalance } from '../period/balance';
import { payToSplit } from '../period/today';
import { withResolvedPeriods } from '../period/resolve';
import { balanceTotals } from '../totals/balanceTotals';
import { countsInAnalytics, isFromSavings, SAVINGS_CATEGORY_ID, type Transaction } from '../types';

const tx = (over: Partial<Transaction>): Transaction => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  type: 'expense', concept: 'x', amount: 0, date: '2026-10-15', categoryId: 'cat-alimentacion',
  paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '',
  ...over,
});
const today = '2026-10-15';
const key = calculatePeriod(today).key; // 10 – 24 Oct
const end = '2026-10-24';
const back = fromSavingsRow({ amount: 300_000, date: today, pocketId: 'p1', concept: 'A tu disponible', now: '2026-10-15T12:00:00Z', uuid: 'u1' });
const base = [
  tx({ type: 'income', amount: 1_000_000, date: '2026-10-10' }),
  tx({ amount: 400_000, date: '2026-10-11', categoryId: SAVINGS_CATEGORY_ID }),
];

describe('Sacar · A tu disponible', () => {
  it('is an Ahorro income with its own id, paid, in the chosen pocket', () => {
    expect(back).toMatchObject({ id: 'fromsav:u1', type: 'income', categoryId: SAVINGS_CATEGORY_ID, status: 'paid', pocketId: 'p1', amount: 300_000 });
    expect(isFromSavings(back)).toBe(true);
    expect(isSavingsRow({ ...back, categoryId: 'cat-otra' })).toBe(true);
  });

  it('lowers Mis ahorros and raises Te queda of its period', () => {
    expect(savingsDelta(back)).toBe(-300_000);
    expect(savingsTotal([...base, back], 0, today)).toBe(100_000);
    const before = calculatePeriodBalance(withResolvedPeriods(base), key).remainder;
    const after = calculatePeriodBalance(withResolvedPeriods([...base, back]), key).remainder;
    expect(after - before).toBe(300_000);
  });

  it('is not income: Análisis leaves it out and its Ahorro is net', () => {
    expect(countsInAnalytics(back)).toBe(false);
    expect(balanceTotals([...base, back])).toEqual({ income: 1_000_000, expense: 0, saved: 100_000 });
  });

  it('is never offered as a pay to split', () => {
    const rows = withResolvedPeriods([tx({ type: 'income', amount: 400_000, date: '2026-10-01' }), { ...back, amount: 900_000 }]);
    expect(payToSplit(rows, key, 900_000, today, new Set())).toBeNull();
  });

  it('spreads over the days left: the confirmation shows Te queda and today before and after', () => {
    const c = availableChange(withResolvedPeriods(base), key, today, end, 300_000);
    expect(c.left).toEqual([600_000, 900_000]);
    expect(c.today).toEqual([60_000, 90_000]);
  });

  it('cancelled never counts', () => {
    expect(savingsDelta({ ...back, status: 'cancelled' })).toBe(0);
  });
});
