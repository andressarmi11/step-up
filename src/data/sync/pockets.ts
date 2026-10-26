/** Syncing savings pockets, moves and trips (VIAJES.md): last write wins by id, both ways (like savingsPlans.ts). */
import type { EntityTable } from 'dexie';
import { db } from '../db';
import { getSupabase } from '../supabase/client';
import { listRemote, saveRemote, type PocketTable } from '../supabase/pockets';
import { newest as newer } from './newest';

async function syncTable<T extends { id: string; updatedAt: string }>(name: PocketTable, table: EntityTable<T, 'id'>): Promise<{ pulled: number; pushed: number }> {
  const remote = (await listRemote(name)) as T[] | null;
  if (remote === null) {
    console.warn(`Sync: falta la tabla ${name}; lo suyo queda solo en este dispositivo.`);
    return { pulled: 0, pushed: 0 };
  }
  const local = await table.toArray();
  const localById = new Map(local.map((p) => [p.id, p]));
  const remoteById = new Map(remote.map((p) => [p.id, p]));
  const pull = remote.filter((r) => { const l = localById.get(r.id); return !l || newer(r.updatedAt, l.updatedAt); });
  if (pull.length > 0) await table.bulkPut(pull);
  const push = local.filter((l) => { const r = remoteById.get(l.id); return !r || newer(l.updatedAt, r.updatedAt); });
  if (push.length > 0) {
    const supabase = await getSupabase();
    const { data: { session } } = await supabase.auth.getSession();
    if (session) await saveRemote(name, session.user.id, push as never);
  }
  return { pulled: pull.length, pushed: push.length };
}

export async function syncPockets(): Promise<{ pulled: number; pushed: number }> {
  const a = await syncTable('savings_pockets', db.savingsPockets);
  const b = await syncTable('savings_moves', db.savingsMoves);
  const c = await syncTable('trips', db.trips);
  return { pulled: a.pulled + b.pulled + c.pulled, pushed: a.pushed + b.pushed + c.pushed };
}
