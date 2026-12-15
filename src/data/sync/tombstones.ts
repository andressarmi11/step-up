/**
 * Deletion tombstones.
 *
 * Without this, syncing resurrects what was deleted: if you delete an
 * expense on your phone, the laptop still has it, and on the next
 * "upload" it pushes it right back to the cloud. A deletion has to travel
 * the same way an edit does, and to travel it has to exist as data.
 *
 * Stored by (entity, id) and cleaned up once they've been applied on
 * both sides.
 */
import { SAVINGS_CATEGORY_ID } from '@/domain/types';
import { newest } from './newest';

export type DeletableEntity = 'transactions' | 'categories' | 'paymentMethods' | 'recurringRules';

export interface Tombstone {
  /** `${entity}:${entityId}` — primary key, idempotent. */
  id: string;
  entity: DeletableEntity;
  entityId: string;
  deletedAt: string;
}

/** db.meta key: ids of the tombstones this device knows the cloud has (syncService.ts). */
export const KNOWN_TOMBSTONES = 'known:tombstoneIds';

export function tombstoneId(entity: DeletableEntity, entityId: string): string {
  return `${entity}:${entityId}`;
}

export function makeTombstone(entity: DeletableEntity, entityId: string, deletedAt: string): Tombstone {
  return { id: tombstoneId(entity, entityId), entity, entityId, deletedAt };
}

/**
 * A tombstone that must never be honoured: the savings category can't be
 * deleted (Categorías shows it fixed), but versions before that left one
 * behind. Honouring it kept "Ahorro" off the cloud while the app recreates
 * it on every start and each Ingresar points to it, so Postgres rejected
 * the whole push of movements (409, FK) and the account stopped syncing.
 */
export function isVoidTombstone(t: Tombstone): boolean {
  return t.entity === 'categories' && t.entityId === SAVINGS_CATEGORY_ID;
}

/** The deleted ids of an entity, to filter out what comes in from the cloud. */
export function deletedIdsOf(tombstones: Tombstone[], entity: DeletableEntity): Set<string> {
  const out = new Set<string>();
  for (const t of tombstones) if (t.entity === entity) out.add(t.entityId);
  return out;
}

/**
 * Merges local tombstones with remote ones, keeping the oldest date for
 * each (the original deletion's date, not the copy's).
 */
export function mergeTombstones(a: Tombstone[], b: Tombstone[]): Tombstone[] {
  const byId = new Map<string, Tombstone>();
  for (const t of [...a, ...b]) {
    const prev = byId.get(t.id);
    if (!prev || t.deletedAt < prev.deletedAt) byId.set(t.id, t);
  }
  return Array.from(byId.values());
}

/**
 * Tombstones that a row written AFTER them overrides: restoring a backup
 * (or an edit on another device) brings a deleted row back on purpose, and
 * the old tombstone used to keep it out of every device for good (audit
 * D-2). Last write wins, the same rule as for the rows themselves.
 */
export function overriddenTombstones(
  tombstones: Tombstone[],
  entity: DeletableEntity,
  rows: Array<{ id: string; updatedAt: string }>,
): Tombstone[] {
  const byEntityId = new Map<string, Tombstone>();
  for (const t of tombstones) if (t.entity === entity) byEntityId.set(t.entityId, t);
  const out: Tombstone[] = [];
  for (const r of rows) {
    const t = byEntityId.get(r.id);
    if (t && newest(r.updatedAt, t.deletedAt)) out.push(t);
  }
  return out;
}
