/**
 * Reviewing what arrived on its own, one at a time (BANDEJA.md).
 *
 * Pure on purpose: what the sheet shows, whether "Anotar" is on and which
 * ones "Anotar los N completos" takes are decided here and tested apart
 * from the screen. The text is read by interpretText, as always; this only
 * lays the user's corrections over what it understood.
 */
import { calculateCreditCardCycle, initialStatus } from '@/domain/credit-card/cycle';
import { merchantKey, canRemember, ruleMerchant } from '@/domain/nlp/merchant';
import type { Interpretation } from '@/domain/nlp/interpret';
import { SAVINGS_CATEGORY_ID, type Id, type ISODate, type PaymentMethod, type Transaction, type TransactionSource, type TransactionType } from '@/domain/types';
import type { InboxEntry } from '@/data/supabase/inbox';
import type { InboxRule } from '@/data/supabase/inboxRules';
import type { Category } from '@/domain/types';
import { convert } from '@/lib/currencies';

/** What the user changed in the sheet. Anything absent keeps what was understood. */
export interface Edits {
  type?: TransactionType;
  amount?: number | null;
  concept?: string;
  categoryId?: Id | null;
  paymentMethodId?: Id | null;
  date?: ISODate;
  currency?: string;
  /** An expense during a trip goes to it unless the user says it's from the month (VIAJES.md). */
  inTrip?: boolean;
  /** "Sale de un bolsillo": the savings pocket that paid it (null = Sin asignar); false = not from savings. */
  fromPocket?: Id | null | false;
}

/**
 * The colour of the hint under the fields.
 *  - missing: red, something can't be read; "Anotar" is off.
 *  - typed:   green, the user wrote what was missing.
 *  - future:  blue, it's dated ahead: scheduled, not counted today.
 *  - learned: green, the category comes from the user's history.
 *  - rule:    the category and method come from a rule of the Buzón.
 *  - ok:      green, complete.
 */
export type HintKind = 'missing' | 'duplicate' | 'typed' | 'future' | 'learned' | 'rule' | 'ok';

/** What a draft may already be (A-4): something recorded or waiting with its amount and day. */
export interface Twin {
  concept: string;
  amount: number;
  date: ISODate;
  currency: string;
}

export interface Draft {
  entry: InboxEntry;
  source: TransactionSource;
  /** Who sent it, when the text says so ("Bancolombia"). */
  bank: string | null;
  type: TransactionType;
  /** In `currency`. null = still missing. */
  amount: number | null;
  concept: string;
  categoryId: Id | null;
  paymentMethodId: Id | null;
  date: ISODate;
  currency: string;
  status: 'paid' | 'pending';
  /** What the text itself lacked, before any correction. */
  originallyMissing: 'amount' | 'concept' | null;
  /** What still lacks now. */
  missing: 'amount' | 'concept' | null;
  complete: boolean;
  hint: HintKind;
  /** Recorded into the ongoing trip, if there's one that day. */
  inTrip: boolean;
  /** Looks like something already recorded or waiting (A-4): amber, never in the bulk. */
  duplicateOf?: Twin | null;
  /** The savings pocket it comes out of (null = Sin asignar); false = from the month. */
  fromPocket: Id | null | false;
  /** The rule of the Buzón that filled it (applyRule). */
  rule?: InboxRule | null;
  /** Its category or method was deleted or archived: never recorded on its own (mesa A5). */
  ruleBroken?: boolean;
}

/** The inbox stores 'dictado' (the Edge Function's word); the app says 'dictation'. */
export function sourceOf(origen: string): TransactionSource {
  // An imported statement row (propuesta 10) is the bank's word, like its SMS.
  if (origen === 'sms' || origen === 'extracto') return 'sms';
  if (origen === 'dictado' || origen === 'dictation') return 'dictation';
  return 'atajo';
}

export { bankFromText } from '@/domain/nlp/resolve';
import { bankFromText } from '@/domain/nlp/resolve';

