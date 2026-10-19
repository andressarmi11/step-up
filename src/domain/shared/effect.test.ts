import { describe, expect, it } from 'vitest';
import { countsInAnalytics, type Transaction } from '../types';
import { calculateMonthFlow } from '../totals/available';
import {
  accountStatuses, dueTxId, lentTxId, offsetTxId, owedTxId, reconcileShared, reimbursementTxId, ruleDate, shareTxId, upcomingExpenseId,
  type EffectContext,
} from './effect';
import { expense, group, member, payment } from './fixtures';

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
    dueConcept: (n, c) => `${n} te debe: ${c}`,
    dueNote: (g) => `Compartido · ${g} · por cobrar`,
    offsetConcept: (n, c) => `Compensado con ${n}: ${c}`,
    offsetNote: (g) => `Compartido · ${g} · compensado`,
  },
  money: (a) => `$ ${a}`,
  now: '2026-10-08T10:00:00Z',
  ...extra,
});

const byId = (txs: Transaction[]) => new Map(txs.map((t) => [t.id, t]));

describe('what a shared account writes into my transactions', () => {
  it('I paid: my share is a paid expense, the rest is "lent" plus what each one owes me', () => {
    const { put, del } = reconcileShared([group({ expenses: [group().expenses[0]!], settlements: [] })], [], ctx());
    expect(del).toEqual([]);
    const m = byId(put);
    expect(m.get(shareTxId('hotel', 'me'))).toMatchObject({
      type: 'expense', amount: 800_000, status: 'paid', categoryId: 'cat-alimentacion', sharedKind: 'share',
      sharedGroupId: 'g2', sharedExpenseId: 'hotel', notes: 'Compartido · Viaje a Cartagena · tu parte de $ 2400000',
    });
    expect(m.get(lentTxId('hotel', 'me'))).toMatchObject({ type: 'expense', amount: 1_600_000, status: 'paid', sharedKind: 'lent' });
    expect(m.get(dueTxId('hotel', 'sofia'))).toMatchObject({
      type: 'income', amount: 800_000, status: 'pending', sharedKind: 'reimbursement', concept: 'sofia te debe: hotel', date: '2026-09-15',
    });
    expect(m.get(dueTxId('hotel', 'mateo'))).toMatchObject({ type: 'income', amount: 800_000, status: 'pending' });
    expect(put).toHaveLength(4);
  });

  it('someone else paid: my share is pending until I settle with them', () => {
    const g = group({ expenses: [group().expenses[1]!], settlements: [] });
    const { put } = reconcileShared([g], [], ctx());
    expect(byId(put).get(shareTxId('vuelos', 'me'))).toMatchObject({ amount: 600_000, status: 'pending' });
    expect(put).toHaveLength(1);
  });

  it('what they owe me already covers my share with them: it counts as paid', () => {
    // Sofía owes me 800k for the hotel, more than my 600k of her flights.
    const { put } = reconcileShared([group({ settlements: [] })], [], ctx());
    expect(byId(put).get(shareTxId('vuelos', 'me'))?.status).toBe('paid');
  });

  it('no share, no transaction ("no participas")', () => {
    const g = group({ expenses: [expense('solo', 'sofia', 100, { sofia: 50, mateo: 50 })], settlements: [] });
    expect(reconcileShared([g], [], ctx()).put).toEqual([]);
  });

  it('paying the whole debt turns my pending share into paid; a partial payment does not', () => {
    const asSofia = (settlements = [payment('p', 'sofia', 'me', 150_000)]) => ({ ...group({ settlements }), meId: 'sofia' });
    expect(byId(reconcileShared([asSofia()], [], ctx()).put).get(shareTxId('hotel', 'sofia'))?.status).toBe('pending');
    const full = asSofia([payment('p', 'sofia', 'me', 200_000)]);
    expect(byId(reconcileShared([full], [], ctx()).put).get(shareTxId('hotel', 'sofia'))?.status).toBe('paid');
    // Paying creates nothing new on my side.
    expect(reconcileShared([full], [], ctx()).put.some((t) => t.id.startsWith('shared-pay:'))).toBe(false);
  });

  it('being paid back is a reimbursement: it raises "Te queda" but is not income', () => {
    const { put } = reconcileShared([group()], [], ctx());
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
    const { put } = reconcileShared([g], [], ctx());
    expect(calculateMonthFlow(put).projected).toBe(-100);
    const analytics = put.filter(countsInAnalytics);
    expect(analytics.map((t) => [t.type, t.amount])).toEqual([['expense', 100]]);
  });

  it('what they still owe me is "Falta recibir", to the peso, and never counts twice', () => {
    const hotel = expense('hotel', 'me', 300, { me: 100, sofia: 100, mateo: 100 });
    const at = (settlements: ReturnType<typeof payment>[], prev: Transaction[] = []) => {
      const r = reconcileShared([group({ expenses: [hotel], settlements })], prev, ctx());
      return [...prev.filter((t) => !r.del.includes(t.id) && !r.put.some((p) => p.id === t.id)), ...r.put];
    };
    const owed = at([]);
    expect(calculateMonthFlow(owed)).toMatchObject({ toReceive: 200, received: 0 });
    expect(owed.filter(countsInAnalytics).map((t) => [t.type, t.amount])).toEqual([['expense', 100]]);

    // Sofía pays 30: she still owes 70, and the 30 is the payment's own row.
    const part = at([payment('a', 'sofia', 'me', 30)], owed);
    expect(part.find((t) => t.id === dueTxId('hotel', 'sofia'))).toMatchObject({ amount: 70, status: 'pending' });
    expect(calculateMonthFlow(part)).toMatchObject({ toReceive: 170, received: 30 });

    // All of it: her pending row goes.
    const paid = at([payment('a', 'sofia', 'me', 30), payment('b', 'sofia', 'me', 70)], part);
    expect(paid.some((t) => t.id === dueTxId('hotel', 'sofia'))).toBe(false);
    expect(calculateMonthFlow(paid)).toMatchObject({ toReceive: 100, received: 100 });

    // "Te queda" never moves: only my share ever leaves it.
    for (const txs of [owed, part, paid]) expect(calculateMonthFlow(txs).projected).toBe(-100);
  });

  it('what I owe them for things they paid settles what they owe me first', () => {
    // Sofía owes me 800k of the hotel; I owe her 600k of the flights. She still owes 200k.
    const m = byId(reconcileShared([group({ settlements: [] })], [], ctx()).put);
    expect(m.get(dueTxId('hotel', 'sofia'))).toMatchObject({ amount: 200_000, status: 'pending' });
    expect(m.get(offsetTxId('hotel', 'sofia'))).toMatchObject({ amount: 600_000, status: 'paid', type: 'income', sharedKind: 'reimbursement' });
    expect(countsInAnalytics(m.get(offsetTxId('hotel', 'sofia'))!)).toBe(false);
  });

  it('"Falta recibir" matches what the account says I am owed, and "Te queda" is only my shares', () => {
    const g = group();
    const txs = reconcileShared([g], [], ctx()).put;
    const flow = calculateMonthFlow(txs);
    // Sofía 200k + Mateo 800k − 144k − 400k = 256k.
    expect(flow.toReceive).toBe(456_000);
    expect(flow.toPay).toBe(0);
    // My shares: 800k + 600k + 144k.
    expect(flow.projected).toBe(-1_544_000);
  });

  it('nothing to write when nothing changed (two devices, no churn)', () => {
    const first = reconcileShared([group()], [], ctx()).put;
    expect(reconcileShared([group()], first, ctx({ now: 'later' }))).toEqual({ put: [], del: [] });
  });

  it('keeps what I set on my row and never turns my "paid" back into pending', () => {
    const first = byId(reconcileShared([group({ settlements: [] })], [], ctx()).put);
    const mine = { ...first.get(shareTxId('vuelos', 'me'))!, categoryId: 'cat-viajes', status: 'paid' as const, paymentMethodId: 'pm-1' };
    const again = reconcileShared([group({ settlements: [] })], [mine], ctx());
    expect(again.put.find((t) => t.id === mine.id)).toBeUndefined();
  });

  it('a deleted expense deletes my transactions; leaving an account keeps them', () => {
    const txs = reconcileShared([group()], [], ctx()).put;
    const without = group({ expenses: group().expenses.filter((e) => e.id !== 'hotel') });
    expect(reconcileShared([without], txs, ctx()).del.sort()).toEqual(
      [
        lentTxId('hotel', 'me'), shareTxId('hotel', 'me'),
        dueTxId('hotel', 'sofia'), offsetTxId('hotel', 'sofia'), dueTxId('hotel', 'mateo'), offsetTxId('hotel', 'mateo'),
      ].sort(),
    );
    // Not active in it any more: the account isn't in the list, nothing is deleted.
    expect(reconcileShared([], txs, ctx()).del).toEqual([]);
  });

  it('writes back a row the account deleted, and a "paid" the account gave follows it again', () => {
    // Simplifying and back: my rows end up exactly as they were.
    const apply = (txs: Transaction[], r: { put: Transaction[]; del: string[] }) =>
      [...byId([...txs.filter((t) => !r.del.includes(t.id)), ...r.put]).values()];
    const look = (txs: Transaction[]) => new Map(txs.map((t) => [t.id, `${t.status} ${t.amount}`]));
    const plain = group();
    const simple = group({ simplifyDebts: true });
    const first = reconcileShared([plain], [], ctx(), null).put;
    const on = apply(first, reconcileShared([simple], first, ctx(), accountStatuses([plain], ctx())));
    expect(look(on)).not.toEqual(look(first));
    // The tombstones of what went away are lifted by the caller (materializeShared).
    const off = apply(on, reconcileShared([plain], on, ctx(), accountStatuses([simple], ctx())));
    expect(look(off)).toEqual(look(first));
  });

  it('converts to my main currency with the rate of the day, and keeps it fixed afterwards', () => {
    // In cents in the account: 100 USD, 40 of them mine.
    const usd = group({ currency: 'USD', expenses: [expense('x', 'sofia', 10_000, { me: 4_000, sofia: 6_000 }, '2026-09-01', { currency: 'USD' })], settlements: [] });
    expect(reconcileShared([usd], [], ctx()).put).toEqual([]); // no rate yet: next sync
    const first = reconcileShared([usd], [], ctx({ rate: () => 4000 })).put[0]!;
    expect(first).toMatchObject({ amount: 160_000, currency: 'USD', originalAmount: 40, fxRate: 4000 });
    expect(reconcileShared([usd], [first], ctx({ rate: () => 4100 })).put).toEqual([]);
  });

  it('keeps the cents of a share in another currency', () => {
    const usd = group({ currency: 'USD', expenses: [expense('x', 'sofia', 2_000, { me: 667, sofia: 667, mateo: 666 }, '2026-09-01', { currency: 'USD' })], settlements: [] });
    const mine = reconcileShared([usd], [], ctx({ rate: () => 4000 })).put[0]!;
    expect(mine).toMatchObject({ amount: 26_680, currency: 'USD', originalAmount: 6.67 });
  });

  it('ids are per member, so two people never collide', () => {
    const asSofia = { ...group(), meId: 'sofia' };
    const mine = reconcileShared([group()], [], ctx()).put.map((t) => t.id);
    const hers = reconcileShared([asSofia], [], ctx()).put.map((t) => t.id);
    expect(mine.filter((id) => hers.includes(id))).toEqual([]);
  });
});

