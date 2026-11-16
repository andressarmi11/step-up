import { describe, expect, it } from 'vitest';
import { ES } from './texts.es';

/**
 * Audit 2026-11-15 FE-11: a text nobody shows is weight in the first load
 * (Spanish ships with the app) and noise when editing copy. Every key must
 * appear in src as a string, or start with a prefix the code builds by hand
 * (t(`chart.kind.${kind}`)): those prefixes are read from the code itself.
 */
const sources = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/i18n/texts.*', '!/src/**/*.test.ts'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

describe('i18n keys', () => {
  it('every text is used somewhere in src', () => {
    const code = Object.values(sources).join('\n');
    const literals = new Set([...code.matchAll(/['"`]([\w.-]+)['"`]/g)].map((m) => m[1]!));
    const prefixes = [...code.matchAll(/`([\w.]+\.[\w]*)\$\{/g)].map((m) => m[1]!);
    expect(prefixes.length).toBeGreaterThan(5);
    const unused = Object.keys(ES).filter((k) => !literals.has(k) && !prefixes.some((p) => k.startsWith(p)));
    expect(unused).toEqual([]);
  });
});
