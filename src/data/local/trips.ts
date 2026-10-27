/** Trips on this device (VIAJES.md); they travel through sync like pockets. */
import { useLiveQuery } from 'dexie-react-hooks';
import { pocketBalances, balanceOf } from '@/features/pockets/balance';
import { fundLeft, withTrip, type PayWith } from '@/features/trips/funding';
import type { Trip } from '@/features/trips/types';
import { isSavingsRow, savingsTotal } from '@/domain/savings/total';
import { fundedPart, type Transaction } from '@/domain/types';
import { nowISO, todayISO } from '@/lib/todayISO';
import { db } from '../db';
import { localRepository } from './localRepository';
import { requestSyncSoon } from '../sync/useCloudSync';

const NONE: never[] = [];

/** Live trips, the newest first. */
export function useTrips(): Trip[] {
  return useLiveQuery(async () => (await db.trips.toArray())
    .filter((t) => !t.deletedAt)
    .sort((a, b) => b.startDate.localeCompare(a.startDate)), []) ?? NONE;
}

export async function saveTrip(draft: Omit<Trip, 'createdAt' | 'updatedAt'> & { createdAt?: string }): Promise<Trip> {
  const now = nowISO();
  const trip: Trip = { ...draft, createdAt: draft.createdAt ?? now, updatedAt: now };
  await db.trips.put(trip);
  requestSyncSoon();
  return trip;
}

/** Its expenses stay, out of the trip; what its pocket paid goes back to the pocket. */
export async function deleteTrip(id: string): Promise<void> {
  const now = nowISO();
  const rows = await db.transactions.filter((t) => t.tripId === id).toArray();
  for (const tx of rows) await localRepository.saveTransaction({ ...tx, tripId: null, fundedAmount: null, pocketId: null, updatedAt: now });
  await db.trips.update(id, { deletedAt: now, updatedAt: now });
  requestSyncSoon();
}

/** Today's balance of a pocket (null = Sin asignar), read straight from the database. */
export async function pocketBalanceNow(pocketId: string | null): Promise<number> {
  const today = todayISO();
  const [settings, rows, pockets, moves] = await Promise.all([
    localRepository.getSettings(),
    db.transactions.filter(isSavingsRow).toArray(),
    db.savingsPockets.toArray(),
    db.savingsMoves.toArray(),
  ]);
  const since = settings.savingsOpeningSince;
  const total = savingsTotal(rows, !since || since <= today ? settings.savingsOpening ?? 0 : 0, today);
  return balanceOf(pocketBalances(pockets, rows, moves, total, today), pocketId);
}

/**
 * What the trip's pocket can still pay, read straight from the database.
 * Today's balance doesn't count expenses dated later (a hotel booked for the
 * trip), so what the pocket already promised to those comes off too, or two
 * future expenses could each take all of it (audit 2026-10-26 A-1).
 * `exceptId` is the expense being edited: its own share is free again.
 */
export async function fundLeftNow(trip: Trip, exceptId?: string): Promise<number> {
  if (!trip.fund) return 0;
  const pocketId = trip.fund.pocketId;
  const today = todayISO();
  const [rows, funded] = await Promise.all([
    db.transactions.filter((t) => t.tripId === trip.id).toArray(),
    db.transactions.filter((t) => fundedPart(t) > 0 && (t.pocketId ?? null) === pocketId && t.status !== 'cancelled').toArray(),
  ]);
  let balance = await pocketBalanceNow(pocketId);
  for (const t of funded) {
    if (t.id === exceptId) { if (t.date <= today) balance += fundedPart(t); }
    else if (t.date > today) balance -= fundedPart(t);
  }
  return fundLeft(trip, rows, balance, exceptId);
}

/** The expense in `trip` (null = in none), with what its pocket pays now. */
export async function putInTrip<T extends Pick<Transaction, 'amount'> & { id?: string }>(tx: T, trip: Trip | null, payWith: PayWith) {
  return withTrip(tx, trip, payWith, trip ? await fundLeftNow(trip, tx.id) : 0);
}
