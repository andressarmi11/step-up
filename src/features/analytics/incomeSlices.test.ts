import { describe, expect, it } from 'vitest';
import { FREE_SLICE, SAVINGS_SLICE, incomeCircle, wholePercents } from './incomeSlices';

const cat = (id: string, amount: number) => ({ id, amount, color: `c-${id}` });

describe('incomeCircle', () => {
  it('splits what came in into categories, Ahorro and Libre, adding up to 100%', () => {
    const c = incomeCircle({
      categories: [cat('hogar', 1_400_000), cat('comida', 720_000), cat('transporte', 310_000), cat('otros', 590_000)],
      income: 4_800_000, saved: 600_000, funded: 0, savingsColor: 's', freeColor: 'f',
    });
    expect(c.balance).toBe(1_180_000);
    expect(c.total).toBe(4_800_000);
    expect(c.slices.map((s) => s.id)).toEqual(['hogar', 'comida', 'transporte', 'otros', SAVINGS_SLICE, FREE_SLICE]);
    expect(c.pcts.reduce((a, b) => a + b, 0)).toBe(100);
    expect(c.pcts.at(-1)).toBe(25);
  });

  it('has no Libre when more went out than came in, and the circle is what went out', () => {
    const c = incomeCircle({
      categories: [cat('hogar', 1_900_000), cat('comida', 2_000_000)], income: 3_600_000, saved: 300_000, funded: 0, savingsColor: 's', freeColor: 'f',
    });
    expect(c.balance).toBe(-600_000);
    expect(c.slices.some((s) => s.id === FREE_SLICE)).toBe(false);
    expect(c.total).toBe(4_200_000);
    expect(c.pcts).toEqual([53, 56, 8]);
  });

  it('with no income, the shares are of the circle', () => {
    const c = incomeCircle({ categories: [cat('a', 300), cat('b', 100)], income: 0, saved: 0, funded: 0, savingsColor: 's', freeColor: 'f' });
    expect(c.pcts).toEqual([75, 25]);
    expect(c.balance).toBe(-400);
  });

  it('only income: the whole circle is Libre', () => {
    const c = incomeCircle({ categories: [], income: 1000, saved: 0, funded: 0, savingsColor: 's', freeColor: 'f' });
    expect(c.slices).toEqual([{ id: FREE_SLICE, amount: 1000, color: 'f' }]);
    expect(c.pcts).toEqual([100]);
  });

  it('what a pocket paid comes back into the balance', () => {
    const c = incomeCircle({ categories: [cat('viajes', 500)], income: 1000, saved: 0, funded: 200, savingsColor: 's', freeColor: 'f' });
    expect(c.balance).toBe(700);
  });

  it('skips empty categories', () => {
    const c = incomeCircle({ categories: [cat('a', 0), cat('b', 10)], income: 10, saved: 0, funded: 0, savingsColor: 's', freeColor: 'f' });
    expect(c.slices.map((s) => s.id)).toEqual(['b']);
  });
});

describe('wholePercents', () => {
  it('rounds so the parts add up to 100', () => {
    expect(wholePercents([1, 1, 1], 3)).toEqual([34, 33, 33]);
  });
  it('zero base gives zeros', () => {
    expect(wholePercents([1, 2], 0)).toEqual([0, 0]);
  });
});
