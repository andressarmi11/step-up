/**
 * Which trip an expense goes in and how much of it a pocket pays
 * (VIAJES.md). Pure: the screens and the inbox pass in what they read.
 */
import { fundedPart, type ISODate, type Transaction } from '@/domain/types';
import type { Trip } from './types';

export type PayWith = 'pocket' | 'balance';

type Row = Pick<Transaction, 'id' | 'type' | 'amount' | 'categoryId' | 'status' | 'tripId' | 'fundedAmount'>;

/** The trip new expenses on `date` go in: a live one marking its dates, the newest first. */
export function tripOn(trips: readonly Trip[], date: ISODate): Trip | null {
  return trips
    .filter((t) => !t.deletedAt && t.autoTag && t.startDate <= date && date <= t.endDate)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

/** What the trip's pocket already paid, leaving out `exceptId` (the one being edited). */
export function fundUsed(trip: Trip, rows: readonly Row[], exceptId?: string): number {
  let used = 0;
  for (const r of rows) if (r.tripId === trip.id && r.status !== 'cancelled' && r.id !== exceptId) used += fundedPart(r);
  return used;
}

/**
 * What the pocket can still pay for this trip: what's left of the amount
 * chosen, never more than the pocket holds. `pocketBalance` is today's
 * balance, which already counts what the trip took.
 */
export function fundLeft(trip: Trip, rows: readonly Row[], pocketBalance: number, exceptId?: string): number {
  if (!trip.fund) return 0;
  const cap = trip.fund.amount ?? Infinity;
  return Math.max(0, Math.min(cap - fundUsed(trip, rows, exceptId), pocketBalance));
}

/** The expense in the trip (or out of every trip), with what the pocket pays of it. */
export function withTrip<T extends Pick<Transaction, 'amount'>>(tx: T, trip: Trip | null, payWith: PayWith, left: number): T & Pick<Transaction, 'tripId' | 'fundedAmount' | 'pocketId'> {
  const funded = trip?.fund && payWith === 'pocket' ? Math.min(tx.amount, Math.max(0, left)) : 0;
  return {
    ...tx,
    tripId: trip?.id ?? null,
    fundedAmount: funded > 0 ? funded : null,
    pocketId: funded > 0 ? trip!.fund!.pocketId : null,
  };
}

export interface TripSummary {
  total: number;
  fromSavings: number;
  fromBalance: number;
  count: number;
  /** By category id (null = none), biggest first. */
  byCategory: Array<{ categoryId: string | null; amount: number }>;
}

export function tripSummary(trip: Trip, rows: readonly Row[]): TripSummary {
  let total = 0;
  let fromSavings = 0;
  let count = 0;
  const cats = new Map<string | null, number>();
  for (const r of rows) {
    if (r.tripId !== trip.id || r.type !== 'expense' || r.status === 'cancelled') continue;
    total += r.amount;
    fromSavings += fundedPart(r);
    count += 1;
    cats.set(r.categoryId, (cats.get(r.categoryId) ?? 0) + r.amount);
  }
  return {
    total, fromSavings, fromBalance: total - fromSavings, count,
    byCategory: [...cats].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount),
  };
}
