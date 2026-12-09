import { describe, expect, it } from 'vitest';
import { closedBySelection, closesStatement, repeatedCardPayments, statementOwed } from './closesStatement';
import { CARD_PAYMENT_PREFIX, type Transaction } from '../types';

const base = { type: 'expense', categoryId: null, quincenaKey: null, createdAt: '2026-11-12T10:00:00Z', updatedAt: '2026-11-12T10:00:00Z' } as const;
const buy = (id: string, amount: number, status: Transaction['status'] = 'pending', paymentDate = '2026-12-02'): Transaction => ({
  ...base, id, concept: id, amount, date: '2026-11-12', status, paymentMethodId: 'mc', cyclePaymentDate: paymentDate, cycleCutoffDate: '2026-11-15',
});

describe('closesStatement', () => {
  it('the last pending purchase of a statement closes it, for the whole statement', () => {
    const sf = buy('sf', 86_460);
    const other = buy('other', 83_325, 'paid');
    expect(closesStatement(sf, [sf, other])).toEqual({ cardId: 'mc', paymentDate: '2026-12-02', amount: 169_785 });
  });

  it('one before the last does not ask', () => {
    const sf = buy('sf', 86_460);
    const other = buy('other', 83_325);
    expect(closesStatement(sf, [sf, other])).toBeNull();
  });

  it('another statement of the same card does not count', () => {
    const sf = buy('sf', 86_460);
    const ps = buy('ps', 304_129, 'pending', '2027-01-02');
    expect(closesStatement(sf, [sf, ps])?.amount).toBe(86_460);
  });

  it('a statement with its payment already recorded does not ask again', () => {
    const sf = buy('sf', 86_460);
    const pay = { ...base, id: `${CARD_PAYMENT_PREFIX}mc:2026-12-02:abc`, concept: 'Pago tarjeta', amount: 86_460, date: '2026-12-02', status: 'paid', paymentMethodId: 'bank' } as Transaction;
    expect(closesStatement(sf, [sf, pay])).toBeNull();
  });

  it('unticking, or a purchase that is not on a card, never asks', () => {
    expect(closesStatement(buy('sf', 1, 'paid'), [buy('sf', 1, 'paid')])).toBeNull();
    const cash = { ...buy('x', 1), cyclePaymentDate: undefined };
    expect(closesStatement(cash, [cash])).toBeNull();
  });

  it('purchases ticked earlier still count: the payment is the whole statement (audit 2026-12-05, FIN-1)', () => {
    const a = buy('a', 300_000, 'paid');
    const b = buy('b', 200_000, 'paid');
    const c = buy('c', 500_000);
    expect(statementOwed('mc', '2026-12-02', [a, b, c])).toBe(1_000_000);
    expect(closesStatement(c, [a, b, c])?.amount).toBe(1_000_000);
  });
});

const pay = (amount: number, suffix = 'x'): Transaction => ({
  ...base, id: `${CARD_PAYMENT_PREFIX}mc:2026-12-02:${suffix}`, concept: 'Pago tarjeta', amount, date: '2026-12-02', status: 'paid', paymentMethodId: 'bank', savingsOut: true,
});

describe('statementOwed', () => {
  it('takes away the payments already recorded, so paying again after unticking adds nothing (FIN-5)', () => {
    const rows = [buy('a', 300_000, 'paid'), buy('b', 700_000), pay(1_000_000)];
    expect(statementOwed('mc', '2026-12-02', rows)).toBe(0);
  });

  it('refunds and another statement do not count; a cancelled payment does not either', () => {
    const refund = { ...buy('r', 50_000, 'paid'), type: 'income' } as Transaction;
    const next = buy('n', 999, 'pending', '2027-01-02');
    const undone = { ...pay(400_000, 'y'), status: 'cancelled' } as Transaction;
    expect(statementOwed('mc', '2026-12-02', [buy('a', 450_000), refund, next, undone])).toBe(400_000);
  });
});

