/**
 * Shared accounts in the cloud (migration 0022, COMPARTIDAS.md). Every write
 * is an RPC the server validates; the read is one call, shared_snapshot.
 */
import type {
  MemberStatus, SettleMethod, SharedExpense, SharedFrequency, SharedGroup, SharedGroupType, SharedInvite, SharedKind, SharedMember,
  SharedRecurring, SharedSettlement, SharedSnapshot, SplitMode,
} from '@/domain/shared/types';
import { cleanPayAccounts, cleanPayInfo, SHARED_FREQUENCIES, SHARED_KINDS, type PayAccountType, type PayInfo } from '@/domain/shared/types';
import { getSupabase } from './client';

/** Why a write was refused, as the screens explain it (texts `shared.err.*`). */
export type SharedErrorCode =
  | 'unavailable' | 'offline' | 'not_member' | 'not_contact' | 'bad_split' | 'bad_payer' | 'bad_expense'
  | 'bad_settlement' | 'over_balance' | 'unsettled' | 'member_left' | 'not_creator' | 'simplified_payments' | 'no_rate' | 'bad_code' | 'no_invite' | 'too_many' | 'bad_name' | 'removed' | 'bad_member' | 'frozen' | 'unknown';

const KNOWN: SharedErrorCode[] = [
  'not_member', 'not_contact', 'bad_split', 'bad_payer', 'bad_expense', 'bad_settlement', 'over_balance',
  'unsettled', 'member_left', 'not_creator', 'simplified_payments', 'no_rate', 'bad_code', 'no_invite', 'too_many', 'bad_name',
  'removed', 'bad_member', 'frozen',
];

export class SharedError extends Error {
  constructor(public code: SharedErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'SharedError';
  }
}

/** Turns what PostgREST answered into one of our codes. */
export function sharedErrorCode(err: { code?: string; message?: string } | null | undefined): SharedErrorCode {
  if (!err) return 'unknown';
  const msg = err.message ?? '';
  const m = /shared:([a-z_]+)/.exec(msg);
  if (m && KNOWN.includes(m[1] as SharedErrorCode)) return m[1] as SharedErrorCode;
  // The function isn't there: the migration hasn't been applied yet.
  if (err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(msg)) return 'unavailable';
  if (/failed to fetch|network/i.test(msg)) return 'offline';
  return 'unknown';
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new SharedError('offline');
  const supabase = await getSupabase();
  let res: { data: unknown; error: { code?: string; message?: string } | null };
  try {
    res = await supabase.rpc(fn, args);
  } catch (e) {
    throw new SharedError('offline', e instanceof Error ? e.message : undefined);
  }
  if (res.error) throw new SharedError(sharedErrorCode(res.error), res.error.message);
  return res.data as T;
}

// ── Reading ────────────────────────────────────────────────────────────

type Json = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const arr = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : []);
const GROUP_TYPES: SharedGroupType[] = ['hogar', 'viaje', 'comida', 'salida', 'otro'];
const asType = (v: unknown): SharedGroupType => (GROUP_TYPES.includes(v as SharedGroupType) ? (v as SharedGroupType) : 'otro');

function member(j: Json): SharedMember {
  return {
    id: str(j.id),
    userId: j.user_id ? str(j.user_id) : null,
    email: j.email ? str(j.email) : null,
    displayName: str(j.display_name),
    role: j.role === 'admin' ? 'admin' : 'member',
    status: (['pending', 'active', 'left'].includes(str(j.status)) ? j.status : 'pending') as MemberStatus,
    payAccounts: payInfo(j.pay_info),
  };
}

/** shared_snapshot carries only the first national one (0028); shared_pay_accounts (0036) brings them all. */
function payInfo(v: unknown): PayInfo[] {
  if (!v || typeof v !== 'object') return [];
  const j = v as Json;
  const p = cleanPayInfo({ bank: str(j.bank), accountType: str(j.account_type) as PayAccountType, number: str(j.number) });
  return p ? [p] : [];
}

/** Every member's full list (member id → accounts), over what the snapshot had. */
export function withPayAccounts(snap: SharedSnapshot, json: unknown): SharedSnapshot {
  if (!json || typeof json !== 'object') return snap;
  const byMember = json as Json;
  for (const g of snap.groups) {
    for (const m of g.members) {
      const list = m.status === 'active' ? cleanPayAccounts(byMember[m.id]) : [];
      if (list.length) m.payAccounts = list;
    }
  }
  return snap;
}

