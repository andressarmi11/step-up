import { describe, expect, it } from 'vitest';
import { canLeave, coveredDebts, groupNet, myBalances, pairBalance, timeline, totals } from './balance';
import { expense, group, payment } from './fixtures';

describe('balance between two people', () => {
  it('follows the formula of the spec (prototype "Viaje a Cartagena")', () => {
    const g = group();
    // Sofía's share of the hotel I paid (800k) minus mine of her flights (600k).
    expect(pairBalance(g, 'me', 'sofia')).toBe(200_000);
    // Mateo: 800k hotel − 144k dinner − 400k he already paid me.
    expect(pairBalance(g, 'me', 'mateo')).toBe(256_000);
    expect(pairBalance(g, 'me', 'vale')).toBe(0);
  });

  it('is antisymmetric', () => {
    const g = group();
    expect(pairBalance(g, 'sofia', 'me')).toBe(-200_000);
    expect(pairBalance(g, 'mateo', 'sofia')).toBe(-pairBalance(g, 'sofia', 'mateo'));
  });

  it('a payment from me to them counts in my favour', () => {
    const g = group({ settlements: [payment('p', 'me', 'sofia', 50_000)] });
    expect(pairBalance(g, 'me', 'sofia')).toBe(250_000);
  });
});

describe('account and Inicio totals', () => {
  it('net and per-person list', () => {
    const g = group();
    expect(groupNet(g)).toBe(456_000);
    expect(myBalances(g)).toEqual([
      { memberId: 'sofia', amount: 200_000 },
      { memberId: 'mateo', amount: 256_000 },
      { memberId: 'vale', amount: 0 },
    ]);
  });

  it('adds what you are owed and what you owe separately, never netted across accounts', () => {
    const owes = group({ id: 'g1', meId: 'sofia' }); // from Sofía's side she owes me 200k, Mateo owes her
    const t = totals([group(), owes]);
    expect(t.owed).toBe(456_000 + Math.max(0, pairBalance(owes, 'sofia', 'mateo')));
    expect(t.owe).toBe(200_000);
  });

  it('converts each account to the main currency', () => {
    const usd = group({ currency: 'USD', expenses: [expense('x', 'me', 100, { me: 50, sofia: 50 })], settlements: [] });
    expect(totals([usd], (a, c) => (c === 'USD' ? a * 4000 : a))).toEqual({ owed: 200_000, owe: 0 });
  });
});

describe('leaving', () => {
  it('only with every balance at zero', () => {
    expect(canLeave(group())).toBe(false);
    const even = group({
      settlements: [payment('a', 'sofia', 'me', 200_000), payment('b', 'mateo', 'me', 656_000)],
    });
    expect(canLeave(even)).toBe(true);
  });
});

describe('which of my debts a payment covers', () => {
  // From Sofía's side: she owes me (the payer of the hotel) 800k, minus the
  // 600k of my share of her flights.
  const asSofia = (settlements = group().settlements) => ({ ...group({ settlements }), meId: 'sofia' });

  it('nothing while the payment does not cover the whole share', () => {
    expect(coveredDebts(asSofia(), 'me').has('hotel')).toBe(false);
    expect(coveredDebts(asSofia([payment('p', 'sofia', 'me', 150_000)]), 'me').has('hotel')).toBe(false);
  });

  it('the share is covered once the payment covers it all', () => {
    expect(coveredDebts(asSofia([payment('p', 'sofia', 'me', 200_000)]), 'me').has('hotel')).toBe(true);
  });

  it('oldest first', () => {
    const g = {
      meId: 'a',
      expenses: [
        expense('new', 'b', 100, { a: 50, b: 50 }, '2026-09-20'),
        expense('old', 'b', 100, { a: 50, b: 50 }, '2026-09-01'),
      ],
      settlements: [payment('p', 'a', 'b', 60)],
    };
    expect([...coveredDebts(g, 'b')]).toEqual(['old']);
  });
});

describe('timeline', () => {
  it('expenses and payments together, newest first', () => {
    expect(timeline(group()).map((x) => x.item.id)).toEqual(['s1', 'cena', 'vuelos', 'hotel']);
  });
});
