import { describe, expect, it } from 'vitest';
import { countsInAnalytics, type Transaction } from '../types';
import { calculateMonthFlow } from '../totals/available';
import {
  accountCategories, accountStatuses, drafts, nextSettleDay, isSharedMonth, monthTxId, reconcileShared, reimbursementTxId, ruleDate, settle, shareTxId, upcomingExpenseId,
  type EffectContext,
} from './effect';
import { expense, group as baseGroup, member, payment } from './fixtures';
import type { SharedGroup } from './types';

// The account as one counterpart (simplified, the fewest payments go
// through it); per-person rows when it isn't simplified are tested apart.
const group = (extra: Partial<SharedGroup> = {}) => baseGroup({ simplifyDebts: true, ...extra });
import { parseISO, shiftMonth } from '../dates';

const ctx = (extra: Partial<EffectContext> = {}): EffectContext => ({
  mainCurrency: 'COP',
  rate: () => null,
  categoryIdFor: (k) => `cat-${k}`,
  nameOf: (_g, id) => id,
  texts: {
    shareNote: (g, total) => `Compartido · ${g} · total ${total}`,
    reimbursementConcept: (n) => `Reembolso · ${n}`,
    reimbursementNote: (g) => `Compartido · ${g}`,
    paidConcept: (n) => `Le pagaste a ${n}`,
    monthOwedConcept: (g) => `${g} te debe`,
    monthOweConcept: (g) => `Le debes a ${g}`,
    monthWillBeOwedConcept: (g) => `${g} te deberá`,
    monthWillOweConcept: (g) => `Le deberás a ${g}`,
    monthNote: (g) => `Compartido · ${g} · por saldar`,
  },
  money: (a) => `$ ${a}`,
  now: '2026-10-08T10:00:00Z',
  ...extra,
});

const byId = (txs: Transaction[]) => new Map(txs.map((t) => [t.id, t]));
const SEP = monthTxId('g2', '2026-09', 'COP');

