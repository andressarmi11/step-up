import { describe, expect, it } from 'vitest';
import { expandInstallments, foreignInstallments } from './installments';

describe('expandInstallments — splitting the money', () => {
  /* The case that catches the rounding bug. If the sum of the instalments
     no longer equals the purchase, the credit limit ends up off by a few
     pesos nobody could account for. */
  it('the sum of the instalments is EXACTLY the total', () => {
    for (const total of [1_000_000, 999_999, 1, 7, 1_234_567]) {
      for (const n of [1, 2, 3, 6, 12, 24, 36]) {
        const installments = expandInstallments('2026-09-20', total, n, 15, 2);
        expect(installments.reduce((a, c) => a + c.amount, 0), `${total} a ${n}`).toBe(total);
      }
    }
  });

  it('the remainder falls on the first instalment', () => {
    const installments = expandInstallments('2026-09-20', 1_000_000, 3, 15, 2);
    expect(installments.map((c) => c.amount)).toEqual([333_334, 333_333, 333_333]);
  });

  it('when it divides evenly, all instalments are worth the same', () => {
    const installments = expandInstallments('2026-09-20', 1_200_000, 12, 15, 2);
    expect(new Set(installments.map((c) => c.amount))).toEqual(new Set([100_000]));
  });

  it('numbers the instalments from 1 to N', () => {
    const installments = expandInstallments('2026-09-20', 600_000, 6, 15, 2);
    expect(installments.map((c) => c.toNumber)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('expandInstallments — the dates', () => {
  it('payment dates come out consecutive, month by month', () => {
    const installments = expandInstallments('2026-09-20', 300_000, 3, 15, 2);
    expect(installments.map((c) => c.date)).toEqual(['2026-09-20', '2026-10-20', '2026-11-20']);
    expect(installments.map((c) => c.cyclePaymentDate)).toEqual(['2026-11-02', '2026-12-02', '2027-01-02']);
  });

  it('a purchase on the 31st gets clamped in short months', () => {
    const installments = expandInstallments('2026-01-31', 300_000, 3, 15, 2);
    expect(installments.map((c) => c.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('crosses a year boundary without a hitch', () => {
    const installments = expandInstallments('2026-11-20', 200_000, 2, 15, 2);
    expect(installments.map((c) => c.date)).toEqual(['2026-11-20', '2026-12-20']);
    expect(installments[1]!.cyclePaymentDate).toBe('2027-02-02');
  });

  it("uses ITS OWN card's cutoff and payment day, not generic ones", () => {
    const installments = expandInstallments('2026-09-20', 200_000, 2, 5, 20);
    expect(installments.map((c) => c.cyclePaymentDate)).toEqual(['2026-11-20', '2026-12-20']);
  });
});

describe('expandInstallments — interest is entered by the user', () => {
  it('with valorCuota, all instalments equal that and the sum exceeds the total', () => {
    const installments = expandInstallments('2026-09-20', 1_200_000, 12, 15, 2, 115_000);
    expect(new Set(installments.map((c) => c.amount))).toEqual(new Set([115_000]));
    expect(installments.reduce((a, c) => a + c.amount, 0)).toBe(1_380_000);
  });
});

describe('expandInstallments — edge cases', () => {
  it('a single instalment is not an instalment purchase: returns the whole purchase', () => {
    const installments = expandInstallments('2026-09-20', 500_000, 1, 15, 2);
    expect(installments).toHaveLength(1);
    expect(installments[0]!.amount).toBe(500_000);
    expect(installments[0]!.date).toBe('2026-09-20');
  });

  it('zero or negative is treated as a single instalment, does not blow up', () => {
    expect(expandInstallments('2026-09-20', 500_000, 0, 15, 2)).toHaveLength(1);
    expect(expandInstallments('2026-09-20', 500_000, -3, 15, 2)).toHaveLength(1);
  });
});

describe('foreignInstallments (audit 2026-12-09, FIN-2)', () => {
  const usd = { amount: 1_200_000, currency: 'USD', originalAmount: 300, fxRate: 4_000 };

  it('splits USD 300 in three: each carries its own part and they add up', () => {
    const parts = foreignInstallments(usd, expandInstallments('2026-12-01', usd.amount, 3).map((c) => c.amount));
    expect(parts.map((p) => p.originalAmount)).toEqual([100, 100, 100]);
    expect(parts.reduce((a, p) => a + p.originalAmount!, 0)).toBe(300);
    expect(parts.reduce((a, p) => a + p.amount, 0)).toBe(1_200_000);
    // Opening one and saving converts its own part: the amount doesn't change.
    for (const p of parts) expect(Math.round(p.originalAmount! * p.fxRate!)).toBe(p.amount);
  });

  it('splits cents: USD 100 in three is 33,34 + 33,33 + 33,33', () => {
    const base = { amount: 400_000, currency: 'USD', originalAmount: 100, fxRate: 4_000 };
    const parts = foreignInstallments(base, expandInstallments('2026-12-01', base.amount, 3).map((c) => c.amount));
    expect(parts.map((p) => p.originalAmount)).toEqual([33.34, 33.33, 33.33]);
    expect(parts.reduce((a, p) => a + p.amount, 0)).toBe(400_000);
  });

  it('a bank installment amount is in pesos: the installments drop the foreign part', () => {
    const parts = foreignInstallments(usd, [450_000, 450_000, 450_000], 450_000);
    expect(parts.every((p) => p.originalAmount === undefined && p.currency === undefined)).toBe(true);
  });

  it('main currency: nothing to do', () => {
    expect(foreignInstallments({ amount: 300 }, [100, 100, 100])).toEqual([]);
  });
});
