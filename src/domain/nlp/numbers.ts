/**
 * Money amounts written the way a person says or types them.
 *
 * Covers what shows up in dictation and in Colombian bank SMS:
 *   "45000"  "45.000"  "$ 45.000"  "45 mil"  "45k"  "45 lucas"
 *   "cuarenta y cinco mil"  "un millon"  "1.2 millones"  "dos millones y medio"
 *
 * Returns the value with cents: pesos are rounded by the caller (parse.ts).
 */

const UNIDADES: Record<string, number> = {
  cero: 0, un: 1, one: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21,
  veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70,
  ochenta: 80, noventa: 90,
  // English
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const HUNDREDS: Record<string, number> = {
  cien: 100, ciento: 100, doscientos: 200, trescientos: 300,
  cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700,
  ochocientos: 800, novecientos: 900,
};

/** 'mil'/'millon' multiply whatever's accumulated to their left. */
const SCALES: Record<string, number> = {
  mil: 1_000,
  miles: 1_000,
  millon: 1_000_000,
  millones: 1_000_000,
  // Colombian colloquialisms: "45 lucas", "dos palos".
  luca: 1_000,
  lucas: 1_000,
  palo: 1_000_000,
  palos: 1_000_000,
  thousand: 1_000,
  thousands: 1_000,
  million: 1_000_000,
  millions: 1_000_000,
};

/** Strips accents and lowercases, without touching digits or separators. */
export function normalizeText(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * A number written in digits: '45.000', '45,000', '1.2', '45'.
 *
 * Separators are ambiguous and have to be decided: in Colombia the dot
 * is a thousands separator, but "1.2 millones" uses the dot as a
 * decimal point. The rule is the size of the last group — three digits
 * means thousands, anything else means decimal.
 */
function digitsToNumber(raw: string): number | null {
  const clean = raw.replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(clean)) return null;

  const separators = clean.match(/[.,]/g) ?? [];
  if (separators.length === 0) return Number(clean);

  const last = clean.lastIndexOf(separators[separators.length - 1]!);
  const queue = clean.slice(last + 1);

  // Final group of 3 digits with more than one separator => all are thousands.
  if (queue.length === 3) return Number(clean.replace(/[.,]/g, ''));
  // Otherwise, the last separator is decimal.
  const integer = clean.slice(0, last).replace(/[.,]/g, '');
  return Number(`${integer || '0'}.${queue}`);
}

/** Loose words to a number: ['cuarenta','y','cinco','mil'] -> 45000 */
function wordsToNumber(words: string[]): number | null {
  let total = 0;
  let partial = 0;
  let sawSomething = false;

  for (const p of words) {
    if (p === 'y' || p === 'and' || p === 'a') continue;
    if (p === 'hundred') {
      // English multiplies: "two hundred" = 200.
      partial = (partial === 0 ? 1 : partial) * 100;
      sawSomething = true;
      continue;
    }
    if (p === 'medio' || p === 'media' || p === 'half') {
      // "dos millones y medio": medio applies to the last scale used.
      continue;
    }
    if (p in UNIDADES) {
      partial += UNIDADES[p]!;
      sawSomething = true;
    } else if (p in HUNDREDS) {
      partial += HUNDREDS[p]!;
      sawSomething = true;
    } else if (p in SCALES) {
      const scale = SCALES[p]!;
      // "mil" alone, with nothing before it, is worth 1000.
      total += (partial === 0 ? 1 : partial) * scale;
      partial = 0;
      sawSomething = true;
    } else {
      return null;
    }
  }
  if (!sawSomething) return null;
  return total + partial;
}

export interface FoundAmount {
  value: number;
  /** The piece of text that produced it, so it can be stripped from the concept. */
  text: string;
}

/** Rounds to cents: dollars and euros keep them; pesos are rounded by the caller. */
const cents = (v: number): number => Math.round(v * 100) / 100;

/**
 * "Tu saldo es $1.500.000. Compraste $20.000": a "$" with "saldo" or "cupo"
 * in the three words before it is the balance, not the movement (FIN-12).
 */
export function isBalanceFigure(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 60), at).split(/\s+/).filter(Boolean).slice(-3);
  return before.some((w) => /^(saldo|cupo)/.test(w));
}

const DOLLAR_AMOUNT = /\$\s{0,2}(\d[\d.,]{0,20})\s*(millions?|millon(?:es)?|thousands?|mil(?:es)?|k)?(?![a-z])/g;
// The alternatives go from LONGEST to shortest on purpose: regex alternation
// is ordered, so having 'mil' before 'millones' made '2 millones' match 'mil'.
// "(?![a-z])": "2 kilos" or "2 milanesas" are not 2000.
const WITH_DIGITS = /\$?\s*(\d[\d.,]*)\s*(millions?|millon(?:es)?|thousands?|mil(?:es)?|luca(?:s)?|palo(?:s)?|k)?(?![a-z])(\s+y\s+medio|\s+and\s+a\s+half)?/g;

