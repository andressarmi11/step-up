import { describe, expect, it } from 'vitest';
import { cleanTyped, installmentShown, installmentTyped, installmentValue, parseTyped, parseTypedUnits, retyped, sharedMoney, toUnits, unitsTyped } from './money';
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

describe('retyped (audit 2026-12-11, FIN-3: what is seen is what is saved)', () => {
  it('to a currency without cents rounds like the field shows it', () => {
    expect(retyped('4.99', 'COP')).toBe('5');
    expect(parseTypedUnits(retyped('4.99', 'COP'), 'COP')).toBe(5);
    expect(retyped('4,4', 'COP')).toBe('4');
  });
  it('to a currency with cents keeps it as typed', () => {
    expect(retyped('80000', 'USD')).toBe('80000');
    expect(retyped('4.99', 'EUR')).toBe('4.99');
    expect(retyped('', 'COP')).toBe('');
  });
});

describe('Valor de la cuota (audit 2026-12-11, FIN-5)', () => {
  it('with cents in the main currency "4,99" is 4,99, never 499', () => {
    const text = installmentTyped('4,99', '', 'MXN');
    expect(installmentValue(text, 'MXN')).toBe(4.99);
    expect(installmentShown('20000.5', 'USD')).toBe('20,000.5');
  });
  it('in pesos it groups thousands as before', () => {
    expect(installmentTyped('400000', '', 'COP')).toBe('400.000');
    expect(installmentValue('400.000', 'COP')).toBe(400000);
  });
});

describe('Repetidos with cents in another currency (audit 2026-12-14, FIN-3)', () => {
  it('US$ 9,99 is shown as 9.99 and saved back as 9.99, not 10', () => {
    const shown = unitsTyped(9.99, 'USD');
    expect(shown).toBe('9.99');
    expect(parseTypedUnits(shown, 'USD')).toBe(9.99);
    expect(parseTypedUnits(cleanTyped('9,99', 'USD'), 'USD')).toBe(9.99);
  });
  it('whole pesos stay whole', () => {
    expect(parseTypedUnits(unitsTyped(80_000, 'COP'), 'COP')).toBe(80_000);
  });
});
