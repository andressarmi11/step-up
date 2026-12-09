/**
 * Ticking a card purchase where its statement is paid (Movimientos, Root's
 * D2, 2026-11-23): the LAST pending purchase of a statement closes it, so
 * the app asks which account the payment left, like "Marcar pagado" in
 * Tarjetas (D11 a). The ones before it are ticked without asking.
 *
 * The payment is always what the statement still owes (audit 2026-12-05,
 * FIN-1/FIN-5): its whole total, net of refunds and of a partial payment's
 * credit, less the "Pago tarjeta" rows already recorded for it. Purchases
 * ticked one by one earlier don't make it smaller, and paying again after
 * unticking one doesn't record the money twice.
 */
import { cardPaymentKey, type ISODate, type Transaction } from '../types';
import { cardAmount } from './availableCredit';

export interface ClosedStatement {
  cardId: string;
  paymentDate: ISODate;
  /** What the statement still owes: the amount of its "Pago tarjeta" movement. */
  amount: number;
}

/** The statement's rows that aren't cancelled. */
function statementRows(cardId: string, paymentDate: ISODate, all: readonly Transaction[]): Transaction[] {
  return all.filter((t) => t.paymentMethodId === cardId && t.cyclePaymentDate === paymentDate && t.status !== 'cancelled');
}

/** The statement's total less the card payments already recorded for it. */
export function statementOwed(cardId: string, paymentDate: ISODate, all: readonly Transaction[]): number {
  const key = `${cardId}:${paymentDate}`;
  let owed = 0;
  for (const t of all) {
    if (t.status === 'cancelled') continue;
    if (cardPaymentKey(t) === key) owed -= t.amount;
    else if (t.paymentMethodId === cardId && t.cyclePaymentDate === paymentDate) owed += cardAmount(t);
  }
  return Math.max(0, owed);
}

/** null unless ticking `tx` paid leaves its statement with nothing pending and money still owed. */
export function closesStatement(tx: Transaction, all: readonly Transaction[]): ClosedStatement | null {
  if (tx.status === 'paid' || tx.status === 'cancelled') return null;
  return closedBySelection([tx], all)[0] ?? null;
}

/**
 * The statements that marking `selected` paid leaves with nothing pending
 * and money still owed ("Marcar pagados" on a selection, FIN-4): each one
 * gets its "Pago tarjeta" from the account the user picks.
 */
export function closedBySelection(selected: readonly Transaction[], all: readonly Transaction[]): ClosedStatement[] {
  const ticking = new Set(selected.filter((t) => t.status !== 'paid' && t.status !== 'cancelled').map((t) => t.id));
  const rows = all.some((t) => ticking.has(t.id)) ? all : [...all, ...selected.filter((t) => ticking.has(t.id))];
  const seen = new Set<string>();
  const out: ClosedStatement[] = [];
  for (const tx of selected) {
    const cardId = tx.paymentMethodId;
    const paymentDate = tx.cyclePaymentDate;
    if (!ticking.has(tx.id) || !cardId || !paymentDate || seen.has(`${cardId}:${paymentDate}`)) continue;
    seen.add(`${cardId}:${paymentDate}`);
    if (statementRows(cardId, paymentDate, rows).some((t) => t.status !== 'paid' && !ticking.has(t.id))) continue;
    const amount = statementOwed(cardId, paymentDate, rows);
    if (amount > 0) out.push({ cardId, paymentDate, amount });
  }
  return out;
}

/**
 * Two phones offline paying the same statement (audit 2026-12-05, BE-6):
 * each writes its own "Pago tarjeta" and the sync brings both. When the live
 * payments of one statement add up to more than it charged, the oldest ones
 * stay and the rest are the repeat: their ids, to cancel. Oldest by
 * createdAt (then id), so every device picks the same one. One payment
 * alone is never touched, nor partial payments that fit in the statement.
 * Only a twin is a repeat (Root's D7, audit 2026-12-09 BE-1): the same amount
 * written less than 24 h apart. Two real payments that later exceed a
 * lowered statement both stay: the bank match shows the difference.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
function isTwin(a: Transaction, b: Transaction): boolean {
  return Math.abs(a.amount - b.amount) < 0.5 && Math.abs(Date.parse(a.createdAt) - Date.parse(b.createdAt)) < DAY_MS;
}

export function repeatedCardPayments(all: readonly Transaction[]): string[] {
  const total = new Map<string, number>();
  const payments = new Map<string, Transaction[]>();
  for (const t of all) {
    if (t.status === 'cancelled') continue;
    const key = cardPaymentKey(t);
    if (key) payments.set(key, [...(payments.get(key) ?? []), t]);
    else if (t.paymentMethodId && t.cyclePaymentDate) {
      const k = `${t.paymentMethodId}:${t.cyclePaymentDate}`;
      total.set(k, (total.get(k) ?? 0) + cardAmount(t));
    }
  }
  const out: string[] = [];
  for (const [key, rows] of payments) {
    if (rows.length < 2) continue;
    rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    const charged = Math.max(0, total.get(key) ?? 0);
    let paid = rows[0]!.amount;
    const kept = [rows[0]!];
    for (const row of rows.slice(1)) {
      if (paid + row.amount > charged + 0.5 && kept.some((k) => isTwin(k, row))) out.push(row.id);
      else { paid += row.amount; kept.push(row); }
    }
  }
  return out;
}
