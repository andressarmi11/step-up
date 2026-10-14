import { describe, expect, it } from 'vitest';
import { cleanTyped, parseTyped, sharedMoney, toUnits } from './money';

describe('shared money', () => {
  it('counts cents for dollars, whole pesos for COP', () => {
    expect(toUnits(667, 'USD')).toBe(6.67);
    expect(toUnits(80_000, 'COP')).toBe(80_000);
    expect(sharedMoney(667, 'USD')).toBe('$6.67');
    expect(sharedMoney(2_000, 'USD')).toBe('$20');
    expect(sharedMoney(80_000, 'COP')).toBe('$ 80.000');
  });

  it('reads what is typed', () => {
    expect(cleanTyped('20,567', 'USD')).toBe('20,56');
    expect(cleanTyped('007.5', 'EUR')).toBe('7.5');
    expect(cleanTyped('80.000', 'COP')).toBe('80000');
    expect(parseTyped('20,5', 'USD')).toBe(2_050);
    expect(parseTyped('20', 'USD')).toBe(2_000);
    expect(parseTyped('80000', 'COP')).toBe(80_000);
  });
});
