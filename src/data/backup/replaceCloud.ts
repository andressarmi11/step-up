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
import type { SavingsMove, SavingsPocket } from '@/features/pockets/types';
import type { Trip } from '@/features/trips/types';
import type { Loan } from '@/features/loans/types';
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
  savingsPockets?: SavingsPocket[];
  savingsMoves?: SavingsMove[];
  trips?: Trip[];
  loans?: Loan[];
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
  /** Same for pockets and the moves between them. */
  savingsPockets: SavingsPocket[];
  savingsMoves: SavingsMove[];
  trips: Trip[];
  loans: Loan[];
}

type SoftRow = { id: string; updatedAt: string; deletedAt?: string };

/**
 * Rows of a table that keeps its deletions as deletedAt (plans, pockets,
 * moves) that exist somewhere but not in the backup: marked deleted now, so
 * the deletion syncs instead of the row coming back.
 */
export function endMissing<T extends SoftRow>(keep: readonly SoftRow[], sources: ReadonlyArray<readonly T[]>, now: string): T[] {
  const kept = new Set(keep.map((r) => r.id));
  const out = new Map<string, T>();
  for (const rows of sources) {
    for (const r of rows) {
      if (r.deletedAt || kept.has(r.id) || out.has(r.id)) continue;
      out.set(r.id, { ...r, deletedAt: now, updatedAt: now });
    }
  }
  return [...out.values()];
}

/**
 * Tombstones of rows the backup brings back (deleted after the backup was
 * made). Left in place they kept the restored row from ever syncing, and a
 * restored category made its movements fail the cloud's foreign key on every
 * push (audit D-2). Shared movements are sync's business.
 */
export function tombstonesToLift(backup: Backup, existing: Tombstone[]): string[] {
  const wanted = new Set<string>([
    ...backup.categories.map((r) => tombstoneId('categories', r.id)),
    ...backup.paymentMethods.map((r) => tombstoneId('paymentMethods', r.id)),
    ...backup.recurringRules.map((r) => tombstoneId('recurringRules', r.id)),
    ...backup.transactions.filter((t) => !t.sharedKind).map((r) => tombstoneId('transactions', r.id)),
  ]);
  return existing.filter((t) => wanted.has(t.id)).map((t) => t.id);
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
    savingsPlans: stamp(backup.savingsPlans),
    savingsPockets: stamp(backup.savingsPockets),
    savingsMoves: stamp(backup.savingsMoves),
    trips: stamp(backup.trips),
    loans: stamp(backup.loans),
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

  // Savings plans, pockets and moves the backup doesn't bring: one only the
  // cloud has would be pulled back in.
  return {
    tombstones: [...tombstones.values()],
    budgets: [...zeroed.values()],
    reminders: [...dismissed.values()],
    savingsPlans: endMissing(backup.savingsPlans ?? [], sources.map((s) => s.savingsPlans), now),
    savingsPockets: endMissing(backup.savingsPockets ?? [], sources.map((s) => s.savingsPockets ?? []), now),
    savingsMoves: endMissing(backup.savingsMoves ?? [], sources.map((s) => s.savingsMoves ?? []), now),
    trips: endMissing(backup.trips ?? [], sources.map((s) => s.trips ?? []), now),
    loans: endMissing(backup.loans ?? [], sources.map((s) => s.loans ?? []), now),
  };
}

/**
 * The cloud's rows, best effort: offline, or a list that fails, counts as
 * empty — this device's own rows (which mirror the cloud as of its last
 * sync) still get their tombstones.
 */
export async function fetchCloudRows(): Promise<ExistingRows> {
  const [{ supabaseRepository, listTransactionIdsAndKinds }, { listRemoteBudgets }, { listRemoteSavingsPlans }, { listRemote }] =
    await Promise.all([
      import('../supabase/supabaseRepository'), import('../supabase/budgets'), import('../supabase/savingsPlans'),
      import('../supabase/pockets'),
    ]);
  const safe = <T>(p: () => Promise<T>, fallback: T): Promise<T> => p().catch(() => fallback);
  const [categories, paymentMethods, recurringRules, transactions, budgets, reminders, savingsPlans, savingsPockets, savingsMoves, trips, loans] = await Promise.all([
    safe(() => supabaseRepository.listCategories(), []),
    safe(() => supabaseRepository.listPaymentMethods(), []),
    safe(() => supabaseRepository.listRecurringRules(), []),
    safe(() => listTransactionIdsAndKinds(), []),
    safe(() => listRemoteBudgets(), []),
    safe(() => supabaseRepository.listReminders(), []),
    safe(async () => (await listRemoteSavingsPlans()) ?? [], [] as SavingsPlan[]),
    safe(async () => ((await listRemote('savings_pockets')) ?? []) as SavingsPocket[], [] as SavingsPocket[]),
    safe(async () => ((await listRemote('savings_moves')) ?? []) as SavingsMove[], [] as SavingsMove[]),
    safe(async () => ((await listRemote('trips')) ?? []) as unknown as Trip[], [] as Trip[]),
    safe(async () => ((await listRemote('loans')) ?? []) as unknown as Loan[], [] as Loan[]),
  ]);
  return { categories, paymentMethods, recurringRules, transactions, budgets, reminders, savingsPlans, savingsPockets, savingsMoves, trips, loans };
}
