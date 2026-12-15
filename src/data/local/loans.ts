/** Préstamos on this device (docs/PRESTAMOS.md); they travel through sync like trips. */
import { useLiveQuery } from 'dexie-react-hooks';
import { LOAN_PREFIX, type ISODate, type Transaction } from '@/domain/types';
import { fromPocketOf, loanBackRow, loanOutId, loanOutRow, loanPaymentRow } from '@/domain/loans/loans';
import type { Loan } from '@/features/loans/types';
import { nowISO } from '@/lib/todayISO';
import { db } from '../db';
import { localRepository } from './localRepository';
import { requestSyncSoon } from '../sync/useCloudSync';

const NONE: never[] = [];

/** Live loans (not deleted). */
export function useLoans(): Loan[] | undefined {
  return useLiveQuery(async () => (await db.loans.toArray()).filter((l) => !l.deletedAt), []);
}

/** Every `loan:` movement, cancelled ones too (the domain functions skip those). */
export function useLoanRows(): Transaction[] {
  return useLiveQuery(() => db.transactions.where('id').startsWith(LOAN_PREFIX).toArray(), []) ?? NONE;
}

/**
 * Saves the loan. `moveMoney` (only when creating): write its own money as a
 * movement. Editing keeps that movement in step with the amount and date.
 * The movements are written straight to the table, not through
 * saveTransaction: "Préstamo a Juan" shouldn't feed the concept autofill.
 */
export async function saveLoan(
  draft: Omit<Loan, 'createdAt' | 'updatedAt'> & { createdAt?: string },
  { moveMoney, concept }: { moveMoney: boolean; concept: string },
): Promise<Loan> {
  const now = nowISO();
  const loan: Loan = { ...draft, createdAt: draft.createdAt ?? now, updatedAt: now };
  await db.transaction('rw', [db.loans, db.transactions], async () => {
    await db.loans.put(loan);
    const prev = await db.transactions.get(loanOutId(loan.id));
    if (prev ? prev.status !== 'cancelled' : moveMoney) await db.transactions.put(loanOutRow(loan, concept, now, prev));
  });
  requestSyncSoon();
  return loan;
}

/**
 * A payment back. `toPocket` (loans lent from a pocket; Root 2026-12-15:
 * asked on each payment, the pocket by default): it goes back to that pocket.
 */
export async function addLoanPayment(loan: Loan, amount: number, date: ISODate, concept: string, { toPocket = false, backConcept = concept } = {}): Promise<void> {
  const row = loanPaymentRow(loan, amount, date, concept, nowISO());
  const pocket = fromPocketOf(loan);
  await db.transactions.bulkPut(toPocket && pocket !== undefined ? [row, loanBackRow(row, pocket, backConcept)] : [row]);
  requestSyncSoon();
}

/** Undo a payment from the loan's sheet: the same as deleting it in Movimientos. */
export async function deleteLoanPayment(id: string): Promise<void> {
  await localRepository.deleteTransaction(id);
}

/**
 * Its movements stay (they were real money). Name and note are emptied now,
 * not in 180 days when the server purges the row (Ley 1581, mesa legal 2).
 */
export async function deleteLoan(id: string): Promise<void> {
  const now = nowISO();
  await db.loans.update(id, { deletedAt: now, updatedAt: now, person: '', note: undefined });
  requestSyncSoon();
}
