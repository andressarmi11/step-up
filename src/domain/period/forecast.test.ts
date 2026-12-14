import { describe, expect, it } from 'vitest';
import {
  afford, cardPaymentDate, forecast, forecastVerdict, installmentPlan, monthlyFromAnnual, nextPeriodKey, parseRate, periodMoney, usualDaily,
} from './forecast';
import { calculatePeriod, DEFAULT_PAY_DAYS, payDaysOf } from './period';
import { calculatePeriodBalance } from './balance';
import { dailyAllowance, todayLeft } from './today';
import { withResolvedPeriods } from './resolve';
import { SAVINGS_CATEGORY_ID, type Transaction } from '../types';

const tx = (over: Partial<Transaction>): Transaction => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  type: 'expense', concept: 'x', amount: 0, date: '2026-10-15', categoryId: 'cat-alimentacion',
  paymentMethodId: null, status: 'paid', quincenaKey: null, createdAt: '', updatedAt: '',
  ...over,
});

// Paid on the 10th and 25th: 10 – 24 Oct, today the 15th (10 days left, today included).
const today = '2026-10-15';
const key = calculatePeriod(today).key;
const pay = DEFAULT_PAY_DAYS;
const income = (amount: number, over: Partial<Transaction> = {}) => tx({ type: 'income', amount, date: '2026-10-10', ...over });
const money = (list: Transaction[], k = key) => periodMoney(withResolvedPeriods(list), k, today, pay);

describe('periodMoney', () => {
  it('the running period: Inicio\'s own numbers, days from today', () => {
    const m = money([income(2_000_000), tx({ amount: 500_000, date: '2026-10-11' }), tx({ amount: 500_000, date: '2026-10-20', status: 'pending' })]);
    expect(m).toMatchObject({ current: true, free: 1_000_000, days: 10, perDay: 100_000, end: '2026-10-24', payDay: '2026-10-25', hasIncome: true });
  });

  it('a period to come: all its days, nothing spent today, no income means no data', () => {
    const next = nextPeriodKey(key, pay);
    const m = money([income(2_000_000)], next);
    expect(m).toMatchObject({ current: false, days: 16, spentToday: 0, hasIncome: false, start: '2026-10-25', end: '2026-11-09' });
    const withPay = money([income(1_600_000, { date: '2026-10-25', status: 'scheduled' })], next);
    expect(withPay).toMatchObject({ hasIncome: true, free: 1_600_000, perDay: 100_000 });
  });

  it('a Saldo a favor or a shared refund is not income of its own', () => {
    expect(money([income(300_000, { id: 'carry:2026-09-Q2' })]).hasIncome).toBe(false);
    expect(money([income(300_000, { sharedKind: 'reimbursement' })]).hasIncome).toBe(false);
  });

  it('paid once a month: one period to the next pay day', () => {
    const monthly = [1];
    const k = calculatePeriod(today, monthly).key;
    const m = periodMoney(withResolvedPeriods([income(3_100_000, { date: '2026-10-01' })], monthly), k, today, monthly);
    expect(m).toMatchObject({ end: '2026-10-31', payDay: '2026-11-01', days: 17 });
  });

  it('the pay day moves off a holiday: 25 Dec 2026 pays the 24th', () => {
    const shifted = payDaysOf({ payDays: [10, 25], payDayShift: 'before' });
    const k = calculatePeriod('2026-12-14', shifted).key;
    const m = periodMoney(withResolvedPeriods([income(1)], shifted), k, '2026-12-14', shifted);
    expect(m.payDay).toBe('2026-12-24');
  });
});

describe('installmentPlan', () => {
  it('one instalment has no interest', () => {
    expect(installmentPlan(480_000, 1, 0.02)).toEqual({ first: 480_000, interest: 0 });
  });
  it('without a rate it splits evenly, leftover on the first, interest unknown', () => {
    expect(installmentPlan(100_000, 3, null)).toEqual({ first: 33_334, interest: null });
    expect(installmentPlan(100_000, 3, 0)).toEqual({ first: 33_334, interest: 0 });
  });
  it('fixed capital: the first instalment is the highest, whole pesos', () => {
    const p = installmentPlan(1_200_000, 12, 0.02);
    expect(p.first).toBe(124_000); // 100.000 + 24.000
    expect(p.interest).toBe(156_000); // 1.200.000 × 2 % × 13 / 2
    expect(Number.isInteger(p.first) && Number.isInteger(p.interest)).toBe(true);
  });
  it('a rate above 10 % a month is not used', () => {
    expect(installmentPlan(100_000, 2, 0.25).interest).toBeNull();
  });
});

