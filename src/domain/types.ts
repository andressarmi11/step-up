import { SYSTEM_CONCEPTS } from '../i18n/concepts';
/**
 * Domain types. This folder does NOT import React or Supabase.
 *
 * Hard rules:
 *  - Money is always an integer (pesos). Never a float.
 *  - Business dates are 'YYYY-MM-DD' strings, never a Date with a time.
 *    This stops a purchase made at 11pm on the 15th from landing in the
 *    wrong cycle because of timezone (Colombia = UTC-5).
 */

import type { PayInfo } from './shared/types';

export type ISODate = string; // 'YYYY-MM-DD'
export type Id = string;

export type TransactionType = 'income' | 'expense';
export type TransactionStatus = 'paid' | 'pending' | 'scheduled' | 'cancelled';
export type PaymentMethodType = 'debit' | 'credit' | 'cash' | 'transfer';
export type CardNetwork = 'visa' | 'mc' | 'amex';
/** The card's finish in Métodos de pago (migration 0045). */
export type CardColor = 'indigo' | 'graphite' | 'wine' | 'green' | 'blue' | 'black' | 'gold';
export type Frequency = 'monthly' | 'biweekly' | 'weekly' | 'yearly' | 'custom';

/** E.g.: '2026-09-Q1' (the 10th-of-the-month payday) | '2026-09-Q2' (the 25th) */
export type PeriodKey = string;

/**
 * When to remind about a transaction. Either N days before at a fixed time,
 * or the same day: some hours/minutes before its time, or at an exact time.
 * Same shape for the general setting and for a single transaction's override.
 */
export interface ReminderRule {
  mode: 'days' | 'sameDay';
  /** mode 'days': how many days before (1-7). */
  days: number;
  /** mode 'days': at what time, 'HH:MM'. */
  time: string;
  /** mode 'sameDay'. `value` is a number of hours/minutes, or 'HH:MM' for 'at'. */
  sameDay: { kind: 'hours' | 'minutes' | 'at'; value: number | string };
}

/**
 * Where a converted amount came from. `amount` stays the integer in the main
 * currency (Math.round(originalAmount * fxRate)), so no calculation changes;
 * these only remember the original to show it and to edit it.
 * All three together, or none (= main currency).
 */
export interface ForeignAmount {
  /** ISO 4217, e.g. 'USD'. */
  currency?: string;
  /** In whole units of `currency`. */
  originalAmount?: number;
  /** Units of the main currency per unit of `currency`. */
  fxRate?: number;
}

export type HomeView = 'summary' | 'list' | 'calendar';

