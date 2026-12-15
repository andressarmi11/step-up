/**
 * Conversion between the domain model (camelCase) and Postgres rows
 * (snake_case). Pure functions — without this we couldn't test any of the
 * mapping without spinning up a real database.
 */
import { cleanInterval, cleanMonths } from '@/domain/recurring/expansion';
import type {
  Budget, CardColor, Category, ForeignAmount, PaymentMethod, ReconcileMark, RecurringRule, Reminder, ReminderRule, Settings, Transaction,
} from '@/domain/types';
import { clampIntensity } from '@/domain/seed/categoryColor';
import { cleanPayAccounts, cleanPayInfo, type PayAccountType } from '@/domain/shared/types';
import { OWN_SETTINGS_FIELDS } from '@/domain/types';

/**
 * Size caps per row, the same the server enforces (migration 0061, audit
 * 2026-11-15 SEC-3). Cut here so a long concept (an imported statement, a
 * pasted note) never makes the sync fail.
 */
export const CONCEPT_MAX = 200;
export const NOTES_MAX = 2000;
export const NAME_MAX = 80;
/** Cut to `max` characters as Postgres counts them (code points). */
export function cap(text: string, max: number): string {
  if (text.length <= max) return text;
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join('');
}

/**
 * Foreign-currency columns (migration 0013). All three or none: a row with
 * only some of them is treated as main currency rather than half-converted.
 */
interface ForeignAmountRow {
  currency?: string | null; original_amount?: number | string | null; fx_rate?: number | string | null;
}
function foreignFromRow(row: ForeignAmountRow): ForeignAmount {
  if (!row.currency || row.original_amount == null || row.fx_rate == null) return {};
  // numeric comes back from PostgREST as a string when it has many digits.
  const fxRate = Number(row.fx_rate);
  if (!Number.isFinite(fxRate) || fxRate <= 0) return {};
  // numeric(20,2) since 0030 (shared shares in cents), which can also come back as a string.
  return { currency: row.currency, originalAmount: Number(row.original_amount), fxRate };
}
function foreignToRow(f: ForeignAmount): { currency: string | null; original_amount: number | null; fx_rate: number | null } {
  const complete = f.currency && f.originalAmount != null && f.fxRate != null;
  return {
    currency: complete ? f.currency! : null,
    original_amount: complete ? f.originalAmount! : null,
    fx_rate: complete ? f.fxRate! : null,
  };
}

/** Migration 0014: 'none', a rule object, or null (= the general reminder). */
function reminderFromJson(value: unknown): Transaction['reminder'] {
  if (value === 'none') return 'none';
  if (value && typeof value === 'object') return value as ReminderRule;
  return undefined;
}

/** Migration 0015: the general reminder. Only an object counts; anything else = derived. */
function settingsReminderFromJson(value: unknown): ReminderRule | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as ReminderRule : undefined;
}

export interface SettingsRow {
  user_id: string; display_name: string | null; onboarded_at: string | null;
  currency: string; locale: string; quincena_start_days: number[];
  default_payment_method_id: string | null; reminder_default_days_before: number; theme: string;
  /** Migration 0013. null = the default trio. */
  quick_currencies?: string[] | null;
  /** Migration 0015. null = derived from reminder_default_days_before. */
  reminder?: unknown;
  /** Migration 0028: where they receive payments in shared accounts. */
  pay_bank?: string | null; pay_account_type?: string | null; pay_account?: string | null;
  /** Migration 0036: every account, national and international. */
  pay_accounts?: unknown;
  /** Migration 0031: what they had saved before Ahorro (Mis ahorros). */
  savings_opening?: number | string | null;
  /** Migration 0034: the day it was entered. */
  savings_opening_since?: string | null;
  /** Migration 0031: Por revisar's discarded merchants. */
  ignored_merchants?: string[] | null;
  /** Migration 0054: the last Cuadre con el banco (jsonb). */
  reconcile_mark?: unknown;
  /** Migration 0057: when each own field last changed (jsonb), see Settings.fieldsAt. */
  fields_updated_at?: unknown;
  /** Migration 0043: currencies added from the catalog. */
  extra_currencies?: string[] | null;
  /** Migration 0041: a pay day on a weekend or holiday moves ('same' | 'before' | 'after'). */
  pay_day_shift?: string | null;
  /** Migration 0063: the daily notices (null = on). */
  inbox_digest?: boolean | null;
  daily_nudge?: boolean | null;
  /** Migration 0072: the Monday summary (null = on). */
  weekly_summary?: boolean | null;
  /** Migration 0064: how Inicio shows the movements (null = summary). */
  home_view?: string | null;
  updated_at: string;
}
/** The cloud's jsonb, checked: anything that isn't a whole mark is ignored. */
export function cleanReconcileMark(v: unknown): ReconcileMark | null {
  if (!v || typeof v !== 'object') return null;
  const m = v as Record<string, unknown>;
  if (typeof m.date !== 'string' || typeof m.at !== 'string' || typeof m.balance !== 'number' || typeof m.implied !== 'number') return null;
  return {
    date: m.date.slice(0, 10), at: m.at, balance: m.balance, implied: m.implied,
    ...(typeof m.adjustId === 'string' ? { adjustId: m.adjustId } : {}),
  };
}

