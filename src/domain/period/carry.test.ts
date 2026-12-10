import { describe, expect, it } from 'vitest';
import { calculateMonthBalance, calculatePeriodBalance } from './balance';
import { carryToCreate, planCarries, previousPeriodKey } from './carry';
import { withResolvedPeriods } from './resolve';
import { withShift } from './period';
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

describe('Saldo a favor stays derived (audit A1, A2)', () => {
  const P = [10, 25];
  const base = [tx('pay', 'income', 1000, '2026-10-10'), tx('rent', 'expense', 700, '2026-10-15')];

  it('creates the one for the period that just closed, like before', () => {
    expect(planCarries(base, '2026-10-25', P, new Set())).toEqual([
      { id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-10-25', amount: 300 },
    ]);
  });

  it('a late SMS dated in the closed period lowers it, instead of counting twice', () => {
    const rows = [...base, tx('carry:2026-10-Q1', 'income', 300, '2026-10-25'), tx('late', 'expense', 100, '2026-10-24')];
    expect(planCarries(rows, '2026-10-26', P, new Set())).toEqual([
      { id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-10-25', amount: 200 },
    ]);
  });

  it('a hand-edited amount goes back to what the period left: the sheet no longer lets it be typed (FIN-15)', () => {
    const rows = [...base, tx('carry:2026-10-Q1', 'income', 900, '2026-10-25')];
    expect(planCarries(rows, '2026-10-26', P, new Set())).toEqual([
      { id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-10-25', amount: 300 },
    ]);
  });

  it('drops to 0 when the period ends up short, and comes back if it recovers', () => {
    const short = [...base, tx('carry:2026-10-Q1', 'income', 300, '2026-10-25'), tx('late', 'expense', 500, '2026-10-24')];
    expect(planCarries(short, '2026-10-26', P, new Set())[0]?.amount).toBe(0);
    const zero = [...base, tx('carry:2026-10-Q1', 'income', 0, '2026-10-25')];
    expect(planCarries(zero, '2026-10-26', P, new Set())[0]?.amount).toBe(300);
  });

  it('an amount the person typed (carryManual) stays as typed (Root, 2026-12-10)', () => {
    const rows = [...base, { ...tx('carry:2026-10-Q1', 'income', 900, '2026-10-25'), carryManual: true }];
    expect(planCarries(rows, '2026-10-26', P, new Set())).toEqual([]);
  });

  it('nothing to write when it already matches', () => {
    const rows = [...base, tx('carry:2026-10-Q1', 'income', 300, '2026-10-25')];
    expect(planCarries(rows, '2026-10-26', P, new Set())).toEqual([]);
  });

  it('a deleted or cancelled carry is the person\'s decision', () => {
    expect(planCarries(base, '2026-10-26', P, new Set(['carry:2026-10-Q1']))).toEqual([]);
    const cancelled = [...base, { ...tx('carry:2026-10-Q1', 'income', 300, '2026-10-25'), status: 'cancelled' as const }];
    expect(planCarries(cancelled, '2026-10-26', P, new Set())).toEqual([]);
  });

  it('a period nobody opened the app in still passes it on, chained from the last carry', () => {
    // Carry into Oct Q1 exists; the app is opened again only on 12 November.
    const rows = [
      tx('pay-sep', 'income', 500, '2026-09-25'),
      tx('carry:2026-09-Q2', 'income', 500, '2026-10-10'),
      ...base,
      tx('pay-q2', 'income', 200, '2026-10-25'),
    ];
    expect(planCarries(rows, '2026-11-12', P, new Set())).toEqual([
      { id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-10-25', amount: 800 },
      { id: 'carry:2026-10-Q2', from: '2026-10-Q2', date: '2026-11-10', amount: 1000 },
    ]);
  });

  it('never invents carries older than the period that just closed when there are none', () => {
    const rows = [tx('pay-sep', 'income', 500, '2026-09-25'), ...base];
    expect(planCarries(rows, '2026-11-12', P, new Set()).map((w) => w.id)).toEqual([]);
  });

  it('monthly pay works the same', () => {
    const month = [tx('pay', 'income', 2_000_000, '2026-10-01'), tx('rent', 'expense', 1_400_000, '2026-10-05')];
    expect(planCarries(month, '2026-11-02', [1], new Set())).toEqual([
      { id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-11-01', amount: 600_000 },
    ]);
  });

  describe('pay arrived early (Root, 2026-10-26)', () => {
    const before = withShift([10, 25], 'before');
    const salary = { ...tx('pay-25', 'income', 4_000_000, '2026-10-23'), recurringRuleId: 'salario' };
    const q1 = [tx('pay-10', 'income', 1_000_000, '2026-10-10'), tx('rent', 'expense', 900_000, '2026-10-12')];

    it('money left: the 23rd and 24th spend it, the rest is Saldo a favor', () => {
      const rows = [...q1, salary, tx('food', 'expense', 60_000, '2026-10-23')];
      expect(planCarries(rows, '2026-10-26', before, new Set())).toEqual([
        { id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-10-25', amount: 40_000 },
      ]);
    });

    it('past 0: the period closes at 0 and the excess comes off the early pay', () => {
      const rows = [...q1, salary, tx('food', 'expense', 300_000, '2026-10-23')];
      const writes = planCarries(rows, '2026-10-26', before, new Set());
      expect(writes).toEqual([{ id: 'carry:2026-10-Q1', from: '2026-10-Q1', date: '2026-10-25', amount: 200_000, type: 'expense' }]);
      const all = withResolvedPeriods([...rows, { ...tx('carry:2026-10-Q1', 'expense', 200_000, '2026-10-25') }], before);
      expect(calculatePeriodBalance(all, '2026-10-Q1').remainder).toBe(0);
      expect(calculatePeriodBalance(all, '2026-10-Q2').remainder).toBe(3_800_000);
    });

    it('only what was spent after the pay arrived moves; earlier overspending stays', () => {
      const rows = [...q1, salary, tx('big', 'expense', 500_000, '2026-10-20'), tx('food', 'expense', 50_000, '2026-10-24')];
      expect(planCarries(rows, '2026-10-26', before, new Set())[0]).toMatchObject({ amount: 50_000, type: 'expense' });
    });

    it('without an early pay a short period carries nothing, as always', () => {
      const rows = [...q1, tx('food', 'expense', 300_000, '2026-10-23')];
      expect(planCarries(rows, '2026-10-26', [10, 25], new Set())).toEqual([]);
    });
  });
});

describe('From two pay days to one (audit 2026-12-09, FIN-3)', () => {
  // The rent of the 25th paid on the 23rd stays pinned to the period of the 25th.
  const pay = tx('pay', 'income', 1_000, '2026-11-10');
  const rent = { ...tx('rent', 'expense', 600, '2026-11-23'), quincenaKey: '2026-11-Q2' };

  it('a row pinned to Q2 still counts in the month with one pay day', () => {
    const two = calculateMonthBalance(withResolvedPeriods([pay, rent], [10, 25]), 2026, 11, [10, 25]);
    const one = calculateMonthBalance(withResolvedPeriods([pay, rent], [1]), 2026, 11, [1]);
    expect(two.expense).toBe(600);
    expect(one.expense).toBe(600);
  });

  it('a Saldo a favor from the old Q2 goes to 0 and the month gets its own carry', () => {
    const oldCarry = { ...tx('carry:2026-11-Q2', 'income', 300, '2026-12-10') };
    const month = [tx('pay', 'income', 1_000, '2026-11-01'), tx('rent', 'expense', 600, '2026-11-05'), oldCarry];
    const writes = planCarries(month, '2026-12-03', [1], new Set());
    expect(writes).toContainEqual({ id: 'carry:2026-11-Q2', from: '2026-11-Q2', date: '2026-12-10', amount: 0 });
    expect(writes).toContainEqual({ id: 'carry:2026-11-Q1', from: '2026-11-Q1', date: '2026-12-01', amount: 400 });
  });
});
