import { describe, expect, it } from 'vitest';
import { categoryDrift, dateDrift, foreignOf, isUntouched, planPropagation, pocketDrift, removableOnRuleDelete, staleCustomOccurrences } from './propagate';
import type { PaymentMethod, RecurringRule, Transaction } from '../types';

const TODAY = '2026-09-10';
const GEN = '1970-01-01T00:00:00.000Z';

const oldRule: RecurringRule = {
  id: 'r1', name: 'Arriendo', type: 'expense', amount: 1_000_000, categoryId: 'cat-a',
  paymentMethodId: null, frequency: 'monthly', dayOfMonth: 20, startDate: '2026-01-20',
  isActive: true, updatedAt: '',
};
const occ = (key: string, o: Partial<Transaction> = {}): Transaction => ({
  id: `r1:${key}`, type: 'expense', concept: 'Arriendo', amount: 1_000_000, date: `${key}-20`,
  categoryId: 'cat-a', paymentMethodId: null, status: 'pending', quincenaKey: null,
  recurringRuleId: 'r1', periodKey: key, createdAt: '', updatedAt: GEN, ...o,
});
const noMethods = new Map<string, PaymentMethod>();
const plan = (next: Partial<RecurringRule>, txs: Transaction[]) =>
  planPropagation(oldRule, { ...oldRule, ...next }, txs, TODAY, noMethods);

describe('planPropagation', () => {
  it('propagates amount and name to untouched pending future occurrences', () => {
    const c = plan({ amount: 1_200_000, name: 'Renta' }, [occ('2026-09'), occ('2026-10')]);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ kind: 'update', patch: { amount: 1_200_000, concept: 'Renta' } });
  });
  it('leaves paid, cancelled and past occurrences alone', () => {
    const c = plan({ amount: 5 }, [
      occ('2026-09', { status: 'paid' }), occ('2026-10', { status: 'cancelled' }),
      occ('2026-08', { date: '2026-08-20' }), occ('2026-11'),
    ]);
    expect(c.map((x) => x.id)).toEqual(['r1:2026-11']);
  });
  it('keeps a hand-edited amount but still propagates the category', () => {
    const c = plan({ amount: 1_500_000, categoryId: 'cat-b' }, [occ('2026-10', { amount: 900_000, updatedAt: '2026-09-01T00:00:00Z' })]);
    expect(c[0]!.patch).toEqual({ categoryId: 'cat-b' });
  });
  it('moves the date when the day changes and reports the delta', () => {
    const c = plan({ dayOfMonth: 25 }, [occ('2026-10')]);
    expect(c[0]).toMatchObject({ patch: { date: '2026-10-25' }, dateDeltaDays: 5 });
  });
  it('keeps a hand-moved date', () => {
    expect(plan({ dayOfMonth: 25 }, [occ('2026-10', { date: '2026-10-22' })])).toEqual([]);
  });
  it('recomputes the credit cycle when the method changes to a card', () => {
    const card = { id: 'tc', type: 'credit', name: 'TC', isDefault: false, cutoffDay: 15, paymentDay: 2 } as PaymentMethod;
    const c = planPropagation(oldRule, { ...oldRule, paymentMethodId: 'tc' }, [occ('2026-10')], TODAY, new Map([['tc', card]]));
    expect(c[0]!.patch).toMatchObject({ paymentMethodId: 'tc', cycleCutoffDate: '2026-11-15', cyclePaymentDate: '2026-12-02' });
  });
  it('an end date removes only untouched pending occurrences after it', () => {
    const c = plan({ endDate: '2026-10-31' }, [
      occ('2026-10'), occ('2026-11'), occ('2026-12', { amount: 5, updatedAt: '2026-09-02T00:00:00Z' }), occ('2027-01', { status: 'paid' }),
    ]);
    expect(c.map((x) => [x.id, x.kind])).toEqual([['r1:2026-11', 'remove']]);
  });
  it('a pattern change removes untouched keys the new rule no longer produces', () => {
    const c = plan({ frequency: 'custom', months: [12], dayOfMonth: 20 }, [occ('2026-10'), occ('2026-12')]);
    expect(c.map((x) => [x.id, x.kind])).toEqual([['r1:2026-10', 'remove']]);
  });
  it('a deactivated rule changes nothing', () => {
    expect(plan({ isActive: false, amount: 1 }, [occ('2026-10')])).toEqual([]);
  });
  it('ignores occurrences of other rules', () => {
    expect(plan({ amount: 1 }, [occ('2026-10', { recurringRuleId: 'other' })])).toEqual([]);
  });
});