describe('what a shared account writes into my transactions', () => {
  it('I paid: one row for the whole amount, in my category, and the account owes me the rest that month', () => {
    const { put, del } = reconcileShared([group({ expenses: [group().expenses[0]!], settlements: [] })], [], ctx());
    expect(del).toEqual([]);
    const m = byId(put);
    expect(m.get(shareTxId('hotel', 'me'))).toMatchObject({
      type: 'expense', amount: 2_400_000, status: 'paid', categoryId: 'cat-alimentacion', sharedKind: 'share',
      sharedGroupId: 'g2', sharedExpenseId: 'hotel',
    });
    expect(m.get(SEP)).toMatchObject({
      type: 'income', amount: 1_600_000, status: 'pending', sharedKind: 'reimbursement', concept: 'Viaje a Cartagena te debe', date: '2026-09-15',
    });
    expect(put).toHaveLength(2);
  });

  it('Análisis counts what I paid whole; the month row is neither income nor expense there', () => {
    const m = byId(reconcileShared([group({ expenses: [group().expenses[0]!], settlements: [] })], [], ctx()).put);
    expect(countsInAnalytics(m.get(shareTxId('hotel', 'me'))!)).toBe(true);
    expect(countsInAnalytics(m.get(SEP)!)).toBe(false);
    expect(isSharedMonth(m.get(SEP)!)).toBe(true);
  });

  it('someone else paid: no row of theirs, I owe the account my part that month', () => {
    const g = group({ expenses: [group().expenses[1]!], settlements: [] });
    const { put } = reconcileShared([g], [], ctx());
    expect(put).toHaveLength(1);
    expect(byId(put).get(SEP)).toMatchObject({ type: 'expense', amount: 600_000, status: 'pending', concept: 'Le debes a Viaje a Cartagena' });
  });

  it('one row per month: what they owe me and what I owe net out', () => {
    // 1.600.000 owed to me − 600.000 − 144.000 I owe.
    const m = byId(reconcileShared([group({ settlements: [] })], [], ctx()).put);
    expect(m.get(SEP)).toMatchObject({ type: 'income', amount: 856_000 });
    expect([...m.keys()].filter((id) => id.startsWith('shared-month:'))).toEqual([SEP]);
  });

  it('no share, no transaction ("no participas")', () => {
    const g = group({ expenses: [{ ...group().expenses[1]!, splits: [{ memberId: 'sofia', amount: 2_130_000 }] }], settlements: [] });
    expect(reconcileShared([g], [], ctx()).put).toEqual([]);
  });

  it('paying is its own row and settles the month; a partial payment leaves the rest', () => {
    const owe = (amount: number) => group({ expenses: [group().expenses[1]!], settlements: [payment('p1', 'me', 'sofia', amount)] });
    const all = byId(reconcileShared([owe(600_000)], [], ctx()).put);
    expect(all.get(reimbursementTxId('p1'))).toMatchObject({ type: 'expense', amount: 600_000, status: 'paid', concept: 'Le pagaste a sofia' });
    expect(all.has(SEP)).toBe(false);
    const part = byId(reconcileShared([owe(200_000)], [], ctx()).put);
    expect(part.get(SEP)).toMatchObject({ type: 'expense', amount: 400_000, status: 'pending' });
  });

  it('being paid back is a reimbursement: it raises "Te queda" but is not income', () => {
    const m = byId(reconcileShared([group()], [], ctx()).put);
    const back = m.get(reimbursementTxId('s1'))!;
    expect(back).toMatchObject({ type: 'income', amount: 400_000, status: 'paid', sharedKind: 'reimbursement' });
    expect(countsInAnalytics(back)).toBe(false);
  });

  it('"Falta recibir" matches what the account says I am owed, and "Te queda" ends at my shares', () => {
    const txs = reconcileShared([group()], [], ctx()).put;
    const flow = calculateMonthFlow(txs);
    // 856.000 − the 400.000 Mateo paid me.
    expect(flow.toReceive).toBe(456_000);
    expect(flow.toPay).toBe(0);
    // My shares: 800k + 600k + 144k.
    expect(flow.projected).toBe(-1_544_000);
  });

  it('months settle oldest first, and months that go opposite ways cancel out', () => {
    expect(settle([100, -40], 0, 0)).toEqual([60, 0]);
    expect(settle([-40, 100], 0, 0)).toEqual([0, 60]);
    expect(settle([100, 50], 120, 0)).toEqual([0, 30]);
    expect(settle([-100, -50], 0, 120)).toEqual([0, -30]);
    // Paid ahead: lands on the newest month.
    expect(settle([10], 0, 30)).toEqual([40]);
    const g = group({
      expenses: [
        expense('sep', 'me', 200, { me: 100, sofia: 100 }, '2026-09-10'),
        expense('oct', 'sofia', 80, { me: 40, sofia: 40 }, '2026-10-05'),
      ],
      settlements: [],
    });
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(SEP)).toMatchObject({ type: 'income', amount: 60 });
    expect(m.has(monthTxId('g2', '2026-10', 'COP'))).toBe(false);
  });

  it('the month is the one the screens show (pay-cycle months)', () => {
    const m = byId(reconcileShared([group({ settlements: [] })], [], ctx({ monthOf: () => '2026-10' })).put);
    expect(m.get(monthTxId('g2', '2026-10', 'COP'))?.amount).toBe(856_000);
  });

  it('"Simplificar deudas" only changes who the month\'s rows are with: the same total, the same expense rows', () => {
    const net = (ds: ReturnType<typeof drafts>) => ds.filter((d) => d.id.startsWith('shared-month:'))
      .reduce((n, d) => n + (d.type === 'income' ? d.original : -d.original), 0);
    const plain = drafts(group({ simplifyDebts: false }), ctx());
    const simple = drafts(group(), ctx());
    expect(net(plain)).toBe(net(simple));
    expect(plain.filter((d) => !d.id.startsWith('shared-month:'))).toEqual(simple.filter((d) => !d.id.startsWith('shared-month:')));
  });

  it('not simplified: one row per person, so what I owe Sofía never hides what Mateo owes me (audit F4)', () => {
    const trip = baseGroup({
      members: [member('me', { role: 'admin' }), member('sofia'), member('mateo')],
      expenses: [
        expense('hotel', 'me', 200_000, { me: 100_000, mateo: 100_000 }, '2026-09-10'),
        expense('cena', 'sofia', 200_000, { me: 100_000, sofia: 100_000 }, '2026-09-12'),
      ],
      settlements: [], recurring: [],
    });
    const m = byId(reconcileShared([trip], [], ctx()).put);
    expect(m.get(`${monthTxId('g2', '2026-09', 'COP')}:mateo`)).toMatchObject({ type: 'income', amount: 100_000, concept: 'mateo te debe' });
    expect(m.get(`${monthTxId('g2', '2026-09', 'COP')}:sofia`)).toMatchObject({ type: 'expense', amount: 100_000, concept: 'Le debes a sofia' });
    // Paying Sofía settles hers only.
    const paid = byId(reconcileShared([{ ...trip, settlements: [payment('p1', 'me', 'sofia', 100_000, '2026-09-20')] }], [], ctx()).put);
    expect(paid.has(`${monthTxId('g2', '2026-09', 'COP')}:sofia`)).toBe(false);
    expect(paid.get(`${monthTxId('g2', '2026-09', 'COP')}:mateo`)).toMatchObject({ amount: 100_000 });
  });

  it('nothing to write when nothing changed (two devices, no churn)', () => {
    const first = reconcileShared([group()], [], ctx()).put;
    expect(reconcileShared([group()], first, ctx({ now: 'later' }))).toEqual({ put: [], del: [] });
  });

  it('keeps what I set on my row and never turns my "paid" back into pending', () => {
    const later = group({ expenses: [expense('arriendo', 'me', 100_000, { me: 50_000, sofia: 50_000 }, '2026-11-01')], settlements: [] });
    const first = byId(reconcileShared([later], [], ctx()).put);
    const mine = { ...first.get(shareTxId('arriendo', 'me'))!, categoryId: 'cat-viajes', status: 'paid' as const, paymentMethodId: 'pm-1' };
    const again = reconcileShared([later], [mine], ctx());
    expect(again.put.find((t) => t.id === mine.id)).toBeUndefined();
  });

  it('a deleted expense deletes my row; leaving an account keeps them', () => {
    const txs = reconcileShared([group()], [], ctx()).put;
    const without = group({ expenses: group().expenses.filter((e) => e.id !== 'hotel') });
    const r = reconcileShared([without], txs, ctx());
    expect(r.del).toEqual([shareTxId('hotel', 'me')]);
    // Now I owe: 600k + 144k, minus... Mateo's 400k payment to me counts as owed back.
    expect(byId(r.put).get(SEP)).toMatchObject({ type: 'expense', amount: 1_144_000 });
    // Not active in it any more: the account isn't in the list, what happened
    // stays; only the month's row goes (leaving needs every balance at zero).
    expect(reconcileShared([], txs, ctx()).del).toEqual([SEP]);
  });

  it('writes back a row the account deleted, and a "paid" the account gave follows it again', () => {
    // The month row goes when it's settled and comes back when it isn't.
    const apply = (txs: Transaction[], r: { put: Transaction[]; del: string[] }) =>
      [...byId([...txs.filter((t) => !r.del.includes(t.id)), ...r.put]).values()];
    const look = (txs: Transaction[]) => new Map(txs.map((t) => [t.id, `${t.status} ${t.amount}`]));
    const open = group({ settlements: [] });
    const settled = group({ settlements: [payment('p1', 'sofia', 'me', 856_000)] });
    const first = reconcileShared([open], [], ctx(), null).put;
    const paid = apply(first, reconcileShared([settled], first, ctx(), accountStatuses([open], ctx())));
    expect(look(paid).has(SEP)).toBe(false);
    // The tombstones of what went away are lifted by the caller (materializeShared).
    const back = apply(paid, reconcileShared([open], paid, ctx(), accountStatuses([settled], ctx())));
    expect(look(back)).toEqual(look(first));
  });

  it('converts to my main currency with the rate of the day, and keeps it fixed afterwards', () => {
    // In cents in the account: 100 USD, 40 of them mine.
    const usd = group({ currency: 'USD', expenses: [expense('x', 'sofia', 10_000, { me: 4_000, sofia: 6_000 }, '2026-09-01', { currency: 'USD' })], settlements: [] });
    expect(reconcileShared([usd], [], ctx()).put).toEqual([]); // no rate yet: next sync
    const first = reconcileShared([usd], [], ctx({ rate: () => 4000 })).put[0]!;
    expect(first).toMatchObject({ id: monthTxId('g2', '2026-09', 'USD'), amount: 160_000, currency: 'USD', originalAmount: 40, fxRate: 4000 });
    expect(reconcileShared([usd], [first], ctx({ rate: () => 4100 })).put).toEqual([]);
  });

  it('a charge in dollars dated later follows the rate until its day, then stays at that day\'s rate', () => {
    const later = group({ currency: 'USD', expenses: [expense('gh', 'me', 3_000, { me: 1_000, sofia: 2_000 }, '2026-11-10', { currency: 'USD' })], settlements: [] });
    const row = (txs: Transaction[]) => txs.find((t) => t.id === shareTxId('gh', 'me'))!;
    const first = row(reconcileShared([later], [], ctx({ rate: () => 4000, now: '2026-10-20T10:00:00Z' })).put);
    expect(first.amount).toBe(120_000);
    const before = row(reconcileShared([later], [first], ctx({ rate: () => 4100, now: '2026-11-01T10:00:00Z' })).put);
    expect(before.amount).toBe(123_000);
    const onTheDay = row(reconcileShared([later], [before], ctx({ rate: () => 4200, now: '2026-11-10T10:00:00Z' })).put);
    expect(onTheDay).toMatchObject({ amount: 126_000, fxRate: 4200 });
    expect(reconcileShared([later], [onTheDay], ctx({ rate: () => 4300, now: '2026-11-12T10:00:00Z' })).put.find((t) => t.id === first.id)).toBeUndefined();
  });

  it('keeps the cents of an amount in another currency', () => {
    const usd = group({ currency: 'USD', expenses: [expense('x', 'sofia', 2_000, { me: 667, sofia: 667, mateo: 666 }, '2026-09-01', { currency: 'USD' })], settlements: [] });
    const mine = reconcileShared([usd], [], ctx({ rate: () => 4000 })).put[0]!;
    expect(mine).toMatchObject({ amount: 26_680, currency: 'USD', originalAmount: 6.67 });
  });

  it('with "Todo en una moneda" the month is counted in the single currency', () => {
    const g = group({
      simplifyDebts: true, settleCurrency: 'USD', settleRates: { COP: 0.00025 },
      expenses: [
        expense('a', 'me', 2_000, { me: 1_000, sofia: 1_000 }, '2026-09-01', { currency: 'USD' }),
        expense('b', 'sofia', 40_000, { me: 20_000, sofia: 20_000 }, '2026-09-02'),
      ],
      settlements: [],
    });
    // Sofía owes me 10 USD, I owe her 20.000 COP = 5 USD: 5 USD.
    const m = byId(drafts(g, ctx()).map((d) => ({ ...d } as unknown as Transaction)));
    expect(m.get(monthTxId('g2', '2026-09', 'USD'))).toMatchObject({ type: 'income', original: 500, currency: 'USD' });
  });

  it('ids are per member, so two people never collide', () => {
    const asSofia = { ...group(), meId: 'sofia' };
    const mine = reconcileShared([group()], [], ctx()).put.map((t) => t.id).filter((id) => !id.startsWith('shared-pay:') && !isSharedMonth({ id }));
    const hers = reconcileShared([asSofia], [], ctx()).put.map((t) => t.id);
    expect(mine.filter((id) => hers.includes(id))).toEqual([]);
  });
});

