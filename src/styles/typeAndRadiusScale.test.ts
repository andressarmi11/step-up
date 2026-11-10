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

describe('type and radius scale', () => {
  const stray: string[] = [];
  for (const [file, text] of Object.entries(sources)) {
    if (file.includes('/landing/')) continue;
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/fontSize: (\d+(?:\.\d+)?)(?![\d.])/g)) {
        const n = Number(m[1]);
        if (n <= 36 && !FONT.has(n)) stray.push(`${file}:${i + 1} fontSize ${n}`);
      }
      for (const m of line.matchAll(/borderRadius: (\d+(?:\.\d+)?)(?![\d.])/g)) {
        const n = Number(m[1]);
        // Under 10 it's a dot, a bar or a tick, not a surface.
        if (n >= 10 && !RADIUS.has(n)) stray.push(`${file}:${i + 1} borderRadius ${n}`);
      }
    });
  }
  it('uses only 12, 13, 15, 17, 22 and 34 for text, and 10, 14, 20 or round for corners', () => {
    expect(stray).toEqual([]);
  });
});
