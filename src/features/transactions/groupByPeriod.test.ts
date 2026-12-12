import { describe, expect, it } from 'vitest';
import { groupByDay, groupByPeriod } from './groupByPeriod';
import type { Transaction } from '@/domain/types';

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: overrides.id ?? Math.random().toString(36), type: 'expense', concept: 'x', amount: 0,
    date: '2026-09-10', categoryId: null, paymentMethodId: null, status: 'pending',
    quincenaKey: null, createdAt: '', updatedAt: '', ...overrides,
  };
}

describe('groupByPeriod', () => {
  it('groups by pay period and sorts them chronologically: the 10th before the 25th', () => {
    const groups = groupByPeriod([
      tx({ date: '2026-09-10', amount: 10_000 }),
      tx({ date: '2026-09-25', amount: 20_000 }),
      tx({ date: '2026-08-12', amount: 5_000 }),
    ]);
    expect(groups.map((g) => g.key)).toEqual(['2026-08-Q1', '2026-09-Q1', '2026-09-Q2']);
  });

  it('assigns the correct color and label based on Q1/Q2', () => {
    const groups = groupByPeriod([tx({ date: '2026-09-10' }), tx({ date: '2026-09-25' })]);
    const q1 = groups.find((g) => g.key === '2026-09-Q1')!;
    const q2 = groups.find((g) => g.key === '2026-09-Q2')!;
    expect(q1.label).toBe('Quincena del 10');
    expect(q1.colorVar).toBe('--period-10');
    expect(q2.label).toBe('Quincena del 25');
    expect(q2.colorVar).toBe('--q25');
  });

  it("each group's balance matches calculatePeriodBalance", () => {
    const groups = groupByPeriod([
      tx({ date: '2026-09-10', type: 'income', amount: 1_000_000 }),
      tx({ date: '2026-09-12', type: 'expense', amount: 300_000 }),
    ]);
    const q1 = groups.find((g) => g.key === '2026-09-Q1')!;
    expect(q1.balance.remainder).toBe(700_000);
  });

  it('a period not yet over lists the nearest day first; a finished one, the newest first', () => {
    const groups = groupByPeriod([
      tx({ date: '2026-11-23' }), tx({ date: '2026-11-10' }), tx({ date: '2026-11-17' }),
      tx({ date: '2026-10-26' }), tx({ date: '2026-11-08' }),
    ], [10, 25], undefined, '2026-11-05');
    const dates = (k: string) => groups.find((g) => g.key === k)!.transactions.map((t) => t.date);
    expect(dates('2026-11-Q1')).toEqual(['2026-11-10', '2026-11-17', '2026-11-23']);
    expect(dates('2026-10-Q2')).toEqual(['2026-10-26', '2026-11-08']);
    expect(groupByPeriod([tx({ date: '2026-09-10' }), tx({ date: '2026-09-20' })], [10, 25], undefined, '2026-11-05')[0]!
      .transactions.map((t) => t.date)).toEqual(['2026-09-20', '2026-09-10']);
  });

  it('no transactions means no groups', () => {
    expect(groupByPeriod([])).toEqual([]);
  });

  /**
   * The case that used to break: the card purchase is LISTED in September
   * but the money leaves in the October 25th pay period. If October's
   * header only looked at what October lists, it would show a different
   * remaining amount than the one the dashboard shows for that same
   * period.
   */
  it("a period's remaining amount counts the card purchase even if it's listed in another month", () => {
    const cardPurchase = tx({
      date: '2026-09-20', amount: 500_000,
      cycleCutoffDate: '2026-10-15', cyclePaymentDate: '2026-11-02',
    });
    const octoberSalary = tx({ date: '2026-10-25', type: 'income', amount: 2_000_000 });
    const all = [cardPurchase, octoberSalary];

    // What October's screen lists: only the salary.
    const groups = groupByPeriod([octoberSalary], [10, 25], all);
    const q2 = groups.find((g) => g.key === '2026-10-Q2')!;

    expect(q2.transactions).toHaveLength(1);
    expect(q2.balance.expense).toBe(500_000);
    expect(q2.balance.remainder).toBe(1_500_000);
  });
});

