/**
 * Préstamos (docs/PRESTAMOS.md): money lent to or borrowed from a person who
 * has no Step up account. Not a shared account (no group, no members) and not
 * a card. The loan keeps who, how much and when; what was paid back lives in
 * Movimientos as rows with ids `loan:<loan id>:…` (see LOAN_PREFIX).
 */
import type { ISODate } from '@/domain/types';

/** 'lent' = Me deben (you lent it) · 'borrowed' = Debo (they lent it to you). */
export type LoanDirection = 'lent' | 'borrowed';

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
  createdAt: string;
  updatedAt: string;
  /** Deleted loans stay as rows so the deletion syncs. */
  deletedAt?: string;
}
