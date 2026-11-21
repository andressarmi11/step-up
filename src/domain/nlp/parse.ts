/**
 * Understands a phrase in Spanish or English and turns it into a transaction.
 *
 * The same function serves all three entry points:
 *   - voice dictation   ("gasté 45 mil en el almuerzo con la tarjeta")
 *   - bank SMS          ("Bancolombia: Compra por $145.000 en EXITO")
 *   - typed text        (the "tell the app" bar)
 *
 * It's deterministic and runs offline: no language model, no API call.
 * For money that matters — an interpretation that changes on its own
 * between two runs isn't what you want for your expense tracking.
 * Whatever it learns, it learns from the user's own history
 * (domain/inference/conceptInference.ts), not from a model.
 */
import { addDays, clampDay, parseISO, shiftMonth, toISO } from '../dates';
import type { ISODate, PaymentMethodType, TransactionType } from '../types';
import { guessCategory } from './categories';
import { findAmount, normalizeText } from './numbers';
import { cutAtMovementVerb, cutBeforeVerb, parseBankSms } from './bankSms';

export interface Parsed {
  type: TransactionType;
  /** null = no amount was found; the UI has to ask for it. */
  amount: number | null;
  concept: string;
  date: ISODate;
  /** Which type of payment method it mentioned, if it mentioned one. */
  method: PaymentMethodType | null;
  /** Keyword-based suggestion. The learned index overrides this. */
  categoryIdSugerida: string | null;
  /** Already happened (said "gasté", or it's an SMS for a completed purchase). */
  yaOcurrio: boolean;
  /**
   * The currency it named ("20 dólares" -> 'USD'), only when it named one.
   * The amount stays in that currency: converting is the UI's job, with the
   * rate the user confirms (the app is local-first, no rates API).
   */
  currency?: string;
}

const INCOME_VERBS = [
  'me llego', 'me llegaron', 'recibi', 'me pagaron', 'cobre', 'me consignaron',
  'me transfirieron', 'me entro', 'entro', 'ingreso', 'me depositaron',
  'recibiste', 'abono', 'abonaron', 'te consignaron', 'nomina', 'salario', 'vendi',
  // English
  'got paid', 'i got paid', 'received', 'i received', 'earned', 'i earned', 'salary',
  'paycheck', 'sold', 'income', 'was paid', 'got a refund', 'refund',
];

const EXPENSE_VERBS = [
  'gaste', 'pague', 'compre', 'me costo', 'salio', 'gasto', 'pagaste',
  'compra', 'retiraste', 'retire', 'saque',
  // English
  'spent', 'i spent', 'paid', 'i paid', 'bought', 'i bought', 'cost', 'purchased', 'withdrew',
];

// Future tense = scheduled, not happened yet (yaOcurrio false). They live in
// their own lists so "recibire" is income instead of falling to the expense default.
const FUTURE_INCOME_VERBS = [
  'recibire', 'me van a pagar', 'me llega', 'me llegara', 'cobrare', 'me consignan',
  'will receive', 'will get paid', 'going to receive', 'getting paid',
];
const FUTURE_EXPENSE_VERBS = [
  'pagare', 'voy a pagar', 'tengo que pagar', 'debo pagar',
  'will pay', 'going to pay', 'gonna pay', 'have to pay', 'need to pay', 'will spend',
];