describe('groupByDay', () => {
  it('keeps the order and nets each day without the cancelled ones', () => {
    const days = groupByDay([
      tx({ date: '2026-09-12', amount: 18_000 }),
      tx({ date: '2026-09-12', amount: 250_000, type: 'income' }),
      tx({ date: '2026-09-12', amount: 9_000, status: 'cancelled' }),
      tx({ date: '2026-09-11', amount: 5_000 }),
    ]);
    expect(days.map((d) => [d.date, d.transactions.length, d.net])).toEqual([
      ['2026-09-12', 3, 232_000],
      ['2026-09-11', 1, -5_000],
    ]);
  });

  it('the day a card is paid counts its purchases once: the "Pago tarjeta" row is listed, not summed (audit 2026-12-05, FIN-2)', () => {
    const [day] = groupByDay([
      tx({ id: 'cardpay:mc:2026-12-02:x', date: '2026-12-02', amount: 1_000_000, savingsOut: true, paymentMethodId: 'bank' }),
      { ...tx({ id: 'a', date: '2026-11-12', amount: 600_000, paymentMethodId: 'mc', cyclePaymentDate: '2026-12-02' }), listDate: '2026-12-02' },
      { ...tx({ id: 'b', date: '2026-11-14', amount: 400_000, paymentMethodId: 'mc', cyclePaymentDate: '2026-12-02' }), listDate: '2026-12-02' },
    ]);
    expect([day!.transactions.length, day!.net]).toEqual([3, -1_000_000]);
  });
});

// Root, 2026-11-23: a card purchase shows where it was bought (grey echo)
// and where it's paid (a normal row under the payment day). His real case:
// Smart Fit bought 12 Nov on the Mastercard, paid 2 Dic.
describe('a card purchase in two periods', () => {
  const income = tx({ id: 'sal', date: '2026-11-25', type: 'income', amount: 3_952_000 });
  const smartFit = tx({ id: 'sf', date: '2026-11-12', amount: 86_460, paymentMethodId: 'mc', cyclePaymentDate: '2026-12-02', cycleCutoffDate: '2026-11-15' });
  const playstation = tx({ id: 'ps', date: '2026-11-16', amount: 304_129, paymentMethodId: 'mc', cyclePaymentDate: '2027-01-02', cycleCutoffDate: '2026-12-15' });
  const all = [income, smartFit, playstation];
  const nov = ['2026-11-Q1', '2026-11-Q2'];
  const groups = groupByPeriod(all, [10, 25], all, '2026-11-23', nov);
  const of = (k: string) => groups.find((g) => g.key === k)!;

  it('the purchase period lists it as an echo; the payment period as a row on the payment day', () => {
    expect(of('2026-11-Q1').transactions.map((t) => [t.id, Boolean(t.echo)])).toEqual([['sf', true], ['ps', true]]);
    const paid = of('2026-11-Q2').transactions.find((t) => t.id === 'sf')!;
    expect(paid.echo).toBeUndefined();
    expect(paid.listDate).toBe('2026-12-02');
  });

  it('a payment period outside the window gets no row (Playstation is paid in January)', () => {
    expect(groups.some((g) => g.transactions.some((t) => t.id === 'ps' && !t.echo))).toBe(false);
  });

  it('no Restante changes: the echo is drawing only', () => {
    const before = groupByPeriod(all, [10, 25], all, '2026-11-23');
    expect(of('2026-11-Q1').balance.remainder).toBe(before.find((g) => g.key === '2026-11-Q1')!.balance.remainder);
    expect(of('2026-11-Q2').balance.remainder).toBe(3_952_000 - 86_460);
  });

  it("the day's net leaves the echo out and says it apart; the payment day names the card", () => {
    const [buyDay] = groupByDay(of('2026-11-Q1').transactions);
    expect(buyDay).toMatchObject({ date: '2026-11-12', net: 0, onCard: 86_460, cardsPaid: [] });
    const payDay = groupByDay(of('2026-11-Q2').transactions).find((d) => d.date === '2026-12-02')!;
    expect(payDay).toMatchObject({ net: -86_460, onCard: 0, cardsPaid: ['mc'] });
  });

  it('bought and paid in the same period, or moved there by hand: one row only', () => {
    const same = tx({ id: 'x', date: '2026-11-25', amount: 1, paymentMethodId: 'mc', cyclePaymentDate: '2026-12-02' });
    const pinned = { ...smartFit, id: 'pin', quincenaKey: '2026-11-Q1' };
    const g = groupByPeriod([same, pinned], [10, 25], undefined, '2026-11-23', nov);
    expect(g.flatMap((x) => x.transactions.map((t) => [t.id, Boolean(t.echo)]))).toEqual([['pin', false], ['x', false]]);
  });

  it('without a window (search) every purchase shows once, where it was bought', () => {
    const g = groupByPeriod(all, [10, 25], all);
    expect(g.flatMap((x) => x.transactions).filter((t) => t.id === 'sf')).toHaveLength(1);
  });
});
