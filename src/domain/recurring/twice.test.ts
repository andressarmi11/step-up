import { describe, expect, it } from 'vitest';
import { expandRecurringRule } from './expansion';
import { monthlyEquivalent } from './monthly';
import { twiceAMonth } from './twice';
import type { RecurringRule } from '../types';

const salary: RecurringRule = {
  id: 'a', name: 'Salario', type: 'income', amount: 1_500_000, categoryId: null, paymentMethodId: null,
  frequency: 'biweekly', startDate: '2026-10-01', isActive: true, updatedAt: '',
};

describe('"Dos veces al mes" (FIN-4, D12)', () => {
  it('two monthly rules on fixed days: the 10th and the 25th every month', () => {
    const [first, second] = twiceAMonth(salary, 25, 10, 'b');
    expect([first.dayOfMonth, second.dayOfMonth]).toEqual([10, 25]);
    expect(second.id).toBe('b');
    const dates = [first, second].flatMap((r) => expandRecurringRule(r, { from: '2026-10-01', to: '2026-12-31' }).map((o) => o.date)).sort();
    expect(dates).toEqual(['2026-10-10', '2026-10-25', '2026-11-10', '2026-11-25', '2026-12-10', '2026-12-25']);
  });
  it('is twice the amount a month, not 26/12', () => {
    const pair = twiceAMonth(salary, 15, 30, 'b');
    expect(pair.reduce((s, r) => s + monthlyEquivalent(r), 0)).toBe(3_000_000);
  });
  it('the 30th lands on the 28th in February', () => {
    const [, end] = twiceAMonth(salary, 15, 30, 'b');
    expect(expandRecurringRule(end, { from: '2027-02-01', to: '2027-02-28' })[0]?.date).toBe('2027-02-28');
  });
});