describe('closedBySelection (FIN-4)', () => {
  it('selecting every pending purchase of a statement closes it once, for the whole statement', () => {
    const a = buy('a', 300_000, 'paid');
    const b = buy('b', 200_000);
    const c = buy('c', 500_000);
    expect(closedBySelection([b, c], [a, b, c])).toEqual([{ cardId: 'mc', paymentDate: '2026-12-02', amount: 1_000_000 }]);
  });

  it('a selection that leaves something pending, or a paid statement, asks nothing', () => {
    const b = buy('b', 200_000);
    const c = buy('c', 500_000);
    expect(closedBySelection([b], [b, c])).toEqual([]);
    expect(closedBySelection([b, c], [b, c, pay(700_000)])).toEqual([]);
  });

  it('two statements in one selection give two payments', () => {
    const b = buy('b', 200_000);
    const n = buy('n', 80_000, 'pending', '2027-01-02');
    expect(closedBySelection([b, n], [b, n]).map((s) => s.amount)).toEqual([200_000, 80_000]);
  });
});

describe('repeatedCardPayments (two phones offline, audit 2026-12-05 BE-6)', () => {
  const pay = (suffix: string, amount: number, createdAt: string): Transaction => ({
    ...base, id: `${CARD_PAYMENT_PREFIX}mc:2026-12-02:${suffix}`, concept: 'Pago tarjeta', amount, date: '2026-12-02',
    status: 'paid', paymentMethodId: 'bank', savingsOut: true, createdAt, updatedAt: createdAt,
  });
  const statement = [buy('a', 500_000, 'paid'), buy('b', 350_000, 'paid')];

  it('the same statement paid on two phones: the later payment is the repeat', () => {
    const phone = pay('p1', 850_000, '2026-12-01T10:00:00Z');
    const tablet = pay('t1', 850_000, '2026-12-01T10:05:00Z');
    expect(repeatedCardPayments([...statement, tablet, phone])).toEqual([tablet.id]);
  });

  it('one payment, or partial payments that fit in the statement, stay', () => {
    expect(repeatedCardPayments([...statement, pay('p1', 850_000, '2026-12-01T10:00:00Z')])).toEqual([]);
    expect(repeatedCardPayments([
      ...statement, pay('p1', 500_000, '2026-12-01T10:00:00Z'), pay('p2', 350_000, '2026-12-01T11:00:00Z'),
    ])).toEqual([]);
  });

  it('a repeat already cancelled, or another statement, is left alone', () => {
    const phone = pay('p1', 850_000, '2026-12-01T10:00:00Z');
    const cancelled = { ...pay('t1', 850_000, '2026-12-01T10:05:00Z'), status: 'cancelled' as const };
    const other = { ...pay('o1', 850_000, '2026-12-01T10:05:00Z'), id: `${CARD_PAYMENT_PREFIX}mc:2027-01-02:o1` };
    expect(repeatedCardPayments([...statement, phone, cancelled, other])).toEqual([]);
  });

  it('two real payments stay when a purchase is lowered later (audit 2026-12-09, BE-1, Root D7)', () => {
    // Statement 1.000.000 paid 600.000 + 400.000; a refund lowers a purchase by 200.000.
    const lowered = [buy('a', 600_000, 'paid'), buy('b', 200_000, 'paid')];
    const p1 = pay('p1', 600_000, '2026-12-01T10:00:00Z');
    const p2 = pay('p2', 400_000, '2026-12-03T10:00:00Z');
    expect(repeatedCardPayments([...lowered, p1, p2])).toEqual([]);
  });

  it('the same amount a day or more apart is not a repeat', () => {
    const p1 = pay('p1', 850_000, '2026-12-01T10:00:00Z');
    const p2 = pay('p2', 850_000, '2026-12-02T10:00:01Z');
    expect(repeatedCardPayments([...statement, p1, p2])).toEqual([]);
  });
});
