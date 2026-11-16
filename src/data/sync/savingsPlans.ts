/**
 * Syncing savings plans: last write wins by id, both ways. Few rows (one
 * active plan at most), so the whole list each time. Runs after budgets:
 * the plan's budgets travel with the budgets' own sync.
 */
import { db } from '../db';
import { getSupabase } from '../supabase/client';
import { listRemoteSavingsPlans, saveRemoteSavingsPlans } from '../supabase/savingsPlans';
import { planSoftSync } from './softRows';

/** `staleCursor`: as in syncPockets (softRows.ts). */
export async function syncSavingsPlans(staleCursor: string | null = null): Promise<{ pulled: number; pushed: number }> {
  const remote = await listRemoteSavingsPlans();
  if (remote === null) {
    console.warn('Sync: falta la tabla savings_plans (migración 0020); el plan de ahorro queda solo en este dispositivo.');
    return { pulled: 0, pushed: 0 };
  }
  const { dropLocal, pull, push } = planSoftSync(await db.savingsPlans.toArray(), remote, staleCursor);
  if (dropLocal.length > 0) await db.savingsPlans.bulkDelete(dropLocal);
  if (pull.length > 0) await db.savingsPlans.bulkPut(pull);
  if (push.length > 0) {
    const supabase = await getSupabase();
    const { data: { session } } = await supabase.auth.getSession();
    if (session) await saveRemoteSavingsPlans(session.user.id, push);
  }
  return { pulled: pull.length, pushed: push.length };
}