describe('incomes, savings and the account\'s own fund (migration 0035)', () => {
  const two = (expenses: ReturnType<typeof expense>[], settlements: ReturnType<typeof payment>[] = []) =>
    group({ expenses, settlements });

  it('an income sofía received: my part is a pending income until she hands it over', () => {
    const g = two([expense('venta', 'sofia', 60_000, { me: 30_000, sofia: 30_000 }, '2026-09-15', { kind: 'income' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(dueTxId('venta', 'me'))).toMatchObject({ type: 'income', amount: 30_000, status: 'pending', sharedKind: 'share', categoryId: 'cat-alimentacion' });
    expect(m.size).toBe(1);
  });

  it('when she pays it, it is my income (not a reimbursement as well)', () => {
    const g = two(
      [expense('venta', 'sofia', 60_000, { me: 30_000, sofia: 30_000 }, '2026-09-15', { kind: 'income' })],
      [payment('p1', 'sofia', 'me', 30_000)],
    );
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('venta', 'me'))).toMatchObject({ type: 'income', amount: 30_000, status: 'paid' });
    expect(m.has(reimbursementTxId('p1'))).toBe(false);
    expect(m.size).toBe(1);
  });

  it('an income I received: only my part, and it evens out what I lent them', () => {
    const g = two([
      expense('venta', 'me', 60_000, { me: 30_000, sofia: 30_000 }, '2026-09-10', { kind: 'income' }),
      expense('mercado', 'me', 40_000, { me: 20_000, sofia: 20_000 }, '2026-09-12'),
    ]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('venta', 'me'))).toMatchObject({ type: 'income', amount: 30_000, status: 'paid' });
    // Her 20.000 of the groceries is settled by the 30.000 of hers I'm holding.
    expect(m.get(offsetTxId('mercado', 'sofia'))).toMatchObject({ type: 'income', amount: 20_000, status: 'paid' });
    expect(m.has(dueTxId('mercado', 'sofia'))).toBe(false);
  });

  it('a saving sofía paid: my part goes to Mis ahorros, owed to her until I pay', () => {
    const g = two([expense('fondo', 'sofia', 100_000, { me: 50_000, sofia: 50_000 }, '2026-09-15', { kind: 'saving' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('fondo', 'me'))).toMatchObject({ type: 'expense', categoryId: 'cat-ahorro', amount: 50_000, status: 'pending' });
  });

  it('a saving I paid for both: what I put in for her is lent, not my saving', () => {
    const g = two([expense('fondo', 'me', 100_000, { me: 50_000, sofia: 50_000 }, '2026-09-15', { kind: 'saving' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('fondo', 'me'))).toMatchObject({ categoryId: 'cat-ahorro', amount: 50_000, status: 'paid' });
    expect(m.get(lentTxId('fondo', 'me'))).toMatchObject({ sharedKind: 'lent', categoryId: null, amount: 50_000 });
  });

  it('savings taken out: my part leaves Mis ahorros', () => {
    const g = two([expense('sacar', 'me', 40_000, { me: 20_000, sofia: 20_000 }, '2026-09-15', { kind: 'withdrawal' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('sacar', 'me'))).toMatchObject({ categoryId: 'cat-ahorro', savingsOut: true, amount: 20_000 });
  });

  it('what the account itself paid or received touches nobody', () => {
    const g = two([
      expense('arriendo', null, 900_000, {}, '2026-09-15', { kind: 'income' }),
      expense('luz', null, 100_000, {}, '2026-09-16'),
    ]);
    expect(reconcileShared([g], [], ctx()).put).toEqual([]);
  });
});

describe('a shared movement dated later', () => {
  it('stays pending until its day, like the + sheet', () => {
    const g = group({ expenses: [expense('arriendo', 'me', 100_000, { me: 50_000, sofia: 50_000 }, '2026-11-01')], settlements: [] });
    const m = byId(reconcileShared([g], [], ctx({ today: '2026-10-08' })).put);
    expect(m.get(shareTxId('arriendo', 'me'))?.status).toBe('pending');
    expect(m.get(lentTxId('arriendo', 'me'))?.status).toBe('pending');
  });
});

describe('with "Simplificar deudas": only what will really be paid stays pending', () => {
  // I paid dinner for Santi; Emma paid a taxi for the three of us.
  // Santi owes me 100 and Emma 40, I owe Emma 40: simplified, Santi pays
  // Emma 80 and me 60, and I pay nobody.
  const trio = (extra: Parameters<typeof group>[0] = {}) => group({
    members: [member('me'), member('santi'), member('emma')],
    simplifyDebts: true,
    expenses: [
      expense('cena', 'me', 150, { me: 50, santi: 100 }, '2026-09-10'),
      expense('taxi', 'emma', 120, { me: 40, santi: 40, emma: 40 }, '2026-09-12'),
    ],
    settlements: [],
    ...extra,
  });

  it('one pending row for what Santi will pay me; the rest is netted out and paid', () => {
    const { put } = reconcileShared([trio()], [], ctx());
    const m = byId(put);
    expect(m.get(owedTxId('g2', 'santi', 'COP'))).toMatchObject({ type: 'income', amount: 60, status: 'pending', sharedKind: 'reimbursement' });
    expect(m.get(offsetTxId('cena', 'me'))).toMatchObject({ type: 'income', amount: 40, status: 'paid' });
    // My taxi share is netted out against what Santi owed me: paid.
    expect(m.get(shareTxId('taxi', 'me'))).toMatchObject({ type: 'expense', amount: 40, status: 'paid' });
    expect(m.get(lentTxId('cena', 'me'))).toMatchObject({ amount: 100, status: 'paid' });
    // No per-expense "te debe" rows any more.
    expect(m.has(dueTxId('cena', 'santi'))).toBe(false);
    // In the end I spent exactly my shares: 50 + 40.
    const out = put.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
    const back = put.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
    expect(out - back).toBe(90);
  });

  it("when Santi pays me, the pending row goes and the payment is its own row", () => {
    const { put } = reconcileShared([trio({ settlements: [payment('p1', 'santi', 'me', 60)] })], [], ctx());
    const m = byId(put);
    expect(m.has(owedTxId('g2', 'santi', 'COP'))).toBe(false);
    expect(m.get(reimbursementTxId('p1'))).toMatchObject({ amount: 60, status: 'paid' });
    expect(m.get(offsetTxId('cena', 'me'))?.amount).toBe(40);
  });

  it('what I really owe stays pending on my newest shares', () => {
    // Emma also paid a 300 hotel for me alone: I owe her 340, Santi owes me 100.
    const g = trio();
    g.expenses.push(expense('hotel', 'emma', 300, { me: 300 }, '2026-09-20'));
    const m = byId(reconcileShared([g], [], ctx()).put);
    // Simplified I pay Emma 240: the hotel stays pending for 240 and 60 of it is paid.
    expect(m.get(shareTxId('hotel', 'me'))).toMatchObject({ amount: 60, status: 'paid' });
    expect(m.get(dueTxId('hotel', 'me'))).toMatchObject({ amount: 240, status: 'pending' });
    expect(m.get(shareTxId('taxi', 'me'))?.status).toBe('paid');
    expect(m.has(owedTxId('g2', 'santi', 'COP'))).toBe(false);
  });
});

describe('a repeating shared movement', () => {
  const rule = { id: 'r1', concept: 'Railway', frequency: 'monthly' as const, startDate: '2026-10-17', nextDate: '2026-11-17' };
  const first = expense('railway', 'me', 600, { me: 200, sofia: 200, pablo: 200 }, '2026-10-17', { recurringId: 'r1' });
  const g = group({ expenses: [first], recurring: [rule], settlements: [] });
  const today = '2026-10-19';

  it('falls on the same day each month, like the server (shared_rec_date)', () => {
    expect(ruleDate('2026-01-31', 'monthly', 1)).toBe('2026-02-28');
    expect(ruleDate('2026-10-17', 'weekly', 2)).toBe('2026-10-31');
    expect(ruleDate('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
  });

  it('shows up pending in the coming months, before the server writes it', () => {
    const m = byId(reconcileShared([g], [], ctx({ today })).put);
    for (const date of ['2026-11-17', '2026-12-17', '2027-01-17']) {
      const id = upcomingExpenseId('r1', date);
      expect(m.get(shareTxId(id, 'me'))).toMatchObject({ date, status: 'pending', amount: 200 });
      expect(m.get(lentTxId(id, 'me'))).toMatchObject({ status: 'pending', amount: 400 });
      expect(m.get(dueTxId(id, 'sofia'))).toMatchObject({ status: 'pending', amount: 200 });
    }
    expect(m.has(shareTxId(upcomingExpenseId('r1', '2027-02-17'), 'me'))).toBe(false);
  });

  it('when someone else pays, my share is pending each month', () => {
    const theirs = group({ expenses: [{ ...first, paidBy: 'sofia' }], recurring: [rule], settlements: [] });
    const m = byId(reconcileShared([theirs], [], ctx({ today })).put);
    expect(m.get(shareTxId(upcomingExpenseId('r1', '2026-11-17'), 'me'))).toMatchObject({ status: 'pending', amount: 200 });
  });

  it('on its day the real one takes the place of the copy, keeping what I set on it', () => {
    const before = reconcileShared([g], [], ctx({ today })).put;
    const copyId = shareTxId(upcomingExpenseId('r1', '2026-11-17'), 'me');
    const mine = before.map((t) => (t.id === copyId ? { ...t, status: 'paid' as const, categoryId: 'cat-mia' } : t));
    const second = { ...first, id: 'railway-2', date: '2026-11-17' };
    const later = group({ expenses: [first, second], recurring: [{ ...rule, nextDate: '2026-12-17' }], settlements: [] });
    const { put, del } = reconcileShared([later], mine, ctx({ today: '2026-11-17' }));
    expect(byId(put).get(shareTxId('railway-2', 'me'))).toMatchObject({ status: 'paid', categoryId: 'cat-mia', sharedExpenseId: 'railway-2' });
    expect(del).toContain(copyId);
  });
});