export interface Settings {
  id: 'singleton';
  /** What they want to be called. Empty = not asked yet. */
  displayName: string;
  currency: string; // 'COP'
  locale: string; // 'es-CO'
  /**
   * The days of the month money comes in.
   *
   * THE NUMBER OF DAYS IS THE MODE: one = paid once a month, two =
   * fortnightly. There is no separate field saying "monthly" or
   * "fortnightly" that could contradict this list.
   *
   * Used to be a fixed tuple of two (quincenaStartDays), which is exactly
   * what ruled out monthly mode. See domain/period/period.ts.
   */
  payDays: number[];
  /** A pay day on a weekend or holiday moves to the business day before or after it (absent = it doesn't move). */
  payDayShift?: 'same' | 'before' | 'after';
  /**
   * The daily notices the server sends (migration 0063; absent = on):
   * "Tienes N movimientos por confirmar" at 10 a. m. and "¿Anotaste lo de
   * hoy?" at 8 p. m. Each only when it has something to say.
   */
  inboxDigest?: boolean;
  dailyNudge?: boolean;
  /** "Resumen del lunes" (migration 0072), 8 a. m. on Mondays. Missing = on. */
  weeklySummary?: boolean;
  /**
   * How Inicio shows the month's movements (1.37.0, migration 0064):
   * 'summary' = the cards and only what's left to pay (absent = this),
   * 'list' = the movements under "Puedes gastar hoy", 'calendar' = the
   * month as a heat calendar. Chosen at onboarding, changed in Ajustes › Inicio.
   */
  homeView?: HomeView;
  defaultPaymentMethodId: Id | null;
  reminderDefaultDaysBefore: number;
  /**
   * The general reminder (redesign §9f, migration 0015). Missing = derived
   * from reminderDefaultDaysBefore: that many days before at 09:00 (see
   * generalReminderRule in domain/reminders/schedule.ts).
   */
  reminder?: ReminderRule;
  theme: 'system' | 'light' | 'dark';
  /**
   * The currencies offered as chips in the new-transaction sheet (max 3).
   * Missing = ['COP', 'USD', 'EUR']. The rest live behind "Más".
   */
  quickCurrencies?: string[];
  /**
   * Currencies added from the catalog in Ajustes → Moneda ("+ Agregar
   * moneda", migration 0043), on top of the base list. Missing = none.
   */
  extraCurrencies?: string[];
  /** ISO datetime of when onboarding finished. null = show it. */
  onboardedAt: string | null;
  /**
   * Where they receive payments, shown to the members of their shared
   * accounts (migration 0028). Missing = never set; null = cleared.
   */
  payInfo?: PayInfo | null;
  /**
   * All of them, national and international (migration 0036); payInfo keeps
   * the first national one for older versions. Missing = only payInfo.
   */
  payAccounts?: PayInfo[];
  /**
   * What they already had saved before using Ahorro in the app (Índigo §2,
   * migration 0031). Mis ahorros = this + what they put in − what they
   * took out. Missing = 0.
   */
  savingsOpening?: number;
  /**
   * The day `savingsOpening` was entered (migration 0034): it counts in
   * Mis ahorros from that month on, never in the months before. Missing
   * (set before 1.0.0): from the first movement on.
   */
  savingsOpeningSince?: ISODate;
  /**
   * Por revisar (Índigo §2.1): merchants the user discarded, normalized.
   * What arrives from them later is discarded without asking.
   */
  ignoredMerchants?: string[];
  /**
   * Cuadre con el banco: the last one, shared by every device (migration
   * 0054). Missing = never matched; null = undone.
   */
  reconcileMark?: ReconcileMark | null;
  /**
   * When each field that one device edits on its own last changed (audit
   * 2026-11-15, BE-3; migration 0057). Sync keeps the newest of each one
   * instead of the whole newest row, so a theme change made offline on
   * another phone no longer wipes the last cuadre. Missing = never.
   */
  fieldsAt?: Partial<Record<OwnSettingsField, string>>;
  /**
   * When this was last saved. Sync needs this: without it, pulling from
   * the cloud blindly overwrote local data and wiped out onboarding just
   * completed on every login.
   */
  updatedAt: string;
}

/** The Settings fields merged one by one when syncing (Settings.fieldsAt). */
export const OWN_SETTINGS_FIELDS = ['reconcileMark', 'payAccounts', 'ignoredMerchants'] as const;
export type OwnSettingsField = typeof OWN_SETTINGS_FIELDS[number];

/** Cuadre con el banco's last match. See domain/reconcile/reconcile.ts. */
export interface ReconcileMark {
  /** The day of the cuadre. */
  date: ISODate;
  /** When it was made (ISO datetime). */
  at: string;
  /** What the person said they had, in whole units of the main currency. */
  balance: number;
  /** What the movements added up to (`impliedBalance`) at that moment. */
  implied: number;
  /** The Ajuste row it created, if any (already inside `implied`). */
  adjustId?: Id;
}

export interface Category {
  id: Id;
  name: string;
  icon: string;
  color: string;
  /**
   * How strongly the colour is painted, -2 (soft) … 2 (strong); 0 or
   * missing = as the palette is. See categoryColor.
   */
  colorIntensity?: number;
  kind: 'expense' | 'income' | 'both';
  isArchived: boolean;
  sortOrder: number;
  /**
   * When this was last saved. Sync needs this: without it, pulling from
   * the cloud blindly overwrote local data and every edit undid itself
   * on the next cycle (which always starts by pulling).
   * Empty = never saved, and loses against any real date.
   */
  updatedAt: string;
}

