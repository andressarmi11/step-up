import { describe, expect, it } from 'vitest';
import { cleanPayInfo } from './types';

describe('cleanPayInfo', () => {
  it('trims, and needs both a bank and a number', () => {
    expect(cleanPayInfo({ bank: '  Davivienda ', accountType: 'checking', number: ' 0550  1234 ' }))
      .toEqual({ bank: 'Davivienda', accountType: 'checking', number: '0550 1234' });
    expect(cleanPayInfo({ bank: 'Nu', accountType: 'key', number: '  ' })).toBeNull();
    expect(cleanPayInfo({ bank: '', accountType: 'key', number: '@ana' })).toBeNull();
    expect(cleanPayInfo(null)).toBeNull();
  });

  it('an unknown account type falls back to savings', () => {
    expect(cleanPayInfo({ bank: 'BBVA', accountType: 'x' as never, number: '1' })?.accountType).toBe('savings');
  });
});
