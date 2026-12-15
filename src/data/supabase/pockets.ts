/**
 * Savings pockets and their moves in the cloud (migration 0037), like
 * savings plans: one row each, the item in `data`, deletions as deleted_at.
 * A server without 0037 has no tables: sync skips them (they stay here).
 */
import { getSupabase } from './client';
import { selectAll } from './supabaseRepository';
import type { SavingsMove, SavingsPocket } from '@/features/pockets/types';
import type { Trip } from '@/features/trips/types';
import type { Loan } from '@/features/loans/types';

type Item = SavingsPocket | SavingsMove | Trip | Loan;
/** Trips (migration 0044) and loans (0073) travel the same way. */
export type PocketTable = 'savings_pockets' | 'savings_moves' | 'trips' | 'loans';

interface Row {
  id: string;
  user_id: string;
  data: Record<string, unknown>;
  deleted_at: string | null;
  updated_at: string;
}

function toRow(userId: string, item: Item): Row {
  const { id, updatedAt, deletedAt, ...data } = item;
  return { id, user_id: userId, data, deleted_at: deletedAt ?? null, updated_at: updatedAt || new Date().toISOString() };
}

function fromRow(row: Row): Item {
  const item = { ...row.data, id: row.id, updatedAt: row.updated_at } as Item;
  if (row.deleted_at) item.deletedAt = row.deleted_at;
  return item;
}

function missing(error: { code?: string; message?: string } | null, table: PocketTable): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || (error.message ?? '').includes(table) && /exist|find|schema cache/i.test(error.message ?? '');
}

/** null = the server has no such table yet. */
export async function listRemote(table: PocketTable): Promise<Item[] | null> {
  const supabase = await getSupabase();
  // Every row, not the first 1000 (audit D-10): a device that saw only part
  // re-uploaded the rest on every cycle and never got the other device's.
  let rows: Row[];
  try {
    rows = await selectAll<Row>((from, to) => supabase.from(table).select('*').order('id').range(from, to));
  } catch (error) {
    if (missing(error as { code?: string; message?: string }, table)) return null;
    throw error;
  }
  return rows.map(fromRow);
}

export async function saveRemote(table: PocketTable, userId: string, items: Item[]): Promise<void> {
  if (items.length === 0) return;
  const supabase = await getSupabase();
  const { error } = await supabase.from(table).upsert(items.map((i) => toRow(userId, i)));
  if (error && !missing(error, table)) throw error;
}
