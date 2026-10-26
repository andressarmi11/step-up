import { describe, expect, it } from 'vitest';
import { pairBalance } from './balance';
import { expense, group, member, payment } from './fixtures';
import { canLeaveGroup, canLeaveSimplified, convertedNets, memberNets, missingRates, myNets, oneCurrency, passedDebts, sharedTotals, simplifiedPair, simplifiedTransfers, simplify, type Transfer } from './simplify';
import type { SharedGroup } from './types';

/** What each member ends up with once the payments are made: every net back to zero. */
function settles(nets: Map<string, number>, transfers: Transfer[]): boolean {
  const left = new Map(nets);
  for (const t of transfers) {
    left.set(t.from, (left.get(t.from) ?? 0) + t.amount);
    left.set(t.to, (left.get(t.to) ?? 0) - t.amount);
  }
  return [...left.values()].every((v) => v === 0);
}

const abc = (expenses: SharedGroup['expenses'], settlements: SharedGroup['settlements'] = []) =>
  group({ members: [member('a'), member('b'), member('c')], meId: 'a', expenses, settlements });

describe('member nets', () => {
  it('are the sum of the pair balances', () => {
    const g = group();
    const nets = memberNets(g, 'COP');
    for (const m of g.members) {
      const sum = g.members.reduce((acc, o) => acc + pairBalance(g, m.id, o.id, 'COP'), 0);
      expect(nets.get(m.id) ?? 0).toBe(sum);
    }
    expect([...nets.values()].reduce((x, y) => x + y, 0)).toBe(0);
  });
});

describe('simplify debts', () => {
  it('a chain becomes one payment: a owes b, b owes c → a pays c', () => {
    // b paid 30.000 for a; c paid 30.000 for b.
    const g = abc([
      expense('e1', 'b', 30_000, { a: 30_000 }),
      expense('e2', 'c', 30_000, { b: 30_000 }),
    ]);
    expect(simplifiedTransfers(g)).toEqual([{ from: 'a', to: 'c', amount: 30_000, currency: 'COP' }]);
  });

  it("Root's example: a paid for b and c, and c owes a less than b does", () => {
    // a paid dinner for b and c (60.000, 30.000 each); c paid a 30.000 taxi
    // for a and b (15.000 each). Pairwise: b → a 30.000, c → a 15.000,
    // b → c 15.000 (three payments). Simplified: two.
    const g = abc([
      expense('cena', 'a', 60_000, { b: 30_000, c: 30_000 }),
      expense('taxi', 'c', 30_000, { a: 15_000, b: 15_000 }),
    ]);
    const nets = memberNets(g, 'COP');
    expect(Object.fromEntries(nets)).toEqual({ a: 45_000, b: -45_000, c: 0 });
    const out = simplify(nets);
    expect(out).toEqual([{ from: 'b', to: 'a', amount: 45_000 }]);
    expect(settles(nets, out)).toBe(true);
  });

  it('keeps every total and needs at most members − 1 payments (the prototype account)', () => {
    const g = group();
    const nets = memberNets(g, 'COP');
    const out = simplify(nets);
    expect(settles(nets, out)).toBe(true);
    expect(out.length).toBeLessThanOrEqual(g.members.length - 1);
    expect(out.every((t) => t.amount > 0 && Number.isInteger(t.amount) && t.from !== t.to)).toBe(true);
  });

  it('nobody both pays and receives, and the same input gives the same payments', () => {
    const nets = new Map([['a', 500], ['b', 500], ['c', -300], ['d', -700]]);
    const out = simplify(nets);
    const payers = new Set(out.map((t) => t.from));
    expect(out.some((t) => payers.has(t.to))).toBe(false);
    expect(simplify(new Map([...nets].reverse()))).toEqual(out);
    expect(out).toEqual([{ from: 'd', to: 'a', amount: 500 }, { from: 'c', to: 'b', amount: 300 }, { from: 'd', to: 'b', amount: 200 }]);
  });

  it('holds on random accounts', () => {
    let seed = 42;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
    for (let round = 0; round < 200; round++) {
      const ids = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, 2 + rnd(5));
      const nets = new Map(ids.map((id) => [id, 0]));
      for (let k = 0; k < 8; k++) {
        const from = ids[rnd(ids.length)]!;
        const to = ids[rnd(ids.length)]!;
        const v = 1 + rnd(100_000);
        nets.set(from, nets.get(from)! - v);
        nets.set(to, nets.get(to)! + v);
      }
      const out = simplify(nets);
      expect(settles(nets, out)).toBe(true);
      expect(out.length).toBeLessThanOrEqual(ids.length - 1);
    }
  });

  it('keeps currencies apart and counts cents exactly', () => {
    const g = abc([
      expense('cop', 'a', 90_000, { a: 30_000, b: 30_000, c: 30_000 }),
      // 20 USD in three, in cents: 6,67 / 6,67 / 6,66.
      expense('usd', 'b', 2000, { a: 667, b: 667, c: 666 }, '2026-09-16', { currency: 'USD' }),
    ]);
    expect(simplifiedTransfers(g)).toEqual([
      { from: 'b', to: 'a', amount: 30_000, currency: 'COP' },
      { from: 'c', to: 'a', amount: 30_000, currency: 'COP' },
      { from: 'a', to: 'b', amount: 667, currency: 'USD' },
      { from: 'c', to: 'b', amount: 666, currency: 'USD' },
    ]);
  });

  it('counts what was already paid, and the pair from my side has pairBalance’s sign', () => {
    const g = abc(
      [expense('e1', 'b', 30_000, { a: 30_000 }), expense('e2', 'c', 30_000, { b: 30_000 })],
      [payment('p1', 'a', 'c', 10_000)],
    );
    expect(simplifiedPair(g, 'a', 'c', 'COP')).toBe(-20_000);
    expect(simplifiedPair(g, 'c', 'a', 'COP')).toBe(20_000);
    expect(simplifiedPair(g, 'a', 'b', 'COP')).toBe(0);
    expect(canLeaveSimplified(g)).toBe(false);
    // b is at zero in net, though pairwise a still owes b.
    expect(canLeaveSimplified({ ...g, meId: 'b' })).toBe(true);
    expect(pairBalance(g, 'b', 'a', 'COP')).toBe(30_000);
    // canLeaveGroup (leaving, and deleting the account, audit D-8) picks the rule by the account's mode.
    expect(canLeaveGroup({ ...g, meId: 'b', simplifyDebts: true })).toBe(true);
    expect(canLeaveGroup({ ...g, meId: 'b', simplifyDebts: false })).toBe(false);
  });

  it('nothing to pay when everyone is even', () => {
    expect(simplifiedTransfers(abc([]))).toEqual([]);
    expect(simplify(new Map([['a', 0], ['b', 0]]))).toEqual([]);
  });
});