// Normalised (no accents). Longest first so "septiembre" wins over "sep".
const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8,
  sept: 9, sep: 9, set: 9, oct: 10, nov: 11, dic: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8,
  september: 9, october: 10, november: 11, december: 12, jan: 1, apr: 4, aug: 8, dec: 12,
};
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
// Every quantifier below is bounded or a fixed alternation: this text comes
// from a public endpoint (see extractConcept), so no nested/unbounded repeats.
const END = String.raw`(?=[\s.,;]|$)`;
const DATE_MONTH_NAME = new RegExp(
  String.raw`(^|\s)(?:el\s+)?(?:dia\s+)?(\d{1,2})\s+de(?:l)?\s+(${MONTH_ALT})(?:\s+de(?:l)?\s+(\d{4}))?${END}`,
);
const DATE_NEXT_MONTH = new RegExp(
  String.raw`(^|\s)el\s+(?:dia\s+)?(\d{1,2})\s+de(?:l)?\s+(?:(?:proximo|siguiente)\s+mes|mes\s+(?:que\s+viene|proximo|siguiente|entrante))${END}`,
);
// English: "on November 15th", "nov 15, 2026", "the 15th of November", "the 15th of next month", "on the 3rd".
const ORD = String.raw`(?:st|nd|rd|th)?`;
const NO_SCALE = String.raw`(?!\s+(?:mil|millon|millones|million|millions|thousand|k|lucas?|palos?)\b)`;
const DATE_EN_MONTH_FIRST = new RegExp(
  String.raw`(^|\s)(?:on\s+)?(${MONTH_ALT})\s+(\d{1,2})${ORD}(?!\d)${NO_SCALE}(?:,?\s+(\d{4}))?${END}`,
);
const DATE_EN_DAY_FIRST = new RegExp(
  String.raw`(^|\s)(?:on\s+)?(?:the\s+)?(\d{1,2})${ORD}\s+of\s+(${MONTH_ALT})(?:,?\s+(\d{4}))?${END}`,
);
const DATE_EN_NEXT_MONTH = new RegExp(
  String.raw`(^|\s)(?:on\s+)?the\s+(\d{1,2})${ORD}\s+of\s+next\s+month${END}`,
);
const DATE_EN_DAY = new RegExp(String.raw`(^|\s)(?:on\s+)?the\s+(\d{1,2})${ORD}(?!\d)${NO_SCALE}${END}`);
// The scale guard keeps "el 200 mil" from being read as a day.
const DATE_DAY = new RegExp(
  String.raw`(^|\s)el\s+(?:dia\s+)?(\d{1,2})(?!\d)(?!\s+(?:mil|millon|millones|k|lucas?|palos?)\b)${END}`,
);

const METHOD_KEYWORDS: Array<{ type: PaymentMethodType; keywords: string[] }> = [
  { type: 'credit', keywords: ['tarjeta de credito', 'con la tarjeta', 'con tarjeta', 'tc', 'credito', 'visa', 'mastercard', 't.cred', 'with my credit card', 'with the credit card', 'credit card', 'with my card', 'with the card', 'by card', 'credit'] },
  { type: 'cash', keywords: ['efectivo', 'en efectivo', 'in cash', 'cash', 'billete'] },
  { type: 'transfer', keywords: ['transferencia', 'nequi', 'daviplata', 'pse', 'transfiri', 'bank transfer', 'transfer'] },
  { type: 'debit', keywords: ['debito', 'con la debito', 'tarjeta debito', 'ahorros', 't.deb', 'desde tu cuenta', 'with my debit card', 'debit card', 'debit'] },
];

// Longest first inside each list, so "dolares americanos" wins over "dolares".
const CURRENCY_KEYWORDS: Array<{ code: string; keywords: string[] }> = [
  { code: 'USD', keywords: ['dolares americanos', 'dolares', 'dollars', 'dollar', 'dolar', 'bucks', 'usd', 'dls'] },
  { code: 'EUR', keywords: ['euros', 'euro', 'eur'] },
  { code: 'MXN', keywords: ['pesos mexicanos', 'mxn'] },
  { code: 'BRL', keywords: ['reales brasilenos', 'reales', 'brl'] },
];

/** A currency added in Ajustes → Moneda, so "20 yenes" is understood too (lib/currencies.ts). */
export function addCurrencyKeywords(code: string, keywords: string[]): void {
  if (CURRENCY_KEYWORDS.some((c) => c.code === code)) return;
  CURRENCY_KEYWORDS.push({ code, keywords: [...keywords].sort((a, b) => b.length - a.length) });
}

