import { describe, expect, it } from 'vitest';
import { dailyAllowance, payToSplit } from './today';
import { calculatePeriod } from './period';
import { calculatePeriodBalance } from './balance';
import { withResolvedPeriods } from './resolve';
import { SAVINGS_CATEGORY_ID, type Transaction } from '../types';

const tx = (over: Partial<Transaction>): Transaction => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  type: 'expense', concept: 'x', amount: 0, date: '2026-10-15', categoryId: 'cat-alimentacion',
  paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '',
  ...over,
});

const today = '2026-10-15';
const key = calculatePeriod(today).key; // 10 – 24 Oct with the default pay days
const end = '2026-10-24';

function allowance(list: Transaction[]) {
  const resolved = withResolvedPeriods(list);
  const { remainder } = calculatePeriodBalance(resolved, key);
  return dailyAllowance(resolved, key, remainder, today, end);
}

describe('dailyAllowance', () => {
  it('splits what is left, pending expenses already out, over the days left today included', () => {
    const a = allowance([
      tx({ type: 'income', amount: 2_000_000, date: '2026-10-10' }),
      tx({ amount: 500_000, date: '2026-10-11' }),
      tx({ amount: 500_000, date: '2026-10-20', status: 'pending' }),
    ]);
    expect(a.days).toBe(10);
    expect(a.perDay).toBe(100_000);
    expect(a.spentToday).toBe(0);
    expect(a.short).toBe(false);
  });

  it('what was spent today fills the bar instead of shrinking today', () => {
    const a = allowance([
      tx({ type: 'income', amount: 2_000_000, date: '2026-10-10' }),
      tx({ amount: 1_000_000, date: '2026-10-11' }),
      tx({ amount: 40_000, date: today }),
    ]);
    expect(a.perDay).toBe(100_000);
    expect(a.spentToday).toBe(40_000);
  });

  it('a saving made today is not spending, and leaves less to spend', () => {
    const a = allowance([
      tx({ type: 'income', amount: 2_000_000, date: '2026-10-10' }),
      tx({ amount: 1_000_000, date: today, categoryId: SAVINGS_CATEGORY_ID }),
    ]);
    expect(a.spentToday).toBe(0);
    expect(a.perDay).toBe(100_000);
  });

  it('ignores other days, other periods, cancelled rows and Sacar', () => {
    const a = allowance([
      tx({ type: 'income', amount: 1_000_000, date: '2026-10-10' }),
      tx({ amount: 30_000, date: '2026-10-14' }),
      tx({ amount: 99_000, date: today, status: 'cancelled' }),
      tx({ amount: 77_000, date: today, categoryId: SAVINGS_CATEGORY_ID, savingsOut: true }),
      tx({ amount: 50_000, date: '2026-10-26' }),
    ]);
    expect(a.spentToday).toBe(0);
    expect(a.perDay).toBe(97_000);
  });

  it('nothing to spend when the period is already short', () => {
    const a = allowance([
      tx({ type: 'income', amount: 100_000, date: '2026-10-10' }),
      tx({ amount: 300_000, date: '2026-10-12' }),
    ]);
    expect(a.perDay).toBe(0);
    expect(a.short).toBe(true);
  });

  it('on the last day, the whole remainder is today', () => {
    const resolved = withResolvedPeriods([tx({ type: 'income', amount: 90_000, date: '2026-10-10' })]);
    expect(dailyAllowance(resolved, key, 90_000, end, end)).toMatchObject({ days: 1, perDay: 90_000 });
  });
});

describe('payToSplit', () => {
  const pay = (over: Partial<Transaction>) => tx({ type: 'income', amount: 2_800_000, date: '2026-10-14', ...over });
  const pick = (list: Transaction[], handled = new Set<string>()) => {
    const resolved = withResolvedPeriods(list);
    return payToSplit(resolved, key, calculatePeriodBalance(resolved, key).income, today, handled);
  };

  it('offers the salary received in the last days', () => {
    expect(pick([pay({ id: 'p' })])?.id).toBe('p');
  });

  it('not a pending one, an old one, a small one, a handled one or a carry', () => {
    expect(pick([pay({ status: 'pending' })])).toBeNull();
    expect(pick([pay({ date: '2026-10-11' })])).toBeNull();
    expect(pick([pay({ id: 'big' }), pay({ id: 'small', amount: 50_000 })])?.id).toBe('big');
    expect(pick([pay({ id: 'small', amount: 50_000 }), pay({ id: 'big', date: '2026-10-13' })])?.id).toBe('big');
    expect(pick([pay({ id: 'p' })], new Set(['p']))).toBeNull();
    expect(pick([pay({ id: `carry:${key}` })])).toBeNull();
    expect(pick([pay({ sharedKind: 'reimbursement' })])).toBeNull();
  });

  it('not one dated after today', () => {
    expect(pick([pay({ date: '2026-10-16' })])).toBeNull();
  });
});
