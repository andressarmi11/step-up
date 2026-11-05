import { useMemo, useSyncExternalStore } from 'react';
import { liveQuery, type Subscription } from 'dexie';
import { db } from '@/data/db';
import { isSavingsRow } from '@/domain/savings/total';
import type { Transaction } from '@/domain/types';

/**
 * Every movement, read ONCE per change and shared by whoever asks (audit F-9).
 *
 * Inicio alone had four or five readers of the whole table — its own list,
 * the carry-over watcher, the budget alerts, each pocket summary and the +
 * — so each write (marking a payment, a sync) meant that many full reads of
 * IndexedDB. Now there's one liveQuery for all of them; it opens with the
 * first reader and closes a moment after the last one leaves (the moment
 * keeps a tab switch from reading the table again).
 *
 * undefined = still loading, as with useLiveQuery.
 */
let rows: Transaction[] | undefined;
let subscription: Subscription | null = null;
let stopTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export function subscribeAllTransactions(listener: () => void): () => void {
  listeners.add(listener);
  clearTimeout(stopTimer);
  if (!subscription) {
    subscription = liveQuery(() => db.transactions.toArray()).subscribe({
      next: (next) => { rows = next; for (const l of [...listeners]) l(); },
      error: (e: unknown) => console.error(e),
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => {
      if (listeners.size > 0) return;
      subscription?.unsubscribe();
      subscription = null;
      rows = undefined;
    }, 2000);
  };
}

/** The latest snapshot, or undefined while nobody listens or it's loading. */
export function allTransactionsNow(): Transaction[] | undefined {
  return rows;
}

export function useAllTransactions(): Transaction[] | undefined {
  return useSyncExternalStore(subscribeAllTransactions, allTransactionsNow);
}

/** The Ahorro rows ("Sacar" included), from the same shared read. */
export function useSavingsRows(): Transaction[] | undefined {
  const all = useAllTransactions();
  return useMemo(() => all?.filter(isSavingsRow), [all]);
}

const noSubscription = () => () => {};
const nothing = (): Transaction[] => NONE;
const NONE: Transaction[] = [];

/** The same, but only while `enabled`: [] otherwise, and no read at all. */
export function useAllTransactionsIf(enabled: boolean): Transaction[] | undefined {
  return useSyncExternalStore(enabled ? subscribeAllTransactions : noSubscription, enabled ? allTransactionsNow : nothing);
}
