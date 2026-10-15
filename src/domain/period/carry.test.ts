import { describe, expect, it } from 'vitest';
import { calculateMonthBalance, calculatePeriodBalance } from './balance';
import { carryToCreate, previousPeriodKey } from './carry';
import { withResolvedPeriods } from './resolve';
import type { Transaction } from '../types';

const tx = (id: string, type: Transaction['type'], amount: number, date: string): Transaction => ({
  id, type, concept: id, amount, date, categoryId: null, paymentMethodId: null, status: 'paid',
  quincenaKey: null, createdAt: '', updatedAt: '',
});

describe('Saldo a favor', () => {
  const rows = [tx('pay', 'income', 2_000_000, '2026-09-25'), tx('rent', 'expense', 1_400_000, '2026-10-01')];

  it('the fortnight that just closed passes what it left to the running one', () => {
    const plan = carryToCreate(withResolvedPeriods(rows, [10, 25]), '2026-10-12', [10, 25], new Set());
    expect(plan).toEqual({ id: 'carry:2026-09-Q2', from: '2026-09-Q2', date: '2026-10-10', amount: 600_000 });
  });

  it('works by month when paid once a month', () => {
    expect(previousPeriodKey('2026-10-03', [1])).toBe('2026-09-Q1');
    const month = [tx('pay', 'income', 2_000_000, '2026-10-01'), tx('rent', 'expense', 1_400_000, '2026-10-05')];
    const plan = carryToCreate(withResolvedPeriods(month, [1]), '2026-11-02', [1], new Set());
    expect(plan).toEqual({ id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-11-01', amount: 600_000 });
  });

  it('nothing when the period ended short, or when it already exists or was deleted', () => {
    const short = [tx('pay', 'income', 100, '2026-09-25'), tx('rent', 'expense', 500, '2026-10-01')];
    expect(carryToCreate(withResolvedPeriods(short, [10, 25]), '2026-10-12', [10, 25], new Set())).toBeNull();
    expect(carryToCreate(withResolvedPeriods(rows, [10, 25]), '2026-10-12', [10, 25], new Set(['carry:2026-09-Q2']))).toBeNull();
  });

  it('the money moves: the closed period drops to zero and the month adds it once', () => {
    const withCarry = [...rows, { ...tx('carry:2026-09-Q2', 'income', 600_000, '2026-10-10') }];
    const resolved = withResolvedPeriods(withCarry, [10, 25]);
    expect(calculatePeriodBalance(resolved, '2026-09-Q2').remainder).toBe(0);
    expect(calculatePeriodBalance(resolved, '2026-10-Q1').remainder).toBe(600_000);
    expect(calculateMonthBalance(resolved, 2026, 10, [10, 25]).leftover).toBe(600_000);
  });
});
