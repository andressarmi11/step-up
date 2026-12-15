/**
 * Préstamos (docs/PRESTAMOS.md): money lent to or borrowed from a person who
 * has no Step up account. Not a shared account (no group, no members) and not
 * a card. The loan keeps who, how much and when; what was paid back lives in
 * Movimientos as rows with ids `loan:<loan id>:…` (see LOAN_PREFIX).
 */
import type { ISODate } from '@/domain/types';

/** 'lent' = Me deben (you lent it) · 'borrowed' = Debo (they lent it to you). */
export type LoanDirection = 'lent' | 'borrowed';

/** How the rate is given: per month, or effective per year (E.A., how banks say it in Colombia). */
export type LoanRateKind = 'monthly' | 'yearly';

/** Where a payment back on a loan lent from a pocket goes (Root, 2026-12-15). */
export type LoanBackTo = 'ask' | 'pocket' | 'balance';

export interface Loan {
  id: string;
  direction: LoanDirection;
  /** Who: a first name is enough. Emptied when the loan is deleted (Ley 1581). */
  person: string;
  /** Whole units of the main currency, > 0. */
  amount: number;
  /** The day of the loan. */
  date: ISODate;
  /** When they said they'd pay (Me deben) or you said you would (Debo). */
  dueDate?: ISODate;
  note?: string;
  /** Interest rate in percent (2 = 2 %), optional. Per month or effective per year (E.A.), see rateKind. */
  rate?: number;
  /** 'monthly' (default) or 'yearly' = efectiva anual. */
  rateKind?: LoanRateKind;
  /** Term in months, optional. With it the loan has fixed monthly installments. */
  months?: number;
  /**
   * Me deben only: lent from a savings pocket (null = Sin asignar) instead of
   * your disponible. Missing = from your disponible. Set when creating.
   */
  pocketId?: string | null;
  /** Loans from a pocket: where payments back go. 'ask' (default) asks on each one. */
  backTo?: LoanBackTo;
  createdAt: string;
  updatedAt: string;
  /** Deleted loans stay as rows so the deletion syncs. */
  deletedAt?: string;
}
