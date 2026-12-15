/**
 * Préstamos (docs/PRESTAMOS.md): what is left of a loan, worked out from the
 * movements that paid it back. Pure functions: the screens only read.
 */
import { LOAN_PREFIX, SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '../types';
import { clampDay, parseISO, shiftMonth, toISO } from '../dates';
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
  /** What has to come back in all: the loan, plus its interest when it has rate and term. */
  total: number;
  /** Never below 0. */
  left: number;
  /** Paid beyond the loan (an edit in Movimientos): shown, never a negative "left". */
  over: number;
  settled: boolean;
}

export function loanState(loan: Loan, txs: Transaction[]): LoanState {
  const paid = loanPayments(loan, txs).reduce((s, t) => s + t.amount, 0);
  const total = loanPlan(loan)?.total ?? loan.amount;
  return { paid, total, left: Math.max(0, total - paid), over: Math.max(0, paid - total), settled: paid >= total };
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
  // Lent from a pocket: the pocket pays it (VIAJES' fundedAmount), so Mis
  // ahorros goes down and Te queda doesn't. Apps since 1.30 already read it.
  const fromPocket = fromPocketOf(loan);
  return {
    ...prev,
    ...(fromPocket !== undefined ? { pocketId: fromPocket, fundedAmount: loan.amount } : {}),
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

/** The pocket a Me deben loan came from (null = Sin asignar); undefined = from your disponible. */
export function fromPocketOf(loan: Pick<Loan, 'direction' | 'pocketId'>): string | null | undefined {
  return loan.direction === 'lent' ? loan.pocketId : undefined;
}

/** The id of the row that puts a payment back in the pocket the loan came from. */
export const loanBackId = (paymentId: string) => `${paymentId}:sav`;

/**
 * A payment back on a loan lent from a pocket can go back to that pocket
 * (Root, 2026-12-15, asked on each payment): beside the income, an "Ingresar" (Ahorro, that pocket)
 * of the same amount. Te queda nets to zero, the pocket and Mis ahorros go up.
 * It's an expense, so loanPayments (incomes, for Me deben) never counts it.
 */
export function loanBackRow(payment: Transaction, pocketId: string | null, concept: string): Transaction {
  return {
    ...payment,
    id: loanBackId(payment.id),
    type: 'expense',
    concept,
    categoryId: SAVINGS_CATEGORY_ID,
    pocketId,
  };
}

/** wa.me with the text ready; the person picks the contact (no phone number is stored). */
export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Rate (%) as a monthly fraction. E.A. becomes its equivalent month: (1 + EA)^(1/12) − 1. */
export function monthlyRate(rate: number, kind: Loan['rateKind'] = 'monthly'): number {
  const r = rate / 100;
  return kind === 'yearly' ? (1 + r) ** (1 / 12) - 1 : r;
}

export interface LoanPlan {
  /** Interest of one month on the whole loan (rate given, else 0). */
  monthlyInterest: number;
  /** With a term: the fixed monthly installment (without interest the last one absorbs the rounding). */
  installment?: number;
  /** With a term: everything paid back, and the interest inside it. */
  total?: number;
  interest?: number;
}

/**
 * Rate and term (both optional). With both, a fixed installment like a bank
 * (French system: interest on what's still owed). Term without rate: the loan
 * split in equal parts. Rate without term: only the monthly interest, since
 * the total can't be known. Whole units, like every amount.
 */
export function loanPlan(loan: Pick<Loan, 'amount' | 'rate' | 'rateKind' | 'months'>): LoanPlan | null {
  const { amount, months } = loan;
  const i = loan.rate ? monthlyRate(loan.rate, loan.rateKind) : 0;
  if (!months && !i) return null;
  const monthlyInterest = Math.round(amount * i);
  if (!months) return { monthlyInterest };
  const exact = i > 0 ? (amount * i) / (1 - (1 + i) ** -months) : amount / months;
  // Every installment rounded to whole units, the same each month (what people
  // agree on); without interest the last one takes the remainder (300.000 / 7).
  const installment = Math.round(exact);
  const total = i > 0 ? installment * months : amount;
  return { monthlyInterest, installment, total, interest: total - amount };
}

export interface LoanInstallment { n: number; date: ISODate; amount: number; done: boolean }

/** One month after the loan, then each month on the same day (clamped to short months). */
export function loanSchedule(loan: Loan, paid: number): LoanInstallment[] {
  const plan = loanPlan(loan);
  if (!plan?.installment || !loan.months || plan.total === undefined) return [];
  const start = parseISO(loan.date);
  let sum = 0;
  return Array.from({ length: loan.months }, (_, k) => {
    const n = k + 1;
    const amount = n === loan.months ? plan.total! - plan.installment! * (loan.months! - 1) : plan.installment!;
    sum += amount;
    const { y, m } = shiftMonth(start.y, start.m, n);
    return { n, date: toISO({ y, m, d: clampDay(y, m, start.d) }), amount, done: paid >= sum };
  });
}