describe('incomes, savings and the account\'s own fund (migration 0035)', () => {
  const two = (expenses: ReturnType<typeof expense>[], settlements: ReturnType<typeof payment>[] = []) =>
    group({ expenses, settlements });

  it('an income sofía received: the account owes me my part that month', () => {
    const g = two([expense('venta', 'sofia', 60_000, { me: 30_000, sofia: 30_000 }, '2026-09-15', { kind: 'income' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(SEP)).toMatchObject({ type: 'income', amount: 30_000, status: 'pending' });
    expect(m.size).toBe(1);
  });

  it('when she pays it, the month is settled and the payment is its row', () => {
    const g = two(
      [expense('venta', 'sofia', 60_000, { me: 30_000, sofia: 30_000 }, '2026-09-15', { kind: 'income' })],
      [payment('p1', 'sofia', 'me', 30_000)],
    );
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(reimbursementTxId('p1'))).toMatchObject({ type: 'income', amount: 30_000, status: 'paid' });
    expect(m.size).toBe(1);
  });

  it('an income I received: the whole of it, and I owe them their parts', () => {
    const g = two([
      expense('venta', 'me', 60_000, { me: 30_000, sofia: 30_000 }, '2026-09-10', { kind: 'income' }),
      expense('mercado', 'me', 40_000, { me: 20_000, sofia: 20_000 }, '2026-09-12'),
    ]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('venta', 'me'))).toMatchObject({ type: 'income', amount: 60_000, status: 'paid' });
    expect(m.get(shareTxId('mercado', 'me'))).toMatchObject({ type: 'expense', amount: 40_000 });
    // Her 30.000 of the sale minus her 20.000 of the groceries.
    expect(m.get(SEP)).toMatchObject({ type: 'expense', amount: 10_000 });
  });

  it('a saving sofía paid: no row of mine, I owe her my part', () => {
    const g = two([expense('fondo', 'sofia', 100_000, { me: 50_000, sofia: 50_000 }, '2026-09-15', { kind: 'saving' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.has(shareTxId('fondo', 'me'))).toBe(false);
    expect(m.get(SEP)).toMatchObject({ type: 'expense', amount: 50_000 });
  });

  it('a saving I paid for both: the whole of it to Mis ahorros, she owes me her part', () => {
    const g = two([expense('fondo', 'me', 100_000, { me: 50_000, sofia: 50_000 }, '2026-09-15', { kind: 'saving' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('fondo', 'me'))).toMatchObject({ categoryId: 'cat-ahorro', amount: 100_000, status: 'paid' });
    expect(m.get(SEP)).toMatchObject({ type: 'income', amount: 50_000 });
  });

  it('savings taken out: the whole of it leaves Mis ahorros, I owe her her part', () => {
    const g = two([expense('sacar', 'me', 40_000, { me: 20_000, sofia: 20_000 }, '2026-09-15', { kind: 'withdrawal' })]);
    const m = byId(reconcileShared([g], [], ctx()).put);
    expect(m.get(shareTxId('sacar', 'me'))).toMatchObject({ categoryId: 'cat-ahorro', savingsOut: true, amount: 40_000 });
    expect(m.get(SEP)).toMatchObject({ type: 'expense', amount: 20_000 });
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
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ status: 'pending', date: '2026-11-01', amount: 50_000 });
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

  it('shows up pending in the coming months, before the server writes it, with what they will owe', () => {
    const m = byId(reconcileShared([g], [], ctx({ today })).put);
    for (const date of ['2026-11-17', '2026-12-17', '2027-01-17']) {
      const id = upcomingExpenseId('r1', date);
      expect(m.get(shareTxId(id, 'me'))).toMatchObject({ date, status: 'pending', amount: 600 });
    }
    for (const date of ['2026-11-17', '2026-12-17']) {
      expect(m.get(monthTxId('g2', date.slice(0, 7), 'COP'))).toMatchObject({ type: 'income', status: 'pending', date, amount: 400 });
    }
    // January runs past the horizon (today + 95 days): left out, not shown short (audit F5).
    expect(m.has(monthTxId('g2', '2027-01', 'COP'))).toBe(false);
    expect(m.get(monthTxId('g2', '2026-10', 'COP'))).toMatchObject({ type: 'income', amount: 400 });
    expect(m.has(shareTxId(upcomingExpenseId('r1', '2027-02-17'), 'me'))).toBe(false);
  });

  it('when someone else pays, the coming months show what I will owe', () => {
    const theirs = group({ expenses: [{ ...first, paidBy: 'sofia' }], recurring: [rule], settlements: [] });
    const m = byId(reconcileShared([theirs], [], ctx({ today })).put);
    expect(m.has(shareTxId(upcomingExpenseId('r1', '2026-11-17'), 'me'))).toBe(false);
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ type: 'expense', status: 'pending', amount: 200 });
    expect(m.get(monthTxId('g2', '2026-10', 'COP'))).toMatchObject({ type: 'expense', status: 'pending', amount: 200 });
  });

  it('reaches as far as asked, up to the month a screen shows', () => {
    const m = byId(reconcileShared([g], [], ctx({ today, until: '2027-03-31' })).put);
    for (const date of ['2027-02-17', '2027-03-17']) {
      expect(m.get(shareTxId(upcomingExpenseId('r1', date), 'me'))).toMatchObject({ date, status: 'pending' });
      expect(m.get(monthTxId('g2', date.slice(0, 7), 'COP'))).toMatchObject({ type: 'income', amount: 400 });
    }
    expect(m.has(shareTxId(upcomingExpenseId('r1', '2027-04-17'), 'me'))).toBe(false);
  });

  it('payments only settle the real months, never the coming ones', () => {
    const paid = group({
      expenses: [first], recurring: [rule],
      settlements: [payment('s1', 'sofia', 'me', 400, '2026-10-18')],
    });
    const m = byId(reconcileShared([paid], [], ctx({ today })).put);
    expect(m.has(monthTxId('g2', '2026-10', 'COP'))).toBe(false);
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ type: 'income', amount: 400 });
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

describe('a repeat the server writes on its day', () => {
  const rule = { id: 'r1', concept: 'GitHub', frequency: 'monthly' as const, startDate: '2026-10-10', nextDate: '2026-12-10' };
  const first = expense('gh', 'me', 3_000, { me: 1_000, sofia: 1_000, pablo: 1_000 }, '2026-10-10', { recurringId: 'r1' });
  const copy = { ...first, id: 'gh-2', date: '2026-11-10' };
  const g = group({ expenses: [first, copy], recurring: [rule], settlements: [] });

  it('stays pending for me (I still have to pay it) until I mark it; the first one I wrote stays paid', () => {
    const m = byId(reconcileShared([g], [], ctx({ today: '2026-11-10' })).put);
    expect(m.get(shareTxId('gh-2', 'me'))).toMatchObject({ status: 'pending' });
    expect(m.get(shareTxId('gh', 'me'))).toMatchObject({ status: 'paid' });
    // What the others owe me doesn't change.
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ type: 'income', amount: 2_000 });
  });

  it('a paid it showed before turns pending; one I mark paid stays paid', () => {
    const before = reconcileShared([g], [], ctx({ today: '2026-11-10' })).put;
    const wasPaid = before.map((t) => (t.id === shareTxId('gh-2', 'me') ? { ...t, status: 'paid' as const } : t));
    const fixed = byId(reconcileShared([g], wasPaid, ctx({ today: '2026-11-10' }), new Map([[shareTxId('gh-2', 'me'), 'paid' as const]])).put);
    expect(fixed.get(shareTxId('gh-2', 'me'))).toMatchObject({ status: 'pending' });
    const marked = byId(reconcileShared([g], wasPaid, ctx({ today: '2026-11-10' }), accountStatuses([g], ctx({ today: '2026-11-10' }))).put);
    expect(marked.has(shareTxId('gh-2', 'me'))).toBe(false);
  });
});

describe('the category follows the account while I haven\'t picked mine (audit F3)', () => {
  const gh = (key: string) => ({ ...expense('gh', 'me', 3_000, { me: 1_000, sofia: 1_000, pablo: 1_000 }, '2026-10-10'), categoryKey: key });
  const c = ctx({ categoryIdFor: (k: string) => `cat-${k}` });

  it('renamed to Suscripciones: my row moves from Otros, never recorded before', () => {
    const before = reconcileShared([group({ expenses: [gh('otros')], settlements: [] })], [], c).put;
    const after = byId(reconcileShared([group({ expenses: [gh('suscripciones')], settlements: [] })], before, c, undefined, null).put);
    expect(after.get(shareTxId('gh', 'me'))).toMatchObject({ categoryId: 'cat-suscripciones' });
  });

  it('one I picked myself stays', () => {
    const g0 = group({ expenses: [gh('servicios')], settlements: [] });
    const before = reconcileShared([g0], [], c).put.map((t) => ({ ...t, categoryId: 'cat-mia' }));
    const after = reconcileShared([group({ expenses: [gh('suscripciones')], settlements: [] })], before, c, undefined, accountCategories([g0], c)).put;
    expect(after.find((t) => t.id === shareTxId('gh', 'me'))?.categoryId ?? 'cat-mia').toBe('cat-mia');
  });

  it('one the account gave last time follows it', () => {
    const g0 = group({ expenses: [gh('servicios')], settlements: [] });
    const before = reconcileShared([g0], [], c).put;
    const after = byId(reconcileShared([group({ expenses: [gh('suscripciones')], settlements: [] })], before, c, undefined, accountCategories([g0], c)).put);
    expect(after.get(shareTxId('gh', 'me'))).toMatchObject({ categoryId: 'cat-suscripciones' });
  });
});

describe('a repeat that was stopped (audit F6)', () => {
  it('its copies the server wrote stay pending; the first one stays paid', () => {
    const first = expense('gh', 'me', 3_000, { me: 1_000, sofia: 1_000, pablo: 1_000 }, '2026-10-10', { recurringId: 'gone' });
    const copy = { ...first, id: 'gh-2', date: '2026-11-10' };
    const m = byId(reconcileShared([group({ expenses: [first, copy], recurring: [], settlements: [] })], [], ctx({ today: '2026-11-12' })).put);
    expect(m.get(shareTxId('gh', 'me'))).toMatchObject({ status: 'paid' });
    expect(m.get(shareTxId('gh-2', 'me'))).toMatchObject({ status: 'pending' });
  });
});

describe('a coming month with nothing real in it yet', () => {
  it('reads as a forecast ("Le deberás"), not as a debt Saldos does not show', () => {
    // Root, 2026-11-10: all settled; November only has repeats still to come,
    // where the others' ones weigh more than mine.
    const mine = { id: 'r-mine', concept: 'Sentry', frequency: 'monthly' as const, startDate: '2026-10-17', nextDate: '2026-11-17' };
    const theirs = { id: 'r-theirs', concept: 'Vercel', frequency: 'monthly' as const, startDate: '2026-10-15', nextDate: '2026-11-15' };
    const sentry = expense('sentry', 'me', 300, { me: 100, sofia: 100, pablo: 100 }, '2026-10-17', { recurringId: 'r-mine' });
    const vercel = expense('vercel', 'sofia', 900, { me: 300, sofia: 300, pablo: 300 }, '2026-10-15', { recurringId: 'r-theirs' });
    const g = group({ expenses: [sentry, vercel], recurring: [mine, theirs], settlements: [] });
    const m = byId(reconcileShared([g], [], ctx({ today: '2026-11-10' })).put);
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ type: 'expense', concept: 'Le deberás a Viaje a Cartagena' });
    // October is real (nothing paid yet): it stays "Le debes".
    expect(m.get(monthTxId('g2', '2026-10', 'COP'))!.concept).toBe('Le debes a Viaje a Cartagena');
  });
});

describe('when the month\'s row falls due', () => {
  const mine = { id: 'r-mine', concept: 'Sentry', frequency: 'monthly' as const, startDate: '2026-10-17', nextDate: '2026-11-17' };
  const theirs = { id: 'r-theirs', concept: 'Vercel', frequency: 'monthly' as const, startDate: '2026-10-15', nextDate: '2026-11-15' };
  const sentry = expense('sentry', 'me', 300, { me: 100, sofia: 100, pablo: 100 }, '2026-10-17', { recurringId: 'r-mine' });
  const vercel = expense('vercel', 'sofia', 900, { me: 300, sofia: 300, pablo: 300 }, '2026-10-15', { recurringId: 'r-theirs' });
  const today = '2026-11-10';
  const nov = monthTxId('g2', '2026-11', 'COP');

  it('the settle day: the first one on or after a date, on the last day of shorter months', () => {
    expect(nextSettleDay('2026-11-17', 10)).toBe('2026-12-10');
    expect(nextSettleDay('2026-11-10', 10)).toBe('2026-11-10');
    expect(nextSettleDay('2026-02-01', 31)).toBe('2026-02-28');
    expect(nextSettleDay('2026-12-20', 10)).toBe('2027-01-10');
  });

  it('with a settle day, each movement goes into the first payment on or after it (that day included)', () => {
    const g = group({ expenses: [sentry, vercel], recurring: [mine, theirs], settlements: [], settleDay: 10 });
    const m = byId(reconcileShared([g], [], ctx({ today })).put);
    // October's (15 and 17 Oct) are paid on 10 Nov; November's coming ones on 10 Dec.
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ date: '2026-11-10', amount: 100, concept: 'Le debes a Viaje a Cartagena' });
    expect(m.get(nov.replace('2026-11', '2026-12'))).toMatchObject({ date: '2026-12-10', amount: 100, concept: 'Le deberás a Viaje a Cartagena' });
    // An expense on the 10th goes into that day's payment; one on the 11th, into the next.
    const on10 = expense('on10', 'me', 30, { me: 10, sofia: 10, pablo: 10 }, '2026-12-10');
    const on11 = expense('on11', 'me', 30, { me: 10, sofia: 10, pablo: 10 }, '2026-12-11');
    const m2 = byId(reconcileShared([{ ...g, expenses: [on10, on11], recurring: [] }], [], ctx({ today })).put);
    expect(m2.get(monthTxId('g2', '2026-12', 'COP'))).toMatchObject({ date: '2026-12-10', amount: 20 });
    expect(m2.get(monthTxId('g2', '2027-01', 'COP'))).toMatchObject({ date: '2027-01-10', amount: 20 });
  });

  it('the same rows for every member, whatever their pay days', () => {
    const g = group({ expenses: [sentry, vercel], recurring: [mine, theirs], settlements: [], settleDay: 10 });
    const rowsFor = (monthEndsBefore: (m: string) => string, monthOf: (d: string) => string) =>
      reconcileShared([g], [], ctx({ today, monthEndsBefore, monthOf })).put.filter((t) => t.id.startsWith('shared-month:')).map((t) => `${t.id}@${t.date}:${t.amount}`).sort();
    expect(rowsFor(() => '2026-12-01', (d) => d.slice(0, 7))).toEqual(rowsFor(() => '2026-12-15', (d) => (d.slice(8) >= '15' ? d.slice(0, 7) : 'x')));
  });

  it('roomies that settle on the 5th: an expense on the 3rd is paid that same month', () => {
    const rent = expense('rent', 'sofia', 900, { me: 300, sofia: 300, pablo: 300 }, '2026-11-03');
    const g = group({ expenses: [rent], recurring: [], settlements: [], settleDay: 5 });
    const m = byId(reconcileShared([g], [], ctx({ today: '2026-11-03', monthOf: (d) => d.slice(0, 7) })).put);
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ date: '2026-11-05', amount: 300, type: 'expense' });
  });
});