/** The cloud's jsonb, checked: only the known fields with a string date. */
export function cleanFieldsAt(v: unknown): Settings['fieldsAt'] | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = Object.fromEntries(OWN_SETTINGS_FIELDS
    .map((f) => [f, (v as Record<string, unknown>)[f]] as const)
    .filter(([, at]) => typeof at === 'string'));
  return Object.keys(out).length ? out : null;
}

export function settingsFromRow(row: SettingsRow): Settings {
  return {
    id: 'singleton',
    displayName: row.display_name ?? '',
    onboardedAt: row.onboarded_at,
    currency: row.currency,
    locale: row.locale,
    // Taken as-is, without forcing two: the column is a variable-length
    // smallint[], and that length IS the mode. This used to always trim
    // it to two elements, so pulling down from the cloud would silently
    // turn monthly mode into biweekly.
    payDays: row.quincena_start_days.length > 0 ? [...row.quincena_start_days] : [10, 25],
    defaultPaymentMethodId: row.default_payment_method_id,
    reminderDefaultDaysBefore: row.reminder_default_days_before,
    theme: row.theme as Settings['theme'],
    ...(row.quick_currencies?.length ? { quickCurrencies: [...row.quick_currencies] } : {}),
    ...(settingsReminderFromJson(row.reminder) ? { reminder: settingsReminderFromJson(row.reminder) } : {}),
    ...(row.pay_account !== undefined
      ? { payInfo: cleanPayInfo({ bank: row.pay_bank ?? '', accountType: row.pay_account_type as PayAccountType, number: row.pay_account ?? '' }) }
      : {}),
    ...(row.pay_accounts != null ? { payAccounts: cleanPayAccounts(row.pay_accounts) } : {}),
    ...(row.savings_opening != null ? { savingsOpening: Number(row.savings_opening) } : {}),
    ...(row.savings_opening_since ? { savingsOpeningSince: row.savings_opening_since.slice(0, 10) } : {}),
    ...(row.ignored_merchants?.length ? { ignoredMerchants: [...row.ignored_merchants] } : {}),
    ...(cleanReconcileMark(row.reconcile_mark) ? { reconcileMark: cleanReconcileMark(row.reconcile_mark)! } : {}),
    ...(cleanFieldsAt(row.fields_updated_at) ? { fieldsAt: cleanFieldsAt(row.fields_updated_at)! } : {}),
    ...(row.extra_currencies?.length ? { extraCurrencies: [...row.extra_currencies] } : {}),
    ...(row.pay_day_shift === 'before' || row.pay_day_shift === 'after' || row.pay_day_shift === 'same'
      ? { payDayShift: row.pay_day_shift } : {}),
    ...(typeof row.inbox_digest === 'boolean' ? { inboxDigest: row.inbox_digest } : {}),
    ...(typeof row.daily_nudge === 'boolean' ? { dailyNudge: row.daily_nudge } : {}),
    ...(typeof row.weekly_summary === 'boolean' ? { weeklySummary: row.weekly_summary } : {}),
    ...(row.home_view === 'summary' || row.home_view === 'list' || row.home_view === 'calendar' ? { homeView: row.home_view } : {}),
    updatedAt: row.updated_at,
  };
}
export function settingsToRow(userId: string, s: Settings): SettingsRow {
  return {
    user_id: userId, display_name: s.displayName == null ? s.displayName : cap(s.displayName, NAME_MAX), onboarded_at: s.onboardedAt,
    currency: s.currency, locale: s.locale,
    // The column keeps its old name: renaming it would require a
    // migration and wouldn't change anything about what it stores.
    quincena_start_days: [...s.payDays],
    default_payment_method_id: s.defaultPaymentMethodId,
    reminder_default_days_before: s.reminderDefaultDaysBefore,
    theme: s.theme,
    quick_currencies: s.quickCurrencies?.length ? [...s.quickCurrencies] : null,
    // Always sent, null included: an explicit null is what clears it remotely.
    reminder: s.reminder ?? null,
    // Only once they've touched it: a server without migration 0028 would
    // reject the whole row over columns it doesn't have.
    ...(s.payInfo !== undefined ? {
      pay_bank: s.payInfo?.bank ?? null, pay_account_type: s.payInfo?.accountType ?? null, pay_account: s.payInfo?.number ?? null,
    } : {}),
    // Only once set, for the same reason as payInfo (migration 0036).
    ...(s.payAccounts !== undefined ? { pay_accounts: s.payAccounts } : {}),
    // Only once set, for the same reason as payInfo (migration 0031).
    ...(s.savingsOpening !== undefined ? { savings_opening: s.savingsOpening } : {}),
    ...(s.savingsOpeningSince !== undefined ? { savings_opening_since: s.savingsOpeningSince } : {}),
    ...(s.ignoredMerchants !== undefined ? { ignored_merchants: [...s.ignoredMerchants] } : {}),
    // Only once set, for the same reason as payInfo (migration 0054); null clears it.
    ...(s.reconcileMark !== undefined ? { reconcile_mark: s.reconcileMark } : {}),
    // Only once set, for the same reason as payInfo (migration 0057).
    ...(s.fieldsAt !== undefined ? { fields_updated_at: s.fieldsAt } : {}),
    // Only once set, for the same reason as payInfo (migration 0043).
    ...(s.extraCurrencies !== undefined ? { extra_currencies: [...s.extraCurrencies] } : {}),
    // Only once chosen, for the same reason as payInfo (migration 0041).
    ...(s.payDayShift !== undefined ? { pay_day_shift: s.payDayShift } : {}),
    // Only once switched, for the same reason as payInfo (migration 0063).
    ...(s.inboxDigest !== undefined ? { inbox_digest: s.inboxDigest } : {}),
    ...(s.dailyNudge !== undefined ? { daily_nudge: s.dailyNudge } : {}),
    ...(s.weeklySummary !== undefined ? { weekly_summary: s.weeklySummary } : {}),
    // Only once chosen, for the same reason as payInfo (migration 0064).
    ...(s.homeView !== undefined ? { home_view: s.homeView } : {}),
    // Explicit: if it's not sent, Postgres's now() default overwrites the
    // date and the remote row always looks newer than the local one.
    updated_at: s.updatedAt || new Date().toISOString(),
  };
}

