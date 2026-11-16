/**
 * Rows that are deleted by stamping deletedAt (savings pockets, their moves,
 * trips and savings plans) instead of with a tombstone. The server purges
 * them 180 days after deletion (cleanup_expired, 0048). Kept here for good,
 * every sync uploaded them again, and a device away for longer brought a
 * pocket deleted and purged elsewhere back to life (audit BE-2).
 */
import { goneWhileAway } from './goneWhileAway';
import { newest as newer } from './newest';

export type SoftRow = { id: string; updatedAt: string; deletedAt?: string };

/** Short of the server's 180 days, for clock skew (same margin as the stale device). */
export const PURGE_AFTER_MS = 170 * 24 * 60 * 60_000;

export function purgeable(row: SoftRow, now = Date.now()): boolean {
  return Boolean(row.deletedAt) && now - Date.parse(row.deletedAt!) > PURGE_AFTER_MS;
}

export interface SoftSyncPlan<T extends SoftRow> {
  /** Ids to drop on this device before anything else. */
  dropLocal: string[];
  pull: T[];
  push: T[];
}

/**
 * `lastCursor` is this device's movements cursor from before this sync,
 * passed only when it is stale (older than 170 days): then a local row the
 * cloud no longer has, older than that cursor, was deleted and purged
 * elsewhere, not made here.
 */
export function planSoftSync<T extends SoftRow>(local: T[], remote: T[], lastCursor: string | null, now = Date.now()): SoftSyncPlan<T> {
  const remoteIds = new Set(remote.map((r) => r.id));
  const drop = new Set(local.filter((r) => purgeable(r, now)).map((r) => r.id));
  if (lastCursor) for (const id of goneWhileAway(local, remoteIds, lastCursor)) drop.add(id);
  const kept = local.filter((l) => !drop.has(l.id));
  const localById = new Map(kept.map((l) => [l.id, l]));
  const remoteById = new Map(remote.map((r) => [r.id, r]));
  const pull = remote.filter((r) => {
    if (purgeable(r, now)) return false;
    const l = localById.get(r.id);
    return !l || newer(r.updatedAt, l.updatedAt);
  });
  const push = kept.filter((l) => { const r = remoteById.get(l.id); return !r || newer(l.updatedAt, r.updatedAt); });
  return { dropLocal: [...drop], pull, push };
}