describe('Muxi Org, real numbers (2026-11-10): everything is paid on the 10th', () => {
  const sp = (me: number, santi: number, emma: number) => ({ me, santi, emma });
  const usd = { currency: 'USD' };
  const monthly = (id: string, start: string, next: string) => ({ id, concept: id, frequency: 'monthly' as const, startDate: start, nextDate: next });
  const base = {
    members: [member('me', { role: 'admin' }), member('santi'), member('emma')],
    expenses: [
      expense('dominio', 'emma', 31830, sp(10610, 10610, 10610), '2026-09-05', { recurringId: 'dom' }),
      expense('github-oct', 'me', 3000, sp(1000, 1000, 1000), '2026-10-10', { ...usd, recurringId: 'git' }),
      expense('bitwarden', 'emma', 44476, sp(14825, 14825, 14826), '2026-10-13', { recurringId: 'bit' }),
      expense('google', 'emma', 19480, sp(6493, 6493, 6494), '2026-10-15', { recurringId: 'goo' }),
      expense('vercel', 'emma', 6000, sp(2000, 2000, 2000), '2026-10-15', { ...usd, recurringId: 'ver' }),
      expense('railway', 'me', 500, sp(167, 167, 166), '2026-10-17', { ...usd, recurringId: 'rai' }),
      expense('sentry', 'me', 2900, sp(967, 967, 966), '2026-10-17', { ...usd, recurringId: 'sen' }),
      expense('expense', 'santi', 65943, sp(21981, 21981, 21981), '2026-11-10'),
      expense('github-nov', 'me', 3000, sp(1000, 1000, 1000), '2026-11-10', { ...usd, recurringId: 'git' }),
    ],
    recurring: [
      { id: 'dom', concept: 'dominio', frequency: 'yearly' as const, startDate: '2026-09-05', nextDate: '2027-09-05' },
      monthly('git', '2026-10-10', '2026-12-10'), monthly('bit', '2026-10-13', '2026-11-13'), monthly('goo', '2026-10-15', '2026-11-15'),
      monthly('ver', '2026-10-15', '2026-11-15'), monthly('rai', '2026-10-17', '2026-11-17'), monthly('sen', '2026-10-17', '2026-11-17'),
    ],
    simplifyDebts: true, settleCurrency: 'USD', settleRates: { COP: 0.0003141884233538458 }, settleDay: 10,
  };
  const months = (settlements: ReturnType<typeof payment>[]) => reconcileShared([group({ ...base, settlements })], [], ctx({ today: '2026-11-10', rate: () => 3243 }))
    .put.filter((t) => t.id.startsWith('shared-month:'));

  it('before Santiago paid: what was still owed by 10 Nov adds up to US$25.72 (what he paid)', () => {
    const due = months([]).filter((t) => t.date <= '2026-11-10');
    expect(due.reduce((n, t) => n + (t.type === 'income' ? 1 : -1) * Math.round(t.originalAmount! * 100), 0)).toBe(2572);
  });

  it('after it, 10 Nov is settled and 10 Dec says the account will owe me US$15.96 (December\'s GitHub included)', () => {
    const rows = byId(months([{ ...payment('p1', 'santi', 'me', 2572, '2026-11-10'), currency: 'USD' }]));
    expect(rows.has(monthTxId('g2', '2026-11', 'USD'))).toBe(false);
    expect(rows.get(monthTxId('g2', '2026-12', 'USD'))).toMatchObject({
      type: 'income', date: '2026-12-10', originalAmount: 15.96, concept: 'Viaje a Cartagena te deberá',
    });
  });
});

