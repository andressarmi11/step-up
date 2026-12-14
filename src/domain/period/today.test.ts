import { describe, expect, it } from 'vitest';
import { cardHappened, dailyAllowance, payToSplit, todayLeft } from './today';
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

function allowance(list: Transaction[], repeating?: ReadonlySet<string>) {
  const resolved = withResolvedPeriods(list);
  const { remainder } = calculatePeriodBalance(resolved, key);
  return dailyAllowance(resolved, key, remainder, today, end, repeating);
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

  it('not money moved from another own account: an expense of the same amount a day around it (A-3)', () => {
    expect(pick([pay({ id: 'p' }), tx({ amount: 2_800_000, date: '2026-10-13' })])).toBeNull();
    expect(pick([pay({ id: 'p' }), tx({ amount: 2_800_000, date: '2026-10-10' })])?.id).toBe('p');
  });
});

describe('dailyAllowance after the 1.4.0 audit', () => {
  const income = tx({ type: 'income', amount: 1_000_000, date: '2026-10-10' });

  it('a bill due today neither fills the bar nor raises today (F-1)', () => {
    const due = allowance([income, tx({ amount: 500_000, date: today, status: 'pending', categoryId: 'cat-hogar' })]);
    expect(due.spentToday).toBe(0);
    expect(due.perDay).toBe(50_000);
    const repeat = allowance([income, tx({ amount: 500_000, date: today, recurringRuleId: 'r1', categoryId: 'cat-hogar' })]);
    expect(repeat.spentToday).toBe(0);
    expect(repeat.perDay).toBe(50_000);
  });

  it('ticking paid a bill written on an earlier day keeps "Puedes gastar hoy" still (1.26.1)', () => {
    const earlier = new Date(2026, 9, 3, 12).toISOString(); // 3 Oct, local
    const bill = tx({ amount: 500_000, date: today, status: 'pending', categoryId: 'cat-hogar', createdAt: earlier });
    const before = allowance([income, bill]);
    const after = allowance([income, { ...bill, status: 'paid' }]);
    expect(after.spentToday).toBe(0);
    expect(after.perDay).toBe(before.perDay);
    expect(after.perDay).toBe(50_000);
  });

  it('something written today for today counts as spent today, ticked or not (1.26.1)', () => {
    const now = new Date(2026, 9, 15, 9).toISOString(); // today, local
    const lunch = tx({ amount: 30_000, date: today, status: 'pending', createdAt: now });
    const before = allowance([income, lunch]);
    const after = allowance([income, { ...lunch, status: 'paid' }]);
    expect(before.spentToday).toBe(30_000);
    expect(after.spentToday).toBe(30_000);
    expect(after.perDay).toBe(before.perDay);
  });

  it('a repeating shared expense written today is a bill, not spending (1.21.0)', () => {
    const share = tx({ id: 'shared:e1:me', amount: 97_306, date: today, categoryId: 'cat-otros', sharedKind: 'share', sharedExpenseId: 'e1' });
    expect(allowance([income, share], new Set(['e1'])).spentToday).toBe(0);
    // A one-off shared expense paid today still is.
    expect(allowance([income, share]).spentToday).toBe(97_306);
  });

  it('paying a shared debt or a carry is not spending (F-2, F-3)', () => {
    const a = allowance([
      income,
      tx({ amount: 200_000, date: today, categoryId: null, sharedKind: 'reimbursement' }),
      tx({ id: `carry:${calculatePeriod('2026-10-05').key}`, amount: 100_000, date: today, categoryId: null }),
    ]);
    expect(a.spentToday).toBe(0);
    expect(a.perDay).toBe(70_000);
  });

  it('what a shared account owes you is not money to spend yet (F-4)', () => {
    const a = allowance([income, tx({ type: 'income', amount: 200_000, date: '2026-10-20', status: 'pending', categoryId: null, sharedKind: 'reimbursement' })]);
    expect(a.perDay).toBe(100_000);
  });

  it('a card purchase today shows apart and does not change the figure (F-5)', () => {
    const a = allowance([income, tx({ amount: 80_000, date: today, status: 'pending', paymentMethodId: 'visa', cyclePaymentDate: '2026-11-05' })]);
    expect(a.cardToday).toBe(80_000);
    expect(a.cardPayDate).toBe('2026-11-05');
    expect(a.spentToday).toBe(0);
    expect(a.perDay).toBe(100_000);
  });
});

describe('payToSplit across devices (F-6)', () => {
  const pay = tx({ id: 'p', type: 'income', amount: 2_800_000, date: '2026-10-14' });
  const pick = (dates: string[]) => {
    const resolved = withResolvedPeriods([pay]);
    return payToSplit(resolved, key, 2_800_000, today, new Set(), dates);
  };
  it('a split on or after its day, from any device, hides it', () => {
    expect(pick(['2026-10-14'])).toBeNull();
    expect(pick(['2026-10-15'])).toBeNull();
  });
  it('an older split belongs to an older pay', () => {
    expect(pick(['2026-10-12'])?.id).toBe('p');
  });
});

describe('todayLeft: the big figure of Inicio (1.47.0; Root 2026-12-14, option B)', () => {
  const base = { perDay: 50_000, spentToday: 0, short: false };
  it('what is left today', () => {
    expect(todayLeft({ ...base, spentToday: 20_000 })).toEqual({ over: false, amount: 30_000 });
  });
  it('spending exactly the allowance leaves 0, not "Te pasaste"', () => {
    expect(todayLeft({ ...base, spentToday: 50_000 })).toEqual({ over: false, amount: 0 });
  });
  it('past it, how much over', () => {
    expect(todayLeft({ ...base, spentToday: 70_000 })).toEqual({ over: true, amount: 20_000 });
  });
  it('a card purchase paid in a later period does not lower it: it shows apart (Root, option B)', () => {
    const withCard = { ...base, cardToday: 80_000, cardPayDate: '2026-11-05' };
    expect(todayLeft(withCard)).toEqual({ over: false, amount: 50_000 });
    expect(todayLeft({ ...withCard, spentToday: 10_000 })).toEqual({ over: false, amount: 40_000 });
  });
  it('allowance 0: over without short, nothing to show with short ("Hoy mejor no gastar")', () => {
    expect(todayLeft({ ...base, perDay: 0, spentToday: 3_000 })).toEqual({ over: true, amount: 3_000 });
    expect(todayLeft({ ...base, perDay: 0, spentToday: 3_000, short: true })).toEqual({ over: false, amount: 0 });
  });
});

describe('cardHappened: Recientes and card rows (audit 2026-12-14, FIN-5)', () => {
  it('a purchase written on its day, or later, happened', () => {
    expect(cardHappened(tx({ date: '2026-12-14', createdAt: '2026-12-14T15:00:00' }))).toBe(true);
    expect(cardHappened(tx({ date: '2026-12-10', createdAt: '2026-12-14T15:00:00' }))).toBe(true);
  });
  it('cuota 2 of 3, written with the purchase, waits for its day', () => {
    expect(cardHappened(tx({ date: '2026-12-14', createdAt: '2026-11-14T15:00:00', installmentNumber: 2 }))).toBe(false);
  });
  it('a card repeat is a planned bill', () => {
    expect(cardHappened(tx({ date: '2026-12-14', createdAt: '2026-12-14T15:00:00', recurringRuleId: 'r1' }))).toBe(false);
  });
});