function expense(j: Json): SharedExpense {
  const original = j.original_currency && num(j.original_amount) > 0 && num(j.fx_rate) > 0
    ? { currency: str(j.original_currency), amount: num(j.original_amount), rate: num(j.fx_rate) }
    : null;
  return {
    id: str(j.id), concept: str(j.concept), categoryKey: str(j.category_key),
    categoryName: j.category_name ? str(j.category_name) : null, amount: num(j.amount),
    currency: str(j.currency), original, recurringId: j.recurring_id ? str(j.recurring_id) : null,
    // null: the account's own fund paid or received it (migration 0035).
    paidBy: j.paid_by ? str(j.paid_by) : null,
    kind: (SHARED_KINDS.includes(str(j.kind) as SharedKind) ? j.kind : 'expense') as SharedKind, splitMode: (['equal', 'pct', 'exact'].includes(str(j.split_mode)) ? j.split_mode : 'exact') as SplitMode,
    date: str(j.date).slice(0, 10), createdAt: str(j.created_at),
    splits: arr(j.splits).map((s) => ({ memberId: str(s.member_id), amount: num(s.amount), pct: s.pct == null ? null : num(s.pct) })),
    mine: j.mine === true,
    createdBy: j.created_by ? str(j.created_by) : null,
  };
}

function recurring(j: Json): SharedRecurring {
  return {
    id: str(j.id), concept: str(j.concept),
    frequency: (SHARED_FREQUENCIES.includes(str(j.frequency) as SharedFrequency) ? j.frequency : 'monthly') as SharedFrequency,
    startDate: str(j.start_date).slice(0, 10), nextDate: str(j.next_date).slice(0, 10),
    // Migration 0039: what the next ones will be written with.
    ...(num(j.amount) > 0 ? {
      template: {
        concept: str(j.concept), categoryKey: str(j.category_key), categoryName: j.category_name ? str(j.category_name) : null,
        amount: num(j.amount), currency: str(j.currency), paidBy: j.paid_by ? str(j.paid_by) : null,
        splitMode: (['equal', 'pct', 'exact'].includes(str(j.split_mode)) ? j.split_mode : 'exact') as SplitMode,
        kind: (SHARED_KINDS.includes(str(j.kind) as SharedKind) ? j.kind : 'expense') as SharedKind,
        splits: arr(j.splits).map((s) => ({ memberId: str(s.member_id), amount: num(s.amount), pct: s.pct == null ? null : num(s.pct) })),
      },
    } : {}),
    ...(j.mine === true ? { mine: true } : {}),
  };
}

function settlement(j: Json): SharedSettlement {
  return {
    id: str(j.id), from: str(j.from), to: str(j.to), amount: num(j.amount), currency: str(j.currency),
    method: (['transfer', 'cash', 'nequi'].includes(str(j.method)) ? j.method : 'transfer') as SettleMethod,
    date: str(j.date).slice(0, 10), createdAt: str(j.created_at),
    simplified: j.simplified === true,
  };
}

/** {"USD": 4000}: only positive numbers survive. */
function rates(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Json)) {
      const n = Number(x);
      if (/^[A-Z]{3}$/.test(k) && Number.isFinite(n) && n > 0) out[k] = n;
    }
  }
  return out;
}

export function snapshotFromJson(json: unknown): SharedSnapshot {
  const root = (json && typeof json === 'object' ? json : {}) as Json;
  const groups: SharedGroup[] = arr(root.groups).map((g) => ({
    id: str(g.id), name: str(g.name), type: asType(g.type), currency: str(g.currency) || 'COP',
    inviteCode: str(g.invite_code), createdAt: str(g.created_at), meId: str(g.me_id),
    members: arr(g.members).map(member),
    expenses: arr(g.expenses).map(expense),
    recurring: arr(g.recurring).map(recurring),
    settlements: arr(g.settlements).map(settlement),
    simplifyDebts: g.simplify_debts === true,
    settleCurrency: str(g.settle_currency) || null,
    settleRates: rates(g.settle_rates),
    settleSince: str(g.settle_since).slice(0, 10) || null,
    settleDay: typeof g.settle_day === 'number' && g.settle_day >= 1 && g.settle_day <= 31 ? g.settle_day : null,
    freezes: arr(g.freezes).map((f) => ({
      id: str(f.id), from: str(f.from).slice(0, 10), to: f.to ? str(f.to).slice(0, 10) : null,
      frozenBy: f.frozen_by ? str(f.frozen_by) : null, thawedBy: f.thawed_by ? str(f.thawed_by) : null,
    })),
    dormant: arr(g.dormant).map((e) => ({
      id: str(e.id), concept: str(e.concept), amount: num(e.amount), currency: str(e.currency) || str(g.currency) || 'COP',
      paidBy: e.paid_by ? str(e.paid_by) : null, date: str(e.date).slice(0, 10),
      kind: SHARED_KINDS.includes(e.kind as SharedKind) ? (e.kind as SharedKind) : 'expense', mine: e.mine === true,
    })),
  }));
  const invites: SharedInvite[] = arr(root.invites).map((i) => ({
    memberId: str(i.member_id), groupId: str(i.group_id), groupName: str(i.group_name), groupType: asType(i.group_type),
    inviterName: str(i.inviter_name), memberCount: num(i.member_count),
  }));
  return { groups, invites };
}