describe('staleCustomOccurrences (old clients expanded custom as yearly)', () => {
  const custom: RecurringRule = { ...oldRule, frequency: 'custom', months: [3], dayOfMonth: 5 };
  const range = { from: '2026-01-01', to: '2027-12-31' };
  it('flags untouched pending ruleId:YYYY ghosts only', () => {
    const ghost = occ('2026', { date: '2026-03-05' });
    const real = occ('2026-03', { date: '2026-03-05' });
    const touched = occ('2027', { date: '2027-03-05', updatedAt: '2026-09-01T00:00:00Z' });
    expect(staleCustomOccurrences(custom, [ghost, real, touched], range)).toEqual([ghost]);
  });
  it('does nothing for non-custom rules', () => {
    expect(staleCustomOccurrences(oldRule, [occ('2026')], range)).toEqual([]);
  });
});

describe('removableOnRuleDelete', () => {
  it('only untouched pending occurrences from today on', () => {
    const keep = [
      occ('2026-09', { status: 'paid' }), occ('2026-10', { amount: 5, updatedAt: '2026-09-02T00:00:00Z' }),
      occ('2026-08', { date: '2026-08-20' }), occ('2026-11', { recurringRuleId: 'other' }),
    ];
    const gone = [occ('2026-12'), occ('2027-01')];
    expect(removableOnRuleDelete(oldRule, [...keep, ...gone], TODAY)).toEqual(gone);
  });
});

describe('propagated rows still count as untouched', () => {
  // What propagation leaves behind: a real updatedAt, fields equal to the new rule.
  const next: RecurringRule = { ...oldRule, amount: 1_200_000, name: 'Renta', categoryId: 'cat-b', dayOfMonth: 25 };
  const propagated = (key: string) => occ(key, {
    amount: 1_200_000, concept: 'Renta', categoryId: 'cat-b', date: `${key}-25`, updatedAt: '2026-09-10T12:00:00Z',
  });

  it('propagate, then delete the rule -> removed; a hand-edited one stays', () => {
    const rows = [propagated('2026-10'), propagated('2026-11'), { ...propagated('2026-12'), amount: 7 }];
    expect(isUntouched(rows[0]!, next)).toBe(true);
    expect(removableOnRuleDelete(next, rows, TODAY).map((t) => t.id)).toEqual(['r1:2026-10', 'r1:2026-11']);
  });
  it('propagate, then add an end date -> propagated rows after it are removed', () => {
    const rows = [propagated('2026-10'), propagated('2026-11'), { ...propagated('2026-12'), concept: 'mio' }];
    const c = planPropagation(next, { ...next, endDate: '2026-10-31' }, rows, TODAY, noMethods);
    expect(c.map((x) => [x.id, x.kind])).toEqual([['r1:2026-11', 'remove']]);
  });
  it('a row edited by hand never counts as untouched', () => {
    expect(isUntouched({ ...propagated('2026-10'), date: '2026-10-26' }, next)).toBe(false);
  });
});

describe('an Ahorro rule keeps its pocket', () => {
  it('pending copies follow the pocket picked on the rule', () => {
    const c = plan({ pocketId: 'p1' }, [occ('2026-10'), occ('2026-11', { pocketId: 'p1' })]);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ id: 'r1:2026-10', patch: { pocketId: 'p1' } });
  });
  it('pocketDrift puts copies written without it back in the rule pocket', () => {
    const rule = { ...oldRule, pocketId: 'p1' };
    const txs = [occ('2026-08', { date: '2026-08-20' }), occ('2026-10'), occ('2026-11', { pocketId: 'p1' }), occ('2026-12', { status: 'paid' })];
    expect(pocketDrift([rule], txs, '2026-09-01')).toEqual([{ id: 'r1:2026-10', pocketId: 'p1' }]);
    expect(pocketDrift([oldRule], [occ('2026-10', { pocketId: 'p2' })], '2026-09-01')).toEqual([]);
  });
});

