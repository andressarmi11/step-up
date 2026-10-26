import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/domain/types';
import { fundLeft, fundUsed, tripOn, tripSummary, withTrip } from './funding';
import type { Trip } from './types';

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 'cartagena', name: 'Cartagena', startDate: '2026-11-14', endDate: '2026-11-18', autoTag: true,
  createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', ...over,
});
const tx = (id: string, amount: number, over: Partial<Transaction> = {}) =>
  ({ id, type: 'expense', amount, categoryId: 'cat-alimentacion', status: 'paid', ...over }) as Transaction;

describe('tripOn', () => {
  it('finds the live trip marking that day, the newest first', () => {
    const older = trip({ id: 'a' });
    const newer = trip({ id: 'b', createdAt: '2026-11-02T00:00:00Z' });
    expect(tripOn([older, newer], '2026-11-15')?.id).toBe('b');
    expect(tripOn([older], '2026-11-19')).toBeNull();
    expect(tripOn([trip({ autoTag: false })], '2026-11-15')).toBeNull();
    expect(tripOn([trip({ deletedAt: '2026-11-02' })], '2026-11-15')).toBeNull();
  });
});

describe('the pocket that pays', () => {
  const funded = trip({ fund: { pocketId: 'viajes', amount: 500 } });

  it('pays up to the amount chosen, never more than the pocket holds', () => {
    const rows = [tx('1', 300, { tripId: 'cartagena', fundedAmount: 300 }), tx('2', 50, { tripId: 'otro', fundedAmount: 50 })];
    expect(fundUsed(funded, rows)).toBe(300);
    expect(fundUsed(funded, rows, '1')).toBe(0);
    expect(fundLeft(funded, rows, 1000)).toBe(200);
    expect(fundLeft(funded, rows, 120)).toBe(120);
    expect(fundLeft(trip({ fund: { pocketId: null, amount: null } }), rows, 900)).toBe(900);
    expect(fundLeft(trip(), rows, 900)).toBe(0);
  });

  it('splits an expense when the pocket runs out: the rest is Te queda', () => {
    expect(withTrip(tx('3', 250), funded, 'pocket', 200)).toMatchObject({ tripId: 'cartagena', fundedAmount: 200, pocketId: 'viajes' });
    expect(withTrip(tx('3', 250), funded, 'pocket', 0)).toMatchObject({ tripId: 'cartagena', fundedAmount: null, pocketId: null });
    expect(withTrip(tx('3', 250), funded, 'balance', 200)).toMatchObject({ tripId: 'cartagena', fundedAmount: null });
    expect(withTrip(tx('3', 250), null, 'pocket', 200)).toMatchObject({ tripId: null, fundedAmount: null });
  });
});

describe('tripSummary', () => {
  it('adds the trip up by where the money came from and by category', () => {
    const rows = [
      tx('1', 300, { tripId: 'cartagena', fundedAmount: 300 }),
      tx('2', 100, { tripId: 'cartagena', fundedAmount: 40, categoryId: 'cat-transporte' }),
      tx('3', 999, { tripId: 'cartagena', status: 'cancelled' }),
      tx('4', 50),
    ];
    expect(tripSummary(trip(), rows)).toEqual({
      total: 400, fromSavings: 340, fromBalance: 60, count: 2,
      byCategory: [{ categoryId: 'cat-alimentacion', amount: 300 }, { categoryId: 'cat-transporte', amount: 100 }],
    });
  });
});