export interface PaymentMethod {
  id: Id;
  type: PaymentMethodType;
  name: string;
  /**
   * LEGACY — do not write to this. The source of truth for the default
   * method is Settings.defaultPaymentMethodId; this field only survives
   * as the last link in the ?? chain for anyone who never touched that
   * setting (see TransactionsScreen:
   * settings.defaultPaymentMethodId ?? find(isDefault)).
   * Having two places where "the default" lived already made a checkbox
   * that wrote here look like it did nothing.
   */
  isDefault: boolean;
  /** Only if type === 'credit'. Configurable, never hardcoded. */
  cutoffDay?: number; // 15
  paymentDay?: number; // 2
  /** Total limit in whole pesos. Only if type === 'credit'. */
  creditLimit?: number;
  /** The card's network, debit and credit only (migration 0043). Missing/null = none. */
  network?: CardNetwork | null;
  /** The card's color (migration 0045). Missing/null = the default for its type. */
  color?: CardColor | null;
  /**
   * When this was last saved. Sync needs this: without it, pulling from
   * the cloud blindly overwrote local data and every edit undid itself
   * on the next cycle (which always starts by pulling).
   * Empty = never saved, and loses against any real date.
   */
  updatedAt: string;
}

export type TransactionSource = 'sms' | 'atajo' | 'dictation';
export type SharedTxKind = 'share' | 'lent' | 'reimbursement';

/**
 * Whether a transaction counts in Análisis, budgets and "Ayúdame a ahorrar".
 * Money lent in a shared account and money paid back aren't expenses or
 * income: they only move what's left this month (COMPARTIDAS.md).
 */
export function countsInAnalytics(t: Pick<Transaction, 'id' | 'sharedKind' | 'savingsOut'> & Partial<Pick<Transaction, 'concept' | 'categoryId'>>): boolean {
  return t.sharedKind !== 'lent' && t.sharedKind !== 'reimbursement' && !t.savingsOut && carriedFrom(t) === null
    && !t.id.startsWith(CARD_REST_PREFIX) && !isLoanTx(t) && !isReconcileAdjust(t) && !isFromSavings(t);
}

/**
 * "Sacar · A tu disponible" (1.54.0, Root 2026-12-15): money taken out of
 * Mis ahorros (or a pocket) that comes back to what's left this period. An
 * income with id `fromsav:<uuid>`: it raises "Te queda" and "Puedes gastar
 * hoy" (spread over the days left) and lowers Mis ahorros, but it is no new
 * money, so Análisis, budgets, the Monday summary, the radar and the renta
 * leave it out, and Análisis' Ahorro shows the month net of it.
 */
export const FROM_SAVINGS_PREFIX = 'fromsav:';
export function isFromSavings(t: { id?: string }): boolean {
  return !!t.id?.startsWith(FROM_SAVINGS_PREFIX);
}

/**
 * Préstamos (docs/PRESTAMOS.md): the money of a loan and each payment back
 * are movements with ids `loan:<loan id>:out` (the loan itself, when it left
 * or came into your money) and `loan:<loan id>:<stamp>` (a payment). Real
 * money, so they move "Te queda", the month's flow and the cuadre; never
 * spending or income: Análisis, budgets and "Hoy llevas" leave them out,
 * like what a shared account lent or paid back.
 */
export const LOAN_PREFIX = 'loan:';
export function isLoanTx(t: Pick<Transaction, 'id'>): boolean {
  return t.id.startsWith(LOAN_PREFIX);
}
/** The loan a `loan:` movement belongs to, or null. */
export function loanIdOf(t: Pick<Transaction, 'id'>): string | null {
  if (!isLoanTx(t)) return null;
  // A payment's ":sav" twin (back to a pocket) belongs to the same loan.
  const rest = t.id.slice(LOAN_PREFIX.length).replace(/:sav$/, '');
  const at = rest.lastIndexOf(':');
  return at > 0 ? rest.slice(0, at) : null;
}

/**
 * The "Ajuste de cuadre" Cuadre con el banco writes, after the person
 * confirms the difference: it counts in the period's leftover and the
 * month's flow (1.25.0, Root's choice: "Te queda" follows what they really
 * have) but never in Análisis, budgets or "Hoy llevas": it isn't spending
 * or income. Matched by its concept in both languages.
 */