export interface CategoryRow {
  id: string; user_id: string; name: string; icon: string; color: string;
  kind: string; is_archived: boolean; sort_order: number; updated_at: string;
  /** Migration 0025; missing on rows read before it. */
  color_intensity?: number | null;
}
export function categoryFromRow(row: CategoryRow): Category {
  return {
    id: row.id, name: row.name, icon: row.icon, color: row.color,
    colorIntensity: clampIntensity(row.color_intensity),
    kind: row.kind as Category['kind'], isArchived: row.is_archived, sortOrder: row.sort_order,
    updatedAt: row.updated_at,
  };
}
export function categoryToRow(userId: string, c: Category): CategoryRow {
  return {
    id: c.id, user_id: userId, name: cap(c.name, NAME_MAX), icon: c.icon, color: c.color,
    color_intensity: clampIntensity(c.colorIntensity),
    kind: c.kind, is_archived: c.isArchived, sort_order: c.sortOrder,
    // Explicit: if it's not sent, Postgres's now() default overwrites the
    // date and the remote row always looks newer than the local one.
    updated_at: c.updatedAt || new Date().toISOString(),
  };
}

const CARD_COLOR_KEYS = ['indigo', 'graphite', 'wine', 'green', 'blue', 'black', 'gold'];

export interface PaymentMethodRow {
  id: string; user_id: string; type: string; name: string; is_default: boolean;
  cutoff_day: number | null; payment_day: number | null; credit_limit: number | null;
  /** Migration 0043: 'visa' | 'mc' | 'amex' | null. */
  network?: string | null;
  /** Migration 0045: the card color key or null. */
  color?: string | null;
  updated_at: string;
}
export function paymentMethodFromRow(row: PaymentMethodRow): PaymentMethod {
  return {
    id: row.id, type: row.type as PaymentMethod['type'], name: row.name, isDefault: row.is_default,
    cutoffDay: row.cutoff_day ?? undefined, paymentDay: row.payment_day ?? undefined,
    creditLimit: row.credit_limit ?? undefined,
    ...(row.network === 'visa' || row.network === 'mc' || row.network === 'amex' ? { network: row.network } : {}),
    ...(row.color && CARD_COLOR_KEYS.includes(row.color) ? { color: row.color as CardColor } : {}),
    updatedAt: row.updated_at,
  };
}
export function paymentMethodToRow(userId: string, m: PaymentMethod): PaymentMethodRow {
  return {
    id: m.id, user_id: userId, type: m.type, name: cap(m.name, NAME_MAX), is_default: m.isDefault,
    cutoff_day: m.cutoffDay ?? null, payment_day: m.paymentDay ?? null,
    credit_limit: m.creditLimit ?? null,
    // Only once set, like payInfo: a server without migration 0043 rejects the column.
    ...(m.network !== undefined ? { network: m.type === 'debit' || m.type === 'credit' ? m.network : null } : {}),
    // Same: only once a color was ever picked (migration 0045).
    ...(m.color !== undefined ? { color: m.color } : {}),
    updated_at: m.updatedAt || new Date().toISOString(),
  };
}

