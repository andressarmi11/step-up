/**
 * Which reminders can be uploaded.
 *
 * Simpler than budgets: a reminder's id IS its transaction's id, so two
 * devices generate the same id for the same reminder and plain
 * last-write-wins by id is enough. There's no natural key to reconcile.
 *
 * What does need watching is the FK: in Postgres reminders.transaction_id
 * points to transactions(id). Uploading the reminder of a transaction
 * that no longer exists doesn't fail quietly on its own; it takes down
 * the entire push, and with it the upload of everything else queued behind it.
 */
import type { Reminder } from '@/domain/types';
import { generalReminderRule, planAllReminders } from '@/domain/reminders/schedule';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { db } from '@/data/db';
import { newest } from './newest';

export function remindersToUpload(
  localRows: Reminder[],
  remoteRows: Reminder[],
  /** Ids of transactions that exist and are not deleted. */
  liveTransactionIds: Set<string>,
): Reminder[] {
  const remoteById = new Map(remoteRows.map((r) => [r.id, r]));
  return localRows.filter((r) => {
    if (!liveTransactionIds.has(r.transactionId)) return false;
    const remoteRow = remoteById.get(r.id);
    return !remoteRow || newest(r.updatedAt, remoteRow.updatedAt);
  });
}

/**
 * Brings every reminder in line with the transactions and the rule, right
 * before sync uploads (planAllReminders). Writes straight to Dexie with a
 * fresh updatedAt: going through localRepository would ask for another sync.
 */
export async function reconcileReminders(now = Date.now()): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  const settings = await db.settings.get('singleton');
  if (!settings) return 0;
  const [txs, reminders] = await Promise.all([db.transactions.toArray(), db.reminders.toArray()]);
  const at = new Date(now).toISOString();
  const writes = planAllReminders(txs, new Map(reminders.map((r) => [r.id, r])), generalReminderRule(settings), now)
    .map((r) => ({ ...r, updatedAt: at }));
  if (writes.length > 0) await db.reminders.bulkPut(writes);
  return writes.length;
}