describe('parseRate and the E.A. rate', () => {
  it('takes comma or point, as a percent', () => {
    expect(parseRate('2,05')).toBeCloseTo(0.0205);
    expect(parseRate('2.5')).toBeCloseTo(0.025);
  });
  it('rejects junk, zero and negatives', () => {
    for (const s of ['', 'abc', '-2', '0', '1e3', 'Infinity', '2,0,5']) expect(parseRate(s)).toBeNull();
  });
  it('converts an annual rate to the monthly one', () => {
    expect(monthlyFromAnnual(0.2682)).toBeCloseTo(0.0200, 3);
  });
});

describe('afford', () => {
  const base = () => money([income(2_000_000), tx({ amount: 1_000_000, date: '2026-10-11' })]); // free 1.000.000, 10 days, 100.000 a day

  it('cash today: the big figure drops by all of it, the days after share what is left', () => {
    const r = afford({ out: 150_000, base: base(), spendsToday: true, usual: 0 });
    expect(r.today).toEqual({ before: 100_000, after: -50_000 });
    expect(r.perDay).toEqual({ before: 100_000, after: 94_444 });
    expect(r.left).toBe(850_000);
    // It fits the period but not today (mesa review): tight, never a plain yes next to a negative.
    expect(r.verdict).toBe('tight');
    expect(afford({ out: 50_000, base: base(), spendsToday: true, usual: 0 }).verdict).toBe('ok');
  });

  it('what it promises is what Inicio shows once the purchase is written (mesa F1)', () => {
    const before = [income(2_000_000), tx({ amount: 1_000_000, date: '2026-10-11' })];
    const r = afford({ out: 150_000, base: money(before), spendsToday: true, usual: 0 });
    const after = withResolvedPeriods([...before, tx({ amount: 150_000, date: today, createdAt: `${today}T15:00:00` })]);
    const a = dailyAllowance(after, key, calculatePeriodBalance(after, key).remainder, today, '2026-10-24');
    const big = todayLeft(a);
    expect(big).toEqual({ over: true, amount: 50_000 });
    expect(r.today!.after).toBe(-big.amount);
    // Tomorrow, with nothing else spent: the same per day.
    const tomorrow = dailyAllowance(after, key, calculatePeriodBalance(after, key).remainder, '2026-10-16', '2026-10-24');
    expect(tomorrow.perDay).toBe(r.perDay!.after);
  });

  it('a card paid in a later period leaves today alone; that period loses it (Root, option B)', () => {
    const before = [income(2_000_000), tx({ amount: 1_000_000, date: '2026-10-11' }), income(1_600_000, { date: '2026-10-25' })];
    const next = money(before, nextPeriodKey(key, pay));
    const r = afford({ out: 80_000, base: next, spendsToday: false, usual: 0 });
    expect(r.today).toBeNull();
    expect(r.perDay!.after).toBeLessThan(r.perDay!.before);
    const after = withResolvedPeriods([...before, tx({ amount: 80_000, date: today, createdAt: `${today}T15:00:00`, status: 'pending', paymentMethodId: 'visa', cyclePaymentDate: '2026-11-02' })]);
    const a = dailyAllowance(after, key, calculatePeriodBalance(after, key).remainder, today, '2026-10-24');
    // Inicio: the big figure doesn't move; the purchase shows apart with its payment date.
    expect(todayLeft(a)).toEqual({ over: false, amount: 100_000 });
    expect(a.cardToday).toBe(80_000);
    expect(a.cardPayDate).toBe('2026-11-02');
  });

  it('a card paid in this period goes today, like cash, as Inicio counts it in "Hoy llevas"', () => {
    const before = [income(2_000_000), tx({ amount: 1_000_000, date: '2026-10-11' })];
    const r = afford({ out: 80_000, base: money(before), spendsToday: true, usual: 0 });
    const after = withResolvedPeriods([...before, tx({ amount: 80_000, date: today, createdAt: `${today}T15:00:00`, status: 'pending', paymentMethodId: 'visa', cyclePaymentDate: '2026-10-20' })]);
    const a = dailyAllowance(after, key, calculatePeriodBalance(after, key).remainder, today, '2026-10-24');
    expect(r.today!.after).toBe(todayLeft(a).amount);
    expect(a.cardToday).toBe(0);
  });

  it('a bill of this period (a card instalment due in it) lowers every day', () => {
    const r = afford({ out: 100_000, base: base(), spendsToday: false, usual: 0 });
    expect(r.perDay).toEqual({ before: 100_000, after: 90_000 });
    expect(r.today).toEqual({ before: 100_000, after: 90_000 });
  });

  it('verdicts, in order: no data > no > tight > ok', () => {
    expect(afford({ out: 1, base: money([], nextPeriodKey(key, pay)), spendsToday: false, usual: 0 }).verdict).toBe('unknown');
    expect(afford({ out: 1_100_000, base: base(), spendsToday: true, usual: 0 }).verdict).toBe('no');
    expect(afford({ out: 600_000, base: base(), spendsToday: true, usual: 0 }).verdict).toBe('tight');
    expect(afford({ out: 100_000, base: base(), spendsToday: true, usual: 101_000 }).verdict).toBe('tight');
    expect(afford({ out: 1, base: money([income(100), tx({ amount: 200 })]), spendsToday: true, usual: 0 }).verdict).toBe('no');
  });

  it('money still to come in: tight when the lowest day would go below 0 (mesa F6)', () => {
    expect(afford({ out: 100_000, base: base(), spendsToday: true, usual: 0, lowest: 50_000 }).verdict).toBe('tight');
  });
});