describe('categoryDrift', () => {
  it('moves pending copies out of the old category, from the month on', () => {
    const txs = [
      occ('2026-08', { date: '2026-08-20', categoryId: 'cat-otros' }),
      occ('2026-09', { categoryId: 'cat-otros', updatedAt: '2026-10-04T02:19:00Z' }),
      occ('2026-10', { categoryId: null }),
      occ('2026-11'),
      occ('2026-12', { categoryId: 'cat-otros', status: 'paid' }),
    ];
    expect(categoryDrift([oldRule], txs, '2026-09-01')).toEqual([
      { id: 'r1:2026-09', categoryId: 'cat-a' },
      { id: 'r1:2026-10', categoryId: 'cat-a' },
    ]);
  });
  it('ignores rules without a category or switched off', () => {
    const txs = [occ('2026-10', { categoryId: 'cat-otros' })];
    expect(categoryDrift([{ ...oldRule, categoryId: null }], txs, '2026-09-01')).toEqual([]);
    expect(categoryDrift([{ ...oldRule, isActive: false }], txs, '2026-09-01')).toEqual([]);
  });
});

describe('a copy edited by hand after the rule was saved keeps the edit (audit D-3)', () => {
  const saved = { ...oldRule, updatedAt: '2026-09-01T00:00:00Z' };
  it('its category', () => {
    const txs = [
      occ('2026-09', { categoryId: 'cat-b', updatedAt: '2026-09-05T00:00:00Z' }),
      occ('2026-10', { categoryId: 'cat-otros', updatedAt: '2026-08-01T00:00:00Z' }),
    ];
    expect(categoryDrift([saved], txs, '2026-09-01')).toEqual([{ id: 'r1:2026-10', categoryId: 'cat-a' }]);
  });
  it('its date', () => {
    const txs = [
      occ('2026-09', { date: '2026-09-23', updatedAt: '2026-09-05T00:00:00Z' }),
      occ('2026-10', { date: '2026-10-13' }),
    ];
    expect(dateDrift([saved], txs, '2026-09-01')).toEqual([{ id: 'r1:2026-10', date: '2026-10-20', dateDeltaDays: 7 }]);
  });
});

describe('dateDrift', () => {
  it('moves pending copies left on an old day to the rule day, from the month on', () => {
    const rule = { ...oldRule, dayOfMonth: 22 };
    const txs = [
      occ('2026-08', { date: '2026-08-13' }),
      occ('2026-09', { date: '2026-09-13', updatedAt: '2026-09-01T00:00:00Z' }),
      occ('2026-10', { date: '2026-10-22' }),
      occ('2026-11', { date: '2026-11-13', status: 'paid' }),
    ];
    expect(dateDrift([rule], txs, '2026-09-01')).toEqual([
      { id: 'r1:2026-09', date: '2026-09-22', dateDeltaDays: 9 },
    ]);
  });
  it('ignores rules switched off', () => {
    expect(dateDrift([{ ...oldRule, isActive: false }], [occ('2026-10', { date: '2026-10-13' })], '2026-09-01')).toEqual([]);
  });
});

describe('foreign-currency rules (audit D-5)', () => {
  const usd = { ...oldRule, amount: 80_000, currency: 'USD', originalAmount: 20, fxRate: 4000 };
  it('foreignOf gives the rule foreign amount, or clears it', () => {
    expect(foreignOf(usd)).toEqual({ currency: 'USD', originalAmount: 20, fxRate: 4000 });
    expect(foreignOf(oldRule)).toEqual({ currency: undefined, originalAmount: undefined, fxRate: undefined });
  });
  it('a new amount carries its foreign amount to the copies', () => {
    const next = { ...usd, amount: 100_000, originalAmount: 25 };
    const [c] = planPropagation(usd, next, [occ('2026-10', { amount: 80_000, currency: 'USD', originalAmount: 20, fxRate: 4000 })], TODAY, noMethods);
    expect(c!.patch).toMatchObject({ amount: 100_000, currency: 'USD', originalAmount: 25, fxRate: 4000 });
  });
});
