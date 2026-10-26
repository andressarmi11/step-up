/**
 * Implements the same Repository interface as LocalRepository (Phase 1),
 * but against Supabase/Postgres. RLS handles per-user filtering on reads;
 * on writes, user_id has to be set explicitly.
 */
import type { Repository } from '../repository';
import { getSupabase } from './client';
import { saveRemoteBudgets } from './budgets';
import {
  budgetFromRow, categoryFromRow, categoryToRow,
  paymentMethodFromRow, paymentMethodToRow, recurringRuleFromRow, recurringRuleToRow,
  reminderFromRow, reminderToRow, settingsFromRow, settingsToRow,
  transactionFromRow, transactionToRow,
  type BudgetRow, type CategoryRow, type PaymentMethodRow, type RecurringRuleRow,
  type ReminderRow, type SettingsRow, type TransactionRow,
} from './mappers';
import type { Settings, Transaction } from '@/domain/types';
import { translate } from '@/i18n/language';

async function currentUserId(): Promise<string> {
  const supabase = await getSupabase();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error(translate('supabase.noActiveSession'));
  return session.user.id;
}

const PAGE = 1000;

/**
 * Every row, not the first 1000.
 *
 * Supabase caps a select without a range at 1000 rows, silently. An
 * account past that — a year of expenses plus recurring payments — got
 * 1000 arbitrary movements in a new browser and never the rest. Ordered
 * by id so pages don't overlap or skip.
 */
export async function selectAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/**
 * One request per 500 rows instead of one per row. Sync used to upload
 * every category, card and movement one at a time — dozens of requests
 * each cycle — and iOS suspends an app a few seconds after you leave it,
 * so the movements, which went last, were the part that got cut off.
 */
export async function upsertMany(table: string, rows: object[]): Promise<void> {
  if (rows.length === 0) return;
  const supabase = await getSupabase();
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from(table).upsert(rows.slice(i, i + 500));
    if (error) throw error;
  }
}

export { currentUserId };

/**
 * The movements that changed since `since` (server time), or all of them
 * when `since` is null — a first sync, or a device too stale to trust.
 * Returns the newest synced_at seen: the next cursor.
 */
export async function listTransactionsChangedSince(
  since: string | null,
): Promise<{ rows: Transaction[]; maxSyncedAt: string | null }> {
  const supabase = await getSupabase();
  const rows = await selectAll<TransactionRow & { synced_at: string }>((from, to) => {
    const query = supabase.from('transactions').select('*');
    return since
      ? query.gt('synced_at', since).order('synced_at').order('id').range(from, to)
      : query.order('id').range(from, to);
  });
  let maxSyncedAt: string | null = null;
  for (const r of rows) if (!maxSyncedAt || r.synced_at > maxSyncedAt) maxSyncedAt = r.synced_at;
  return { rows: rows.map(transactionFromRow), maxSyncedAt };
}

/**
 * id → updated_at of every movement in the cloud: what push needs to
 * decide what to upload, at ~70 bytes a row instead of the whole row.
 */
/**
 * id → updated_at of the movements the server stamped after `since`: the
 * versions a push has to compare against that the last pull may not have
 * seen yet. Usually empty — the pull runs right before.
 */
export async function listTransactionVersionsSince(since: string): Promise<Map<string, string>> {
  const supabase = await getSupabase();
  const rows = await selectAll<{ id: string; updated_at: string }>((from, to) =>
    supabase.from('transactions').select('id, updated_at').gt('synced_at', since).order('synced_at').order('id').range(from, to));
  return new Map(rows.map((r) => [r.id, r.updated_at]));
}

export async function listTransactionVersions(): Promise<Map<string, string>> {
  const supabase = await getSupabase();
  const rows = await selectAll<{ id: string; updated_at: string }>((from, to) =>
    supabase.from('transactions').select('id, updated_at').order('id').range(from, to));
  return new Map(rows.map((r) => [r.id, r.updated_at]));
}

/**
 * Every movement's id and whether it belongs to a shared account: what a
 * backup restore needs to tombstone the cloud rows the backup doesn't have
 * (shared ones excluded — sync rebuilds them from the shared account).
 */
export async function listTransactionIdsAndKinds(): Promise<Array<Pick<Transaction, 'id' | 'sharedKind'>>> {
  const supabase = await getSupabase();
  const rows = await selectAll<{ id: string; shared_kind: string | null }>((from, to) =>
    supabase.from('transactions').select('id, shared_kind').order('id').range(from, to));
  return rows.map((r) => (r.shared_kind ? { id: r.id, sharedKind: r.shared_kind as Transaction['sharedKind'] } : { id: r.id }));
}

const DEFAULT_SETTINGS_BASE: Omit<Settings, 'id' | 'defaultPaymentMethodId'> = {
  displayName: '', onboardedAt: null,
  // Empty: a row that doesn't exist can't beat the local one.
  updatedAt: '',
  currency: 'COP', locale: 'es-CO', payDays: [10, 25],
  reminderDefaultDaysBefore: 1, theme: 'system',
};