describe('cardPaymentDate', () => {
  it('follows the card cycle; null without cut-off or pay day', () => {
    expect(cardPaymentDate({ cutoffDay: 15, paymentDay: 2 }, '2026-10-15')).toBe('2026-11-02');
    expect(cardPaymentDate({ cutoffDay: 15, paymentDay: 2 }, '2026-10-16')).toBe('2026-12-02');
    expect(cardPaymentDate({ cutoffDay: 31, paymentDay: 20 }, '2026-02-28')).toBe('2026-03-20');
    expect(cardPaymentDate({}, today)).toBeNull();
  });
});

describe('usualDaily', () => {
  it('everyday spending over the last 42 days, without card purchases, bills or today', () => {
    const rows = [
      tx({ amount: 42_000, date: '2026-09-03', id: 'old-anchor' }),
      tx({ amount: 84_000, date: '2026-10-01' }),
      tx({ amount: 999_000, date: '2026-10-02', recurringRuleId: 'r1' }),
      tx({ amount: 777_000, date: '2026-10-03', status: 'pending', cyclePaymentDate: '2026-11-02', paymentMethodId: 'visa' }),
      tx({ amount: 555_000, date: today }),
    ];
    // 3 Sep – 14 Oct = 42 days, 126.000 spent.
    expect(usualDaily(rows, today)).toBe(3_000);
  });
  it('a shorter history divides by the days it has; none is 0', () => {
    expect(usualDaily([tx({ amount: 50_000, date: '2026-10-10' })], today)).toBe(10_000);
    expect(usualDaily([], today)).toBe(0);
    expect(usualDaily([tx({ amount: 1, date: today })], today)).toBe(0);
  });
});

