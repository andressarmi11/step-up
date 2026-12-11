/**
 * Shared accounts (docs/COMPARTIDAS.md). The cloud is the source of truth
 * (migration 0022); these are its rows as the app reads them. Money is an
 * integer in the account's currency, dates are 'YYYY-MM-DD'.
 */
import type { ISODate, Id } from '../types';

export type SharedGroupType = 'hogar' | 'viaje' | 'comida' | 'salida' | 'otro';
export type SplitMode = 'equal' | 'pct' | 'exact';
export type MemberStatus = 'pending' | 'active' | 'left';
export type SettleMethod = 'transfer' | 'cash' | 'nequi';
export type SharedFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';
/**
 * What a shared movement is (migration 0035): an expense or a saving left
 * whoever paid it, so the others owe them their part; an income or money
 * taken out of savings reached whoever received it, so they owe the
 * others theirs.
 */
export type SharedKind = 'expense' | 'income' | 'saving' | 'withdrawal';
export const SHARED_KINDS: SharedKind[] = ['expense', 'income', 'saving', 'withdrawal'];

/** +1 when it left whoever paid it (expense, saving), -1 when it reached them (income, withdrawal). */
export function kindSign(kind: SharedKind | undefined): 1 | -1 {
  return kind === 'income' || kind === 'withdrawal' ? -1 : 1;
}

export const GROUP_TYPES: SharedGroupType[] = ['hogar', 'viaje', 'comida', 'salida', 'otro'];
export const SETTLE_METHODS: SettleMethod[] = ['transfer', 'cash', 'nequi'];
export const SHARED_FREQUENCIES: SharedFrequency[] = ['weekly', 'biweekly', 'monthly', 'yearly'];

/**
 * Where someone receives a payment. In Colombia: an account (savings/checking),
 * a digital wallet or a Bre-B key. Abroad: a bank account (IBAN/number + SWIFT),
 * PayPal or Wise.
 */
export type PayAccountType = 'savings' | 'checking' | 'wallet' | 'key' | 'intl' | 'paypal' | 'wise';
export type PayScope = 'national' | 'international';
export const NATIONAL_PAY_TYPES: PayAccountType[] = ['savings', 'checking', 'wallet', 'key'];
export const INTERNATIONAL_PAY_TYPES: PayAccountType[] = ['intl', 'paypal', 'wise'];
export const PAY_ACCOUNT_TYPES: PayAccountType[] = [...NATIONAL_PAY_TYPES, ...INTERNATIONAL_PAY_TYPES];
/** How many accounts each person can list (Settings.payAccounts, migration 0036). */
export const MAX_PAY_ACCOUNTS = 5;

export const payScope = (type: PayAccountType): PayScope => (INTERNATIONAL_PAY_TYPES.includes(type) ? 'international' : 'national');

/**
 * One of the accounts a member saves (Settings.payAccounts, migration 0036;
 * the first national one is also Settings.payInfo, migration 0028) so the
 * others in their shared accounts know where to send a payment. Only
 * members of a shared account they belong to see them.
 */
export interface PayInfo {
  /** The bank or wallet; PayPal/Wise for those. */
  bank: string;
  accountType: PayAccountType;
  /** The account number (or IBAN), the key when 'key', the e-mail for PayPal/Wise. */
  number: string;
  /** Only on international bank accounts. */
  swift?: string;
}

const PROVIDER: Partial<Record<PayAccountType, string>> = { paypal: 'PayPal', wise: 'Wise' };