export function buildDraft(entry: InboxEntry, read: Interpretation, edits: Edits, ctx: {
  today: ISODate;
  mainCurrency: string;
  /** Currencies the app can convert; a named one outside the list falls back to the main one. */
  knownCurrencies: string[];
}): Draft {
  const { parsed } = read;
  const named = parsed.currency && ctx.knownCurrencies.includes(parsed.currency) ? parsed.currency : ctx.mainCurrency;
  const amount = edits.amount !== undefined ? edits.amount : parsed.amount;
  // Kept as typed so the input can take a space between words; trimmed
  // only to judge it and when it's saved.
  const concept = edits.concept ?? parsed.concept.trim();
  const date = edits.date ?? parsed.date;
  const categoryId = edits.categoryId !== undefined ? edits.categoryId : read.categoryId;

  // Ahead of today it's scheduled. Otherwise what the text said: a picked
  // past or present date means it happened.
  const status: Draft['status'] = date > ctx.today ? 'pending'
    : edits.date !== undefined || parsed.yaOcurrio ? 'paid'
    : 'pending';

  const originallyMissing = parsed.amount == null ? 'amount' : !parsed.concept ? 'concept' : null;
  const missing = amount == null || amount <= 0 ? 'amount' : !concept.trim() ? 'concept' : null;
  const learned = read.fromLearning && categoryId === read.categoryId;
  const hint: HintKind = missing ? 'missing'
    : originallyMissing ? 'typed'
    : status === 'pending' ? 'future'
    : learned ? 'learned'
    : 'ok';

  return {
    entry,
    source: sourceOf(entry.origen),
    bank: bankFromText(entry.text),
    type: edits.type ?? parsed.type,
    amount: amount ?? null,
    concept,
    categoryId,
    paymentMethodId: edits.paymentMethodId !== undefined ? edits.paymentMethodId : read.paymentMethodId,
    date,
    currency: edits.currency ?? named,
    status,
    originallyMissing,
    missing,
    complete: missing === null,
    hint,
    inTrip: edits.inTrip ?? true,
    fromPocket: edits.fromPocket ?? false,
  };
}

/**
 * "Anotar los N que están completos": only the ones that came in whole and
 * in the main currency. Never one that had something in red, even after
 * it was typed — that one gets looked at on its own.
 */
export function bulkable(drafts: Draft[], mainCurrency: string): Draft[] {
  return drafts.filter((d) => d.complete && d.originallyMissing === null && d.currency === mainCurrency && !d.duplicateOf);
}

