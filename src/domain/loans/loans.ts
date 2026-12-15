/**
 * Préstamos (docs/PRESTAMOS.md): what is left of a loan, worked out from the
 * movements that paid it back. Pure functions: the screens only read.
 */
import { LOAN_PREFIX, type ISODate, type Transaction } from '../types';
import type { Loan, LoanDirection } from '@/features/loans/types';

/** The id of the movement for the loan's own money (when it left or came into yours). */
export const loanOutId = (loanId: string) => `${LOAN_PREFIX}${loanId}:out`;

/**
 * A payment's id: time plus a random tail, so two phones offline never
 * write the same id (a counter would, and the last write would eat a payment).
 */
export function loanPaymentId(loanId: string, now: string, random: () => number = Math.random): string {
  const tail = Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0');
  return `${LOAN_PREFIX}${loanId}:${Date.parse(now).toString(36)}${tail}`;
}

/** The movements of a loan that paid it back: not its own money, not cancelled, the right way round. */
export function loanPayments(loan: Pick<Loan, 'id' | 'direction'>, txs: Transaction[]): Transaction[] {
  const prefix = `${LOAN_PREFIX}${loan.id}:`;
  const type = loan.direction === 'lent' ? 'income' : 'expense';
  return txs
    .filter((t) => t.id.startsWith(prefix) && t.id !== loanOutId(loan.id) && t.status !== 'cancelled' && t.type === type)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export interface LoanState {
  paid: number;
  /** Never below 0. */
  left: number;
  /** Paid beyond the loan (an edit in Movimientos): shown, never a negative "left". */
  over: number;
  settled: boolean;
}

export function loanState(loan: Loan, txs: Transaction[]): LoanState {
  const paid = loanPayments(loan, txs).reduce((s, t) => s + t.amount, 0);
  return { paid, left: Math.max(0, loan.amount - paid), over: Math.max(0, paid - loan.amount), settled: paid >= loan.amount };
}

/** What is still owed one way: Me deben ('lent') or Debo ('borrowed'). */
export function totalLeft(loans: Loan[], txs: Transaction[], direction: LoanDirection): number {
  return loans.filter((l) => l.direction === direction && !l.deletedAt).reduce((s, l) => s + loanState(l, txs).left, 0);
}

/** Open first (soonest due first, no date after), settled last. */
export function sortLoans(loans: Loan[], txs: Transaction[]): Loan[] {
  const key = (l: Loan) => [loanState(l, txs).settled ? 1 : 0, l.dueDate ?? '9999-12-31', l.date] as const;
  return [...loans].sort((a, b) => {
    const x = key(a); const y = key(b);
    return x[0] - y[0] || x[1].localeCompare(y[1]) || y[2].localeCompare(x[2]);
  });
}

/**
 * The movement for a loan's own money: an expense when you lent it (it left
 * your money), an income when you borrowed it (it came in). Always paid: the
 * cuadre and the cash wallet only count paid rows (mesa 2026-12-15, F1).
 */
export function loanOutRow(loan: Loan, concept: string, now: string, prev?: Transaction): Transaction {
  return {
    ...prev,
    id: loanOutId(loan.id),
    type: loan.direction === 'lent' ? 'expense' : 'income',
    concept: prev?.concept ?? concept,
    amount: loan.amount,
    date: loan.date,
    categoryId: prev?.categoryId ?? null,
    paymentMethodId: prev?.paymentMethodId ?? null,
    status: 'paid',
    quincenaKey: prev?.quincenaKey ?? null,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
}

/** A payment back: income when they pay you, expense when you pay. */
export function loanPaymentRow(loan: Loan, amount: number, date: ISODate, concept: string, now: string, id = loanPaymentId(loan.id, now)): Transaction {
  return {
    id,
    type: loan.direction === 'lent' ? 'income' : 'expense',
    concept, amount, date,
    categoryId: null, paymentMethodId: null, status: 'paid', quincenaKey: null,
    createdAt: now, updatedAt: now,
  };
}

/** wa.me with the text ready; the person picks the contact (no phone number is stored). */
export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
