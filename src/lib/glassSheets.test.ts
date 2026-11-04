import { describe, expect, it } from 'vitest';
import { clampClarity, GLASS_SHEETS_DEFAULT, glassSheetsVars, sheetTint } from './glassSheets';

describe('Menús y hojas en cristal', () => {
  it('is off by default, at the middle Claridad', () => {
    expect(GLASS_SHEETS_DEFAULT).toEqual({ on: false, clarity: 50 });
  });

  it('Claridad goes from 92 % surface (most solid) to 55 % (clearest), never below', () => {
    expect(sheetTint(0)).toBe(92);
    expect(sheetTint(100)).toBe(55);
    expect(sheetTint(500)).toBe(55);
    expect(clampClarity(Number.NaN)).toBe(50);
  });

  it('applies only when on and the phone does not ask for less transparency', () => {
    expect(glassSheetsVars({ on: true, clarity: 50 }).active).toBe(true);
    expect(glassSheetsVars({ on: false, clarity: 50 }).active).toBe(false);
    expect(glassSheetsVars({ on: true, clarity: 50 }, { reducedTransparency: true }).active).toBe(false);
    expect(glassSheetsVars({ on: true, clarity: 100 }).bg).toBe('color-mix(in srgb, var(--surface) 55%, transparent)');
  });
});
