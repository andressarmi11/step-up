import { describe, expect, it } from 'vitest';

/**
 * Design review 2026-11-10 (lot 6): six letter sizes and four corner radii.
 * Thirty of each had grown, which is why two screens built weeks apart never
 * quite matched. A size written by hand outside the list fails here.
 * Big figures (the hero numbers, over 34) and the marketing landing are apart.
 */
const FONT = new Set([12, 13, 15, 17, 22, 34]);
const RADIUS = new Set([10, 14, 20, 999]);

const sources = import.meta.glob('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sheets = import.meta.glob('/src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** `fontSize: 15` and both sides of `fontSize: big ? 17 : 15` (audit 2026-11-10, FE-2). */
function numbersOf(line: string, prop: string): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(new RegExp(`${prop}: ([^,}]+)`, 'g'))) {
    const expr = m[1]!;
    const plain = /^(\d+(?:\.\d+)?)\s*$/.exec(expr);
    if (plain) out.push(Number(plain[1]));
    // The rem scale (FE-4): 'var(--fs-15)'.
    for (const v of expr.matchAll(/var\(--fs-(\d+)\)/g)) out.push(Number(v[1]));
    for (const b of expr.matchAll(/[?:]\s*'?(\d+(?:\.\d+)?)'?\s*(?=[:)]|$)/g)) out.push(Number(b[1]));
    // Written as text: '28px 28px 0 0'.
    for (const t of expr.matchAll(/(\d+(?:\.\d+)?)px/g)) out.push(Number(t[1]));
  }
  return out;
}

describe('type and radius scale', () => {
  const stray: string[] = [];
  for (const [file, text] of Object.entries(sources)) {
    if (file.includes('/landing/')) continue;
    text.split('\n').forEach((line, i) => {
      for (const n of numbersOf(line, 'fontSize')) {
        if (n <= 36 && !FONT.has(n)) stray.push(`${file}:${i + 1} fontSize ${n}`);
      }
      for (const n of numbersOf(line, 'borderRadius')) {
        // Under 10 it's a dot, a bar or a tick, not a surface.
        if (n >= 10 && !RADIUS.has(n)) stray.push(`${file}:${i + 1} borderRadius ${n}`);
      }
    });
  }
  for (const [file, text] of Object.entries(sheets)) {
    if (file.includes('/landing/')) continue;
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
        const n = Number(m[1]);
        if (n <= 36 && !FONT.has(n)) stray.push(`${file}:${i + 1} font-size ${n}`);
      }
      for (const m of line.matchAll(/(?:border-radius|--radius-[\w-]+):\s*(\d+(?:\.\d+)?)px(?=\s*(?:!important)?\s*[;}])/g)) {
        const n = Number(m[1]);
        if (n >= 10 && !RADIUS.has(n)) stray.push(`${file}:${i + 1} radius ${n}`);
      }
    });
  }
  // Texto Grande (audit 2026-11-15 FE-4): a size of the scale written in px
  // doesn't grow with <html>'s font-size. scripts/font-size-to-rem.mjs fixes it.
  const inPx: string[] = [];
  for (const [file, text] of Object.entries(sources)) {
    if (file.includes('/landing/')) continue;
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/fontSize: ([^,}]+)/g)) {
        if (/(^|[?:]\s*)(12|13|15|17|22|34)\s*(?=[:)]|$)/.test(m[1]!)) inPx.push(`${file}:${i + 1}`);
      }
    });
  }
  for (const [file, text] of Object.entries(sheets)) {
    if (file.includes('/landing/')) continue;
    text.split('\n').forEach((line, i) => {
      if (/font-size:\s*(12|13|15|17|22|34)px/.test(line)) inPx.push(`${file}:${i + 1}`);
    });
  }
  it('writes the scale in rem (var(--fs-N)), so Texto Grande reaches it', () => {
    expect(inPx).toEqual([]);
  });
  it('reads the stylesheets too', () => {
    expect(Object.values(sheets).join('')).toContain('.chip-row');
  });
  it('uses only 12, 13, 15, 17, 22 and 34 for text, and 10, 14, 20 or round for corners', () => {
    expect(stray).toEqual([]);
  });
});
