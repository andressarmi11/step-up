import { describe, expect, it } from 'vitest';
import { dictationLang } from './speech';

describe('dictationLang', () => {
  it('follows the app language, not the currency', () => {
    expect(dictationLang('en', 'es-CO')).toBe('en-US');
    expect(dictationLang('es', 'en-US')).toBe('es-CO');
  });
  it('keeps the accent when the language matches', () => {
    expect(dictationLang('es', 'es-MX')).toBe('es-MX');
    expect(dictationLang('en', 'en-GB')).toBe('en-GB');
    expect(dictationLang('es')).toBe('es-CO');
  });
});