export async function fetchSharedSnapshot(): Promise<SharedSnapshot> {
  // Before migration 0036 there's no shared_pay_accounts: the snapshot's one account is enough.
  const [snap, accounts] = await Promise.all([
    rpc<unknown>('shared_snapshot'),
    rpc<unknown>('shared_pay_accounts').catch(() => null),
  ]);
  return withPayAccounts(snapshotFromJson(snap), accounts);
}

export interface InvitePreview { id: string; name: string; type: SharedGroupType; memberCount: number; alreadyMember: boolean }

export async function previewInvite(code: string): Promise<InvitePreview | null> {
  const j = await rpc<Json | null>('shared_preview', { p_code: code });
  if (!j) return null;
  return { id: str(j.id), name: str(j.name), type: asType(j.type), memberCount: num(j.member_count), alreadyMember: j.already_member === true };
}

// ── Writing ────────────────────────────────────────────────────────────

export function createGroup(input: {
  name: string; type: SharedGroupType; currency: string; displayName: string; contacts: string[];
}): Promise<string> {
  return rpc<string>('shared_create_group', {
    p_name: input.name, p_type: input.type, p_currency: input.currency, p_display_name: input.displayName,
    p_contacts: input.contacts,
  });
}

/** Everyone else joins with the account's link (/u/<code>); there's no email invite. */
export function inviteContact(groupId: string, userId: string): Promise<string> {
  return rpc<string>('shared_invite', { p_group: groupId, p_contact: userId });
}

export function joinByCode(code: string, displayName: string): Promise<string> {
  return rpc<string>('shared_join', { p_code: code, p_display_name: displayName });
}

export function answerInvite(memberId: string, accept: boolean, displayName: string): Promise<string> {
  return rpc<string>('shared_answer_invite', { p_member: memberId, p_accept: accept, p_display_name: displayName });
}

export function addExpense(input: {
  /** null: the account's own fund paid or received it (no splits). */
  groupId: string; concept: string; categoryKey: string; categoryName?: string; amount: number; paidBy: string | null;
  mode: SplitMode; date: string;
  splits: Array<{ memberId: string; amount: number; pct?: number }>;
  /** The currency it was typed in, when it isn't the account's: amount and splits are in it (migration 0029). */
  currency?: string;
  repeat?: SharedFrequency;
  /** Migration 0035; an expense when missing. */
  kind?: SharedKind;
}): Promise<string> {
  // Migration 0035: the one that knows the type and the account's own fund.
  return rpc<string>('shared_add_movement', {
    p_group: input.groupId, p_concept: input.concept, p_category_key: input.categoryKey, p_amount: input.amount,
    p_paid_by: input.paidBy, p_split_mode: input.mode, p_date: input.date,
    p_splits: input.splits.map((s) => ({ member_id: s.memberId, amount: s.amount, ...(s.pct != null ? { pct: s.pct } : {}) })),
    // Only what's set: a server still on 0022 takes the call as before.
    ...(input.categoryName ? { p_category_name: input.categoryName } : {}),
    ...(input.currency ? { p_currency: input.currency } : {}),
    ...(input.repeat ? { p_repeat: input.repeat } : {}),
    p_kind: input.kind ?? 'expense',
  });
}