describe('a month\'s row and its amounts', () => {
  it('a settle day only moves which payment things go into: the rows add up to the same net', () => {
    const a = expense('a', 'me', 300, { me: 100, sofia: 100, pablo: 100 }, '2026-10-03');
    const b = expense('b', 'sofia', 600, { me: 200, sofia: 200, pablo: 200 }, '2026-10-20');
    const sum = (g: SharedGroup) => reconcileShared([g], [], ctx({ today: '2026-11-01' })).put
      .filter((t) => t.id.startsWith('shared-month:')).reduce((n, t) => n + (t.type === 'income' ? t.amount : -t.amount), 0);
    const g = group({ expenses: [a, b], recurring: [], settlements: [] });
    expect(sum({ ...g, settleDay: 10 })).toBe(sum(g));
  });
});

describe('audit 2026-10-26: leaving, edited repeats, rounding and lone payments', () => {
  const rule = { id: 'r1', concept: 'Arriendo', frequency: 'monthly' as const, startDate: '2026-10-10', nextDate: '2026-11-10' };
  const today = '2026-10-26';

  it('B3: the coming times follow the rule, not the last one edited on its own', () => {
    const edited = expense('oct', 'me', 120_000, { me: 40_000, sofia: 40_000, mateo: 40_000 }, '2026-10-10', { recurringId: 'r1' });
    const template = {
      concept: 'Arriendo', categoryKey: 'hogar', categoryName: null, amount: 90_000, currency: 'COP', paidBy: 'me',
      splitMode: 'equal' as const, kind: 'expense' as const,
      splits: [{ memberId: 'me', amount: 30_000 }, { memberId: 'sofia', amount: 30_000 }, { memberId: 'mateo', amount: 30_000 }],
    };
    const g = group({ expenses: [edited], recurring: [{ ...rule, template }], settlements: [] });
    const m = byId(reconcileShared([g], [], ctx({ today })).put);
    expect(m.get(shareTxId(upcomingExpenseId('r1', '2026-11-10'), 'me'))).toMatchObject({ amount: 90_000, status: 'pending' });
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ type: 'income', amount: 60_000 });
    // Without the rule's data (older server) they copy the last one, as before.
    const old = byId(reconcileShared([group({ expenses: [edited], recurring: [rule], settlements: [] })], [], ctx({ today })).put);
    expect(old.get(shareTxId(upcomingExpenseId('r1', '2026-11-10'), 'me'))).toMatchObject({ amount: 120_000 });
  });

  it('B-1: a repeat that starts next month shows up from its first time, before the server writes any', () => {
    const template = {
      concept: 'Arriendo', categoryKey: 'hogar', categoryName: null, amount: 90_000, currency: 'COP', paidBy: 'me',
      splitMode: 'equal' as const, kind: 'expense' as const,
      splits: [{ memberId: 'me', amount: 30_000 }, { memberId: 'sofia', amount: 30_000 }, { memberId: 'mateo', amount: 30_000 }],
    };
    const later = { ...rule, startDate: '2026-11-10', nextDate: '2026-11-10', template };
    const m = byId(reconcileShared([group({ expenses: [], recurring: [later], settlements: [] })], [], ctx({ today })).put);
    expect(m.get(shareTxId(upcomingExpenseId('r1', '2026-11-10'), 'me'))).toMatchObject({ amount: 90_000, status: 'pending' });
    expect(m.get(monthTxId('g2', '2026-11', 'COP'))).toMatchObject({ type: 'income', amount: 60_000 });
  });

  it('B1: leaving drops the upcoming copies and month rows, and keeps what really happened', () => {
    const first = expense('oct', 'me', 90_000, { me: 30_000, sofia: 30_000, mateo: 30_000 }, '2026-10-10', { recurringId: 'r1' });
    const settled = [payment('p1', 'sofia', 'me', 30_000, '2026-10-12'), payment('p2', 'mateo', 'me', 30_000, '2026-10-12')];
    const g = group({ expenses: [first], recurring: [rule], settlements: settled });
    const before = reconcileShared([g], [], ctx({ today })).put;
    expect(before.some((t) => t.date > today)).toBe(true);
    const { del } = reconcileShared([], before, ctx({ today }));
    const kept = before.filter((t) => !del.includes(t.id));
    expect(kept.every((t) => t.date <= today && !isSharedMonth(t))).toBe(true);
    expect(kept.map((t) => t.id)).toEqual(expect.arrayContaining([shareTxId('oct', 'me'), reimbursementTxId('p1'), reimbursementTxId('p2')]));
  });

  it('B6: in one currency the month rows add up to Saldos to the unit', () => {
    const usd = Array.from({ length: 7 }, (_, i) =>
      expense(`u${i}`, 'sofia', 101, { me: 34, sofia: 34, mateo: 33 }, `2026-10-0${i + 1}`, { currency: 'USD' }));
    const g = group({ expenses: usd, settlements: [], simplifyDebts: true, settleCurrency: 'COP', settleRates: { USD: 3183.7 } });
    const rows = drafts(g, ctx({ today })).filter((d) => d.id.startsWith('shared-month:'));
    // 7 × 0,34 USD × 3.183,7 = 7.576,8 → 7.577, as Saldos (convertedNets) says.
    expect(rows.map((d) => [d.type, d.original])).toEqual([['expense', 7577]]);
  });

  it('B9: a payment whose expense was deleted later lands on its own month instead of breaking every account', () => {
    const g = group({ expenses: [], settlements: [payment('p1', 'sofia', 'me', 500, '2026-10-05')] });
    expect(() => drafts(g, ctx({ today }))).not.toThrow();
    expect(drafts(g, ctx({ today })).map((d) => d.id)).toEqual([reimbursementTxId('p1'), monthTxId('g2', '2026-10', 'COP')]);
  });
});

