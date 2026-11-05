/**
 * Importar el extracto (auditoría 1.3.0, propuesta 10): a bank statement in
 * CSV or Excel becomes Buzón entries, so a new person doesn't start from zero.
 * Each row is written as the bank SMS the app already reads ("Compraste $X en
 * Y el dd/mm/aaaa"), so it goes through the same parser and the same "Por
 * revisar" as everything else: one reader, no second set of rules.
 *
 * Pure on purpose: the screen only reads the file and inserts the texts.
 */
import type { ISODate, TransactionType } from '../types';

export type Cell = string | number | Date | boolean | null | undefined;

export interface StatementRow {
  date: ISODate;
  description: string;
  /** Whole units, always positive; `type` says which way it went. */
  amount: number;
  type: TransactionType;
}

/** The most rows one import sends to the Buzón (the most recent ones). */
export const MAX_ROWS = 300;

/** CSV with `,` or `;` (Excel in Spanish), quotes and "" inside quotes. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  // The first lines decide: a title line above the header has no separators.
  const first = clean.split(/\r?\n/, 6).join('\n');
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';'
    : (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const c = clean[i]!;
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const pad = (n: number) => String(n).padStart(2, '0');

function validISO(y: number, m: number, d: number): ISODate | null {
  if (y < 100) y += 2000;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** A date cell: Excel date, Excel serial, yyyy-mm-dd, yyyy/mm/dd, yyyymmdd, dd/mm/yyyy, dd-mm-yy… */
