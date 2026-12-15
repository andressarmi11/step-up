import { db } from '../db';
import { localRepository } from '../local/localRepository';
import { BackupSchema, type Backup } from './schema';
import type { CloudReplacePlan } from './replaceCloud';
import { KNOWN_TOMBSTONES } from '../sync/tombstones';
import type { SavingsPlan } from '@/domain/types';
import type { SavingsPocket } from '@/features/pockets/types';
import type { Trip } from '@/features/trips/types';
import type { Loan } from '@/features/loans/types';
import { translate } from '@/i18n/language';

/** BlobPart, not string: the xlsx is bytes, not text. */
function download(filename: string, content: BlobPart, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Everything to Excel: one sheet per entity.
 *
 * This is NOT re-importable, and that's on purpose: putting names where
 * the model has ids is exactly what makes it readable and exactly what
 * makes it irreversible. For restoring there's the JSON (importBackup),
 * which does keep the ids.
 *
 * The library is loaded with a dynamic import() INSIDE the function, same
 * as @supabase/supabase-js in data/supabase/client.ts. It's ~1.8 MB for
 * an action used once a month: it can't ride in the initial bundle of a
 * PWA that gets installed on the phone.
 */
export async function exportBackupXLSX(): Promise<void> {
  const [{ default: writeXlsxFile }, { SHEETS }, { exportLabel }] = await Promise.all([
    // '/browser', not the root: the package has no root export, it
    // separates node from browser.
    import('write-excel-file/browser'),
    import('./xlsxRows'),
    import('./exportLabels'),
  ]);
  const backup = (await localRepository.exportAll()) as unknown as Backup;
  const stamp = new Date().toISOString().slice(0, 10);

  // One entry per sheet: {data, sheet}. The first row is the header and
  // stays fixed when scrolling.
  const { toBlob } = await writeXlsxFile(
    SHEETS.map((h) => ({
      data: h.rows(backup),
      sheet: exportLabel(h.name),
      stickyRowsCount: 1,
    })),
  );

  // toBlob, not toFile: this way all three exports flow through the same
  // download(), instead of each having its own way to create the link.
  download(
    `step-up-${stamp}.xlsx`,
    await toBlob(),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
}

/**
 * What lives outside the restorable backup (audit 1.3.0 H-5, "exportas
 * todo"): the Step up AI chat on this device and, with a session, the
 * shared accounts, the Buzón and the proof of consent from the server.
 * Read-only: importAll ignores it (zod drops unknown keys).
 */
async function accountData(): Promise<Record<string, unknown>> {
  const chat = await db.assistant.get('chat').catch(() => undefined);
  const out: Record<string, unknown> = { assistantChat: chat?.messages ?? [] };
  const { isSupabaseConfigured, getSupabase } = await import('../supabase/client');
  if (!isSupabaseConfigured()) return out;
  try {
    const supabase = await getSupabase();
    if (!(await supabase.auth.getSession()).data.session) return out;
    const [consents, inbox, shared] = await Promise.all([
      supabase.from('consents').select('*'),
      supabase.from('inbox').select('*'),
      supabase.rpc('shared_snapshot'),
    ]);
    Object.assign(out, { consents: consents.data ?? [], inbox: inbox.data ?? [], sharedAccounts: shared.data ?? null });
  } catch { /* offline: the local part still downloads */ }
  return out;
}

export async function exportBackupJSON(): Promise<void> {
  const [data, account] = await Promise.all([localRepository.exportAll(), accountData()]);
  const stamp = new Date().toISOString().slice(0, 10);
  download(`step-up-backup-${stamp}.json`, JSON.stringify({ ...(data as object), account }, null, 2), 'application/json');
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function exportTransactionsCSV(): Promise<void> {
  const [transactions, categories, methods] = await Promise.all([
    db.transactions.toArray(),
    db.categories.toArray(),
    db.paymentMethods.toArray(),
  ]);
  const categoryById = new Map(categories.map((c) => [c.id, c.name]));
  const methodById = new Map(methods.map((m) => [m.id, m.name]));

  const [{ exportLabel: L }, { STATUS_LABELS }] = await Promise.all([import('./exportLabels'), import('./xlsxRows')]);
  // Same names and accents as the Excel, in the app's language (T-3).
  const header = ['Fecha', 'Tipo', 'Concepto', 'Categoría', 'Método', 'Estado', 'Valor'].map(L);
  const rows = transactions.map((t) => [
    t.date,
    L(t.type === 'income' ? 'Ingreso' : 'Gasto'),
    t.concept,
    t.categoryId ? (categoryById.get(t.categoryId) ?? '') : '',
    t.paymentMethodId ? (methodById.get(t.paymentMethodId) ?? '') : '',
    L(STATUS_LABELS[t.status] ?? t.status),
    String(t.amount),
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
  const stamp = new Date().toISOString().slice(0, 10);
  download(`step-up-txs-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
}

export interface BackupPreview {
  categories: number;
  paymentMethods: number;
  transactions: number;
  recurringRules: number;
  budgets: number;
  exportedAt: string;
}

export type ParseResult =
  | { success: true; backup: Backup; preview: BackupPreview }
  | { success: false; error: string };

export function parseBackupFile(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { success: false, error: translate('backup.notJson') };
  }
  const result = BackupSchema.safeParse(json);
  if (!result.success) {
    return { success: false, error: translate('backup.notAStepUpBackup') };
  }
  const backup = result.data;
  return {
    success: true,
    backup,
    preview: {
      categories: backup.categories.length,
      paymentMethods: backup.paymentMethods.length,
      transactions: backup.transactions.length,
      recurringRules: backup.recurringRules.length,
      budgets: backup.budgets.length,
      exportedAt: backup.exportedAt,
    },
  };
}

/**
 * Replaces EVERYTHING in the local database with what's in the backup. Only called after explicit user confirmation.
 *
 * `replaceCloud` (a cloud session is active): the cloud ends up matching
 * the backup too, instead of merging with it — see replaceCloud.ts. The
 * caller asks for a sync afterwards. Without it, local only, as always.
 */
export async function importBackup(backup: Backup, { replaceCloud = false }: { replaceCloud?: boolean } = {}): Promise<void> {
  const cloudReplace = replaceCloud ? await import('./replaceCloud') : null;
  // Network before the Dexie transaction: it can't await anything outside Dexie.
  const cloud = cloudReplace ? await cloudReplace.fetchCloudRows() : null;
  const { endMissing, tombstonesToLift, stampBackup } = cloudReplace ?? await import('./replaceCloud');
  let lifted: string[] = [];
  await db.transaction(
    'rw',
    [
      db.settings, db.categories, db.paymentMethods, db.transactions, db.recurringRules, db.budgets, db.reminders,
      db.savingsPlans, db.savingsPockets, db.savingsMoves, db.trips, db.loans, db.deletions, db.meta,
    ],
    async () => {
      const now = new Date().toISOString();
      let rows = backup;
      let plan: CloudReplacePlan | null = null;
      const [savingsPlans, savingsPockets, savingsMoves, trips, loans, tombstones] = await Promise.all([
        db.savingsPlans.toArray(), db.savingsPockets.toArray(), db.savingsMoves.toArray(), db.trips.toArray(), db.loans.toArray(), db.deletions.toArray(),
      ]);
      if (cloudReplace) {
        // Read before clearing: what this device has is what the cloud had
        // as of its last sync, even when the cloud couldn't be read now.
        const [categories, paymentMethods, recurringRules, transactions, budgets, reminders] =
          await Promise.all([
            db.categories.toArray(), db.paymentMethods.toArray(), db.recurringRules.toArray(),
            db.transactions.toArray(), db.budgets.toArray(), db.reminders.toArray(),
          ]);
        const local = { categories, paymentMethods, recurringRules, transactions, budgets, reminders, savingsPlans, savingsPockets, savingsMoves, trips, loans };
        // The cloud first: for a budget, its id is the one both sides agree on.
        plan = cloudReplace.planCloudReplace(backup, cloud ? [cloud, local] : [local], tombstones, now);
        rows = stampBackup(backup, now);
      }
      // What the backup brings back must not stay deleted (audit D-2).
      lifted = tombstonesToLift(backup, tombstones);
      await Promise.all([
        db.settings.clear(), db.categories.clear(), db.paymentMethods.clear(),
        db.transactions.clear(), db.recurringRules.clear(), db.budgets.clear(), db.reminders.clear(),
      ]);
      await Promise.all([
        db.settings.bulkPut(rows.settings),
        db.categories.bulkPut(rows.categories),
        db.paymentMethods.bulkPut(rows.paymentMethods),
        db.transactions.bulkPut(rows.transactions),
        db.recurringRules.bulkPut(rows.recurringRules),
        db.budgets.bulkPut(rows.budgets),
        db.reminders.bulkPut(rows.reminders),
        // Plans, pockets and moves keep their deletions as rows (so they
        // sync): the backup's come in, every other one here ends. A version 1
        // backup has none, so it ends them all, as restoring always did.
        db.savingsPlans.bulkPut([...rows.savingsPlans, ...endMissing(rows.savingsPlans, [savingsPlans], now)] as SavingsPlan[]),
        db.savingsPockets.bulkPut([...rows.savingsPockets, ...endMissing(rows.savingsPockets, [savingsPockets], now)] as SavingsPocket[]),
        db.savingsMoves.bulkPut([...rows.savingsMoves, ...endMissing(rows.savingsMoves, [savingsMoves], now)]),
        db.trips.bulkPut([...rows.trips, ...endMissing(rows.trips, [trips], now)] as Trip[]),
        db.loans.bulkPut([...rows.loans, ...endMissing(rows.loans, [loans], now)] as Loan[]),
      ]);
      if (lifted.length > 0) {
        await db.deletions.bulkDelete(lifted);
        const known = await db.meta.get(KNOWN_TOMBSTONES);
        if (known) {
          const gone = new Set(lifted);
          await db.meta.put({ id: KNOWN_TOMBSTONES, value: JSON.stringify((JSON.parse(known.value) as string[]).filter((id) => !gone.has(id))) });
        }
      }
      if (plan) {
        await Promise.all([
          db.deletions.bulkPut(plan.tombstones),
          db.budgets.bulkPut(plan.budgets),
          db.reminders.bulkPut(plan.reminders),
          db.savingsPlans.bulkPut(plan.savingsPlans),
          db.savingsPockets.bulkPut(plan.savingsPockets),
          db.savingsMoves.bulkPut(plan.savingsMoves),
          db.trips.bulkPut(plan.trips),
          db.loans.bulkPut(plan.loans),
        ]);
      }
    },
  );
  // The cloud's copies go too, or a full download brings them back. Best
  // effort: the restored rows are newer, so sync overrides them anyway.
  if (cloudReplace && lifted.length > 0) {
    const { deleteRemoteTombstones } = await import('../supabase/deletions');
    await deleteRemoteTombstones(lifted).catch((e) => console.warn('Restore: could not lift tombstones', e));
  }
}