/** Words that are noise in the concept once everything else has been stripped out. */
const FILL = new Set([
  'en', 'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'por', 'para', 'con', 'y', 'a', 'al', 'me', 'mi', 'pesos', 'peso', 'plata',
  'que', 'se', 'lo', 'le', 'su', 'fue', 'es', 'esta', 'hoy',
  // English
  'i', 'on', 'in', 'at', 'for', 'the', 'an', 'of', 'to', 'with', 'my', 'and', 'some',
  'it', 'was', 'is', 'from', 'today', 'just',
]);

function contains(text: string, frases: string[]): string | null {
  for (const f of frases) {
    const re = new RegExp(`(^|\\s)${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
    if (re.test(text)) return f;
  }
  return null;
}

/** Spoken relative dates. Returns the date and the text that produced it. */
function findDate(text: string, today: ISODate, future: boolean, past: boolean): { date: ISODate; text: string | null } {
  const h = parseISO(today);

  if (/(^|\s)anteayer(\s|$)/.test(text)) return { date: toISO(addDays(h, -2)), text: 'anteayer' };
  const beforeYesterday = /(?:the\s+)?day\s+before\s+yesterday/.exec(text);
  if (beforeYesterday) return { date: toISO(addDays(h, -2)), text: beforeYesterday[0] };
  if (/(^|\s)ayer(\s|$)/.test(text)) return { date: toISO(addDays(h, -1)), text: 'ayer' };
  if (/(^|\s)yesterday(\s|$)/.test(text)) return { date: toISO(addDays(h, -1)), text: 'yesterday' };
  if (/(^|\s)manana(\s|$)/.test(text)) return { date: toISO(addDays(h, 1)), text: 'manana' };
  if (/(^|\s)tomorrow(\s|$)/.test(text)) return { date: toISO(addDays(h, 1)), text: 'tomorrow' };

  const ago = /hace\s+(\d+)\s+dias?/.exec(text) ?? /(\d+)\s+days?\s+ago/.exec(text);
  if (ago) return { date: toISO(addDays(h, -Number(ago[1]))), text: ago[0] };

  const enNextMonth = DATE_EN_NEXT_MONTH.exec(text);
  if (enNextMonth) {
    const d = Number(enNextMonth[2]);
    if (d >= 1 && d <= 31) {
      const ym = shiftMonth(h.y, h.m, 1);
      return { date: toISO({ ...ym, d: clampDay(ym.y, ym.m, d) }), text: enNextMonth[0].trim() };
    }
  }

  // "el 15 del proximo mes" / "el 15 del mes que viene"
  const nextMonth = DATE_NEXT_MONTH.exec(text);
  if (nextMonth) {
    const d = Number(nextMonth[2]);
    if (d >= 1 && d <= 31) {
      const ym = shiftMonth(h.y, h.m, 1);
      return { date: toISO({ ...ym, d: clampDay(ym.y, ym.m, d) }), text: nextMonth[0].trim() };
    }
  }

  // "15 de noviembre", "el 15 de nov". No year: a past verb ("gasté") means the
  // MOST RECENT occurrence (already happened); otherwise the NEXT one, so a
  // month already gone this year means next year.
  const es = DATE_MONTH_NAME.exec(text);
  const monthFirst = es ? null : DATE_EN_MONTH_FIRST.exec(text);
  const dayFirst = es || monthFirst ? null : DATE_EN_DAY_FIRST.exec(text);
  // Same shape for all three: [match, lead, day, month, year].
  const named = es ?? dayFirst ?? (monthFirst && [monthFirst[0], monthFirst[1], monthFirst[3], monthFirst[2], monthFirst[4]]);
  if (named) {
    const d = Number(named[2]);
    const m = MONTHS[named[3]!]!;
    if (d >= 1 && d <= 31) {
      const at = (y: number) => toISO({ y, m, d: clampDay(y, m, d) });
      let date = at(named[4] ? Number(named[4]) : h.y);
      if (!named[4] && past && date > today) date = at(h.y - 1);
      else if (!named[4] && !past && date < today) date = at(h.y + 1);
      return { date, text: named[0].trim() };
    }
  }

  // "el 15" / "el dia 3" -> that day of the current month; with a future verb
  // ("recibire ... el 15") a day already gone means next month. Two digits max,
  // to avoid being confused with an amount.
  const day = DATE_DAY.exec(text) ?? DATE_EN_DAY.exec(text);
  if (day) {
    const d = Number(day[2]);
    if (d >= 1 && d <= 31) {
      // And with a past verb a day still ahead means last month: a bank SMS
      // cut at "el 28" that arrived on the 2nd happened on the 28th before.
      const ym = future && d < h.d ? shiftMonth(h.y, h.m, 1)
        : past && !future && d > h.d ? shiftMonth(h.y, h.m, -1)
        : { y: h.y, m: h.m };
      return { date: toISO({ ...ym, d: clampDay(ym.y, ym.m, d) }), text: day[0].trim() };
    }
  }

  // Explicit SMS date: 18/09/2026 or 18/09/26
  const explicit = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(text);
  if (explicit) {
    const [, dd, mm, yy] = explicit;
    const y = Number(yy!.length === 2 ? `20${yy}` : yy);
    const m = Number(mm);
    if (m >= 1 && m <= 12) {
      return { date: toISO({ y, m, d: clampDay(y, m, Number(dd)) }), text: explicit[0] };
    }
  }

  // SMS date without a year: "el 16/10", "producto *4149. 22/10". The most
  // recent one: "el 31/12" arriving on 2 January is last year's.
  const short = /(^|\s)(?:el\s+)?(\d{1,2})\/(\d{1,2})(?=[\s.,;]|$)/.exec(text);
  if (short) {
    const d = Number(short[2]);
    const m = Number(short[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const at = (y: number) => toISO({ y, m, d: clampDay(y, m, d) });
      let date = at(h.y);
      if (!future && date > today) date = at(h.y - 1);
      return { date, text: short[0].trim() };
    }
  }

  return { date: today, text: null };
}

/**
 * The concept: what's left after stripping out amount, date, verb and
 * method. For bank SMS, the merchant comes after "en" or "a".
 */
function extractConcept(text: string, aQuitar: Array<string | null>): string {
  let t = text;
  for (const chunk of aQuitar) {
    if (!chunk) continue;
    t = t.replace(chunk, ' ');
  }
  // The SMS timestamp ("18/09/2026 14:32"): the date was already
  // stripped above, but the time was left dangling and ended up inside
  // the concept — the first real SMS I tested came out as "Rappi 19 40".
  t = t.replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)?/g, ' ');
  // Reference leftovers that also aren't the merchant.
  // Several words in a row before the number: 'saldo disponible 1200000'
  // left 'saldo' dangling when the pattern only accepted one.
  // The repetition is BOUNDED to {1,5}. With an unbounded `+`, the
  // alternatives sharing a prefix (ref/referencia, aut/autorizacion)
  // caused exponential backtracking: 96 characters of 'ref ' repeated
  // took 859 ms, and ~150 hung the thread for minutes. This wasn't
  // theoretical — this text comes from a public function into the
  // inbox, so a short message froze the browser of whoever opened it.
  // In a real SMS there are never more than two or three of these words
  // in a row.
  t = t.replace(/\b(?:(?:ref|referencia|autorizacion|aut|cupo|saldo|disponible|trans|tarjeta|terminada)\s*[:#]?\s*){1,5}\d+/g, ' ');
  const words = t
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((p) => p.length > 0 && !FILL.has(p));

  return words.join(' ').trim();
}

/**
 * Bancolombia's templates put the merchant between fixed phrases
 * ("Compraste $X en EXITO LAURELES con tu T.Cred"), so read it from there
 * instead of hoping the leftovers read well — the generic path turned the
 * real SMS into "Compraste exito laureles tu t cred 1234 si tienes dudas…".
 * Bounded, no nested quantifiers: this text comes from a public endpoint.
 */
function bankConcept(text: string): string | null {
  const compra = /\sen ([^,]{1,60}?) con tu t\./.exec(text);
  if (compra) return compra[1]!.trim();
  if (/\scodigo qr\s/.test(text)) return 'pago qr';
  if (/\sconsignacion\s/.test(text)) return 'consignacion';
  // SMS that iOS cut right after the verb: "NAME pagaste" is the QR
  // template (the only one with the name first), not a purchase at NAME.
  if (/\spagaste[\s.,]{0,3}$/.test(text)) return 'pago qr';
  if (/\srecibiste( una( transferencia)?)?[\s.,]{0,3}$/.test(text)) return 'transferencia recibida';
  return null;
}

/** Capitalises the first letter; the rest is left as it came. */
function pretty(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function parseUtterance(originalText: string, today: ISODate): Parsed {
  const text = normalizeText(originalText);

  const futureVerb = contains(text, [...FUTURE_INCOME_VERBS, ...FUTURE_EXPENSE_VERBS]);
  const income = contains(text, [...INCOME_VERBS, ...FUTURE_INCOME_VERBS]);
  const expense = contains(text, [...EXPENSE_VERBS, ...FUTURE_EXPENSE_VERBS]);
  // If it says both, whichever appears first wins.
  let type: TransactionType = 'expense';
  if (income && (!expense || text.indexOf(income) < text.indexOf(expense))) type = 'income';

  // A bank SMS is read by its template (bankSms.ts): the "$" amount, the
  // verb for the direction, the merchant or person it names. It always
  // reports something that already happened, which also dates "el 28".
  const bank = parseBankSms(text);
  // "Bancolombia: NAME" and nothing more: an SMS cut before its verb. The
  // name is the holder's own, not a merchant; the full name with no comma
  // is the QR template, as in bankConcept (2026-11-21).
  const cutEarly = cutBeforeVerb(originalText);
  const past = futureVerb === null && (income !== null || expense !== null || bank !== null || cutEarly || cutAtMovementVerb(text));
  const date = findDate(text, today, futureVerb !== null, past);
  // The date text goes BEFORE the amount search: "el 15" must never be read
  // as the amount, nor steal digits from "200 mil".
  const rest = date.text ? text.replace(date.text, ' ') : text;
  const amount = findAmount(rest);

  let method: PaymentMethodType | null = null;
  let methodText: string | null = null;
  for (const { type, keywords } of METHOD_KEYWORDS) {
    const hit = contains(text, keywords);
    if (hit) {
      method = type;
      methodText = hit;
      break;
    }
  }

  let currency: string | undefined;
  let currencyText: string | null = null;
  for (const { code, keywords } of CURRENCY_KEYWORDS) {
    const hit = contains(text, keywords);
    if (hit) {
      currency = code;
      currencyText = hit;
      break;
    }
  }

  if (bank) type = bank.type;
  if (bank?.currency) currency = bank.currency;

  const concept = cutEarly ? 'pago qr' : bank?.concept || bankConcept(text) || extractConcept(rest, [
    amount ? normalizeText(amount.text) : null,
    methodText,
    currencyText,
    income,
    expense,
    // Typical bank SMS noise.
    'bancolombia', 'davivienda', 'nequi', 'daviplata', 'bbva', 'scotiabank',
    'le informa', 'te informa', 'informa', 'aprobada', 'aprobado', 'hora',
  ]);

  return {
    type,
    // Pesos are whole; a foreign currency keeps its cents ("12,5 dólares", FIN-13).
    amount: bank?.amount ?? (amount ? (currency && currency !== 'COP' ? amount.value : Math.round(amount.value)) : null),
    // "Recibí 400 mil" says nothing else, and an entry without a concept
    // can't be logged — it sat in the inbox with the button off. For
    // money coming in, "Ingreso" is an honest name; an expense still asks.
    concept: pretty(concept) || (type === 'income' ? 'Ingreso' : ''),
    date: date.date,
    method,
    categoryIdSugerida: guessCategory(concept || text),
    // A bank SMS always reports something that already happened. In
    // speech, "gasté" and "me llegó" are also past tense. A future verb
    // ("pagaré", "recibiré") or a future date means scheduled, even for today.
    yaOcurrio: date.date <= today && futureVerb === null,
    ...(currency ? { currency } : {}),
  };
}