describe('"Todo en una moneda" (migration 0033)', () => {
  // Root's account: a = Root, b = Emmanuel, c = Santi. Emmanuel paid 95.784
  // COP in three; in dollars Santi owes Root 21,34 and Emmanuel 20, and
  // Emmanuel owes Root 1,32. The rate is fixed at 4.000 COP per dollar.
  const root = (extra: Partial<SharedGroup> = {}) => ({
    ...abc([
      expense('cop', 'b', 95_784, { a: 31_928, b: 31_928, c: 31_928 }),
      expense('usd1', 'a', 2266, { c: 2134, b: 132 }, '2026-09-16', { currency: 'USD' }),
      expense('usd2', 'b', 2000, { c: 2000 }, '2026-09-16', { currency: 'USD' }),
    ]),
    simplifyDebts: true, settleCurrency: 'COP', settleRates: { USD: 4000 }, ...extra,
  });

  it('only with the account simplified', () => {
    expect(oneCurrency(root())).toBe('COP');
    expect(oneCurrency(root({ simplifyDebts: false }))).toBeNull();
    expect(oneCurrency(root({ settleCurrency: null }))).toBeNull();
  });

  it('converts each net and leaves two payments: Santi covers what Root owes Emmanuel and passes Root the rest', () => {
    const nets = convertedNets(root(), 'COP');
    expect(Object.fromEntries(nets)).toEqual({ a: 58_712, b: 138_576, c: -197_288 });
    expect(simplifiedTransfers(root())).toEqual([
      { from: 'c', to: 'b', amount: 138_576, currency: 'COP' },
      { from: 'c', to: 'a', amount: 58_712, currency: 'COP' },
    ]);
    // Root pays nothing; Root's header is one number.
    expect(simplifiedPair(root(), 'a', 'b', 'COP')).toBe(0);
    expect(simplifiedPair(root(), 'a', 'c', 'COP')).toBe(58_712);
    expect(myNets(root())).toEqual([{ currency: 'COP', amount: 58_712 }]);
  });

  it('once the two payments are made, everyone is at zero and can leave', () => {
    const g = root();
    const paid = { ...g, settlements: [payment('p1', 'c', 'b', 138_576), payment('p2', 'c', 'a', 58_712)] };
    expect(simplifiedTransfers(paid)).toEqual([]);
    expect(myNets(paid)).toEqual([]);
    expect(canLeaveSimplified(paid)).toBe(true);
    expect(canLeaveSimplified(g)).toBe(false);
  });

  it('a currency without a fixed rate stays apart until it gets one', () => {
    const g = root({ settleRates: {} });
    expect(missingRates(g)).toEqual(['USD']);
    expect(simplifiedTransfers(g).map((t) => t.currency)).toEqual(['COP', 'COP', 'USD', 'USD']);
  });

  it('rounding never leaves the payments unbalanced', () => {
    const g = { ...abc([
      expense('usd', 'a', 1000, { a: 334, b: 333, c: 333 }, '2026-09-16', { currency: 'USD' }),
    ]), simplifyDebts: true, settleCurrency: 'COP', settleRates: { USD: 3_912.37 } };
    const nets = convertedNets(g, 'COP');
    expect([...nets.values()].reduce((x, y) => x + y, 0)).toBe(0);
    expect(settles(nets, simplify(nets))).toBe(true);
  });
});

describe('what simplifying passes on, and the totals', () => {
  // a paid 150 (a 50, b 100); c paid 120 split in three: b owes a 100, a owes c 40, b owes c 40.
  const g = (simplifyDebts: boolean) => ({
    ...abc([
      expense('cena', 'a', 150, { a: 50, b: 100 }),
      expense('taxi', 'c', 120, { a: 40, b: 40, c: 40 }),
    ]),
    simplifyDebts,
  });

  it('b pays c directly the 40 that went through a', () => {
    expect(passedDebts(g(true))).toEqual([{ from: 'b', via: 'a', to: 'c', amount: 40, currency: 'COP' }]);
    expect(passedDebts(g(false))).toEqual([]);
  });

  it('the totals count only the simplified payments', () => {
    expect(sharedTotals([g(true)])).toEqual({ owed: 60, owe: 0 });
    expect(sharedTotals([g(false)])).toEqual({ owed: 100, owe: 40 });
  });
});
