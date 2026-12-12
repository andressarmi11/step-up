import { describe, expect, it } from 'vitest';
import { cleanTyped, parseTyped, parseTypedUnits, sharedMoney, toUnits, unitsTyped } from './money';
import { convert } from '@/lib/currencies';

describe('shared money', () => {
  it('counts cents for dollars, whole pesos for COP', () => {
    expect(toUnits(667, 'USD')).toBe(6.67);
    expect(toUnits(80_000, 'COP')).toBe(80_000);
    expect(sharedMoney(667, 'USD')).toBe('$6.67');
    expect(sharedMoney(2_000, 'USD')).toBe('$20');
    expect(sharedMoney(80_000, 'COP')).toBe('$\u00a080.000');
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

describe('personal amount fields in a foreign currency (audit 2026-11-15, FIN-3)', () => {
  it('editing a USD 12.99 purchase keeps 12.99 and $51.960 at 4.000', () => {
    const text = unitsTyped(12.99, 'USD');
    expect(text).toBe('12.99');
    const original = parseTypedUnits(text, 'USD');
    expect(original).toBe(12.99);
    expect(convert(original!, 4000)).toBe(51_960);
  });

  it('whole amounts and pesos stay as before', () => {
    expect(unitsTyped(15, 'USD')).toBe('15');
    expect(parseTypedUnits('20,5', 'USD')).toBe(20.5);
    expect(parseTypedUnits('80000', 'COP')).toBe(80_000);
    expect(unitsTyped(80_000, 'COP')).toBe('80000');
    expect(parseTypedUnits('', 'USD')).toBeNull();
  });
});