interface Figure { value: number; text: string; at: number; end: number; scale: number }

function scaleOf(word: string | undefined): number {
  if (!word) return 1;
  return word === 'k' ? 1_000 : (SCALES[word] ?? 1);
}

/**
 * Finds the amount in the text. Returns null if there is none.
 *
 * With several figures (audit 2026-11-15, FIN-5): "2 pizzas de 30 mil" is
 * $30.000, not $2. A figure with a scale ("mil", "millones") wins; without
 * one, the first of four digits or more; otherwise the first. "1 millón 200
 * mil" and "15 mil 500" are one figure. Values keep cents ("12,5 dólares"):
 * the caller rounds pesos.
 */
export function findAmount(originalText: string): FoundAmount | null {
  const text = normalizeText(originalText);

  // 0. A figure after "$" is the amount, whatever came before it: in a bank
  // SMS "recibiste una transferencia ... por $300,000.00" the old first-match
  // read "una" or an account number (*7145) instead. A balance is skipped.
  for (const dollar of text.matchAll(DOLLAR_AMOUNT)) {
    if (isBalanceFigure(text, dollar.index)) continue;
    const base = digitsToNumber(dollar[1]!.replace(/[.,]$/, ''));
    if (base !== null) return { value: cents(base * scaleOf(dollar[2])), text: dollar[0]!.trim() };
  }

  // 1. Digits, with an optional scale: "45.000", "$45.000", "45 mil", "1.2 millones", "45k"
  const figures: Figure[] = [];
  for (const m of text.matchAll(WITH_DIGITS)) {
    const base = digitsToNumber(m[1]!);
    if (base === null) continue;
    if (m[0]!.trimStart().startsWith('$') && isBalanceFigure(text, m.index + m[0]!.indexOf('$'))) continue;
    const scale = m[2] ? scaleOf(m[2]) : 0;
    let value = base * (scale || 1);
    if (m[3]) value += (scale || 1) / 2;
    const prev = figures[figures.length - 1];
    const gap = prev ? text.slice(prev.end, m.index) : '';
    // "1 millón 200 mil", "15 mil 500": a smaller part right after ("90 mil 3 personas" is not).
    if (prev && prev.scale >= 1_000 && /^\s*(y\s+)?$/.test(gap) && /^\s*\d/.test(m[0]!) && value >= 100 && value < prev.scale && !m[3]) {
      prev.value += value;
      prev.text = text.slice(prev.at, m.index + m[0]!.length).trim();
      prev.end = m.index + m[0]!.length;
      prev.scale = scale || 1;
      continue;
    }
    const lead = m[0]!.length - m[0]!.trimStart().length;
    figures.push({ value, text: m[0]!.trim(), at: m.index + lead, end: m.index + m[0]!.length, scale });
  }
  const best = figures.find((f) => f.scale >= 1_000 || f.text.startsWith('$'))
    ?? figures.find((f) => f.value >= 1_000)
    ?? figures[0];
  if (best) return { value: cents(best.value), text: best.text };

  // 2. Fully in words: "cuarenta y cinco mil", "dos millones y medio"
  const tokens = text.split(/\s+/);
  for (let start = 0; start < tokens.length; start++) {
    // Bounded window: a figure spoken in Spanish never goes past about
    // eight words ("doscientos cuarenta y cinco mil quinientos"). Without
    // a cap this was O(n^3) over the whole text, and 2000 characters of
    // number words took ~380 ms per call — which multiplies across every
    // inbox entry, on every render.
    for (let end = Math.min(tokens.length, start + 8); end > start; end--) {
      const chunk = tokens.slice(start, end);
      // At least one scale or number; avoids capturing lone "y"s.
      if (!chunk.some((p) => p in UNIDADES || p in HUNDREDS || p in SCALES || p === 'hundred')) continue;
      const value = wordsToNumber(chunk);
      // "una transferencia", "un pago": an article, not the amount 1.
      const onlyArticle = chunk.every((p) => p === 'un' || p === 'una' || p === 'uno' || p === 'y' || p === 'a' || p === 'and' || p === 'one');
      if (value !== null && value > 0 && !onlyArticle) {
        const half = chunk.includes('medio') || chunk.includes('media') || chunk.includes('half');
        const usedScale = chunk.find((p) => p in SCALES);
        const extra = half && usedScale ? (SCALES[usedScale]! / 2) : 0;
        return { value: Math.round(value + extra), text: chunk.join(' ') };
      }
    }
  }

  return null;
}
