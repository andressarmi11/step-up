import { describe, expect, it } from 'vitest';
import type { RecurringRule, Transaction } from '@/domain/types';
import { detectSubscriptions, ruleFromDetected, subscriptions } from './subscriptions';

const tx = (concept: string, amount: number, date: string, extra: Partial<Transaction> = {}) =>
  ({ id: concept + date, type: 'expense', concept, amount, date, categoryId: 'c', paymentMethodId: null, status: 'paid', ...extra }) as Transaction;
const rule = (extra: Partial<RecurringRule> = {}) =>
  ({ id: 'r1', name: 'Netflix', type: 'expense', amount: 44900, categoryId: 'c', paymentMethodId: null, frequency: 'monthly', dayOfMonth: 12,
    startDate: '2026-01-01', isActive: true, updatedAt: '', ...extra }) as RecurringRule;
const none = new Set<string>();
const TODAY = '2026-11-04';

describe('detectSubscriptions', () => {
  const spotify = [tx('Spotify', 16900, '2026-08-08'), tx('Spotify', 16900, '2026-09-08'), tx('spotify', 16900, '2026-10-08')];

  it('finds the same merchant three months in a row, ending last month', () => {
    expect(detectSubscriptions(spotify, [], none, TODAY)).toEqual([
      { key: 'spotify', name: 'spotify', amount: 16900, day: 8, lastDate: '2026-10-08', categoryId: 'c', paymentMethodId: null },
    ]);
  });

  it('needs three months, once each, within ±10 %', () => {
    expect(detectSubscriptions(spotify.slice(1), [], none, TODAY)).toEqual([]);
    expect(detectSubscriptions([...spotify, tx('Spotify', 16900, '2026-09-20')], [], none, TODAY)).toEqual([]);
    expect(detectSubscriptions([...spotify.slice(0, 2), tx('Spotify', 19900, '2026-10-08')], [], none, TODAY)).toEqual([]);
    expect(detectSubscriptions([...spotify.slice(0, 2), tx('Spotify', 17900, '2026-10-08')], [], none, TODAY)).toHaveLength(1);
  });

  it('skips a stopped streak, a repeating by name, ignored ones and linked copies', () => {
    expect(detectSubscriptions(spotify, [], none, '2027-01-04')).toEqual([]);
    expect(detectSubscriptions(spotify, [rule({ name: 'Spotify' })], none, TODAY)).toEqual([]);
    expect(detectSubscriptions(spotify, [], new Set(['spotify']), TODAY)).toEqual([]);
    expect(detectSubscriptions(spotify.map((t) => ({ ...t, recurringRuleId: 'x' })), [], none, TODAY)).toEqual([]);
  });

  it('makes a monthly repeating from next month', () => {
    const d = detectSubscriptions(spotify, [], none, TODAY)[0]!;
    expect(ruleFromDetected(d, 'id')).toMatchObject({ frequency: 'monthly', dayOfMonth: 8, startDate: '2026-11-01', amount: 16900 });
  });
});

describe('subscriptions', () => {
  it('lists fixed expenses with the next charge and a recent rise', () => {
    const copies = [
      tx('Netflix', 34900, '2026-08-12', { recurringRuleId: 'r1' }),
      tx('Netflix', 44900, '2026-09-12', { recurringRuleId: 'r1' }),
      tx('Netflix', 44900, '2026-10-12', { recurringRuleId: 'r1' }),
    ];
    const rules = [rule(), rule({ id: 'r2', type: 'income' }), rule({ id: 'r3', pocketId: 'p' }), rule({ id: 'r4', isActive: false })];
    expect(subscriptions(rules, copies, TODAY)).toEqual([
      { rule: rules[0], monthly: 44900, next: '2026-11-12', rise: { by: 10000, since: '2026-09-12' } },
    ]);
    expect(subscriptions(rules, copies, '2027-02-01')[0]!.rise).toBeNull();
  });
});
