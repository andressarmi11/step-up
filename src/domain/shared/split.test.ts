import { describe, expect, it } from 'vitest';
import { checkSplit, computeShares, initExact, initPct, splitEqual, splitPct } from './split';

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('equal split', () => {
  it('divides in whole pesos and gives the leftover to whoever paid', () => {
    const s = splitEqual(100_000, ['me', 'laura', 'camilo'], 'laura');
    expect(s).toEqual({ me: 33_333, laura: 33_334, camilo: 33_333 });
    expect(sum(s)).toBe(100_000);
  });

  it('gives it to the first person when the payer is not in the split', () => {
    expect(splitEqual(100, ['a', 'b', 'c'], 'z')).toEqual({ a: 34, b: 33, c: 33 });
  });

  it('spreads a bigger leftover one unit each, payer first', () => {
    expect(splitEqual(20, ['me', 'santi', 'emma'], 'me')).toEqual({ me: 7, santi: 7, emma: 6 });
    expect(splitEqual(20, ['a', 'b', 'c'], 'c')).toEqual({ a: 7, b: 6, c: 7 });
  });

  it('in cents, 20 USD in three is 6,67 / 6,67 / 6,66', () => {
    expect(splitEqual(2_000, ['me', 'santi', 'emma'], 'me')).toEqual({ me: 667, santi: 667, emma: 666 });
    expect(splitPct(2_000, ['a', 'b', 'c'], { a: 34, b: 33, c: 33 })).toEqual({ a: 680, b: 660, c: 660 });
  });

  it('handles nobody', () => {
    expect(splitEqual(100, [], 'a')).toEqual({});
  });
});

describe('percentage split', () => {
  it('40/30/30 of the prototype market', () => {
    expect(splitPct(285_000, ['me', 'laura', 'camilo'], { me: 40, laura: 30, camilo: 30 }))
      .toEqual({ me: 114_000, laura: 85_500, camilo: 85_500 });
  });

  it('rounds to the peso and puts the residue on the first', () => {
    const s = splitPct(100_001, ['a', 'b', 'c'], { a: 33, b: 33, c: 34 });
    expect(sum(s)).toBe(100_001);
    expect(s).toEqual({ a: 33_001, b: 33_000, c: 34_000 });
  });

  it('does not invent a residue when the percentages do not add up', () => {
    const s = splitPct(1_000, ['a', 'b'], { a: 50, b: 40 });
    expect(s).toEqual({ a: 500, b: 400 });
  });
});

describe('initial values', () => {
  it('percentages start even, the leftover on the first', () => {
    expect(initPct(['a', 'b', 'c'])).toEqual({ a: 34, b: 33, c: 33 });
  });
  it('exact amounts start in round thousands, the rest on the last', () => {
    expect(initExact(100_000, ['a', 'b', 'c'])).toEqual({ a: 33_000, b: 33_000, c: 34_000 });
    // 20 USD in cents: whole dollars each, the cents on the last.
    expect(initExact(2_000, ['a', 'b', 'c'], 100)).toEqual({ a: 600, b: 600, c: 800 });
  });
  it('computeShares dispatches by mode', () => {
    expect(computeShares('exact', 10, ['a', 'b'], { payer: 'a', pct: {}, exact: { a: 7, b: 3 } })).toEqual({ a: 7, b: 3 });
  });
});

describe('live validation', () => {
  const base = { amount: 285_000, ids: ['a', 'b', 'c'], concept: 'Mercado', pct: {}, exact: {} };

  it('equal: shows the amount per person and is valid', () => {
    expect(checkSplit({ ...base, mode: 'equal' })).toEqual({ valid: true, status: { kind: 'each', value: 95_000 }, tone: 'muted' });
  });

  it('pct: says how much is missing, or over, and blocks saving', () => {
    expect(checkSplit({ ...base, mode: 'pct', pct: { a: 40, b: 30, c: 20 } }))
      .toEqual({ valid: false, status: { kind: 'pctMissing', value: 10 }, tone: 'warn' });
    expect(checkSplit({ ...base, mode: 'pct', pct: { a: 40, b: 40, c: 30 } }).status).toEqual({ kind: 'pctOver', value: 10 });
    expect(checkSplit({ ...base, mode: 'pct', pct: { a: 40, b: 30, c: 30 } })).toEqual({ valid: true, status: { kind: 'pctOk' }, tone: 'ok' });
  });

  it('exact: has to match the total', () => {
    expect(checkSplit({ ...base, mode: 'exact', exact: { a: 100_000, b: 100_000, c: 100_000 } }).status)
      .toEqual({ kind: 'exactOver', value: 15_000 });
    expect(checkSplit({ ...base, mode: 'exact', exact: { a: 100_000, b: 100_000, c: 85_000 } }).valid).toBe(true);
    expect(checkSplit({ ...base, mode: 'exact', exact: { a: 100_000 } }).status).toEqual({ kind: 'exactMissing', value: 185_000 });
  });

  it('asks for the amount, the people and the concept', () => {
    expect(checkSplit({ ...base, amount: 0, mode: 'equal' })).toMatchObject({ valid: false, status: { kind: 'noAmount' } });
    expect(checkSplit({ ...base, ids: [], mode: 'equal' })).toMatchObject({ valid: false, status: { kind: 'noPeople' }, tone: 'warn' });
    expect(checkSplit({ ...base, concept: ' ', mode: 'equal' })).toMatchObject({ valid: false, status: { kind: 'noConcept' } });
  });
});