export interface TransactionRow {
  id: string; user_id: string; type: string; concept: string; amount: number; date: string;
  category_id: string | null; payment_method_id: string | null; status: string; notes: string | null;
  cycle_cutoff_date: string | null; cycle_payment_date: string | null; quincena_key: string | null;
  pay_on?: string | null;
  carry_manual?: boolean | null;
  recurring_rule_id: string | null; period_key: string | null;
  installment_group_id: string | null; installment_number: number | null;
  installment_count: number | null; purchase_date: string | null;
  /** Migration 0013. */
  currency?: string | null; original_amount?: number | string | null; fx_rate?: number | string | null;
  /** Migration 0014. */
  reminder?: unknown; time?: string | null;
  /** Migration 0018. Only sent when set, so rows typed in the app upload before it runs. */
  source?: string | null; source_label?: string | null;
  /** Migration 0022. Only sent when set, like source. */
  shared_kind?: string | null; shared_group_id?: string | null;
  shared_expense_id?: string | null; shared_settlement_id?: string | null;
  /** Migration 0031. Only sent when true, like source. */
  savings_out?: boolean | null;
  /** Migration 0037. Only sent once a row has a pocket (or had one). */
  pocket_id?: string | null;
  /** Migration 0044. Only sent once a row has a trip or a pocket paid it (or had). */
  trip_id?: string | null;
  funded_amount?: number | null;
  created_at: string; updated_at: string;
}
const SOURCES: readonly string[] = ['sms', 'atajo', 'dictation'];
const SHARED_KINDS: readonly string[] = ['share', 'lent', 'reimbursement'];
function isSharedKind(v: unknown): v is NonNullable<Transaction['sharedKind']> {
  return typeof v === 'string' && SHARED_KINDS.includes(v);
}
function isSource(v: unknown): v is NonNullable<Transaction['source']> {
  return typeof v === 'string' && SOURCES.includes(v);
}

