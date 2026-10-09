import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import type { Transaction } from '@/domain/types';

/**
 * The shared accounts the user is still in, from the last snapshot; null
 * while there's none (offline since install, or no cloud).
 */
export function useActiveSharedGroups(): Set<string> | null {
  return useLiveQuery(async () => {
    const row = await db.shared.get('snapshot');
    return row?.available ? new Set(row.data.groups.map((g) => g.id)) : null;
  }, []) ?? null;
}

/**
 * Whether a row can be deleted from Movimientos. A shared account's rows are
 * deleted from the account while the user is in it; once they've left
 * (settled up first, shared_leave makes sure) the row is only theirs: deleting
 * it leaves the account's history as it was.
 */
export function canDeleteHere(tx: Transaction, active: Set<string> | null): boolean {
  if (!tx.sharedKind) return true;
  return active !== null && !!tx.sharedGroupId && !active.has(tx.sharedGroupId);
}
