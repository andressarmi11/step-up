import { describe, expect, it } from 'vitest';
import { countsInAnalytics, type Transaction } from '../types';
import { calculateMonthFlow } from '../totals/available';
import { lentTxId, reconcileShared, reimbursementTxId, shareTxId, type EffectContext } from './effect';
import { expense, group, payment } from './fixtures';

const ctx = (extra: Partial<EffectContext> = {}): EffectContext => ({
  mainCurrency: 'COP',
  rate: () => null,
  categoryIdFor: (k) => `cat-${k}`,
  nameOf: (_g, id) => id,
  texts: {
    shareNote: (g, total) => `Compartido · ${g} · tu parte de ${total}`,
    lentConcept: (c) => `${c} · prestado`,
    lentNote: (g) => `Compartido · ${g}`,
    reimbursementConcept: (n) => `Reembolso · ${n}`,
    reimbursementNote: (g) => `Compartido · ${g}`,
  },
  money: (a) => `$ ${a}`,
  now: '2026-10-08T10:00:00Z',
  ...extra,
});

const byId = (txs: Transaction[]) => new Map(txs.map((t) => [t.id, t]));

describe('what a shared account writes into my transactions', () => {
  it('I paid: my share is a paid expense, the rest is "lent", nothing else', () => {
    const { put, del } = reconcileShared([group({ expenses: [group().expenses[0]!], settlements: [] })], [], new Set(), ctx());
    expect(del).toEqual([]);
    const m = byId(put);
    expect(m.get(shareTxId('hotel', 'me'))).toMatchObject({
      type: 'expense', amount: 800_000, status: 'paid', categoryId: 'cat-alimentacion', sharedKind: 'share',
      sharedGroupId: 'g2', sharedExpenseId: 'hotel', notes: 'Compartido · Viaje a Cartagena · tu parte de $ 2400000',
    });
    expect(m.get(lentTxId('hotel', 'me'))).toMatchObject({ type: 'expense', amount: 1_600_000, status: 'paid', sharedKind: 'lent' });
    expect(put).toHaveLength(2);
  });

  it('someone else paid: my share is pending until I settle with them', () => {
    const g = group({ expenses: [group().expenses[1]!], settlements: [] });
    const { put } = reconcileShared([g], [], new Set(), ctx());
    expect(byId(put).get(shareTxId('vuelos', 'me'))).toMatchObject({ amount: 600_000, status: 'pending' });
    expect(put).toHaveLength(1);
  });

  it('what they owe me already covers my share with them: it counts as paid', () => {
    // Sofía owes me 800k for the hotel, more than my 600k of her flights.
    const { put } = reconcileShared([group({ settlements: [] })], [], new Set(), ctx());
    expect(byId(put).get(shareTxId('vuelos', 'me'))?.status).toBe('paid');
  });

  it('no share, no transaction ("no participas")', () => {
    const g = group({ expenses: [expense('solo', 'sofia', 100, { sofia: 50, mateo: 50 })], settlements: [] });
    expect(reconcileShared([g], [], new Set(), ctx()).put).toEqual([]);
  });

  it('paying the whole debt turns my pending share into paid; a partial payment does not', () => {
    const asSofia = (settlements = [payment('p', 'sofia', 'me', 150_000)]) => ({ ...group({ settlements }), meId: 'sofia' });
    expect(byId(reconcileShared([asSofia()], [], new Set(), ctx()).put).get(shareTxId('hotel', 'sofia'))?.status).toBe('pending');
    const full = asSofia([payment('p', 'sofia', 'me', 200_000)]);
    expect(byId(reconcileShared([full], [], new Set(), ctx()).put).get(shareTxId('hotel', 'sofia'))?.status).toBe('paid');
    // Paying creates nothing new on my side.
    expect(reconcileShared([full], [], new Set(), ctx()).put.some((t) => t.sharedKind === 'reimbursement')).toBe(false);
  });

  it('being paid back is a reimbursement: it raises "Te queda" but is not income', () => {
    const { put } = reconcileShared([group()], [], new Set(), ctx());
    const r = byId(put).get(reimbursementTxId('s1'))!;
    expect(r).toMatchObject({ type: 'income', amount: 400_000, status: 'paid', sharedKind: 'reimbursement', concept: 'Reembolso · mateo' });
    expect(countsInAnalytics(r)).toBe(false);
    expect(calculateMonthFlow([r]).received).toBe(400_000);
  });

  it('lent + paid back nets out in "Te queda", and only my share is an expense', () => {
    const g = group({
      expenses: [expense('hotel', 'me', 300, { me: 100, sofia: 100, mateo: 100 })],
      settlements: [payment('a', 'sofia', 'me', 100), payment('b', 'mateo', 'me', 100)],
    });
    const { put } = reconcileShared([g], [], new Set(), ctx());
    expect(calculateMonthFlow(put).projected).toBe(-100);
    const analytics = put.filter(countsInAnalytics);
    expect(analytics.map((t) => [t.type, t.amount])).toEqual([['expense', 100]]);
  });

  it('nothing to write when nothing changed (two devices, no churn)', () => {
    const first = reconcileShared([group()], [], new Set(), ctx()).put;
    expect(reconcileShared([group()], first, new Set(), ctx({ now: 'later' }))).toEqual({ put: [], del: [] });
  });

  it('keeps what I set on my row and never turns my "paid" back into pending', () => {
    const first = byId(reconcileShared([group({ settlements: [] })], [], new Set(), ctx()).put);
    const mine = { ...first.get(shareTxId('vuelos', 'me'))!, categoryId: 'cat-viajes', status: 'paid' as const, paymentMethodId: 'pm-1' };
    const again = reconcileShared([group({ settlements: [] })], [mine], new Set(), ctx());
    expect(again.put.find((t) => t.id === mine.id)).toBeUndefined();
  });

  it('a deleted expense deletes my transactions; leaving an account keeps them', () => {
    const txs = reconcileShared([group()], [], new Set(), ctx()).put;
    const without = group({ expenses: group().expenses.filter((e) => e.id !== 'hotel') });
    expect(reconcileShared([without], txs, new Set(), ctx()).del.sort()).toEqual([lentTxId('hotel', 'me'), shareTxId('hotel', 'me')].sort());
    // Not active in it any more: the account isn't in the list, nothing is deleted.
    expect(reconcileShared([], txs, new Set(), ctx()).del).toEqual([]);
  });

  it('never writes back an id that was deleted', () => {
    const { put } = reconcileShared([group()], [], new Set([shareTxId('hotel', 'me')]), ctx());
    expect(put.some((t) => t.id === shareTxId('hotel', 'me'))).toBe(false);
  });

  it('converts to my main currency with the rate of the day, and keeps it fixed afterwards', () => {
    const usd = group({ currency: 'USD', expenses: [expense('x', 'sofia', 100, { me: 40, sofia: 60 }, '2026-09-01', { currency: 'USD' })], settlements: [] });
    expect(reconcileShared([usd], [], new Set(), ctx()).put).toEqual([]); // no rate yet: next sync
    const first = reconcileShared([usd], [], new Set(), ctx({ rate: () => 4000 })).put[0]!;
    expect(first).toMatchObject({ amount: 160_000, currency: 'USD', originalAmount: 40, fxRate: 4000 });
    expect(reconcileShared([usd], [first], new Set(), ctx({ rate: () => 4100 })).put).toEqual([]);
  });

  it('ids are per member, so two people never collide', () => {
    const asSofia = { ...group(), meId: 'sofia' };
    const mine = reconcileShared([group()], [], new Set(), ctx()).put.map((t) => t.id);
    const hers = reconcileShared([asSofia], [], new Set(), ctx()).put.map((t) => t.id);
    expect(mine.filter((id) => hers.includes(id))).toEqual([]);
  });
});