describe('an account in dollars with monthly subscriptions (a real case, 2026-10-20)', () => {
  // Three people split each subscription; "me" pays some, "emma" others.
  const sp = (me: number, santi: number, emma: number) => ({ me, santi, emma });
  const usd = { currency: 'USD' };
  const monthly = (id: string, start: string, next: string) => ({ id, concept: id, frequency: 'monthly' as const, startDate: start, nextDate: next });
  const team = group({
    members: [member('me', { role: 'admin' }), member('santi'), member('emma')],
    expenses: [
      expense('dominio', 'emma', 31830, sp(10610, 10610, 10610), '2026-09-05', { recurringId: 'dom' }),
      expense('bitwarden', 'emma', 44476, sp(14825, 14825, 14826), '2026-10-13', { recurringId: 'bit' }),
      expense('google', 'emma', 19480, sp(6493, 6493, 6494), '2026-10-15'),
      expense('vercel', 'emma', 6000, sp(2000, 2000, 2000), '2026-10-15', { ...usd, recurringId: 'ver' }),
      expense('railway', 'me', 500, sp(167, 167, 166), '2026-10-17', { ...usd, recurringId: 'rai' }),
      expense('sentry', 'me', 2900, sp(967, 967, 966), '2026-10-17', { ...usd, recurringId: 'sen' }),
      expense('github', 'me', 3000, sp(1000, 1000, 1000), '2026-11-10', { ...usd, recurringId: 'git' }),
    ],
    recurring: [
      { id: 'dom', concept: 'dominio', frequency: 'yearly', startDate: '2026-09-05', nextDate: '2027-09-05' },
      monthly('bit', '2026-10-13', '2026-11-13'), monthly('ver', '2026-10-15', '2026-11-15'),
      monthly('rai', '2026-10-17', '2026-11-17'), monthly('sen', '2026-10-17', '2026-11-17'),
      monthly('git', '2026-11-10', '2026-12-10'),
    ],
    settlements: [], simplifyDebts: true, settleCurrency: 'USD', settleRates: { COP: 0.00031418842335384582 },
  });
  // Paid on the 10th and the 25th: a month runs from the 10th to the 9th.
  const monthOf = (d: string) => {
    const { y, m } = parseISO(d);
    const s = parseISO(d).d >= 10 ? { y, m } : shiftMonth(y, m, -1);
    return `${s.y}-${String(s.m).padStart(2, '0')}`;
  };
  const rows = (until?: string) => byId(reconcileShared([team], [], ctx({ today: '2026-10-20', rate: () => 3174.5, monthOf, until })).put);

  it('each month shows its net, and what was owed before comes off the first month that owes me', () => {
    const m = rows();
    // 18 − 3.33 (dominio) − 4.04 (October's net): what the account already says, 12.63, minus November's coming −2.
    expect(m.get(monthTxId('g2', '2026-11', 'USD'))).toMatchObject({ type: 'income', amount: 33745, originalAmount: 10.63 });
    expect(m.get(monthTxId('g2', '2026-12', 'USD'))).toMatchObject({ type: 'income', amount: 57141, originalAmount: 18 });
    // January's pay month (10 Jan – 9 Feb) runs past the horizon: left out until it's all in (audit F5).
    expect(m.has(monthTxId('g2', '2027-01', 'USD'))).toBe(false);
    expect(m.has(monthTxId('g2', '2026-09', 'USD'))).toBe(false);
    expect(m.has(monthTxId('g2', '2026-10', 'USD'))).toBe(false);
  });

  it('later months keep coming when a screen asks for them, the yearly one on its month', () => {
    const m = rows('2027-09-30');
    for (const month of ['2027-02', '2027-03', '2027-07']) {
      expect(m.get(monthTxId('g2', month, 'USD'))).toMatchObject({ amount: 57141, originalAmount: 18 });
    }
    expect(m.get(shareTxId(upcomingExpenseId('git', '2027-03-10'), 'me'))).toMatchObject({ status: 'pending', originalAmount: 30 });
    // The domain renews on 5 Sep, in the month that starts on 10 Aug: 18 minus my third of it.
    expect(m.get(monthTxId('g2', '2027-08', 'USD'))).toMatchObject({ originalAmount: 14.67 });
  });
});

describe('a frozen account (migration 0069)', () => {
  const frozen = (extra: Partial<SharedGroup> = {}) => group({
    expenses: [group().expenses[0]!], settlements: [],
    freezes: [{ id: 'f1', from: '2026-09-20', to: null, frozenBy: 'sofia', thawedBy: null }], ...extra,
  });

  it('what was owed before stays, with its note saying the account is frozen', () => {
    const c = ctx();
    const m = byId(reconcileShared([frozen()], [], { ...c, texts: { ...c.texts, frozenNote: (g) => `Congelada · ${g}` } }).put);
    expect(m.get(SEP)).toMatchObject({ amount: 1_600_000, status: 'pending', notes: 'Congelada · Viaje a Cartagena' });
  });

  it('thawed, the usual note comes back', () => {
    const c = ctx();
    const g = frozen({ freezes: [{ id: 'f1', from: '2026-09-20', to: '2026-09-28', frozenBy: 'sofia', thawedBy: 'me' }] });
    const m = byId(reconcileShared([g], [], { ...c, texts: { ...c.texts, frozenNote: (x) => `Congelada · ${x}` } }).put);
    expect(m.get(SEP)?.notes).toBe('Compartido · Viaje a Cartagena · por saldar');
  });
});
