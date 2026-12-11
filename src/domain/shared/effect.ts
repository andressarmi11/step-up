/**
 * How a shared account reaches each member's own finances (COMPARTIDAS.md,
 * "Cómo afecta las finanzas de cada miembro"). Each device writes its own
 * user's transactions from the account; nobody writes anyone else's.
 *
 * Only what is mine to pay or collect (Root, 1.5.0):
 *  - What I paid (with my card, debit or whatever) → one row for the WHOLE
 *    amount, in my category for it: that's what left my money. Análisis
 *    counts it whole too (Root's choice).
 *  - What the others paid → no row of its own.
 *  - Per account and month (the user's pay-cycle month) → one pending row
 *    with what's left between me and the account (coming months count the
 *    upcoming copies of repeating movements too): "Muxi Org te debe" or
 *    "Le debes a Muxi Org". Tapping it opens the account. A 'reimbursement':
 *    it moves "Te queda" but isn't income or expense in Análisis.
 *  - Payments (Saldar) → their own paid row, in or out, on their day. They
 *    settle the oldest months first, and months that go opposite ways
 *    cancel out, oldest first; a month at zero has no row.
 * "Simplificar deudas" doesn't change any of this: it only changes who
 * pays whom inside the account.
 *
 * The ids are fixed per expense/payment/month and member, so two devices of
 * the same person write the same rows instead of duplicating them.
 */
import { addDays, clampDay, parseISO, shiftMonth, toISO } from '../dates';
import { SAVINGS_CATEGORY_ID, type ISODate, type Transaction } from '../types';
import { scaleOf, toUnits } from './money';
import { missingRates, oneCurrency } from './simplify';
import { frozenSince, kindSign, type SharedExpense, type SharedFrequency, type SharedGroup } from './types';

export interface EffectContext {
  /** The user's main currency. */
  mainCurrency: string;
  /** Units of the main currency per unit of `currency` (on `day` when given); null if not known yet. */
  rate: (currency: string, day?: ISODate) => number | null;
  /** The user's own category for a shared expense's key and category name (null = none). */
  categoryIdFor: (key: string, name?: string | null, type?: 'expense' | 'income') => string | null;
  /** Display name of a member of the group. */
  nameOf: (group: SharedGroup, memberId: string) => string;
  texts: {
    shareNote: (groupName: string, total: string) => string;
    reimbursementConcept: (name: string) => string;
    reimbursementNote: (groupName: string) => string;
    /** I paid someone (Saldar). */
    paidConcept: (name: string) => string;
    /** The month's row: the account owes me / I owe the account. */
    monthOwedConcept: (groupName: string) => string;
    monthOweConcept: (groupName: string) => string;
    /** The same, for a month where nothing happened yet: only coming repeats in it, a forecast. */
    monthWillBeOwedConcept: (groupName: string) => string;
    monthWillOweConcept: (groupName: string) => string;
    monthNote: (groupName: string) => string;
    /** The same, while the account is frozen (migration 0069): it's from before and is settled as usual. */
    frozenNote?: (groupName: string) => string;
  };
  /** Formats a shared amount (smallest units, shared/money.ts) in its currency, for the notes. */
  money: (amount: number, currency: string) => string;
  now: string;
  /** The user's local day; a movement dated after it is scheduled (pending). Defaults to `now`'s day. */
  today?: string;
  /** The month a day belongs to, as the screens name it ('2026-11'); calendar month by default. */
  monthOf?: (date: ISODate) => string;
  /** How far ahead repeating movements show up; `today` + UPCOMING_DAYS by default. */
  until?: ISODate;
  /**
   * The day after a month (as monthOf names it) ends: the user's next pay
   * day, when an account with no settle day has its month's row fall due.
   * Without it, the row falls on the month's last movement, as before.
   */
  monthEndsBefore?: (month: string) => ISODate;
}

