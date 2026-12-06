/**
 * Bank SMS ("Bancolombia: Compraste $17.686,00 en RAPPI COLOMBIA*DL con tu
 * T.Deb *9838, el 20/06/2026 a las 15:02...").
 *
 * The generic reader takes the FIRST number it finds and whatever words are
 * left as the concept. That breaks on real messages: "recibiste UNA
 * transferencia ... por $300,000.00" came out as $1, card and account
 * numbers (*7145) compete with the amount, and "Compraste" stayed in the
 * concept. Bank templates vary in length and order, but two things hold:
 *
 *  - the amount is always the figure right after "$";
 *  - a verb says which way the money went (compraste / pagaste / enviaste /
 *    retiraste… out; recibiste / te consignaron / abono… in) and where the
 *    counterpart is written ("en MERCHANT", "de NAME", "a NAME").
 *
 * Works on normalizeText() output (lowercase, no accents). Every quantifier
 * is bounded: this text comes from a public endpoint (ingest).
 */
import type { TransactionType } from '../types';
import { isBalanceFigure } from './numbers';

export interface BankSms {
  type: TransactionType;
  amount: number;
  concept: string;
  /** Only when the SMS names a foreign one ("Compraste USD12,00"); pesos otherwise. */
  currency?: string;
}

const OUT = [
  'compraste', 'pagaste', 'enviaste', 'transferiste', 'retiraste', 'sacaste', 'giraste', 'debitamos',
  'se debito', 'realizaste un pago', 'realizaste una compra', 'realizaste una transferencia', 'compra aprobada', 'pago aprobado',
];
const IN = [
  'recibiste', 'te consignaron', 'te transfirieron', 'te enviaron', 'te llego', 'te llegaron',
  'abono', 'abonamos', 'consignacion', 'recibio', 'deposito',
];

/**
 * "$300,000.00" / "$17.686,00" / "$4.860" / "$72,000" / "$ 1.200.000" → whole pesos.
 * With `cents` ("USD12,99"), the cents are kept: 12.99.
 */
export function moneyAfterDollar(raw: string, cents = false): number | null {
  // A trailing "." or "," closes the sentence ("$300,000.00."), it is not a separator.
  const s = raw.replace(/\s/g, '').replace(/[.,]+$/, '');
  if (!/^\d[\d.,]{0,20}$/.test(s)) return null;
  const seps = [...s.matchAll(/[.,]/g)].map((m) => m.index!);
  if (seps.length === 0) return Number(s);
  const last = seps[seps.length - 1]!;
  const tail = s.slice(last + 1);
  // Two digits after the last separator = cents (",00" / ".00"): dropped.
  // Otherwise every separator is a thousands one.
  const decimal = tail.length === 2 || tail.length === 1;
  const whole = decimal ? s.slice(0, last) : s;
  const n = Number(whole.replace(/[.,]/g, '')) + (cents && decimal ? Number(tail.padEnd(2, '0')) / 100 : 0);
  return Number.isFinite(n) ? n : null;
}

/** Foreign currencies a bank writes before the amount ("USD12,00", "US$ 5"). */
const FOREIGN: Record<string, string> = { usd: 'USD', 'us$': 'USD', eur: 'EUR' };

function firstIndex(text: string, words: string[]): { word: string; at: number } | null {
  let best: { word: string; at: number } | null = null;
  for (const w of words) {
    const re = new RegExp(`(^|[\\s,:;.])${w.replace(/\s/g, '\\s+')}(?=[\\s,:;.]|$)`);
    const m = re.exec(text);
    if (m && (best === null || m.index < best.at)) best = { word: w, at: m.index };
  }
  return best;
}