/** The transaction to save. `fxRate` converts a foreign amount into the main currency. */
export function toTransaction(d: Draft, ctx: {
  id: Id;
  now: string;
  methods: PaymentMethod[];
  mainCurrency: string;
  fxRate: number | null;
}): Transaction | null {
  if (!d.complete || d.amount == null) return null;
  const foreign = d.currency !== ctx.mainCurrency;
  if (foreign && !ctx.fxRate) return null;
  const method = ctx.methods.find((m) => m.id === d.paymentMethodId);
  const credit = method?.type === 'credit';
  const cycle = credit ? calculateCreditCardCycle(d.date, method.cutoffDay, method.paymentDay) : null;
  return {
    id: ctx.id,
    type: d.type,
    concept: d.concept.trim(),
    amount: foreign ? convert(d.amount, ctx.fxRate!) : d.amount,
    ...(foreign ? { currency: d.currency, originalAmount: d.amount, fxRate: ctx.fxRate! } : {}),
    date: d.date,
    categoryId: d.categoryId,
    paymentMethodId: d.paymentMethodId,
    // A card purchase is owed until its statement is paid, like the + (A-2).
    status: initialStatus(d.status === 'paid', credit),
    quincenaKey: null,
    cycleCutoffDate: cycle?.cycleCutoff,
    cyclePaymentDate: cycle?.paymentDate,
    source: d.source,
    ...(d.bank ? { sourceLabel: d.bank } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
}

/**
 * A retiro, at a cajero or a corresponsal (bankSms.ts reads "retiraste" and
 * "sacaste" as "Retiro"): the Buzón suggests "Pasar a efectivo". Only a
 * suggestion: Anotar still records it as a spend when the money went out. Not from a credit card: an avance is a debt.
 */
export function isWithdrawal(d: Pick<Draft, 'type' | 'concept' | 'entry' | 'paymentMethodId'>, methods: readonly PaymentMethod[]): boolean {
  if (d.type !== 'expense') return false;
  if (methods.find((m) => m.id === d.paymentMethodId)?.type === 'credit') return false;
  const text = `${d.concept} ${d.entry.text}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /\bretir(o|os|aste|ada|ado)\b|\bsacaste\b|\bcajero\b|\batm\b/.test(text);
}

/**
 * "Pasar a efectivo": the retiro as a move into the wallet, not a spend
 * (isCashMove): paid, without category, outside trips and budgets.
 */
export function toCashMove(tx: Transaction): Transaction {
  return { ...tx, categoryId: null, status: 'paid', savingsOut: true, cycleCutoffDate: undefined, cyclePaymentDate: undefined };
}

/**
 * "Sale de un bolsillo": a pocket paid it, as on a trip (VIAJES.md). A spend
 * still counts in Análisis but lowers the pocket and Mis ahorros instead of
 * "Te queda"; a cash move lowers the pocket and fills the wallet. Never more
 * than the pocket holds: the rest is the month's, as with a trip's pocket.
 */
export function payFromPocket(tx: Transaction, pocketId: Id | null, balance: number): Transaction {
  const funded = Math.min(tx.amount, Math.max(0, balance));
  if (tx.type !== 'expense' || tx.categoryId === SAVINGS_CATEGORY_ID || funded <= 0) return tx;
  return { ...tx, pocketId, fundedAmount: funded };
}

/**
 * The pending copy of a repeat this SMS is (audit N1 for income, A-1 for
 * expenses): the salary of the 25th that arrived on Friday the 23rd, or
 * Netflix's charge on the 5th. Recording it apart counted it twice. Same
 * type, the main currency, an amount within 5 % and a date up to 3 days
 * early or 2 late; the closest date wins. An expense also has to look like
 * the repeat: a similar name, the same category, or a nameless transfer
 * ("Transferencia") for the rent. null when there's none.
 *
 * `tx` must be something that happened (the caller checks the draft);
 * a card purchase is saved pending and still counts.
 */
export function scheduledCopyOf(tx: Transaction, candidates: readonly Transaction[], mainCurrency: string): Transaction | null {
  if (tx.currency) return null;
  const at = Date.parse(tx.date);
  let best: Transaction | null = null;
  let bestGap = Infinity;
  for (const c of candidates) {
    if (!c.recurringRuleId || c.type !== tx.type || c.status !== 'pending' || c.sharedKind) continue;
    // Already joined to an earlier SMS (a card copy stays pending).
    if (c.source) continue;
    if (c.currency && c.currency !== mainCurrency) continue;
    if (Math.abs(c.amount - tx.amount) > c.amount * 0.05) continue;
    if (tx.type === 'expense' && !looksLike(tx, c)) continue;
    // Early by a weekend plus a holiday at most, or a couple of days late: a
    // bonus of the same amount four days before the pay is not the pay (A-5).
    const early = (Date.parse(c.date) - at) / 86_400_000;
    const gap = Math.abs(early);
    if (early <= 3 && early >= -2 && gap < bestGap) { best = c; bestGap = gap; }
  }
  return best;
}

/** "NETFLIX.COM" and "Netflix", or the same category, or a transfer with no name. */
function looksLike(tx: Transaction, copy: Transaction): boolean {
  if (tx.categoryId && tx.categoryId === copy.categoryId) return true;
  if (!canRemember(tx.concept)) return true;
  const words = (s: string) => merchantKey(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const mine = words(tx.concept);
  const theirs = words(copy.concept);
  return mine.some((w) => theirs.some((o) => o.includes(w) || w.includes(o)));
}

/**
 * The copy, received: the SMS's day, amount and method, still counted in
 * the period it was scheduled for (keepScheduledPeriod runs on it before
 * saving). A card purchase keeps owing until its statement (A-2).
 */
export function receivedCopy(copy: Transaction, tx: Transaction): Transaction {
  return {
    ...copy,
    amount: tx.amount,
    date: tx.date,
    status: tx.status,
    ...(tx.paymentMethodId
      ? { paymentMethodId: tx.paymentMethodId, cycleCutoffDate: tx.cycleCutoffDate, cyclePaymentDate: tx.cyclePaymentDate }
      : {}),
    source: tx.source,
    ...(tx.sourceLabel ? { sourceLabel: tx.sourceLabel } : {}),
    updatedAt: tx.updatedAt,
  };
}

/**
 * The same money arriving twice (A-4): the bank's notification and its SMS,
 * or something typed with the + and the SMS that night. A draft is flagged
 * when another one that arrived before it, or something already recorded,
 * has its type, its amount within 1 % and its day give or take one.
 * Pending repeat copies are left out: those are joined, not doubled (A-1).
 */
export function flagDuplicates(drafts: Draft[], recorded: readonly Transaction[], mainCurrency: string): Draft[] {
  const near = (a: ISODate, b: ISODate) => Math.abs(Date.parse(a) - Date.parse(b)) <= 86_400_000;
  const same = (type: TransactionType, amount: number, currency: string, date: ISODate, d: Draft) =>
    d.amount != null && type === d.type && currency === d.currency
    && Math.abs(amount - d.amount) <= Math.max(amount, d.amount) * 0.01 && near(date, d.date);
  const pool = recorded.filter((t) => t.status !== 'cancelled' && !(t.recurringRuleId && t.status === 'pending'));
  return drafts.map((d) => {
    if (d.amount == null) return d;
    const tx = pool.find((t) => same(t.type, t.currency ? t.originalAmount ?? t.amount : t.amount, t.currency ?? mainCurrency, t.date, d));
    const earlier = tx ? null : drafts.find((o) => o !== d && o.amount != null
      && (o.entry.createdAt < d.entry.createdAt || (o.entry.createdAt === d.entry.createdAt && o.entry.id < d.entry.id))
      && same(o.type, o.amount, o.currency, o.date, d));
    const twin: Twin | null = tx ? { concept: tx.concept, amount: tx.currency ? tx.originalAmount ?? tx.amount : tx.amount, date: tx.date, currency: tx.currency ?? mainCurrency }
      : earlier ? { concept: earlier.concept.trim(), amount: earlier.amount!, date: earlier.date, currency: earlier.currency }
      : null;
    if (!twin) return d;
    return { ...d, duplicateOf: twin, hint: d.missing ? d.hint : 'duplicate' };
  });
}

/** "hace 3 min": how long ago it arrived. Returns the number and the unit. */
/** The local day an entry reached the inbox (like todayISO); `today` if it can't be read. */
export function arrivalDay(createdAt: string, today: string): string {
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) return today;
  const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  return day < today ? day : today;
}

export function ago(createdAt: string, now = Date.now()): { n: number; unit: 'now' | 'min' | 'h' | 'd' } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(createdAt)) / 60_000));
  if (minutes < 1) return { n: 0, unit: 'now' };
  if (minutes < 60) return { n: minutes, unit: 'min' };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { n: hours, unit: 'h' };
  return { n: Math.floor(hours / 24), unit: 'd' };
}

/** Moving through the queue without deciding: stays within 0..length-1. */
export function moveIndex(idx: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, idx + delta));
}

/**
 * The status dot and segment of each waiting entry (BANDEJA-WEB.md):
 * red when something is missing, blue when it's for later, green otherwise.
 */
export function queueTone(d: Draft): 'missing' | 'future' | 'ok' {
  return d.missing ? 'missing' : d.status === 'pending' ? 'future' : 'ok';
}

/**
 * "Mover entre mis cuentas" (audit 1.3.0, A-3): the other half of a move
 * between your own accounts, when both SMS are waiting — "Enviaste $1.000.000
 * a NEQUI" and "Nequi: Recibiste $1.000.000". Opposite types, the same
 * amount in the main currency, a day apart at most. null when there's none.
 */
export function transferTwin(d: Draft, all: readonly Draft[], mainCurrency: string): Draft | null {
  if (d.amount == null || d.currency !== mainCurrency) return null;
  const at = Date.parse(d.date);
  for (const o of all) {
    if (o === d || o.type === d.type || o.amount !== d.amount || o.currency !== mainCurrency) continue;
    if (Math.abs(Date.parse(o.date) - at) <= 86_400_000) return o;
  }
  return null;
}

/**
 * Reglas del Buzón: lays a rule over a draft. Only expenses (Root's ★,
 * 2026-12-15). What the person picked in the sheet wins; a category or
 * method the rule names that no longer exists (or is archived) is left out
 * and the rule is marked broken, so it never records on its own (mesa A5).
 */
export function applyRule(d: Draft, rule: InboxRule | null, edits: Edits, ctx: {
  categories: readonly Category[];
  methods: readonly PaymentMethod[];
}): Draft {
  if (!rule || d.type !== 'expense') return d;
  const cat = rule.categoryId ? ctx.categories.find((c) => c.id === rule.categoryId && !c.isArchived && c.kind !== 'income') : undefined;
  const method = rule.paymentMethodId ? ctx.methods.find((m) => m.id === rule.paymentMethodId) : undefined;
  const broken = (!!rule.categoryId && !cat) || (!!rule.paymentMethodId && !method);
  const categoryId = edits.categoryId !== undefined ? edits.categoryId : cat ? cat.id : d.categoryId;
  const paymentMethodId = edits.paymentMethodId !== undefined ? edits.paymentMethodId : method ? method.id : d.paymentMethodId;
  const hint: HintKind = (d.hint === 'ok' || d.hint === 'learned') && (cat || method) ? 'rule' : d.hint;
  return { ...d, categoryId, paymentMethodId, hint, rule, ruleBroken: broken };
}

/**
 * Anotar sin preguntar (mesa A1-C3): only what ingest marked with this very
 * rule, from a bank SMS, complete, in the main currency, already happened,
 * not looking like something recorded, and not over `cap` (3 times the
 * largest from that merchant lately; null = no history, so no). Anything
 * else waits in Por revisar with the rule's fields filled in.
 */
export function autoRecordable(d: Draft, ctx: { mainCurrency: string; today: ISODate; cap: number | null }): boolean {
  const r = d.rule;
  if (!r || !r.auto || d.ruleBroken || !d.entry.ruleId || d.entry.ruleId !== r.id) return false;
  if (d.entry.origen !== 'sms' || d.type !== 'expense' || d.status !== 'paid' || d.date > ctx.today) return false;
  if (bulkable([d], ctx.mainCurrency).length !== 1) return false;
  return ctx.cap != null && d.amount != null && d.amount <= ctx.cap;
}

/** The ceiling for recording on its own: 3 times the largest expense from that merchant (C1). */
export function autoCap(merchant: string, recorded: readonly Pick<Transaction, 'type' | 'concept' | 'amount' | 'status'>[]): number | null {
  let max = 0;
  for (const t of recorded) {
    if (t.type !== 'expense' || t.status === 'cancelled') continue;
    if (!` ${ruleMerchant(t.concept)}`.includes(` ${merchant}`)) continue;
    max = Math.max(max, t.amount);
  }
  return max > 0 ? max * 3 : null;
}

/**
 * "Ya anotaste 9 como Domicilios": how many expenses from that merchant were
 * recorded with one category lately (the most common one). Por revisar
 * offers "Crear regla" from 3 on.
 */
export function ruleSuggestion(concept: string, recorded: readonly Pick<Transaction, 'type' | 'concept' | 'categoryId' | 'status'>[]): { n: number; categoryId: Id } | null {
  if (!canRemember(concept)) return null;
  const key = merchantKey(concept);
  const counts = new Map<Id, number>();
  for (const t of recorded) {
    if (t.type !== 'expense' || !t.categoryId || t.status === 'cancelled' || merchantKey(t.concept) !== key) continue;
    counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  }
  let best: { n: number; categoryId: Id } | null = null;
  for (const [categoryId, n] of counts) if (!best || n > best.n) best = { n, categoryId };
  return best && best.n >= 3 ? best : null;
}
