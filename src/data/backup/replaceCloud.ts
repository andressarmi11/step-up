/**
 * Restoring a backup with cloud sync on: the cloud has to end up matching
 * the backup too, not merge with it.
 *
 * Restoring only replaced the local database. On the next sync the cloud
 * put back everything the backup didn't have (a category created after the
 * backup reappeared), and any cloud row edited after the backup beat the
 * restored copy by last-write-wins. So, with a session:
 *
 *  - every row that exists here or in the cloud but not in the backup gets
 *    what the sync understands as "deleted": a tombstone for the entities
 *    that have them, amount 0 for a budget, 'dismissed' for a reminder.
 *    Tombstones filter the pull (it runs before the push), so the cloud
 *    copies are never brought back in; the push then deletes them there.
 *  - the restored rows are stamped updatedAt = now, so they win.
 *
 * Shared-account movements (sharedKind) are left alone, never tombstoned:
 * sync rebuilds them from the shared account, and a tombstoned id is never
 * written again — the shared row would be lost for good.
 */
import type { Budget, Reminder, SavingsPlan, Transaction } from '@/domain/types';
import { budgetKey } from '../sync/budgets';
import { makeTombstone, tombstoneId, type DeletableEntity, type Tombstone } from '../sync/tombstones';
import type { Backup } from './schema';

/** What exists somewhere (this device, or the cloud) before the restore. */
export interface ExistingRows {
  categories: Array<{ id: string }>;
  paymentMethods: Array<{ id: string }>;
  recurringRules: Array<{ id: string }>;
  transactions: Array<Pick<Transaction, 'id' | 'sharedKind'>>;
  budgets: Budget[];
  reminders: Reminder[];
  savingsPlans: SavingsPlan[];
}

export interface CloudReplacePlan {
  /** New tombstones: rows the backup doesn't have. */
  tombstones: Tombstone[];
  /** Budgets the backup doesn't have, zeroed (a budget's deletion). */
  budgets: Budget[];
  /** Reminders the backup doesn't have whose movement it keeps, dismissed. */
  reminders: Reminder[];
  /** Savings plans only the cloud has, marked deleted (local ones already are). */
  savingsPlans: SavingsPlan[];
}

/** The backup with every row stamped now, so it beats the cloud's copies. Shared movements keep theirs. */
export function stampBackup(backup: Backup, now: string): Backup {
  const stamp = <T extends { updatedAt: string }>(rows: T[]): T[] => rows.map((r) => ({ ...r, updatedAt: now }));
  return {
    ...backup,
    settings: stamp(backup.settings),
    categories: stamp(backup.categories),
    paymentMethods: stamp(backup.paymentMethods),
    transactions: backup.transactions.map((t) => (t.sharedKind ? t : { ...t, updatedAt: now })),
    recurringRules: stamp(backup.recurringRules),
    budgets: stamp(backup.budgets),
    reminders: stamp(backup.reminders),
  };
}

export function planCloudReplace(
  backup: Backup,
  /** This device's rows and, when it could be read, the cloud's. */
  sources: ExistingRows[],
  /** Tombstones already recorded: those ids are deleted already. */
  existingTombstones: Tombstone[],
  now: string,
): CloudReplacePlan {
  const already = new Set(existingTombstones.map((t) => t.id));
  const tombstones = new Map<string, Tombstone>();
  const bury = (entity: DeletableEntity, keep: Set<string>, rows: Array<{ id: string }>) => {
    for (const { id } of rows) {
      const tid = tombstoneId(entity, id);
      if (keep.has(id) || already.has(tid) || tombstones.has(tid)) continue;
      tombstones.set(tid, makeTombstone(entity, id, now));
    }
  };

  const ids = (rows: Array<{ id: string }>) => new Set(rows.map((r) => r.id));
  const keptTx = ids(backup.transactions);
  for (const s of sources) {
    bury('categories', ids(backup.categories), s.categories);
    bury('paymentMethods', ids(backup.paymentMethods), s.paymentMethods);
    bury('recurringRules', ids(backup.recurringRules), s.recurringRules);
    bury('transactions', keptTx, s.transactions.filter((t) => !t.sharedKind));
  }

  // Budgets: identity is category+month (see sync/budgets.ts), and a
  // deleted one is amount 0. The first source's id wins: the cloud's goes
  // first, the id both sides agree on.
  const backupKeys = new Set(backup.budgets.map(budgetKey));
  const backupBudgetIds = ids(backup.budgets);
  const zeroed = new Map<string, Budget>();
  for (const s of sources) {
    for (const b of s.budgets) {
      const key = budgetKey(b);
      if (b.amount <= 0 || backupKeys.has(key) || backupBudgetIds.has(b.id) || zeroed.has(key)) continue;
      zeroed.set(key, { ...b, amount: 0, updatedAt: now });
    }
  }

  // Reminders: their id is their movement's. One whose movement is gone
  // goes with it (pull filters it by the movement's tombstone); one whose
  // movement the backup keeps would come back, so it's dismissed.
  const backupReminderIds = ids(backup.reminders);
  const dismissed = new Map<string, Reminder>();
  for (const s of sources) {
    for (const r of s.reminders) {
      if (backupReminderIds.has(r.id) || dismissed.has(r.id) || r.status === 'dismissed') continue;
      if (!keptTx.has(r.transactionId) || already.has(tombstoneId('transactions', r.transactionId))) continue;
      dismissed.set(r.id, { ...r, status: 'dismissed', updatedAt: now });
    }
  }

  // Savings plans: the local ones are ended by importBackup itself; one
  // only the cloud has would be pulled back in.
  const plans = new Map<string, SavingsPlan>();
  for (const s of sources) {
    for (const p of s.savingsPlans) {
      if (p.deletedAt || plans.has(p.id)) continue;
      plans.set(p.id, { ...p, deletedAt: now, updatedAt: now });
    }
  }

  return {
    tombstones: [...tombstones.values()],
    budgets: [...zeroed.values()],
    reminders: [...dismissed.values()],
    savingsPlans: [...plans.values()],
  };
}

/**
 * The cloud's rows, best effort: offline, or a list that fails, counts as
 * empty — this device's own rows (which mirror the cloud as of its last
 * sync) still get their tombstones.
 */
export async function fetchCloudRows(): Promise<ExistingRows> {
  const [{ supabaseRepository, listTransactionIdsAndKinds }, { listRemoteBudgets }, { listRemoteSavingsPlans }] =
    await Promise.all([
      import('../supabase/supabaseRepository'), import('../supabase/budgets'), import('../supabase/savingsPlans'),
    ]);
  const safe = <T>(p: () => Promise<T>, fallback: T): Promise<T> => p().catch(() => fallback);
  const [categories, paymentMethods, recurringRules, transactions, budgets, reminders, savingsPlans] = await Promise.all([
    safe(() => supabaseRepository.listCategories(), []),
    safe(() => supabaseRepository.listPaymentMethods(), []),
    safe(() => supabaseRepository.listRecurringRules(), []),
    safe(() => listTransactionIdsAndKinds(), []),
    safe(() => listRemoteBudgets(), []),
    safe(() => supabaseRepository.listReminders(), []),
    safe(async () => (await listRemoteSavingsPlans()) ?? [], [] as SavingsPlan[]),
  ]);
  return { categories, paymentMethods, recurringRules, transactions, budgets, reminders, savingsPlans };
}
