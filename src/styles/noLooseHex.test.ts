import { describe, expect, it } from 'vitest';

/**
 * Índigo rule (REFACTOR-INDIGO §0): components take every color from the
 * tokens in tokens.css, so light and dark stay in one place. A hex string
 * literal in a component is a color that ignores the theme.
 * Logo.tsx is the exception: its fixed variants are the app icon's colors.
 * So is the desktop landing (docs/LANDING.md): always dark whatever the app
 * theme, and its phone copies iOS's own colors. And CardNetworkLogo.tsx: card
 * network logos keep their brand colors in both themes.
 */
const SOURCES = import.meta.glob<string>(
  ['/src/{app,components,features}/**/*.tsx', '!/src/components/ui/Logo.tsx', '!/src/features/landing/**', '!/src/features/payment-methods/CardNetworkLogo.tsx'],
  { query: '?raw', import: 'default', eager: true },
);

describe('colors come from tokens', () => {
  it('no hex string literals in components', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
    const offenders = Object.entries(SOURCES).flatMap(([path, source]) =>
      [...source.matchAll(/['"`]#[0-9A-Fa-f]{3,8}['"`]/g)].map((m) => `${path}: ${m[0]}`));
    expect(offenders).toEqual([]);
  });
});