export function readDate(cell: Cell): ISODate | null {
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? null : validISO(cell.getUTCFullYear(), cell.getUTCMonth() + 1, cell.getUTCDate());
  if (typeof cell === 'number') {
    if (cell < 30000 || cell > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(cell) * 86_400_000);
    return validISO(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = String(cell ?? '').trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return validISO(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return validISO(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(s);
  if (m) return validISO(+m[3]!, +m[2]!, +m[1]!);
  return null;
}

/** A money cell: 45000, "-45.000", "$ 1.234.567,89", "(45,000.00)". null if it isn't one. */
export function readAmount(cell: Cell): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  let s = String(cell ?? '').trim();
  if (!s || /[a-z]{3,}/i.test(s.replace(/cop|usd|\$/gi, ''))) return null;
  const negative = /^\(.*\)$/.test(s) || /^-|-$/.test(s.replace(/[\s$]|cop/gi, ''));
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decimal: string | null = null;
  if (lastDot >= 0 && lastComma >= 0) decimal = lastDot > lastComma ? '.' : ',';
  else {
    const sep = lastDot >= 0 ? '.' : lastComma >= 0 ? ',' : null;
    if (sep && s.split(sep).length === 2 && /^\d{1,2}$/.test(s.slice(s.lastIndexOf(sep) + 1))) decimal = sep;
  }
  const [whole, cents = ''] = decimal ? [s.slice(0, s.lastIndexOf(decimal)), s.slice(s.lastIndexOf(decimal) + 1)] : [s, ''];
  const n = Number(whole.replace(/[.,]/g, '') + (cents ? `.${cents}` : ''));
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

const H = {
  date: /fecha|date/,
  description: /descrip|concepto|detalle|referencia|comercio|description|merchant|narrat|movimiento|transacci/,
  debit: /d[eé]bito|cargo|retiro|salida|egreso|debit|withdraw|out\b/,
  credit: /cr[eé]dito|abono|ingreso|entrada|dep[oó]sito|credit|deposit|\bin\b/,
  amount: /valor|monto|importe|amount|cantidad|total/,
  skip: /saldo|balance|sucursal|oficina|branch/,
};

interface Columns { date: number; description: number; amount?: number; debit?: number; credit?: number }

function byHeader(header: string[]): Columns | null {
  const names = header.map((h) => h.toLowerCase().trim());
  const find = (re: RegExp, taken: number[] = []) => names.findIndex((n, i) => !taken.includes(i) && re.test(n) && !H.skip.test(n));
  const date = find(H.date);
  if (date < 0) return null;
  const description = find(H.description, [date]);
  const debit = find(H.debit, [date, description]);
  const credit = find(H.credit, [date, description, debit]);
  const amount = find(H.amount, [date, description, debit, credit]);
  if (description < 0 || (amount < 0 && debit < 0 && credit < 0)) return null;
  return {
    date, description,
    ...(amount >= 0 ? { amount } : {}), ...(debit >= 0 ? { debit } : {}), ...(credit >= 0 ? { credit } : {}),
  };
}

/** Without a header: the date column, the wordiest column, and the first money column after it. */
function byContent(rows: Cell[][]): Columns | null {
  const width = Math.max(...rows.map((r) => r.length));
  const sample = rows.slice(0, 50);
  const share = (i: number, ok: (c: Cell) => boolean) => sample.filter((r) => ok(r[i])).length / sample.length;
  const cols = [...Array(width).keys()];
  const date = cols.find((i) => share(i, (c) => readDate(c) !== null) > 0.6);
  if (date === undefined) return null;
  const textLen = (i: number) => sample.reduce((a, r) => a + (typeof r[i] === 'string' && readAmount(r[i]) === null ? String(r[i]).length : 0), 0);
  const description = cols.filter((i) => i !== date).sort((a, b) => textLen(b) - textLen(a))[0];
  const amount = cols.find((i) => i !== date && i !== description && share(i, (c) => readAmount(c) !== null) > 0.6);
  if (description === undefined || amount === undefined) return null;
  return { date, description, amount };
}

/**
 * The movements of a statement table (CSV rows or Excel sheet rows). Rows that
 * aren't movements (titles, totals, empty lines) are skipped. Most recent first,
 * at most MAX_ROWS.
 */
export function readStatement(table: Cell[][]): StatementRow[] {
  const headerAt = table.slice(0, 20).findIndex((r) => byHeader(r.map((c) => String(c ?? ''))) !== null);
  const cols = headerAt >= 0 ? byHeader(table[headerAt]!.map((c) => String(c ?? ''))) : byContent(table);
  if (!cols) return [];
  const out: StatementRow[] = [];
  for (const r of table.slice(headerAt + 1)) {
    const date = readDate(r[cols.date]);
    const description = String(r[cols.description] ?? '').replace(/\$/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!date || !description) continue;
    let signed: number | null = null;
    if (cols.debit !== undefined || cols.credit !== undefined) {
      const out_ = cols.debit !== undefined ? Math.abs(readAmount(r[cols.debit]) ?? 0) : 0;
      const in_ = cols.credit !== undefined ? Math.abs(readAmount(r[cols.credit]) ?? 0) : 0;
      signed = in_ - out_ || (cols.amount !== undefined ? readAmount(r[cols.amount]) : null);
    } else if (cols.amount !== undefined) signed = readAmount(r[cols.amount]);
    if (signed == null || Math.round(signed) === 0) continue;
    out.push({ date, description, amount: Math.round(Math.abs(signed)), type: signed > 0 && hasIncomeSigns(cols, table, headerAt) ? 'income' : 'expense' });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_ROWS);
}

/**
 * A single amount column with no negative numbers is a list of charges (a
 * card statement): everything positive is an expense. With negatives, or
 * separate debit/credit columns, positive means money in.
 */
function hasIncomeSigns(cols: Columns, table: Cell[][], headerAt: number): boolean {
  if (cols.debit !== undefined || cols.credit !== undefined) return true;
  return table.slice(headerAt + 1).some((r) => (readAmount(r[cols.amount!]) ?? 0) < 0);
}

/** The row as the SMS the Buzón already understands. */
export function inboxText(row: StatementRow): string {
  const [y, m, d] = row.date.split('-');
  const amount = row.amount.toLocaleString('es-CO').replace(/\s/g, '.');
  const when = `${d}/${m}/${y}`;
  return row.type === 'income'
    ? `Recibiste $${amount} de ${row.description} el ${when}`
    : `Compraste $${amount} en ${row.description} el ${when}`;
}