export function isReconcileAdjust(t: Partial<Pick<Transaction, 'concept' | 'categoryId'>>): boolean {
  return !t.categoryId && (t.concept === SYSTEM_CONCEPTS.reconcile.es || t.concept === SYSTEM_CONCEPTS.reconcile.en);
}

/**
 * Pago parcial de la tarjeta (propuesta 5): what wasn't paid of a statement
 * moves to the next one as two rows with ids `cardrest:<card>:<payment date>`
 * (a credit on that statement) and `…:next` (the charge on the next one).
 * Money moving between statements, not spending: Análisis leaves them out.
 */
export const CARD_REST_PREFIX = 'cardrest:';

/**
 * "Saldo a favor" (Índigo §2): what was left in a closed pay period, passed
 * on as income to the next one. Its id is `carry:<period key>`, the period
 * it came from: one per period on every device, and once deleted its
 * tombstone keeps it from coming back. That period's remainder drops by the
 * same amount, so the money moves instead of counting twice. Not real
 * income: Análisis leaves it out.
 */
export const CARRY_PREFIX = 'carry:';
export function carriedFrom(t: Pick<Transaction, 'id'>): PeriodKey | null {
  return t.id.startsWith(CARRY_PREFIX) ? t.id.slice(CARRY_PREFIX.length) : null;
}

/** A carry whose period ended up with nothing left: kept (so it can come back), never listed. */
export function isEmptyCarry(t: Pick<Transaction, 'id' | 'amount'>): boolean {
  return t.amount === 0 && carriedFrom(t) !== null;
}

/** The fixed Ahorro category (Índigo §3): always there, never edited. */
export const SAVINGS_CATEGORY_ID = 'cat-ahorro';

/**
 * Whether a transaction moves the money of its pay period ("Te queda").
 * Taking money out of savings ("Sacar", Root 2026-10-15) only lowers Mis
 * ahorros: it never comes back to what's left this month.
 */
export function affectsBalance(t: Pick<Transaction, 'savingsOut'>): boolean {
  return !t.savingsOut;
}

/**
 * "Pasar a efectivo" (retiro del cajero): `savingsOut` outside Ahorro. Not a
 * spend and not what's left this month (the money is still yours, in the
 * wallet), but it did leave the account: the cuadre and the 4×1000 count it.
 */
export function isCashMove(t: Pick<Transaction, 'id' | 'savingsOut' | 'categoryId'>): boolean {
  return !!t.savingsOut && t.categoryId !== SAVINGS_CATEGORY_ID && !isCardPayment(t);
}

/**
 * Paying a card statement from an account (audit 2026-11-15, FIN-1b; Root
 * chose D11 a): "Marcar pagada" asks which account it left and writes this
 * row. Like a cash move it is `savingsOut` and has no category, so it is
 * never spending, never "Te queda" (the purchases already counted there)
 * and never Análisis; but the money did leave that account, so the cuadre
 * and the cash wallet subtract it. Id `cardpay:<card>:<payment date>:<n>`:
 * which statement it paid.
 */
export const CARD_PAYMENT_PREFIX = 'cardpay:';
export function isCardPayment(t: Pick<Transaction, 'id'>): boolean {
  return t.id.startsWith(CARD_PAYMENT_PREFIX);
}
/** `<card id>:<payment date>` of a card payment row: the statement it paid. */
export function cardPaymentKey(t: Pick<Transaction, 'id'>): string | null {
  return isCardPayment(t) ? t.id.slice(CARD_PAYMENT_PREFIX.length, t.id.lastIndexOf(':')) : null;
}

/** What a savings pocket paid of an expense (VIAJES.md); 0 for anything else. */
export function fundedPart(t: Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'fundedAmount'>): number {
  if (t.type !== 'expense' || t.categoryId === SAVINGS_CATEGORY_ID || !t.fundedAmount) return 0;
  return Math.max(0, Math.min(t.fundedAmount, t.amount));
}

/** What a transaction moves of its pay period ("Te queda"): the amount, less what a pocket paid. */
export function balanceAmount(t: Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'fundedAmount'>): number {
  return t.amount - fundedPart(t);
}

export interface Transaction extends ForeignAmount {
  id: Id;
  type: TransactionType;
  concept: string;
  amount: number; // whole pesos
  date: ISODate; // date of the purchase / of the income
  categoryId: Id | null;
  paymentMethodId: Id | null;
  status: TransactionStatus;
  notes?: string;

