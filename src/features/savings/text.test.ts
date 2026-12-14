import { describe, expect, it } from 'vitest';
import { short } from './text';

describe('short: Ayúdame a ahorrar amounts (audit 2026-12-14, FE-8, D3 b)', () => {
  it('always carries its "$", with no-break spaces', () => {
    expect(short(11_000)).toBe('$ 11 K');
    expect(short(1_800_000)).toBe('$ 1,8 M');
    expect(short(950)).toBe('$ 950');
    expect(short(0)).toBe('$ 0');
  });
  it('a negative keeps its sign in front', () => {
    expect(short(-1_800_000)).toBe('−$ 1,8 M');
  });
});
