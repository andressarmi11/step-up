/**
 * What the "a transaction arrived" notification says (BANDEJA.md, 3a): what
 * the app understood — amount and merchant — not "something arrived".
 *
 * Runs on the server: the ingest Edge Function imports a bundle of this file
 * (supabase/functions/ingest/pushText.gen.js, `npm run build:push-text`), so
 * the text is read by the SAME parser as the app, never a copy in Deno.
 * Hence no React and nothing that needs the browser here.
 */
import { formatMoney } from '@/domain/money/format';
import { cardPayment, cutAtMovementVerb, cutBeforeVerb, hasBankAmount, parseBankSms } from '@/domain/nlp/bankSms';
import { canRemember, merchantKey, ruleFor } from '@/domain/nlp/merchant';
import { normalizeText } from '@/domain/nlp/numbers';
import { parseUtterance } from '@/domain/nlp/parse';
import { TEXTS, type TextKey } from '@/i18n/texts';

export type PushLanguage = 'es' | 'en';

/**
 * Is this bank SMS a movement? (Root, 2026-10-19.) iOS can only start the
 * automation on one word, the bank's name, so every message from the bank
 * reaches ingest: codes, notices, ads. Only a movement goes on: an amount
 * after "$" AND a verb saying which way the money went (compraste,
 * pagaste, recibiste…). Ads carry "$" but no such verb; codes and notices
 * carry no "$". Bundled for ingest, which drops the rest in silence.
 * Also a movement: "COP" before the amount (credit card purchases), and a
 * message iOS cut right after the verb (the amount lost): it still goes to
 * the inbox so the user adds the amount.
 */
export function smsIsMovement(text: string): boolean {
  const normalized = normalizeText(text);
  // Paying the card off moves money between your own products: its
  // purchases already came in one by one (audit C5, 2026-10-26).
  if (cardPayment(normalized)) return false;
  // Any amount after "$" goes on too, even with a verb we don't know yet
  // (Root, 2026-11-10): a movement is never lost; an ad is one tap away.
  return parseBankSms(normalized) !== null || hasBankAmount(normalized) || cutAtMovementVerb(normalized)
    || cutBeforeVerb(text);
}

/**
 * One SMS, several readings (2026-11-10; audit 2026-11-15, FIN-7): the
 * Shortcut sends the message read two or three ways, and iOS can hand one
 * of them over cut. Given a new reading and a pending SMS entry of the last
 * 2 minutes, is it the same SMS?
 * - 'duplicate': same letters and digits, or a shorter reading of an entry
 *   that still has no amount.
 * - 'complete': the pending entry was cut right after its verb and the new,
 *   longer reading carries the amount: it replaces the text.
 * - null: another movement. A cut text after a pending entry that already
 *   has its amount goes in on its own ("¿Cuánto fue?"): never lost.
 *
 * The readings of one SMS arrive seconds apart. A cut entry (no amount)
 * older than READINGS_WINDOW_MS is another payment, even with the same
 * text: two QR payments in a row at the market, each cut to "Bancolombia:
 * NAME", stay two (audit 2026-12-05, FIN-8). `ageMs`: how old `previo` is.
 */
export const READINGS_WINDOW_MS = 30_000;

/** A reading iOS cut before its amount: only another reading within seconds can be the same SMS. */
export function cutReading(text: string): boolean {
  const normalized = normalizeText(text);
  return !hasBankAmount(normalized) && (cutBeforeVerb(text) || cutAtMovementVerb(normalized));
}

export function sameSmsReading(nuevo: string, previo: string, ageMs = 0): 'duplicate' | 'complete' | null {
  // Letters and digits only: one reading keeps line breaks and symbols the other cleaned up.
  const clave = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '');
  const n = clave(nuevo);
  const p = clave(previo);
  if (!n || !p) return null;
  const amount = (s: string) => hasBankAmount(normalizeText(s));
  if (ageMs > READINGS_WINDOW_MS && !amount(previo)) return null;
  if (n === p) return 'duplicate';
  // Both readings cut after the amount ("…$43,500.00 a" and "…$43,500.00"), seconds apart:
  // one SMS, the longer reading stays (QR transfer read twice, 2026-12-06).
  const sameAmountCut = ageMs <= READINGS_WINDOW_MS && amount(previo) && amount(nuevo);
  if (p.startsWith(n)) return amount(previo) && !sameAmountCut ? null : 'duplicate';
  // Cut before the verb ("Bancolombia: NAME") only completes with the QR template it came from:
  // every SMS of that holder starts with the name, so two payments in a row stay two (FIN-8).
  const qr = cutBeforeVerb(previo) && /codigo qr/.test(normalizeText(nuevo));
  if (n.startsWith(p) && (cutAtMovementVerb(normalizeText(previo)) || qr || sameAmountCut) && amount(nuevo)) return 'complete';
  return null;
}