  /** Derived from the card, persisted so that changing the cutoff doesn't rewrite history. */
  cycleCutoffDate?: ISODate;
  cyclePaymentDate?: ISODate;

  /**
   * Instalment purchase. The N instalments are N transactions sharing a
   * group; each one's id is `${installmentGroupId}:cuota-${n}`,
   * deterministic, so the delete tombstone knows which one died (same
   * reasoning as occurrenceId in data/local/materialize.ts).
   */
  installmentGroupId?: Id;
  /** 1..N */
  installmentNumber?: number;
  /** N */
  installmentCount?: number;
  /**
   * When the PURCHASE was made. Differs from `date` from instalment 2
   * onward. Exists for the credit limit: an instalment purchase locks
   * the whole limit on the day of the purchase, not instalment by
   * instalment (see credit-card/availableCredit.ts).
   */
  purchaseDate?: ISODate;

  /** null = computed from the date. A value means the user moved it by hand. */
  quincenaKey: PeriodKey | null;

  /**
   * "Sale la plata" (Root, 2026-12-08, migration 0066): the day the person
   * moved this movement to, or the day they paid a card statement early.
   * It wins over cyclePaymentDate and date for WHEN the money leaves (Te
   * queda, Puedes gastar, Análisis, the list and reminders), but never
   * changes the purchase (budgets, A-7) or the statement owed to the bank
   * (cyclePaymentDate stays the bank's due date). Missing/null = not moved.
   */
  payOn?: ISODate | null;

  /**
   * A "Saldo a favor" whose amount the person typed (Root, 2026-12-10,
   * migration 0068): the recount (period/carry.ts) leaves it alone.
   */
  carryManual?: boolean;

  /** Optional time of day, 'HH:MM'. Same-day reminders count from it (or 09:00). */
  time?: string;
  /** This transaction's reminder: its own rule, 'none', or null/absent = the general one. */
  reminder?: ReminderRule | 'none' | null;

  /**
   * It arrived on its own (inbox, BANDEJA.md): from a bank SMS, a Shortcut or
   * dictation. Absent for everything typed in the app. `sourceLabel` is who
   * sent it when the text says so ("Bancolombia").
   */
  source?: TransactionSource;
  sourceLabel?: string;

  /** Recurrence traceability. UNIQUE(recurringRuleId, periodKey) in the DB. */
  recurringRuleId?: Id;
  periodKey?: string; // '2026-09'

  /**
   * It comes from a shared account (COMPARTIDAS.md, migration 0022). This
   * device writes it from the account itself (domain/shared/effect.ts), so
   * it isn't edited or deleted from Movimientos: from the account.
   *  - 'share': your part of a shared expense — a real expense.
   *  - 'lent': what you paid for the others. It leaves your money ("Te
   *    queda") but it isn't an expense of yours: Análisis ignores it.
   *  - 'reimbursement': someone paid you back. It raises "Te queda" but
   *    it isn't income: Análisis ignores it too.
   */
  sharedKind?: SharedTxKind;
  sharedGroupId?: Id;
  sharedExpenseId?: Id;
  sharedSettlementId?: Id;

  /**
   * "Sacar" from savings (Índigo §3, migration 0031): an Ahorro row that only
   * lowers Mis ahorros. It never touches "Te queda", Análisis or budgets.
   * Putting money in ("Ingresar") is a plain expense in Ahorro.
   */
  savingsOut?: boolean;
  /** The savings pocket of an Ahorro row (BOLSILLOS.md, migration 0037); missing or null = "Sin asignar". */
  pocketId?: Id | null;

  /** The trip this expense belongs to (VIAJES.md, migration 0044); missing or null = none. */
  tripId?: Id | null;
  /**
   * The part of an expense a savings pocket paid (VIAJES.md): `pocketId` is
   * that pocket (null = Sin asignar). It lowers Mis ahorros instead of "Te
   * queda"; the whole amount still counts in Análisis.
   */
  fundedAmount?: number | null;

  createdAt: string;
  updatedAt: string;
}