describe('forecast', () => {
  const rows = () => withResolvedPeriods([
    income(2_000_000),
    tx({ amount: 400_000, date: '2026-10-11' }),
    tx({ id: 'rent', concept: 'Arriendo', amount: 300_000, date: '2026-10-20', status: 'pending' }),
    tx({ id: 'late', concept: 'Luz', amount: 50_000, date: '2026-10-12', status: 'pending' }),
    income(100_000, { id: 'bono', date: '2026-10-22', status: 'scheduled' }),
    // Two purchases on the same Visa statement, paid inside this period.
    tx({ id: 'v1', amount: 30_000, date: '2026-09-10', status: 'pending', paymentMethodId: 'visa', cyclePaymentDate: '2026-10-18' }),
    tx({ id: 'v2', amount: 20_000, date: '2026-09-12', status: 'pending', paymentMethodId: 'visa', cyclePaymentDate: '2026-10-18' }),
    // Left out: cancelled, the card payment row, another period, what a shared account owes you.
    tx({ amount: 9_000_000, date: '2026-10-19', status: 'cancelled' }),
    tx({ id: 'cardpay:visa:2026-10-18:1', amount: 50_000, date: '2026-10-18', status: 'pending', savingsOut: true }),
    tx({ amount: 9_000_000, date: '2026-10-28', status: 'pending' }),
    income(70_000, { sharedKind: 'share', status: 'pending', date: '2026-10-16' }),
    // A pending saving is a bill too; a pocket-funded part never leaves the period.
    tx({ id: 'save', amount: 100_000, date: '2026-10-21', status: 'pending', categoryId: SAVINGS_CATEGORY_ID }),
    tx({ id: 'trip', amount: 80_000, date: '2026-10-23', status: 'pending', fundedAmount: 30_000 }),
  ]);

  it('starts with what is in hand and ends at the period\'s remainder less the days\' spending', () => {
    const r = rows();
    const base = periodMoney(r, key, today, pay);
    const f = forecast(r, base, today, 10_000);
    // 2.170.000 in (the shared 70.000 owed taken back out) − 400.000 − 300.000 − 50.000 − Visa 50.000 − 100.000 − 50.000
    expect(base.free).toBe(1_150_000);
    expect(f.start).toBe(1_150_000 + 300_000 + 50_000 + 50_000 + 100_000 + 50_000 - 100_000);
    expect(f.end).toBe(base.free - 10_000 * 10);
    expect(f.points).toHaveLength(10);
    expect(f.points[0]).toEqual({ date: today, balance: f.start - 10_000 - 50_000 });
  });

  it('groups a card\'s statement, puts late bills today, keeps the income with its day', () => {
    const f = forecast(rows(), periodMoney(rows(), key, today, pay), today, 0);
    const visa = f.items.find((i) => i.id === 'card:visa:2026-10-18');
    expect(visa).toMatchObject({ amount: 50_000, date: '2026-10-18', cardId: 'visa' });
    expect(f.items.find((i) => i.id === 'late')?.date).toBe(today);
    expect(f.items.find((i) => i.id === 'bono')).toMatchObject({ amount: -100_000, date: '2026-10-22' });
    expect(f.items.find((i) => i.id === 'trip')?.amount).toBe(50_000);
    expect(f.items.some((i) => i.id.startsWith('cardpay:'))).toBe(false);
    expect(f.items).toHaveLength(6);
  });

  it('today only takes what is still to go of the day; moved bills don\'t leave', () => {
    const r = withResolvedPeriods([income(1_000_000), tx({ amount: 30_000, date: today, createdAt: `${today}T09:00:00` }), tx({ id: 'rent', amount: 300_000, date: '2026-10-20', status: 'pending' })]);
    const base = periodMoney(r, key, today, pay);
    expect(base.spentToday).toBe(30_000);
    const f = forecast(r, base, today, 50_000, new Set(['rent']));
    expect(f.points[0]!.balance).toBe(f.start - 20_000);
    expect(f.end).toBe(base.free - 50_000 * 10 + 30_000 + 300_000);
  });

  it('verdicts: already short, short on a day, tight, calm', () => {
    const at = (list: Transaction[], daily: number) => {
      const r = withResolvedPeriods(list);
      return forecast(r, periodMoney(r, key, today, pay), today, daily);
    };
    expect(forecastVerdict(at([income(100), tx({ amount: 1_000 })], 0), 0, today)).toBe('already');
    const short = at([income(1_000_000), tx({ amount: 900_000, date: '2026-10-20', status: 'pending' })], 30_000);
    expect(short.shortOn).toBe('2026-10-20');
    expect(forecastVerdict(short, 30_000, today)).toBe('short');
    expect(forecastVerdict(at([income(1_000_000)], 90_000), 90_000, today)).toBe('tight');
    expect(forecastVerdict(at([income(1_000_000)], 10_000), 10_000, today)).toBe('calm');
  });

  it('short in the middle, back above 0 with a later income: what is missing is the lowest day', () => {
    const r = withResolvedPeriods([
      income(100_000),
      tx({ amount: 300_000, date: '2026-10-17', status: 'pending' }),
      income(500_000, { date: '2026-10-20', status: 'scheduled' }),
    ]);
    const f = forecast(r, periodMoney(r, key, today, pay), today, 0);
    expect(f.shortOn).toBe('2026-10-17');
    expect(f.lowest).toBe(-200_000);
    expect(f.end).toBe(300_000);
    expect(forecastVerdict(f, 0, today)).toBe('short');
  });
});