/** Rewrites a movement its creator wrote down (migrations 0032 and 0035): amount and splits in `currency`. */
export function editExpense(input: {
  expenseId: string; concept: string; categoryKey: string; categoryName?: string; amount: number; paidBy: string | null;
  mode: SplitMode; date: string; currency: string; kind?: SharedKind;
  splits: Array<{ memberId: string; amount: number; pct?: number }>;
}): Promise<string> {
  const args = {
    p_expense: input.expenseId, p_concept: input.concept, p_category_key: input.categoryKey, p_amount: input.amount,
    p_paid_by: input.paidBy, p_split_mode: input.mode, p_date: input.date, p_currency: input.currency,
    p_splits: input.splits.map((s) => ({ member_id: s.memberId, amount: s.amount, ...(s.pct != null ? { pct: s.pct } : {}) })),
    p_category_name: input.categoryName ?? null,
  };
  return rpc<string>('shared_edit_movement', { ...args, p_kind: input.kind ?? 'expense' });
}

/** Changes a repeating movement from now on (migration 0039): the ones already written stay as they are. */
export function editRecurring(input: {
  recurringId: string; concept: string; categoryKey: string; categoryName?: string; amount: number; paidBy: string | null;
  mode: SplitMode; currency: string; kind?: SharedKind;
  splits: Array<{ memberId: string; amount: number; pct?: number }>;
}): Promise<string> {
  return rpc<string>('shared_edit_recurring', {
    p_recurring: input.recurringId, p_kind: input.kind ?? 'expense', p_concept: input.concept, p_category_key: input.categoryKey,
    p_amount: input.amount, p_paid_by: input.paidBy, p_split_mode: input.mode,
    p_splits: input.splits.map((s) => ({ member_id: s.memberId, amount: s.amount, ...(s.pct != null ? { pct: s.pct } : {}) })),
    p_category_name: input.categoryName ?? null, p_currency: input.currency,
  });
}

export async function setSimplifyDebts(groupId: string, on: boolean): Promise<true> {
  await rpc<void>('shared_set_simplify', { p_group: groupId, p_on: on });
  return true;
}

/** The day of the month the account settles up, or null for any time (migration 0055). */
export async function setSettleDay(groupId: string, day: number | null): Promise<true> {
  await rpc<void>('shared_set_settle_day', { p_group: groupId, p_day: day });
  return true;
}

/**
 * "Todo en una moneda" (migration 0033): converts what everyone owes to
 * `currency` at today's rates, fixed from then on. The same currency again
 * only adds the rate of a currency that didn't have one; null turns it off.
 */
export async function setSettleCurrency(groupId: string, currency: string | null): Promise<true> {
  await rpc<void>('shared_set_settle_currency', { p_group: groupId, p_currency: currency });
  return true;
}

/**
 * Freezes the account for everyone (migration 0069), or thaws it, from
 * `today` (the phone's day: the server's runs five hours ahead).
 */
export async function setFrozen(groupId: string, frozen: boolean, today: string): Promise<true> {
  await rpc<void>(frozen ? 'shared_freeze' : 'shared_thaw', { p_group: groupId, p_today: today });
  return true;
}

/** Stops a repeating expense: the ones already written stay. */
export async function stopRecurring(recurringId: string): Promise<true> {
  await rpc<void>('shared_stop_recurring', { p_recurring: recurringId });
  return true;
}

/** Writes the repeating expenses whose day has come (idempotent on the server). */
export async function materializeRecurring(today: string): Promise<number> {
  return rpc<number>('shared_materialize', { p_today: today });
}

/** true once done (the RPC itself returns nothing, which reads as null). */
export async function deleteExpense(expenseId: string): Promise<true> {
  await rpc<void>('shared_delete_expense', { p_expense: expenseId });
  return true;
}

export function settle(input: {
  groupId: string; from: string; to: string; amount: number; method: SettleMethod; date: string;
  /** Each currency is settled on its own (migration 0029); the account's when left out. */
  currency?: string;
}): Promise<string> {
  return rpc<string>('shared_settle', {
    p_group: input.groupId, p_from: input.from, p_to: input.to, p_amount: input.amount, p_method: input.method, p_date: input.date,
    ...(input.currency ? { p_currency: input.currency } : {}),
  });
}

export async function leaveGroup(groupId: string): Promise<true> {
  await rpc<void>('shared_leave', { p_group: groupId });
  return true;
}

/** Takes someone else out of the account, same settled-up rule as leaving (migration 0058). */
export async function removeMember(groupId: string, memberId: string): Promise<true> {
  await rpc<void>('shared_remove_member', { p_group: groupId, p_member: memberId });
  return true;
}

/** A new invite link; the old one stops working (migration 0058). */
export function regenerateInviteCode(groupId: string): Promise<string> {
  return rpc<string>('shared_regenerate_code', { p_group: groupId });
}