/** Trimmed and bounded, or null when there's nothing usable (both bank and number are needed). */
export function cleanPayInfo(p: Partial<PayInfo> | null | undefined): PayInfo | null {
  const accountType = PAY_ACCOUNT_TYPES.includes(p?.accountType as PayAccountType) ? p!.accountType! : 'savings';
  const bank = (PROVIDER[accountType] ?? (p?.bank ?? '').trim()).slice(0, 40);
  const number = (p?.number ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const swift = accountType === 'intl' ? (p?.swift ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11) : '';
  if (!bank || !number) return null;
  return swift ? { bank, accountType, number, swift } : { bank, accountType, number };
}

/** The usable ones, without repeats, at most MAX_PAY_ACCOUNTS. */
export function cleanPayAccounts(list: unknown): PayInfo[] {
  const out: PayInfo[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const p = cleanPayInfo({
      bank: String(r.bank ?? ''), accountType: String(r.accountType ?? r.account_type ?? '') as PayAccountType,
      number: String(r.number ?? ''), swift: r.swift ? String(r.swift) : undefined,
    });
    if (p && !out.some((o) => o.accountType === p.accountType && o.number === p.number)) out.push(p);
  }
  return out.slice(0, MAX_PAY_ACCOUNTS);
}

/** The categories offered for a shared expense (keys of the seeded ones, cat-<key>). */
export const SHARED_CATEGORY_KEYS = [
  'alimentacion', 'hogar', 'transporte', 'viajes', 'entretenimiento', 'salud', 'servicios', 'compras', 'otros',
] as const;

export interface SharedMember {
  id: Id;
  /** null while the invitation is pending and nobody has claimed it. */
  userId: string | null;
  /** Only on pending invitations by e-mail: the address it was sent to. */
  email: string | null;
  displayName: string;
  role: 'admin' | 'member';
  status: MemberStatus;
  /** Where to pay them, when they saved it and are active (migrations 0028, 0036). */
  payAccounts: PayInfo[];
}

export interface SharedSplit {
  memberId: Id;
  amount: number;
  /** Only in 'pct' mode. */
  pct?: number | null;
}

export interface SharedExpense {
  id: Id;
  concept: string;
  categoryKey: string;
  /** The name of the category whoever wrote it down picked (migration 0024); null before it. */
  categoryName: string | null;
  /** In the account's currency. */
  amount: number;
  currency: string;
  /** What was typed when it was in another currency, and the day's rate it was converted with. */
  original: { currency: string; amount: number; rate: number } | null;
  /** The rule it came from, when it repeats. */
  recurringId: Id | null;
  /** Member id; null when the account itself paid or received it (its common fund: no parts, no debts). */
  paidBy: Id | null;
  /** 'expense' when missing (before migration 0035). */
  kind?: SharedKind;
  splitMode: SplitMode;
  date: ISODate;
  createdAt: string;
  splits: SharedSplit[];
  /** This user wrote it down, so they can edit it (migration 0032). */
  mine?: boolean;
  /** The user id of whoever wrote it down (migration 0039): only they delete it. */
  createdBy?: string | null;
}

/** A shared expense that repeats (migration 0024). Only active ones come down. */
export interface SharedRecurring {
  id: Id;
  concept: string;
  frequency: SharedFrequency;
  startDate: ISODate;
  /** When the next one gets written. */
  nextDate: ISODate;
  /**
   * What the next ones will be written with (migration 0039): the coming
   * times are drawn from it, not from the last one written, which may have
   * been edited on its own. Missing on an older server.
   */
  template?: Pick<SharedExpense, 'concept' | 'categoryKey' | 'categoryName' | 'amount' | 'currency' | 'paidBy' | 'splitMode' | 'kind' | 'splits'>;
  /** This user created it, so they can change it from now on (migration 0039). */
  mine?: boolean;
}

export interface SharedSettlement {
  id: Id;
  /** Member ids: `from` paid `to`. */
  from: Id;
  to: Id;
  amount: number;
  currency: string;
  method: SettleMethod;
  date: ISODate;
  createdAt: string;
  /** Only valid with the debts simplified (migration 0039): turning that off would leave crossed debts. */
  simplified?: boolean;
}

export interface SharedGroup {
  id: Id;
  name: string;
  type: SharedGroupType;
  currency: string;
  inviteCode: string;
  createdAt: string;
  /** This user's member id in the group. */
  meId: Id;
  members: SharedMember[];
  expenses: SharedExpense[];
  recurring: SharedRecurring[];
  settlements: SharedSettlement[];
  /** "Simplificar deudas" is on: Saldos shows the fewest payments (migration 0032). */
  simplifyDebts?: boolean;
  /**
   * "Todo en una moneda" (migration 0033): with the account simplified,
   * everything owed is converted to this currency at `settleRates` (how
   * many units of it one unit of each other currency is worth), fixed on
   * the day it was turned on (`settleSince`). Null: each currency apart.
   */
  settleCurrency?: string | null;
  settleRates?: Record<string, number>;
  settleSince?: string | null;
  /**
   * The day of the month the account settles up (migration 0055): what's
   * owed with it falls on that day in each member's finances. Null: any
   * time (it falls on the member's next pay day).
   */
  settleDay?: number | null;
  /**
   * Its freezes (migration 0069), newest first; `to` null = frozen now.
   * The days strictly between `from` and `to` are frozen: what falls on
   * them never counts (it comes apart, in `dormant`).
   */
  freezes?: SharedFreeze[];
  /** What falls on frozen days: shown, never counted. */
  dormant?: SharedDormant[];
}

export interface SharedFreeze {
  id: Id;
  from: ISODate;
  /** null while it's still frozen. */
  to: ISODate | null;
  /** Member ids; null once that member's account is gone. */
  frozenBy: Id | null;
  thawedBy: Id | null;
}

/** A movement dated on a frozen day (migration 0069): it doesn't count for anyone. */
export type SharedDormant = Pick<SharedExpense, 'id' | 'concept' | 'amount' | 'currency' | 'paidBy' | 'date' | 'kind' | 'mine'>;

/** Frozen now: nothing can be written down, edited or deleted. */
export function frozenSince(group: Pick<SharedGroup, 'freezes'>): ISODate | null {
  return group.freezes?.find((f) => f.to === null)?.from ?? null;
}

/** An invitation waiting for this user (by e-mail or as a contact). */
export interface SharedInvite {
  memberId: Id;
  groupId: Id;
  groupName: string;
  groupType: SharedGroupType;
  inviterName: string;
  memberCount: number;
}

export interface SharedSnapshot {
  groups: SharedGroup[];
  invites: SharedInvite[];
}