export function transactionFromRow(row: TransactionRow): Transaction {
  return {
    id: row.id, type: row.type as Transaction['type'], concept: row.concept, amount: row.amount, date: row.date,
    categoryId: row.category_id, paymentMethodId: row.payment_method_id, status: row.status as Transaction['status'],
    notes: row.notes ?? undefined, cycleCutoffDate: row.cycle_cutoff_date ?? undefined,
    installmentGroupId: row.installment_group_id ?? undefined,
    installmentNumber: row.installment_number ?? undefined,
    installmentCount: row.installment_count ?? undefined,
    purchaseDate: row.purchase_date ?? undefined,
    cyclePaymentDate: row.cycle_payment_date ?? undefined, quincenaKey: row.quincena_key,
    ...(row.pay_on ? { payOn: row.pay_on } : {}),
    ...(row.carry_manual ? { carryManual: true } : {}),
    recurringRuleId: row.recurring_rule_id ?? undefined, periodKey: row.period_key ?? undefined,
    ...foreignFromRow(row),
    ...(row.time ? { time: row.time } : {}),
    ...(reminderFromJson(row.reminder) !== undefined ? { reminder: reminderFromJson(row.reminder) } : {}),
    ...(isSource(row.source) ? { source: row.source } : {}),
    ...(row.source_label ? { sourceLabel: row.source_label } : {}),
    ...(isSharedKind(row.shared_kind) ? { sharedKind: row.shared_kind } : {}),
    ...(row.shared_group_id ? { sharedGroupId: row.shared_group_id } : {}),
    ...(row.shared_expense_id ? { sharedExpenseId: row.shared_expense_id } : {}),
    ...(row.shared_settlement_id ? { sharedSettlementId: row.shared_settlement_id } : {}),
    ...(row.savings_out ? { savingsOut: true } : {}),
    ...(row.pocket_id ? { pocketId: row.pocket_id } : {}),
    ...(row.trip_id ? { tripId: row.trip_id } : {}),
    ...(row.funded_amount ? { fundedAmount: row.funded_amount } : {}),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
export function transactionToRow(userId: string, t: Transaction): TransactionRow {
  return {
    id: t.id, user_id: userId, type: t.type, concept: cap(t.concept, CONCEPT_MAX), amount: t.amount, date: t.date,
    category_id: t.categoryId, payment_method_id: t.paymentMethodId, status: t.status,
    notes: t.notes == null ? null : cap(t.notes, NOTES_MAX), cycle_cutoff_date: t.cycleCutoffDate ?? null, cycle_payment_date: t.cyclePaymentDate ?? null,
    installment_group_id: t.installmentGroupId ?? null,
    installment_number: t.installmentNumber ?? null,
    installment_count: t.installmentCount ?? null,
    purchase_date: t.purchaseDate ?? null,
    quincena_key: t.quincenaKey, pay_on: t.payOn ?? null, carry_manual: t.carryManual ? true : null, recurring_rule_id: t.recurringRuleId ?? null, period_key: t.periodKey ?? null,
    ...foreignToRow(t),
    reminder: t.reminder ?? null,
    time: t.time ?? null,
    ...(t.source ? { source: t.source, source_label: t.sourceLabel == null ? null : cap(t.sourceLabel, NAME_MAX) } : {}),
    // Only shared rows carry these, and they only exist once the server has
    // migration 0022: every other row uploads to a server without it.
    ...(t.sharedKind ? {
      shared_kind: t.sharedKind,
      shared_group_id: t.sharedGroupId ?? null,
      shared_expense_id: t.sharedExpenseId ?? null,
      shared_settlement_id: t.sharedSettlementId ?? null,
    } : {}),
    // Always sent: a batch upsert fills a key missing from one row with NULL,
    // and savings_out is NOT NULL, so one "Sacar" in the batch broke the rest.
    savings_out: !!t.savingsOut,
    ...(t.pocketId !== undefined ? { pocket_id: t.pocketId } : {}),
    ...(t.tripId !== undefined ? { trip_id: t.tripId } : {}),
    ...(t.fundedAmount !== undefined ? { funded_amount: t.fundedAmount } : {}),
    created_at: t.createdAt, updated_at: t.updatedAt,
  };
}

export interface RecurringRuleRow {
  id: string; user_id: string; name: string; type: string; amount: number;
  category_id: string | null; payment_method_id: string | null; frequency: string;
  day_of_month: number | null; day_of_week: number | null; start_date: string; end_date: string | null; is_active: boolean; updated_at: string;
  interval_every: number | null; interval_unit: string | null; months: number[] | null;
  /** Migration 0013. */
  currency?: string | null; original_amount?: number | string | null; fx_rate?: number | string | null;
  /** Migration 0037. Only sent when set. */
  pocket_id?: string | null;
}
export function recurringRuleFromRow(row: RecurringRuleRow): RecurringRule {
  return {
    id: row.id, name: row.name, type: row.type as RecurringRule['type'], amount: row.amount,
    categoryId: row.category_id, paymentMethodId: row.payment_method_id, frequency: row.frequency as RecurringRule['frequency'],
    dayOfMonth: row.day_of_month ?? undefined, dayOfWeek: row.day_of_week ?? undefined,
    // Rows saved before 0012 come back without these columns (undefined).
    // Sanitized: a bad server row must not reach Dexie and loop the expansion.
    interval: cleanInterval({ every: row.interval_every, unit: row.interval_unit }),
    months: cleanMonths(row.months),
    startDate: row.start_date, endDate: row.end_date ?? undefined, isActive: row.is_active,
    ...foreignFromRow(row),
    ...(row.pocket_id ? { pocketId: row.pocket_id } : {}),
    updatedAt: row.updated_at,
  };
}
export function recurringRuleToRow(userId: string, r: RecurringRule): RecurringRuleRow {
  return {
    id: r.id, user_id: userId, name: cap(r.name, CONCEPT_MAX), type: r.type, amount: r.amount,
    category_id: r.categoryId, payment_method_id: r.paymentMethodId, frequency: r.frequency,
    day_of_month: r.dayOfMonth ?? null, day_of_week: r.dayOfWeek ?? null,
    interval_every: r.interval?.every ?? null, interval_unit: r.interval?.unit ?? null,
    months: r.months?.length ? r.months : null,
    start_date: r.startDate, end_date: r.endDate ?? null, is_active: r.isActive,
    ...foreignToRow(r),
    ...(r.pocketId !== undefined ? { pocket_id: r.pocketId } : {}),
    updated_at: r.updatedAt || new Date().toISOString(),
  };
}

export interface BudgetRow {
  id: string; user_id: string; category_id: string; year: number; month: number; amount: number;
  /** Migration 0019. Missing on a server that hasn't run it. */
  kind?: string; plan_id?: string | null; goal_name?: string | null; goal_amount?: number | null;
  updated_at: string;
}
export function budgetFromRow(row: BudgetRow): Budget {
  const b: Budget = {
    id: row.id, categoryId: row.category_id, year: row.year, month: row.month,
    amount: row.amount, updatedAt: row.updated_at,
  };
  // 'limit' is what a missing kind means already: kept implicit.
  if (row.kind === 'goal') b.kind = 'goal';
  if (row.plan_id) b.planId = row.plan_id;
  if (row.goal_name) b.goalName = row.goal_name;
  if (row.goal_amount != null) b.goalAmount = Number(row.goal_amount);
  return b;
}
export function budgetToRow(userId: string, b: Budget): BudgetRow {
  return {
    id: b.id, user_id: userId, category_id: b.categoryId, year: b.year, month: b.month,
    amount: b.amount,
    kind: b.kind ?? 'limit',
    plan_id: b.planId ?? null,
    goal_name: b.goalName == null ? null : cap(b.goalName, NAME_MAX),
    goal_amount: b.goalAmount ?? null,
    updated_at: b.updatedAt || new Date().toISOString(),
  };
}
/** The row as a server without migration 0019 accepts it. */
export function budgetRowWithoutKind(row: BudgetRow): BudgetRow {
  const rest: BudgetRow = { ...row };
  delete rest.kind;
  delete rest.plan_id;
  delete rest.goal_name;
  delete rest.goal_amount;
  return rest;
}

export interface ReminderRow {
  id: string; user_id: string; transaction_id: string; remind_at: string; status: string; sent_at: string | null;
  updated_at: string;
}
export function reminderFromRow(row: ReminderRow): Reminder {
  return {
    id: row.id, transactionId: row.transaction_id, remindAt: row.remind_at,
    status: row.status as Reminder['status'], sentAt: row.sent_at ?? undefined,
    updatedAt: row.updated_at,
  };
}
export function reminderToRow(userId: string, r: Reminder): ReminderRow {
  return {
    id: r.id, user_id: userId, transaction_id: r.transactionId, remind_at: r.remindAt,
    status: r.status, sent_at: r.sentAt ?? null,
    updated_at: r.updatedAt || new Date().toISOString(),
  };
}
