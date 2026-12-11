/**
 * Money formatting. Defaults to Colombian ($ 2.500.000, dot as thousands
 * separator, no decimals), but the currency and locale are chosen by the
 * user during onboarding.
 *
 * The default is a module-level variable, not a required parameter, on
 * purpose: there are ~40 call sites of formatMoney() in the UI and none
 * of them should have to carry Settings around. The app sets it once on
 * startup (see useMoneyFormat) and every format follows from that.
 *
 * Does NOT use Intl.NumberFormat with style:'currency'. Reason: the
 * native app (mobile/) formats the same money for the same user, and the
 * CLDR data Dart ships isn't the same as the browser's — es-PE groups
 * with a comma here and a dot there, and es-ES doesn't group 4-digit
 * numbers ("2500 €") while Dart does. The table below is duplicated,
 * identically, in mobile/lib/domain/money/format.dart, and both test
 * suites verify it: it's the only way both apps write the same figure
 * the same way.
 */

interface CurrencyFormat {
  simbolo: string;
  /** true = the symbol goes after the number ("2.500 €"). */
  sufijo?: boolean;
  /** Space between symbol and number? */
  espacio?: boolean;
  /** Thousands separator. */
  miles: string;
}

const FORMATS: Record<string, CurrencyFormat> = {
  COP: { simbolo: '$', miles: '.' },
  MXN: { simbolo: '$', miles: ',', espacio: false },
  ARS: { simbolo: '$', miles: '.' },
  CLP: { simbolo: '$', miles: '.', espacio: false },
  PEN: { simbolo: 'S/', miles: ',' },
  USD: { simbolo: '$', miles: ',', espacio: false },
  EUR: { simbolo: '€', miles: '.', sufijo: true },
  BRL: { simbolo: 'R$', miles: '.' },
};

/** A currency added from the catalog (lib/currencyCatalog.ts): its symbol, dot thousands. */
export function registerCurrencyFormat(code: string, simbolo: string): void {
  if (!FORMATS[code]) FORMATS[code] = { simbolo, miles: '.' };
}

let current = { locale: 'es-CO', currency: 'COP' };

/** Set by the app when Settings load. Without calling it, stays on COP. */
export function setMoneyLocale(locale: string, currency: string): void {
  current = { locale, currency };
}

function formatFor(currency: string): CurrencyFormat {
  return FORMATS[currency] ?? { simbolo: currency, miles: '.' };
}

/** Groups in threes from the right. Deterministic, doesn't depend on CLDR. */
function group(n: number, separador: string): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, separador);
}

/**
 * The locale is not a parameter: with the table above, the currency
 * alone decides the format. It's still kept in Settings because the
 * dates use it.
 */
export function formatMoney(amount: number, currency = current.currency): string {
  const f = formatFor(currency);
  const sign = amount < 0 ? '-' : '';
  const body = group(Math.abs(Math.round(amount)), f.miles);
  const sep = f.espacio === false ? '' : ' ';
  return f.sufijo ? `${sign}${body}${sep}${f.simbolo}` : `${sign}${f.simbolo}${sep}${body}`;
}

/**
 * An amount with its sign, written one way everywhere (F-19): "+ $ 3.498.300",
 * "− $ 59.400" (a real minus and a space), nothing for 0. `sign` decides,
 * so an expense stored as positive can still read "−".
 */
export function formatSigned(amount: number, sign: number = Math.sign(amount), currency = current.currency): string {
  const mark = sign > 0 ? '+ ' : sign < 0 ? '− ' : '';
  return mark + formatMoney(Math.abs(amount), currency);
}

/**
 * Like formatMoney, but with cents when there are some ("$6.67", "6,67 €"),
 * with the decimal mark that goes with the thousands one. For amounts that
 * can carry cents: shared-account ones and what they show in Movimientos.
 */
export function formatMoneyCents(amount: number, currency = current.currency): string {
  const hundredths = Math.round(Math.abs(amount) * 100);
  const cents = hundredths % 100;
  if (!cents) return formatMoney(amount, currency);
  const f = formatFor(currency);
  const sign = amount < 0 ? '-' : '';
  const body = `${group(Math.floor(hundredths / 100), f.miles)}${f.miles === '.' ? ',' : '.'}${String(cents).padStart(2, '0')}`;
  const sep = f.espacio === false ? '' : ' ';
  return f.sufijo ? `${sign}${body}${sep}${f.simbolo}` : `${sign}${f.simbolo}${sep}${body}`;
}