/** The first `day` of a month (or that month's last day, when shorter) on or after `from`. */
export function nextSettleDay(from: ISODate, day: number): ISODate {
  let { y, m } = { y: Number(from.slice(0, 4)), m: Number(from.slice(5, 7)) };
  for (;;) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
    if (d >= from) return d;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
}

export const shareTxId = (expenseId: string, memberId: string) => `shared:${expenseId}:${memberId}`;
export const reimbursementTxId = (settlementId: string) => `shared-pay:${settlementId}`;
/** The month's row of an account, per currency it's counted in. */
export const monthTxId = (groupId: string, month: string, currency: string) => `shared-month:${groupId}:${month}:${currency}`;

/** The month's row of an account: tapping it opens the account instead of editing it. */
export function isSharedMonth(t: Pick<Transaction, 'id'>): boolean {
  return t.id.startsWith('shared-month:');
}

type Draft = Pick<Transaction,
  'id' | 'type' | 'concept' | 'date' | 'status' | 'notes' | 'sharedKind' | 'sharedGroupId' | 'sharedExpenseId' | 'sharedSettlementId' | 'savingsOut'
> & {
  categoryKey: string | null; categoryName?: string | null; savings?: boolean; original: number; currency: string;
  /** The id this row had while it was still an upcoming copy (upcoming()). */
  alias?: string;
};

/**
 * How far ahead repeating shared movements show up at least, like the
 * user's own repeating ones (materialize.ts). Paging to a later month
 * takes them further (sync/shared.ts, extendSharedHorizon).
 */
export const UPCOMING_DAYS = 95;

/** The day a repeating movement falls on its n-th time: shared_rec_date (migration 0024). */
export function ruleDate(start: ISODate, frequency: SharedFrequency, n: number): ISODate {
  const s = parseISO(start);
  if (frequency === 'weekly') return toISO(addDays(s, 7 * n));
  if (frequency === 'biweekly') return toISO(addDays(s, 14 * n));
  const { y, m } = shiftMonth(s.y, s.m, frequency === 'yearly' ? 12 * n : n);
  return toISO({ y, m, d: clampDay(y, m, s.d) });
}

export const upcomingExpenseId = (ruleId: string, date: ISODate) => `rec:${ruleId}:${date}`;

/**
 * The coming times of each repeating movement, up to `until`: the
 * server only writes one on its day (shared_materialize), but my own
 * finances should see it coming, pending, like my own repeating ones.
 * Each is drawn from the rule (migration 0039), so editing only the last
 * one written doesn't change them; on an older server, from the last one.
 * On its day the real one takes its place (reconcileShared carries over
 * what I set on the copy).
 */
export function upcoming(group: SharedGroup, today: ISODate, until = toISO(addDays(parseISO(today), UPCOMING_DAYS))): SharedExpense[] {
  const out: SharedExpense[] = [];
  for (const r of group.recurring) {
    const own = group.expenses.filter((e) => e.recurringId === r.id);
    const last = own.reduce<SharedExpense | undefined>((a, e) => (!a || e.date > a.date ? e : a), undefined);
    // A rule that starts next month has no copy written yet: drawn from its
    // template alone, so it shows up pending from now (audit B-1).
    const base: SharedExpense | null = last
      ? (r.template ? { ...last, ...r.template, original: null } : last)
      : r.template ? { ...r.template, id: '', original: null, recurringId: r.id, date: r.startDate, createdAt: '', mine: r.mine } : null;
    if (!base) continue;
    const written = new Set(own.map((e) => e.date));
    for (let n = 0; n <= 1100; n++) {
      const date = ruleDate(r.startDate, r.frequency, n);
      if (date > until) break;
      if (date <= today || date < r.nextDate || written.has(date)) continue;
      out.push({ ...base, id: upcomingExpenseId(r.id, date), date });
    }
  }
  return out;
}

