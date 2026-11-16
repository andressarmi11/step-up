import { describe, expect, it } from 'vitest';
import { cardPaidSince, expectedBalance, impliedBalance, type ReconcileMark } from './reconcile';
import { countsInAnalytics, isCashMove, type Transaction } from '../types';
import { cardPaymentRow } from '../credit-card/cardPayment';

const row = (o: Partial<Transaction>): Transaction => ({
  id: crypto.randomUUID(), type: 'expense', concept: 'x', amount: 10_000, date: '2026-10-10', categoryId: null,
  paymentMethodId: 'bc', status: 'paid', quincenaKey: null, createdAt: '2026-10-10T12:00:00Z', updatedAt: '', ...o,
});
const NO_CARDS = new Set<string>();
const TODAY = '2026-10-31';

/** A cuadre saved when `before` was already paid. */
const markAt = (balance: number, before: Transaction[]): ReconcileMark => ({
  date: '2026-10-01', at: '2026-10-01T15:00:00Z', balance, implied: impliedBalance(before, NO_CARDS, TODAY),
});

describe('saldo esperado del cuadre', () => {
  it('without anything new it expects what was said', () => {
    const old = [row({ type: 'income', amount: 500_000 })];
    expect(expectedBalance(old, NO_CARDS, markAt(1_000_000, old), TODAY)).toBe(1_000_000);
  });

  it('adds what was paid in and out since, in any account or in cash', () => {
    const mark = markAt(1_000_000, []);
    const txs = [
      row({ amount: 200_000 }),
      row({ type: 'income', amount: 1_500_000, paymentMethodId: 'cash' }),
      row({ amount: 99_000, paymentMethodId: null }),
    ];
    expect(expectedBalance(txs, NO_CARDS, mark, TODAY)).toBe(1_000_000 - 200_000 + 1_500_000 - 99_000);
  });

  it('marking an old pending row as paid moves the expected figure', () => {
    const arriendo = row({ amount: 800_000, status: 'pending' });
    const mark = markAt(2_000_000, [arriendo]);
    expect(expectedBalance([arriendo], NO_CARDS, mark, TODAY)).toBe(2_000_000);
    expect(expectedBalance([{ ...arriendo, status: 'paid' }], NO_CARDS, mark, TODAY)).toBe(1_200_000);
  });

  it('pending, cancelled and future rows do not count', () => {
    const mark = markAt(100, []);
    const txs = [row({ status: 'pending' }), row({ status: 'cancelled' }), row({ date: '2026-11-15' })];
    expect(expectedBalance(txs, NO_CARDS, mark, TODAY)).toBe(100);
  });

  it('credit cards are not in the pot', () => {
    const mark = markAt(100, []);
    expect(expectedBalance([row({ amount: 70_000, paymentMethodId: 'tc' })], new Set(['tc']), mark, TODAY)).toBe(100);
  });

  it('a retiro to efectivo is neutral; "Sacar" from savings comes back to the pot (D10)', () => {
    const mark = markAt(100, []);
    const txs = [row({ amount: 50_000, savingsOut: true }), row({ amount: 20_000, savingsOut: true, categoryId: 'cat-ahorro' })];
    expect(expectedBalance(txs, NO_CARDS, mark, TODAY)).toBe(100 + 20_000);
  });

  it('"Sacar" mirrors "Ahorrar": only after the mark, never to a card (FIN-11)', () => {
    const save = row({ amount: 500_000, categoryId: 'cat-ahorro', paymentMethodId: null });
    const out = row({ amount: 500_000, categoryId: 'cat-ahorro', paymentMethodId: null, savingsOut: true });
    const mark = markAt(1_000_000, []);
    expect(expectedBalance([save, out], NO_CARDS, mark, TODAY)).toBe(1_000_000);
    // Before the last cuadre: already in the balance typed then.
    expect(expectedBalance([{ ...out, date: '2026-09-30' }], NO_CARDS, mark, TODAY)).toBe(1_000_000);
    expect(expectedBalance([{ ...out, paymentMethodId: 'tc' }], new Set(['tc']), mark, TODAY)).toBe(1_000_000);
  });

  it('a row paid partly by a savings pocket only takes the rest from the pot', () => {
    const mark = markAt(1_000_000, []);
    const trip = row({ amount: 300_000, fundedAmount: 100_000, categoryId: 'cat-viajes' });
    expect(expectedBalance([trip], NO_CARDS, mark, TODAY)).toBe(1_000_000 - 200_000);
  });

  it('an adjustment saved with the mark is never counted twice', () => {
    const adjust = row({ id: 'adj', type: 'income', concept: 'Ajuste de cuadre', amount: 60_000 });
    const mark = markAt(1_000_000, [adjust]);
    expect(expectedBalance([adjust], NO_CARDS, mark, TODAY)).toBe(1_000_000);
  });

  it('an old negative expectation is reported as negative, not hidden', () => {
    const mark = markAt(100_000, []);
    expect(expectedBalance([row({ amount: 500_000 })], NO_CARDS, mark, TODAY)).toBe(-400_000);
  });

  it('paying the card since the last cuadre is not a new expense (audit 2026-11-15, FIN-1)', () => {
    const cards = new Set(['tc']);
    const mark: ReconcileMark = { date: '2026-11-01', at: '2026-11-01T15:00:00Z', balance: 2_000_000, implied: 0 };
    const purchases = [
      row({ amount: 500_000, paymentMethodId: 'tc', date: '2026-11-05', cyclePaymentDate: '2026-12-02' }),
      row({ amount: 300_000, paymentMethodId: 'tc', date: '2026-11-12', cyclePaymentDate: '2026-12-02' }),
    ];
    const today = '2026-12-05';
    expect(cardPaidSince(purchases, cards, mark, today)).toBe(800_000);
    expect(expectedBalance(purchases, cards, mark, today)).toBe(1_200_000);
    // Before the statement is marked paid, nothing left the accounts.
    const unpaid = purchases.map((p) => ({ ...p, status: 'pending' as const }));
    expect(expectedBalance(unpaid, cards, mark, today)).toBe(2_000_000);
    // A statement paid before the mark was already in the balance typed then.
    const old = purchases.map((p) => ({ ...p, cyclePaymentDate: '2026-10-30' }));
    expect(expectedBalance(old, cards, mark, today)).toBe(2_000_000);
  });

  it('a shared expense without a method does not make a false shortfall (FIN-9)', () => {
    const mark = markAt(1_000_000, []);
    const github = row({ amount: 80_000, paymentMethodId: null, sharedKind: 'share', date: '2026-10-20' });
    expect(expectedBalance([github], NO_CARDS, mark, TODAY)).toBe(1_000_000);
    // Once it gets an account it counts; with a card it stays out.
    expect(expectedBalance([{ ...github, paymentMethodId: 'bc' }], NO_CARDS, mark, TODAY)).toBe(920_000);
    expect(expectedBalance([{ ...github, paymentMethodId: 'tc' }], new Set(['tc']), mark, TODAY)).toBe(1_000_000);
  });

  it('a shared expense without a method from before the mark keeps counting as it did', () => {
    const github = row({ amount: 80_000, paymentMethodId: null, sharedKind: 'share', date: '2026-09-20' });
    const mark = markAt(1_000_000, [github]);
    expect(expectedBalance([github], NO_CARDS, mark, TODAY)).toBe(1_000_000);
  });

  it('the card paid as a movement (1.30.0, FIN-1b): right expected figure, never counted twice', () => {
    const cards = new Set(['tc']);
    const mark: ReconcileMark = { date: '2026-11-01', at: '2026-11-01T15:00:00Z', balance: 2_000_000, implied: 0 };
    const purchases = [
      row({ amount: 500_000, paymentMethodId: 'tc', date: '2026-11-05', cyclePaymentDate: '2026-12-02' }),
      row({ amount: 300_000, paymentMethodId: 'tc', date: '2026-11-12', cyclePaymentDate: '2026-12-02' }),
    ];
    const payment = cardPaymentRow({
      cardId: 'tc', paymentDate: '2026-12-02', fromId: 'bc', amount: 800_000, concept: 'Pago tarjeta Visa',
      today: '2026-12-02', now: '2026-12-02T15:00:00Z',
    });
    const today = '2026-12-05';
    const txs = [...purchases, payment];
    // The movement takes the money out; the T-03 notice no longer adds it again.
    expect(cardPaidSince(txs, cards, mark, today)).toBe(0);
    expect(impliedBalance(txs, cards, today)).toBe(-800_000);
    expect(expectedBalance(txs, cards, mark, today)).toBe(1_200_000);
    // Neutral for "Te queda" and spending, like a cash move, but not one.
    expect(payment.savingsOut).toBe(true);
    expect(isCashMove(payment)).toBe(false);
    expect(countsInAnalytics(payment)).toBe(false);
    // Undone (cancelled): the notice takes over again.
    expect(expectedBalance([...purchases, { ...payment, status: 'cancelled' }], cards, mark, today)).toBe(1_200_000);
  });
});
