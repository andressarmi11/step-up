import { describe, expect, it } from 'vitest';
import { SAVINGS_CATEGORY_ID } from '@/domain/types';
import { balanceOf, goalPercent, pocketBalances } from './balance';
import type { SavingsMove, SavingsPocket } from './types';

const pocket = (id: string, extra: Partial<SavingsPocket> = {}): SavingsPocket =>
  ({ id, name: id, color: 'q10', createdAt: '', updatedAt: '', ...extra });
const row = (amount: number, pocketId: string | null, extra: object = {}) =>
  ({ type: 'expense' as const, amount, date: '2026-10-01', status: 'paid' as const, categoryId: SAVINGS_CATEGORY_ID, pocketId, ...extra });
const move = (from: string | null, to: string | null, amount: number, extra: Partial<SavingsMove> = {}): SavingsMove =>
  ({ id: `${from}-${to}`, fromPocketId: from, toPocketId: to, amount, date: '2026-10-02', updatedAt: '', ...extra });
const today = '2026-10-20';

describe('pocketBalances', () => {
  it('adds in, takes out, and leaves the rest of the total in Sin asignar', () => {
    const b = pocketBalances([pocket('viaje')], [row(500, 'viaje'), row(100, 'viaje', { savingsOut: true }), row(300, null)], [], 1200, today);
    expect(balanceOf(b, 'viaje')).toBe(400);
    expect(balanceOf(b, null)).toBe(800);
  });

  it('a move changes the pockets but not the total', () => {
    const b = pocketBalances([pocket('a'), pocket('b')], [row(500, 'a')], [move('a', 'b', 200), move(null, 'b', 50)], 1000, today);
    expect(balanceOf(b, 'a')).toBe(300);
    expect(balanceOf(b, 'b')).toBe(250);
    expect(balanceOf(b, null)).toBe(450);
  });

  it('a deleted pocket\'s balance falls to Sin asignar', () => {
    const b = pocketBalances([pocket('a', { deletedAt: 'x' }), pocket('b')], [row(500, 'a')], [move('a', 'b', 100)], 500, today);
    expect(b.byId.has('a')).toBe(false);
    expect(balanceOf(b, 'b')).toBe(100);
    expect(balanceOf(b, null)).toBe(400);
  });

  it('future rows and moves wait for their day', () => {
    const b = pocketBalances([pocket('a')], [row(500, 'a', { date: '2026-11-01' })], [move(null, 'a', 50, { date: '2026-11-01' })], 0, today);
    expect(balanceOf(b, 'a')).toBe(0);
  });
});

describe('goalPercent', () => {
  it('rounds and caps at 100', () => {
    expect(goalPercent(1200000, 3000000)).toBe(40);
    expect(goalPercent(5, 4)).toBe(100);
    expect(goalPercent(5, undefined)).toBe(0);
  });
});