/**
 * How my part of a shared movement looks in my own finances (migration
 * 0035): an expense, an income, or a saving put aside or taken out (Ahorro,
 * the way the + writes them).
 */
function personal(e: SharedExpense): Pick<Draft, 'type' | 'savings' | 'savingsOut'> {
  switch (e.kind) {
    case 'income': return { type: 'income' };
    case 'saving': return { type: 'expense', savings: true };
    case 'withdrawal': return { type: 'expense', savings: true, savingsOut: true };
    default: return { type: 'expense' };
  }
}

/** What the account says this user's transactions should be (before currency and merging). */
export function drafts(
  group: SharedGroup,
  ctx: Pick<EffectContext, 'nameOf' | 'texts' | 'money'> & Partial<Pick<EffectContext, 'now' | 'today' | 'monthOf' | 'until' | 'monthEndsBefore'>>,
): Draft[] {
  const me = group.meId;
  // Like the + sheet: what's dated later stays pending until its day comes.
  const today = ctx.today ?? ctx.now?.slice(0, 10) ?? '9999-12-31';
  // A repeat the server wrote on its day (not the first, which I wrote down
  // myself) is still to pay: it stays pending until I mark it, like my own
  // repeating ones, instead of showing up paid on its own.
  // The first one: the rule's start, or (a stopped rule doesn't come down)
  // the earliest one written, so its later copies don't turn paid on their own.
  const firstOf = new Map<string, ISODate>();
  for (const e of group.expenses) {
    if (e.recurringId && (!firstOf.has(e.recurringId) || e.date < firstOf.get(e.recurringId)!)) firstOf.set(e.recurringId, e.date);
  }
  for (const r of group.recurring) firstOf.set(r.id, r.startDate);
  const done = (e: SharedExpense) => {
    const first = e.recurringId ? firstOf.get(e.recurringId) : undefined;
    return e.date > today || (first !== undefined && e.date !== first) ? 'pending' as const : 'paid' as const;
  };
  const calendarMonth = (d: ISODate) => d.slice(0, 7);
  // Which payment a day goes into (Root, 2026-11-10: "todo se paga el 10"):
  // with a settle day, the first one on or after it (that same day
  // included), named by its month; else the user's month of pay periods.
  const day = group.settleDay ?? null;
  const frozen = frozenSince(group) !== null;
  const monthOf = day ? (d: ISODate) => nextSettleDay(d, day).slice(0, 7) : (ctx.monthOf ?? calendarMonth);
  // Simplified, the account is one counterpart: the fewest payments go
  // through it. Not simplified, each person is settled apart (Saldos pair
  // by pair), so what I owe Sofía never hides what Mateo owes me.
  const simplified = group.simplifyDebts === true;
  const until = ctx.until ?? toISO(addDays(parseISO(/^\d{4}-\d{2}-\d{2}$/.test(today) ? today : '2000-01-01'), UPCOMING_DAYS));
  // Amounts are added up per currency, or with "Todo en una moneda" in the
  // single one at its fixed rates (the same buckets as Saldos).
  const one = oneCurrency(group);
  const apart = new Set(one ? missingRates(group) : []);
  const bucketOf = (c: string) => (one && !apart.has(c) ? one : c);
  const conv = (v: number, c: string) => (c === bucketOf(c) ? v
    : Math.round((v / scaleOf(c)) * group.settleRates![c]! * scaleOf(bucketOf(c))));
  // What's real is converted as a running total per currency (and person),
  // so the rows add up to my net converted once, to the unit, like Saldos (convertedNets).
  const running = new Map<string, { raw: number; done: number }>();
  const convRunning = (v: number, c: string, who = '') => {
    if (c === bucketOf(c)) return v;
    const k = `${who}|${c}`;
    const r = running.get(k) ?? { raw: 0, done: 0 };
    r.raw += v;
    const total = conv(r.raw, c);
    const step = total - r.done;
    r.done = total;
    running.set(k, r);
    return step;
  };

  // Upcoming copies of repeating movements, so the coming months show too.
  const coming = group.recurring.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(today) ? upcoming(group, today, ctx.until) : [];
  const out: Draft[] = [];
  // Per counterpart (the account, or each person) and currency, each month:
  // what they owe me (+) or I owe them (−), and its last day.
  // Upcoming copies go apart: payments only settle what's real.
  const months = new Map<string, Map<string, { value: number; last: ISODate }>>();
  const ahead = new Map<string, Map<string, { value: number; last: ISODate }>>();
  const add = (e: SharedExpense, v: number, who: string) => {
    const b = `${simplified ? '' : who}|${bucketOf(e.currency)}`;
    const upcomingCopy = coming.includes(e);
    const all = upcomingCopy ? ahead : months;
    const byMonth = all.get(b) ?? new Map<string, { value: number; last: ISODate }>();
    all.set(b, byMonth);
    const key = monthOf(e.date);
    const m = byMonth.get(key) ?? { value: 0, last: e.date };
    m.value += upcomingCopy ? conv(v, e.currency) : convRunning(v, e.currency, simplified ? '' : who);
    if (e.date > m.last) m.last = e.date;
    byMonth.set(key, m);
  };

  for (const e of [...group.expenses, ...coming]) {
    // What the account's own fund paid or received touches nobody's finances.
    if (e.paidBy === null) continue;
    const sign = kindSign(e.kind);
    const mine = e.splits.find((s) => s.memberId === me)?.amount ?? 0;
    if (e.paidBy !== me) {
      // Theirs: I owe them my part of what they paid, they owe me mine of what they received.
      if (mine > 0) add(e, -sign * mine, e.paidBy);
      continue;
    }
    // Mine: the whole of it, as it left (or reached) my money.
    out.push({
      ...personal(e), id: shareTxId(e.id, me), concept: e.concept, date: e.date, status: done(e),
      notes: ctx.texts.shareNote(group.name, ctx.money(e.amount, e.currency)),
      sharedKind: 'share', sharedGroupId: group.id, sharedExpenseId: e.id, sharedSettlementId: undefined,
      categoryKey: e.categoryKey, categoryName: e.categoryName, original: e.amount, currency: e.currency,
    });
    if (simplified) {
      const theirs = e.amount - mine;
      if (theirs > 0) add(e, sign * theirs, '');
    } else {
      for (const p of e.splits) if (p.memberId !== me && p.amount > 0) add(e, sign * p.amount, p.memberId);
    }
  }

  // A real one that was an upcoming copy until its day: same row ids, but
  // for the copy's id (reconcileShared keeps what I set on the copy).
  const was = new Map(group.expenses.filter((e) => e.recurringId).map((e) => [e.id, upcomingExpenseId(e.recurringId!, e.date)]));
  for (const d of out) {
    const alias = d.sharedExpenseId ? was.get(d.sharedExpenseId) : undefined;
    if (alias) d.alias = d.id.replace(d.sharedExpenseId!, alias);
  }

  // Payments: their own row, and what they settle per currency.
  const got = new Map<string, number>();
  const gave = new Map<string, number>();
  const lastPay = new Map<string, ISODate>();
  for (const s of group.settlements) {
    if (s.to !== me && s.from !== me) continue;
    const toMe = s.to === me;
    const who = simplified ? '' : toMe ? s.from : s.to;
    const b = `${who}|${bucketOf(s.currency)}`;
    const tally = toMe ? got : gave;
    // What I got lowers what I'm owed; what I gave, what I owe.
    tally.set(b, (tally.get(b) ?? 0) + (toMe ? -convRunning(-s.amount, s.currency, who) : convRunning(s.amount, s.currency, who)));
    if (!lastPay.has(b) || s.date > lastPay.get(b)!) lastPay.set(b, s.date);
    out.push({
      id: reimbursementTxId(s.id), type: toMe ? 'income' : 'expense',
      concept: toMe ? ctx.texts.reimbursementConcept(ctx.nameOf(group, s.from)) : ctx.texts.paidConcept(ctx.nameOf(group, s.to)),
      date: s.date, status: 'paid', notes: ctx.texts.reimbursementNote(group.name), sharedKind: 'reimbursement',
      sharedGroupId: group.id, sharedExpenseId: undefined, sharedSettlementId: s.id, categoryKey: null,
      original: s.amount, currency: s.currency,
    });
  }

  // The last day a month's payment takes in.
  const monthEnd = (month: string, last: ISODate): ISODate => {
    if (day) return nextSettleDay(last, day);
    if (ctx.monthEndsBefore) return toISO(addDays(parseISO(ctx.monthEndsBefore(month)), -1));
    const [y, m] = month.split('-').map(Number) as [number, number];
    return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
  };
  for (const wb of new Set([...months.keys(), ...ahead.keys(), ...got.keys(), ...gave.keys()])) {
    const [who, b] = wb.split('|') as [string, string];
    const name = who ? ctx.nameOf(group, who) : group.name;
    const b0 = wb;
    const list = [...(months.get(b0) ?? new Map()).entries()]
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([month, m]) => ({ month, ...m }));
    // Only payments in it (their expense was deleted later): they land on their own month.
    const paid = lastPay.get(b0);
    if (list.length === 0 && paid) list.push({ month: monthOf(paid), value: 0, last: paid });
    const left = new Map(settle(list.map((m) => m.value), got.get(b0) ?? 0, gave.get(b0) ?? 0)
      .map((v, i) => [list[i]!.month, { value: v, last: list[i]!.last }]));
    // Then what the upcoming copies will leave in their months (Root, 1.1.1):
    // a coming month shows what they'll owe too, like its expenses show.
    // A month with nothing real left in it is only a forecast: it says so
    // ("Le deberás"), so it doesn't read like a debt Saldos doesn't show.
    const forecast = new Set<string>();
    for (const [month, m] of ahead.get(b0) ?? []) {
      // A coming month that reaches past the horizon only has some of its
      // repeats: left out rather than shown short (or the wrong way round).
      if (monthEnd(month, m.last) > until) continue;
      const l = left.get(month);
      if (!l || l.value === 0) forecast.add(month);
      left.set(month, l ? { value: l.value + m.value, last: m.last > l.last ? m.last : l.last } : { ...m });
    }
    // When the month's row falls due (Root, 2026-11-10): on the account's
    // settle day once the month's last movement is in (Muxi Org pays
    // everything on the 10th), else on the user's next pay day after the
    // month, so it never weighs on the period still running.
    const dueOf = (month: string, last: ISODate) => (day
      ? nextSettleDay(last, day)
      : ctx.monthEndsBefore ? ctx.monthEndsBefore(month) : last);
    for (const [month, m] of left) {
      if (m.value === 0) continue;
      out.push({
        id: monthTxId(group.id, month, b) + (who ? `:${who}` : ''), type: m.value > 0 ? 'income' : 'expense',
        concept: forecast.has(month)
          ? (m.value > 0 ? ctx.texts.monthWillBeOwedConcept(name) : ctx.texts.monthWillOweConcept(name))
          : (m.value > 0 ? ctx.texts.monthOwedConcept(name) : ctx.texts.monthOweConcept(name)),
        date: dueOf(month, m.last), status: 'pending', notes: frozen && ctx.texts.frozenNote ? ctx.texts.frozenNote(group.name) : ctx.texts.monthNote(group.name), sharedKind: 'reimbursement',
        sharedGroupId: group.id, sharedExpenseId: undefined, sharedSettlementId: undefined, categoryKey: null,
        original: Math.abs(m.value), currency: b,
      });
    }
  }
  return out;
}