/**
 * What's typed in an amount field, with thousands grouped as you type:
 * "400000" → "400.000" (or "400,000" in dollars). Digits only; '' stays ''.
 */
export function groupTyped(input: string, currency = current.currency): string {
  const digits = input.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
  return digits ? group(Number(digits), formatFor(currency).miles) : '';
}

/**
 * An amount with cents as the field shows it (Root, 2026-12-11): thousands
 * grouped like the currency writes them, the decimals as typed. `text` is
 * the raw typed value (cleanTyped: "20000.5"); USD → "20,000.5", EUR → "20.000,5".
 */
export function shownTyped(text: string, currency: string): string {
  const g = formatFor(currency).miles;
  const [whole = '', dec = ''] = text.split(/[.,]/);
  return (whole ? group(Number(whole), g) : '') + (/[.,]/.test(text) ? (g === ',' ? '.' : ',') + dec : '');
}

/**
 * Back from what the field shows to the raw typed value. Either key works
 * as the decimal point: the currency's own, or its thousands mark typed at
 * the very end (the phone's keyboard has only one of them), or a pasted "4,99".
 */
export function unshownTyped(raw: string, before: string, currency: string): string {
  const g = formatFor(currency).miles;
  const d = g === ',' ? '.' : ',';
  const s = raw.replace(/[^\d.,]/g, '');
  const pasted = raw.length - before.length > 1;
  if (pasted) {
    // Pasted or dictated in the other currency's format (audit 2026-12-11, FIN-4):
    // with both marks the last one is the decimal ("1.234,56" in dollars = 1234,56);
    // one mark followed by exactly three digits, or repeated, groups thousands ("20.000" = 20000).
    const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    const marks = s.match(/[.,]/g) ?? [];
    if (new Set(marks).size === 2) return `${s.slice(0, last).replace(/\D/g, '')}.${s.slice(last + 1)}`;
    if (marks.length > 1 || (marks.length === 1 && s.length - last === 4)) return s.replace(/\D/g, '');
  }
  const at = s.indexOf(d);
  if (at >= 0) return `${s.slice(0, at).split(g).join('')}.${s.slice(at + 1).replace(/[.,]/g, '')}`;
  if (s.endsWith(g) && !before.endsWith(g)) return `${s.slice(0, -1).split(g).join('')}.`;
  // Pasted or dictated in one go ("4,99" in dollars): 1-2 digits after the last mark are cents.
  const last = s.lastIndexOf(g);
  if (last >= 0 && s.length - last <= 3 && pasted) return `${s.slice(0, last).split(g).join('')}.${s.slice(last + 1)}`;
  return s.split(g).join('');
}

/** The symbol the app writes for `code` ('$', '€', 'R$'...). */
export function symbolOf(code: string): string {
  return formatFor(code).simbolo;
}

/** Just the active currency's symbol ('$', '€'...), for axes and short labels. */
export function currencySymbol(): string {
  return formatFor(current.currency).simbolo;
}

/** Compact version for charts: $ 2,5 M */
export function formatCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const sym = currencySymbol();
  if (abs >= 1_000_000) {
    return `${sign}${sym} ${(abs / 1_000_000).toFixed(1).replace('.', ',')} M`;
  }
  if (abs >= 1_000) return `${sign}${sym} ${Math.round(abs / 1_000)} k`;
  return `${sign}${sym} ${abs}`;
}

/**
 * Accepts whatever the user types: '85000', '85.000', '$ 85.000', '85,000'.
 * Returns null if there's no valid number.
 */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[^\d-]/g, '');
  if (cleaned === '' || cleaned === '-') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * For lines that wrap (Inicio's hero): the symbol and the sign never stay at
 * the end of a line apart from their figure, "de $ ⏎ 51.078" (audit 2026-12-11, FE-3).
 */
export function noBreak(text: string): string {
  return text.replace(/([^\s\d.,]) (?=[\d$€£¥₩₹R])/gu, '$1\u00A0');
}
