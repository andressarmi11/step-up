/** Syncing savings pockets, moves, trips (VIAJES.md) and loans (PRESTAMOS.md): last write wins by id, both ways (like savingsPlans.ts). */
import type { EntityTable } from 'dexie';
import { db } from '../db';
import { getSupabase } from '../supabase/client';
import { listRemote, saveRemote, type PocketTable } from '../supabase/pockets';
import { planSoftSync } from './softRows';

async function syncTable<T extends { id: string; updatedAt: string; deletedAt?: string }>(name: PocketTable, table: EntityTable<T, 'id'>, staleCursor: string | null): Promise<{ pulled: number; pushed: number }> {
  const remote = (await listRemote(name)) as T[] | null;
  if (remote === null) {
    console.warn(`Sync: falta la tabla ${name}; lo suyo queda solo en este dispositivo.`);
    return { pulled: 0, pushed: 0 };
  }
  const { dropLocal, pull, push } = planSoftSync(await table.toArray(), remote, staleCursor);
  if (dropLocal.length > 0) await table.bulkDelete(dropLocal as never);
  if (pull.length > 0) await table.bulkPut(pull);
  if (push.length > 0) {
    const supabase = await getSupabase();
    const { data: { session } } = await supabase.auth.getSession();
    if (session) await saveRemote(name, session.user.id, push as never);
  }
  return { pulled: pull.length, pushed: push.length };
}

/** `staleCursor`: the movements cursor from before this sync, only when it is stale (softRows.ts). */
export async function syncPockets(staleCursor: string | null = null): Promise<{ pulled: number; pushed: number }> {
  const a = await syncTable('savings_pockets', db.savingsPockets, staleCursor);
  const b = await syncTable('savings_moves', db.savingsMoves, staleCursor);
  const c = await syncTable('trips', db.trips, staleCursor);
  const d = await syncTable('loans', db.loans, staleCursor);
  return { pulled: a.pulled + b.pulled + c.pulled + d.pulled, pushed: a.pushed + b.pushed + c.pushed + d.pushed };
}