export interface RecurringRule extends ForeignAmount {
  id: Id;
  name: string;
  type: TransactionType;
  amount: number;
  categoryId: Id | null;
  paymentMethodId: Id | null;
  frequency: Frequency;
  dayOfMonth?: number;
  dayOfWeek?: number;
  /**
   * Only for frequency 'custom' (exactly one of interval | months).
   * interval: every N months (1-12) or weeks (1-26), anchored to startDate.
   */
  interval?: { every: number; unit: 'months' | 'weeks' };
  /** Only for 'custom': specific months (1-12, sorted, unique), on dayOfMonth. */
  months?: number[];
  startDate: ISODate;
  endDate?: ISODate;
  isActive: boolean;
  /** A repeating saving's pocket (migration 0037): its copies go there. */
  pocketId?: Id | null;
  /**
   * When this was last saved. Sync needs this: without it, pulling from
   * the cloud blindly overwrote local data and every edit undid itself
   * on the next cycle (which always starts by pulling).
   * Empty = never saved, and loses against any real date.
   */
  updatedAt: string;
}

/**
 * 'limit' (Tope): the most you want to spend; going over is bad.
 * 'goal' (Meta): what you want to put aside; going over is never bad.
 * PRESUPUESTOS-Y-AHORRO.md, part A.
 */
export type BudgetKind = 'limit' | 'goal';

export interface Budget {
  id: Id;
  categoryId: Id;
  year: number;
  month: number; // 1-12
  amount: number;
  /** Missing = 'limit' (every budget saved before kinds existed). Read it with budgetKind(). */
  kind?: BudgetKind;
  /** Set by "Ayúdame a ahorrar": the plan that created this budget. */
  planId?: Id;
  /** Goal mode of a savings plan: what the user is saving for, and how much. */
  goalName?: string;
  goalAmount?: number;
  /**
   * Stamped by the repository on save. Without this there was no way
   * to sync them: last-write-wins needs to know which of the two
   * copies is the recent one. Empty = never saved, and loses.
   */
  updatedAt: string;
}

/** How hard the plan cuts: the most each category can lose (10/20/30 %). */
export type SavingsIntensity = 'gentle' | 'balanced' | 'intense';
export type SavingsPlanMode = 'monthly' | 'goal';
export type SavingsPlanUnit = 'days' | 'weeks' | 'months' | 'year';

/**
 * "Ayúdame a ahorrar" (PRESUPUESTOS-Y-AHORRO.md, part B). One active plan
 * at most. Its budgets carry `planId`; deleting or ending the plan puts
 * back `prevBudgets`, the snapshot taken when it was FIRST created.
 */
export interface SavingsPlan {
  id: Id;
  mode: SavingsPlanMode;
  intensity: SavingsIntensity;
  /** Category ids marked "No tocar". */
  locked: Id[];
  unit: SavingsPlanUnit;
  n: number;
  /** Goal mode: runs until the goal is reached (endDate from the months it takes). */
  untilGoal: boolean;
  startDate: ISODate;
  /** Inclusive. */
  endDate: ISODate;
  /** What the plan puts aside each month (Σ cuts). */
  monthlyTarget: number;
  /** Monthly mode: what the user asked for; null = the most that's sensible. */
  requestedMonthly: number | null;
  goalName?: string;
  goalAmount?: number;
  /** The budgets the plan replaced or created over, as they were before it. */
  prevBudgets: Budget[];
  /** Per category: the monthly cut and the limit the plan set (avg − cut). */
  cuts: Array<{ categoryId: Id; avg: number; cut: number; limit: number }>;
  /** The savings goal budget's category and monthly amount. */
  goalCategoryId: Id | null;
  goalMonthly: number;
  /** Set when the end notice was answered (renewed or ended). */
  closedAt?: string;
  /** Deleted (kept as a row so the deletion syncs, last write wins). */
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: Id;
  transactionId: Id;
  remindAt: string; // ISO datetime
  status: 'scheduled' | 'sent' | 'dismissed' | 'failed';
  sentAt?: string;
  /**
   * Same as Budget: without this they can't be synced. It's needed
   * because the server marks them 'sent' and that change has to be
   * able to beat the local copy without the local one overwriting it
   * back.
   */
  updatedAt: string;
}