/**
 * What's left of each month (oldest first) once payments are counted:
 * what I got pays the months that owe me, what I gave the months I owe,
 * oldest first; then months going opposite ways cancel out, oldest first.
 * The sum always equals my net with the account; a payment beyond every
 * month (paid ahead) lands on the newest one.
 */
export function settle(values: number[], got: number, gave: number): number[] {
  const v = [...values];
  let g = got;
  let p = gave;
  for (let i = 0; i < v.length; i++) {
    if (v[i]! > 0 && g > 0) { const c = Math.min(v[i]!, g); v[i]! -= c; g -= c; }
    if (v[i]! < 0 && p > 0) { const c = Math.min(-v[i]!, p); v[i]! += c; p -= c; }
  }
  for (let i = 0, j = 0; ;) {
    while (i < v.length && v[i]! <= 0) i++;
    while (j < v.length && v[j]! >= 0) j++;
    if (i >= v.length || j >= v.length) break;
    const c = Math.min(v[i]!, -v[j]!);
    v[i]! -= c;
    v[j]! += c;
  }
  const rest = p - g;
  if (rest !== 0) {
    if (v.length === 0) v.push(0);
    v[v.length - 1]! += rest;
  }
  return v;
}

/** The user's local day of a timestamp ('2026-10-26T03:00:00Z' is still the 25th in Colombia). */
function localDay(iso: string): ISODate {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso.slice(0, 10);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

/** The amount in the main currency, at the rate of its day: saved on the row once that day has come. */
function money(d: Draft, existing: Transaction | undefined, ctx: EffectContext):
  Pick<Transaction, 'amount' | 'currency' | 'originalAmount' | 'fxRate'> | null {
  // The account counts in cents for dollars and the like (shared/money.ts);
  // my own transactions count in whole units of my main currency.
  const units = toUnits(d.original, d.currency);
  if (d.currency === ctx.mainCurrency) {
    return { amount: Math.round(units), currency: undefined, originalAmount: undefined, fxRate: undefined };
  }
  // Until its day comes the rate follows the market (a card charges in dollars
  // on the day); from then on it stays fixed.
  const fixed = !existing?.updatedAt || localDay(existing.updatedAt) >= d.date;
  if (existing && fixed && existing.currency === d.currency && existing.originalAmount === units && existing.fxRate) {
    return { amount: existing.amount, currency: existing.currency, originalAmount: existing.originalAmount, fxRate: existing.fxRate };
  }
  const rate = ctx.rate(d.currency, d.date);
  if (!rate) return null;
  return { amount: Math.round(units * rate), currency: d.currency, originalAmount: units, fxRate: rate };
}

const COMPARED: Array<keyof Transaction> = [
  'type', 'concept', 'date', 'status', 'notes', 'amount', 'currency', 'originalAmount', 'fxRate',
  'sharedKind', 'sharedGroupId', 'sharedExpenseId', 'sharedSettlementId', 'savingsOut', 'categoryId',
];

function clean<T extends object>(o: T): T {
  for (const k of Object.keys(o) as Array<keyof T>) if (o[k] === undefined) delete o[k];
  return o;
}

/**
 * What to write and delete locally so this user's transactions match the
 * accounts in `groups` (only accounts this user is active in: leaving one
 * keeps what really happened as history, and drops its upcoming copies
 * and month rows).
 *
 * What the user set on their own row is kept: category, method, time,
 * reminder, the period they moved it to, and a "paid" they marked by hand.
 * `lastStatus` is the status the account itself gave each row last time
 * (accountStatuses): a "paid" the account gave follows the account again
 * (turning "Simplificar deudas" off puts back what was pending); one it
 * didn't give was the user's and stays. Without it (undefined) the account
 * only ever turns pending into paid; null (never recorded) follows the
 * account.
 *
 * An id deleted before is written again when the account wants it back:
 * in an account the user is in, its rows are only ever deleted by the
 * account itself (sharedDeletable.ts). The caller lifts their tombstones.
 */
export function reconcileShared(
  groups: SharedGroup[],
  existing: Transaction[],
  ctx: EffectContext,
  lastStatus?: Map<string, Transaction['status']> | null,
  lastCategory?: Map<string, string | null> | null,
): { put: Transaction[]; del: string[] } {
  const byId = new Map(existing.map((t) => [t.id, t]));
  const wanted = new Set<string>();
  const put: Transaction[] = [];
  const mine = (id: string, status: Transaction['status']) =>
    status === 'cancelled' || (status === 'paid' && lastStatus !== null && (lastStatus === undefined || lastStatus.get(id) !== 'paid'));

  for (const g of groups) {
    for (const d of drafts(g, ctx)) {
      wanted.add(d.id);
      const prev = byId.get(d.id) ?? (d.alias ? byId.get(d.alias) : undefined);
      const amount = money(d, prev, ctx);
      if (!amount) continue; // no rate yet: next sync
      const { categoryKey: _k, categoryName: _n, savings: _s, original: _o, currency: _c, alias: _a, ...fields } = d;
      void _k; void _n; void _s; void _o; void _c; void _a;
      if (!prev) {
        put.push(clean({
          ...fields,
          ...amount,
          categoryId: categoryOf(d, ctx) ?? null,
          paymentMethodId: null,
          quincenaKey: null,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        } as Transaction));
        continue;
      }
      // The category follows the account's (an expense renamed or moved to
      // another category) while the user hasn't picked their own: theirs is
      // the one that isn't what the account gave last time. Never recorded,
      // only the fallback "Otros" follows.
      const given = categoryOf(d, ctx);
      const last = lastCategory?.get(d.id);
      const follows = given !== undefined && prev.categoryId !== given
        && (last !== undefined ? prev.categoryId === last : prev.categoryId === 'cat-otros');
      const next = clean({
        ...prev,
        ...fields,
        ...amount,
        ...(follows ? { categoryId: given } : {}),
        status: mine(d.id, prev.status) ? prev.status : fields.status,
      } as Transaction);
      if (next.id !== prev.id || COMPARED.some((k) => next[k] !== prev[k])) put.push({ ...next, updatedAt: ctx.now });
    }
  }

  const groupIds = new Set(groups.map((g) => g.id));
  const del = existing
    .filter((t) => t.sharedGroupId && (groupIds.has(t.sharedGroupId) ? !wanted.has(t.id) : projected(t)))
    .map((t) => t.id);
  return { put, del };
}

/**
 * Of an account the user is no longer in (they left it): what was only
 * ever going to happen, the upcoming copies of its repeating movements
 * and the month's rows, goes. What really happened stays as history.
 */
function projected(t: Transaction): boolean {
  return isSharedMonth(t) || (t.sharedExpenseId?.startsWith('rec:') ?? false);
}

/** The category the account gives a row: undefined for rows without one (what's owed, payments). */
function categoryOf(d: Draft, ctx: EffectContext): string | null | undefined {
  if (d.savings) return SAVINGS_CATEGORY_ID;
  return d.categoryKey ? ctx.categoryIdFor(d.categoryKey, d.categoryName, d.type) : undefined;
}

/** The category the accounts give each of this user's rows, to pass back to reconcileShared next time. */
export function accountCategories(groups: SharedGroup[], ctx: EffectContext): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const g of groups) for (const d of drafts(g, ctx)) {
    const c = categoryOf(d, ctx);
    if (c !== undefined) out.set(d.id, c);
  }
  return out;
}

/** The status the accounts give each of this user's rows, to pass back to reconcileShared next time. */
export function accountStatuses(groups: SharedGroup[], ctx: EffectContext): Map<string, Transaction['status']> {
  return new Map(groups.flatMap((g) => drafts(g, ctx).map((d) => [d.id, d.status] as const)));
}
