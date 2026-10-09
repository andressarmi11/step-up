import { describe, expect, it } from 'vitest';

/**
 * Ad blockers hide elements by class name: AdBlock Plus / EasyList hide
 * `.ad-root`, `.ad-row`, `.ad-side`… So the desktop Análisis (1.11.0), laid
 * out with `ad-*` classes, showed only its header for anyone with one — the
 * cards were there, hidden by the extension. No class of ours may look like
 * an ad slot: nothing starting with `ad-`, `ad_`, `ads-`, `advert`, nor
 * `banner-ad` style names.
 */
const AD_LIKE = /^(ad|ads)([-_]|$)|^advert|[-_]ad([-_]|$)|^sponsor/i;

const SOURCES = import.meta.glob<string>(['/src/**/*.{ts,tsx,css}', '!/src/**/*.test.ts'], { query: '?raw', import: 'default', eager: true });

/** Class names in CSS selectors and in className="…" / className={`…`} strings. */
function classNames(source: string, css: boolean): string[] {
  const found: string[] = [];
  if (css) {
    for (const m of source.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) found.push(m[1]!);
  } else {
    for (const m of source.matchAll(/className=\{?\s*["'`]([^"'`]*)["'`]/g)) {
      found.push(...m[1]!.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean));
    }
    // Pieces added inside a template literal: `x${cond ? ' ad-split' : ''}`.
    for (const m of source.matchAll(/className=\{`[^`]*`\}/g)) {
      for (const s of m[0].matchAll(/'([^']*)'/g)) found.push(...s[1]!.split(/\s+/).filter(Boolean));
    }
  }
  return found;
}

describe('class names an ad blocker would hide', () => {
  it('none in src', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
    const offenders = Object.entries(SOURCES).flatMap(([path, source]) => classNames(source, path.endsWith('.css'))
      .filter((c) => AD_LIKE.test(c))
      .map((c) => `${path}: ${c}`));
    expect(offenders).toEqual([]);
  });

  it('catches the names that hid Análisis', () => {
    expect(classNames('<div className="ad-root" />', false).filter((c) => AD_LIKE.test(c))).toEqual(['ad-root']);
    expect(classNames('.ad-row1 > * {}', true).filter((c) => AD_LIKE.test(c))).toEqual(['ad-row1']);
    expect(classNames("<div className={`x${a ? ' ad-split' : ''}`} />", false).filter((c) => AD_LIKE.test(c))).toEqual(['ad-split']);
  });
});