/**
 * Did the person "Descartar siempre" whoever this text comes from? Then
 * ingest neither notifies nor counts it (audit C10): the app would only
 * discard it on opening. Same key as the inbox (domain/nlp/merchant.ts).
 */
export function ignoredMerchant(text: string, today: string, ignored: readonly string[]): boolean {
  if (ignored.length === 0) return false;
  const { concept } = parseUtterance(text, today);
  return canRemember(concept) && ignored.includes(merchantKey(concept));
}

/**
 * Reglas del Buzón (0072): the id of the rule with "Anotar sin preguntar"
 * this bank SMS falls under, or null. Expenses only (Root's ★, 2026-12-15),
 * the same ruleFor as the app. ingest marks the entry with it, so the app
 * records it on opening and the 10 a. m. summary doesn't count it.
 */
export function autoRuleFor(text: string, today: string, rules: ReadonlyArray<{ id: string; merchant: string }>): string | null {
  if (rules.length === 0) return null;
  const parsed = parseUtterance(text, today);
  if (parsed.type !== 'expense' || parsed.amount == null) return null;
  return ruleFor(parsed.concept, rules)?.id ?? null;
}

function fill(template: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), template);
}

export function pushText(text: string, opts: {
  today: string;
  language: PushLanguage;
  /** The user's main currency: the amount is written in it unless the text names another. */
  currency: string;
  /** Entries waiting, this one included. */
  pending: number;
  /** A rule records it without asking (autoRuleFor). */
  auto?: boolean;
}): { title: string; body: string } {
  const dict = TEXTS[opts.language] as Record<TextKey, string>;
  const t = (key: TextKey) => dict[key] ?? TEXTS.es[key];
  const parsed = parseUtterance(text, opts.today);
  const income = parsed.type === 'income';
  const concept = parsed.concept.trim();

  let what: string;
  if (parsed.amount == null) {
    what = concept
      ? fill(t(income ? 'inbox.pushIncomeNoAmount' : 'inbox.pushNoAmount'), { concept })
      : t('inbox.pushUnreadable');
  } else {
    const amount = formatMoney(parsed.amount, parsed.currency ?? opts.currency);
    what = concept
      ? fill(t(income ? 'inbox.pushIncome' : 'inbox.pushExpense'), { amount, concept })
      : fill(t(income ? 'inbox.pushIncomeNoConcept' : 'inbox.pushExpenseNoConcept'), { amount });
  }
  const tap = opts.auto ? t('inbox.pushAuto') : opts.pending > 1 ? fill(t('inbox.pushTapMany'), { n: opts.pending }) : t('inbox.pushTapOne');
  return { title: 'Step up', body: `${what}\n${tap}` };
}

/**
 * The two daily notices (send-reminders, digest mode; Root 2026-11-24):
 * 'inbox' at 10 a. m. when the Buzón has entries waiting, 'nudge' at 8 p. m.
 * on a day nothing came in. The count only: no amount on a locked screen.
 */
export function dailyPush(kind: 'inbox' | 'nudge', opts: { language: PushLanguage; pending?: number }): {
  title: string; body: string; tag: string; url: string;
} {
  const dict = TEXTS[opts.language] as Record<TextKey, string>;
  const t = (key: TextKey) => dict[key] ?? TEXTS.es[key];
  if (kind === 'nudge') {
    return { title: t('nudge.title'), body: t('nudge.body'), tag: 'daily-nudge', url: '/movimientos?nuevo=1' };
  }
  const n = opts.pending ?? 1;
  return {
    title: n > 1 ? fill(t('inbox.digestMany'), { n }) : t('inbox.digestOne'),
    body: t(n > 1 ? 'inbox.digestTapMany' : 'inbox.digestTapOne'),
    tag: 'inbox-digest',
    // An id no entry has: the review just opens on the list (InboxProvider).
    url: '/?revisar=todos',
  };
}

/**
 * "Mateo congeló Hogar" / "Mateo descongeló Hogar" (migration 0069), to the
 * other members of the account: freezing pauses it for everyone, so nobody
 * finds out late (the council's guard against freezing to dodge a debt).
 */
export function sharedPush(kind: 'freeze' | 'thaw', opts: { language: PushLanguage; actor: string; group: string }): {
  title: string; body: string; tag: string; url: string;
} {
  const dict = TEXTS[opts.language] as Record<TextKey, string>;
  const t = (key: TextKey) => dict[key] ?? TEXTS.es[key];
  const vars = { name: opts.actor || t('shared.pushSomeone'), group: opts.group };
  return kind === 'freeze'
    ? { title: fill(t('shared.pushFrozenTitle'), vars), body: t('shared.pushFrozenBody'), tag: `shared-freeze-${opts.group}`, url: '/compartidas' }
    : { title: fill(t('shared.pushThawedTitle'), vars), body: t('shared.pushThawedBody'), tag: `shared-freeze-${opts.group}`, url: '/compartidas' };
}
