import { describe, expect, it } from 'vitest';
import { isAppPath } from './appPath';

const origin = 'https://stepup-finance.com';

describe('isAppPath (audit 2026-12-05, SEC-3)', () => {
  it('opens the app’s own paths', () => {
    expect(isAppPath('/buzon', origin)).toBe(true);
    expect(isAppPath('/movimientos?ir=abc', origin)).toBe(true);
  });

  it('never another site, however it is written', () => {
    for (const url of ['//otro.com', '/\\otro.com', '/\\/otro.com', 'https://otro.com', 'javascript:alert(1)', '', undefined, 42]) {
      expect(isAppPath(url, origin)).toBe(false);
    }
  });
});