export const supabaseRepository: Repository = {
  async getSettings() {
    const [supabase, userId] = await Promise.all([getSupabase(), currentUserId()]);
    const { data, error } = await supabase.from('settings').select('*').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    if (!data) return { id: 'singleton', defaultPaymentMethodId: null, ...DEFAULT_SETTINGS_BASE };
    return settingsFromRow(data as SettingsRow);
  },
  async saveSettings(settings) {
    const [supabase, userId] = await Promise.all([getSupabase(), currentUserId()]);
    const { error } = await supabase.from('settings').upsert(settingsToRow(userId, settings));
    if (error) throw error;
  },

  async listCategories() {
    const supabase = await getSupabase();
    // Paged like the rest (audit D-10); id breaks ties so pages never overlap.
    const rows = await selectAll<CategoryRow>((from, to) =>
      supabase.from('categories').select('*').order('sort_order').order('id').range(from, to));
    return rows.map(categoryFromRow);
  },
  async saveCategory(category) {
    const [supabase, userId] = await Promise.all([getSupabase(), currentUserId()]);
    const { error } = await supabase.from('categories').upsert(categoryToRow(userId, category));
    if (error) throw error;
  },
  async deleteCategory(id) {
    const supabase = await getSupabase();
    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) throw error;
  },

  async listPaymentMethods() {
    const supabase = await getSupabase();
    const rows = await selectAll<PaymentMethodRow>((from, to) =>
      supabase.from('payment_methods').select('*').order('id').range(from, to));
    return rows.map(paymentMethodFromRow);
  },
  async savePaymentMethod(method) {
    const [supabase, userId] = await Promise.all([getSupabase(), currentUserId()]);
    const { error } = await supabase.from('payment_methods').upsert(paymentMethodToRow(userId, method));
    if (error) throw error;
  },
  async deletePaymentMethod(id) {
    const supabase = await getSupabase();
    const { error } = await supabase.from('payment_methods').delete().eq('id', id);
    if (error) throw error;
  },

  async listTransactions(range) {
    const supabase = await getSupabase();
    const rows = await selectAll<TransactionRow>((from, to) => {
      let query = supabase.from('transactions').select('*');
      if (range) query = query.gte('date', range.from).lte('date', range.to);
      return query.order('id').range(from, to);
    });
    return rows.map(transactionFromRow);
  },
  async saveTransaction(tx) {
    const [supabase, userId] = await Promise.all([getSupabase(), currentUserId()]);
    const { error } = await supabase.from('transactions').upsert(transactionToRow(userId, tx));
    if (error) throw error;
  },
  async deleteTransaction(id) {
    const supabase = await getSupabase();
    const { error } = await supabase.from('transactions').delete().eq('id', id);
    if (error) throw error;
  },

  async listRecurringRules() {
    const supabase = await getSupabase();
    const rows = await selectAll<RecurringRuleRow>((from, to) =>
      supabase.from('recurring_rules').select('*').order('id').range(from, to));
    return rows.map(recurringRuleFromRow);
  },
  async saveRecurringRule(rule) {
    const [supabase, userId] = await Promise.all([getSupabase(), currentUserId()]);
    const { error } = await supabase.from('recurring_rules').upsert(recurringRuleToRow(userId, rule));
    if (error) throw error;
  },
  async deleteRecurringRule(id) {
    const supabase = await getSupabase();
    const { error } = await supabase.from('recurring_rules').delete().eq('id', id);
    if (error) throw error;
  },

  async listBudgets(year, month) {
    const supabase = await getSupabase();
    const { data, error } = await supabase.from('budgets').select('*').eq('year', year).eq('month', month);
    if (error) throw error;
    return (data as BudgetRow[]).map(budgetFromRow).filter((b) => b.amount > 0); // 0 = deleted
  },
  async saveBudget(budget) {
    // Same path as sync: it copes with a server without migration 0019.
    await saveRemoteBudgets([budget]);
  },

  async listReminders() {
    const supabase = await getSupabase();
    const rows = await selectAll<ReminderRow>((from, to) =>
      supabase.from('reminders').select('*').order('id').range(from, to));
    return rows.map(reminderFromRow);
  },
  async saveReminder(reminder) {
    const [supabase, userId] = await Promise.all([getSupabase(), currentUserId()]);
    const { error } = await supabase.from('reminders').upsert(reminderToRow(userId, reminder));
    if (error) throw error;
  },

  async exportAll() {
    const supabase = await getSupabase();
    const [settings, categories, paymentMethods, transactions, recurringRules, budgetsRes, reminders] = await Promise.all([
      this.getSettings(), this.listCategories(), this.listPaymentMethods(),
      this.listTransactions(), this.listRecurringRules(),
      supabase.from('budgets').select('*'), // all of them, unfiltered by year/month (unlike listBudgets)
      this.listReminders(),
    ]);
    if (budgetsRes.error) throw budgetsRes.error;
    return {
      schemaVersion: 1, exportedAt: new Date().toISOString(),
      settings: [settings], categories, paymentMethods, transactions, recurringRules,
      budgets: (budgetsRes.data as BudgetRow[]).map(budgetFromRow), reminders,
    };
  },
  async importAll() {
    throw new Error(translate('backup.importToCloudUnsupported'));
  },
};