/** "rappi colombia*dl" → "Rappi Colombia"; "dlo*didi" → "Didi"; "uber *trip" → "Uber". */
export function cleanMerchant(raw: string): string {
  let s = raw.trim();
  if (s.includes('*')) {
    const [head, ...rest] = s.split('*');
    const tailPart = rest.join(' ').trim();
    // A 1–3 letter head is the payment processor's prefix (DLO*, MP*, PAY*).
    s = (head!.trim().length <= 3 && tailPart) ? tailPart : head!.trim();
  }
  s = s.replace(/[._-]+(com|co|net)\b.*$/, '').replace(/[^\p{L}\p{N}&\s'.-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return titleCase(s);
}

function titleCase(s: string): string {
  return s.split(' ').filter(Boolean)
    .map((w) => w.length <= 2 && /^(de|la|el|y|en|del)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Words where the counterpart ends: the next clause of the template. */
const STOP = String.raw`(?=\s+(?:con|en tu|desde|a la|a tu|por|el\s+\d{1,2}|a las|si tienes|el dia|aut|autorizacion|ref|referencia|saldo|cupo|trans|hora)\b|[,;]|\.(?=\s|$)|$)`;

function counterpart(text: string, after: number, kind: 'merchant' | 'from' | 'to'): string | null {
  const rest = text.slice(after, after + 240);
  const lead = kind === 'merchant' ? String.raw`\s(?:en|a)\s` : kind === 'from' ? String.raw`\s(?:de|desde)\s` : String.raw`\s(?:a)\s`;
  const re = new RegExp(`${lead}(?:el\\s+)?([\\p{L}\\p{N}*&'.\\- ]{2,60}?)${STOP}`, 'u');
  const m = re.exec(rest);
  if (!m) return null;
  const got = m[1]!.trim();
  // "tu cuenta", "la llave", numbers: not a counterpart.
  // But "TU COMPRA SAS" is a merchant: only "tu" + a product of yours is not.
  if (/^(tu|su|la|el)\s+(cuenta|tarjeta|producto|llave|t\.|bolsillo|nequi|daviplata)|^(la|el)\s|^\d/.test(got)
    || /^(cuenta|llave|corresponsal)$/.test(got)) return null;
  return got;
}

/**
 * Reads a bank SMS. null when the text isn't one (no "$" amount, or no verb
 * that says which way the money went): the generic reader handles it.
 */
// "$30,000.00", "COP272.007,00" (credit card purchases), or a foreign
// one: "USD12,00" (purchases abroad, on any card).
const DOLLAR = /(us\$|\busd|\beur|\$|\bcop)\s{0,2}(\d[\d.,]{0,20})/g;

/** The movement's figure: the first one not preceded by "saldo" or "cupo" (FIN-12). */
function movementFigure(text: string): RegExpExecArray | null {
  let first: RegExpExecArray | null = null;
  for (const m of text.matchAll(DOLLAR)) {
    first ??= m as RegExpExecArray;
    if (!isBalanceFigure(text, m.index)) return m as RegExpExecArray;
  }
  return first;
}

/** Is there an amount after "$" (or COP/USD)? Root's rule: what comes after "$" is always read. */
export function hasBankAmount(text: string): boolean {
  const m = movementFigure(text);
  return !!m && (moneyAfterDollar(m[2]!) ?? 0) > 0;
}

export function parseBankSms(text: string): BankSms | null {
  const dollar = movementFigure(text);
  if (!dollar) return null;
  const currency = FOREIGN[dollar[1]!];
  const amount = moneyAfterDollar(dollar[2]!, currency !== undefined);
  if (amount == null || amount <= 0) return null;

  const outVerb = firstIndex(text, OUT);
  const inVerb = firstIndex(text, IN);
  if (!outVerb && !inVerb) return null;
  const type: TransactionType = inVerb && (!outVerb || inVerb.at < outVerb.at) ? 'income' : 'expense';
  const verb = type === 'income' ? inVerb! : outVerb!;
  const from = verb.at + verb.word.length;

  let concept: string | null = null;
  if (type === 'expense') {
    const card = cardPayment(text);
    if (card) concept = card;
    else if (/codigo\s+qr|\bqr\b/.test(text) && verb.word === 'pagaste') concept = 'Pago QR';
    else if (verb.word === 'retiraste' || verb.word === 'sacaste') concept = 'Retiro';
    else if (verb.word === 'enviaste' || verb.word === 'transferiste' || verb.word === 'realizaste una transferencia') {
      // "a la llave 318… desde tu cuenta *7145 a NOMBRE": the person comes last.
      const to = counterpart(text, from, 'to')
        ?? (/\sa la llave\s/.test(text) && text.indexOf(' desde ', from) > 0 ? counterpart(text, text.indexOf(' desde ', from) + 1, 'to') : null);
      concept = to ? cleanMerchant(to) : 'Transferencia';
    } else {
      const m = counterpart(text, dollar.index, 'merchant') ?? counterpart(text, from, 'merchant');
      concept = m ? cleanMerchant(m) : null;
    }
  } else {
    const corresponsal = /corresponsal\s+([\p{L}\p{N} ]{2,60}?)(?=\s+en\s|[,.]|$)/u.exec(text);
    if (verb.word === 'consignacion' || corresponsal) concept = 'Consignación';
    else {
      const who = counterpart(text, from, 'from') ?? counterpart(text, dollar.index, 'from');
      concept = who ? cleanMerchant(who) : null;
    }
  }

  return { type, amount, concept: concept ?? '', ...(currency ? { currency } : {}) };
}

/**
 * "Pagaste $22,000 en la tarjeta de credito *3195 desde la cuenta *4149":
 * paying the card off is money moving between your own products, not a
 * new expense (its purchases already came in one by one); the app records
 * it from Tarjetas, "Marcar pagado" (1.30.0). Also the other usual wordings
 * (audit 2026-11-15, FIN-6): "abono" or "pago", "a" or "en", with or without
 * "tu" or the bank's name. "… con tu tarjeta *1234" is a purchase, not this.
 */
export function cardPayment(text: string): string | null {
  const m = /\b(?:pagaste|abono|pago)\b.{0,60}?\s(?:a|en)\s+(?:la\s+|tu\s+)?(?:t\.\s?cred|tarjeta(?:\s+de)?(?:\s+credito)?)(?:\s+[a-z]+){0,2}?\s+\*?(\d{3,4})\b/.exec(text);
  return m ? `Pago tarjeta *${m[1]}` : null;
}

/**
 * A bank SMS that iOS handed over cut right after its verb ("Bancolombia:
 * NAME pagaste", the amount lost). It is a movement all the same: it goes
 * to the inbox for the user to add the amount. Only when the text STOPS at
 * the verb: "Compra aprobada en UBER con tu tarjeta." is a notice, not this.
 */
export function cutAtMovementVerb(text: string): boolean {
  if (text.includes('$')) return false;
  // Cut anywhere after the verb (2026-11-10): "Andrés, recibiste una",
  // "…transferencia de LAURA". A notice ends its sentence ("Compra aprobada
  // en UBER con tu tarjeta."); a message iOS cut doesn't.
  if (!/[.!?]\s*$/.test(text) && firstIndex(text, [...OUT, ...IN]) !== null) return true;
  // Also "Andrés, recibiste una transferencia": cut right after the object.
  return [...OUT, ...IN, 'recibiste una transferencia'].some((w) => new RegExp(`(^|[\\s,:;.])${w.replace(/\s/g, '\\s+')}[\\s,:;.]{0,3}$`).test(text));
}

/**
 * A bank SMS iOS cut even before its verb (2026-11-21): "Bancolombia: ANDRES
 * FELIPE PALACIOS SARMIENTO" and nothing more (the QR payment "… pagaste
 * $30,000.00 por codigo QR …"). Bancolombia writes the holder's name in
 * capitals before the verb; a notice or a code writes a sentence. Takes the
 * text as it came (case matters), not normalizeText() output.
 */
export function cutBeforeVerb(raw: string): boolean {
  return /^\s{0,5}[Bb]ancolombia\s{0,3}:\s{0,5}\p{Lu}{2,30}(?:\s{1,3}\p{Lu}{2,30}){1,6}\s{0,5}$/u.test(raw)
    // A notice in capitals ("CODIGO DE SEGURIDAD") is not a name (audit 2026-12-05, FIN-8).
    && !NOT_A_NAME.test(raw.normalize('NFD').replace(/\p{M}/gu, ''));
}
const NOT_A_NAME = /\b(CODIGO|CLAVE|SEGURIDAD|DINAMICA|ALERTA|AVISO|BLOQUEO|BLOQUEADA|TARJETA|CUENTA|TRANSACCION|COMPRA|PAGO|BANCO|APP|INFORMA|RECUERDA)\b/;
