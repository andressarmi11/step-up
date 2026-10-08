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

export const GROUP_TYPES: SharedGroupType[] = ['hogar', 'viaje', 'comida', 'salida', 'otro'];
export const SETTLE_METHODS: SettleMethod[] = ['transfer', 'cash', 'nequi'];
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
  amount: number;
  currency: string;
  /** Member id. */
  paidBy: Id;
  splitMode: SplitMode;
  date: ISODate;
  createdAt: string;
  splits: SharedSplit[];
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
  settlements: SharedSettlement[];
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
