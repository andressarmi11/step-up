import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';

const NONE = new Set<string>();

/** Ids of the transactions whose reminder is still to fire: the bell in the lists. */
export function useReminderIds(): Set<string> {
  return useLiveQuery(async () => {
    const now = Date.now();
    const rows = await db.reminders.where('status').equals('scheduled').toArray();
    return new Set(rows.filter((r) => Date.parse(r.remindAt) > now).map((r) => r.transactionId));
  }, []) ?? NONE;
}
