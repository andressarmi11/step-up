import { describe, expect, it } from 'vitest';
import { expectedBalance, impliedBalance, type ReconcileMark } from './reconcile';
import type { Transaction } from '../types';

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

  it('a retiro to efectivo and savings moves are neutral', () => {
    const mark = markAt(100, []);
    const txs = [row({ amount: 50_000, savingsOut: true }), row({ amount: 20_000, savingsOut: true, categoryId: 'cat-ahorro' })];
    expect(expectedBalance(txs, NO_CARDS, mark, TODAY)).toBe(100);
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
});
