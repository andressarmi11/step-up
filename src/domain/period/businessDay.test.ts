import { describe, expect, it } from 'vitest';
import { calculatePeriod, periodsOfMonth, rangeFromKey, withShift } from './period';

describe('pay periods on the real pay day (weekends and holidays)', () => {
  const before = withShift([10, 25], 'before');

  it('paid on the 25th, a Sunday: the period starts on Friday the 23rd', () => {
    expect(calculatePeriod('2026-10-23', before)).toEqual({ key: '2026-10-Q2', start: '2026-10-23', end: '2026-11-09', index: 2 });
    expect(calculatePeriod('2026-10-22', before)).toEqual({ key: '2026-10-Q1', start: '2026-10-09', end: '2026-10-22', index: 1 });
  });

  it('Christmas on a Friday: the 25th is paid on the 24th', () => {
    expect(rangeFromKey('2026-12-Q2', before).start).toBe('2026-12-24');
  });

  it('the day after', () => {
    const after = withShift([10, 25], 'after');
    expect(rangeFromKey('2026-10-Q2', after)).toEqual({ key: '2026-10-Q2', start: '2026-10-26', end: '2026-11-09', index: 2 });
    // 10 Oct 2026 is a Saturday and Monday the 12th a holiday: Tuesday the 13th.
    expect(rangeFromKey('2026-10-Q1', after).start).toBe('2026-10-13');
  });

  it('monthly pay too: paid on the 30th', () => {
    const monthly = withShift([30], 'before');
    // 30 May 2026 is a Saturday: Friday the 29th.
    expect(rangeFromKey('2026-05-Q1', monthly)).toEqual({ key: '2026-05-Q1', start: '2026-05-29', end: '2026-06-29', index: 1 });
    // 31 Jan 2027 → the 1st of the month: 1 Jan is a holiday, back to 31 Dec.
    expect(rangeFromKey('2027-01-Q1', withShift([1], 'before')).start).toBe('2026-12-31');
    expect(calculatePeriod('2026-12-31', withShift([1], 'before')).key).toBe('2027-01-Q1');
  });

  it('every day belongs to exactly one period, with no gaps, for a whole year', () => {
    for (const days of [[10, 25], [15, 30], [30], [1], [29, 30]]) {
      for (const shift of ['same', 'before', 'after'] as const) {
        const pd = withShift(days, shift);
        let d = new Date(Date.UTC(2026, 0, 1));
        let last = calculatePeriod('2026-01-01', pd);
        for (let i = 0; i < 420; i++) {
          d = new Date(d.getTime() + 86_400_000);
          const iso = d.toISOString().slice(0, 10);
          const p = calculatePeriod(iso, pd);
          expect(p.start <= iso && iso <= p.end).toBe(true);
          if (p.key !== last.key) expect(p.start).toBe(iso);
          expect(rangeFromKey(p.key, pd)).toEqual(p);
          last = p;
        }
      }
    }
  });

  it('29 and 30 in February no longer leave a period with no days (audit A4)', () => {
    const [q1, q2] = periodsOfMonth(2027, 2, [29, 30]).map((k) => rangeFromKey(k, [29, 30]));
    expect(q1).toEqual({ key: '2027-02-Q1', start: '2027-02-28', end: '2027-02-28', index: 1 });
    expect(q2).toEqual({ key: '2027-02-Q2', start: '2027-03-01', end: '2027-03-28', index: 2 });
  });

  it('without the setting nothing changes', () => {
    expect(rangeFromKey('2026-10-Q2', [10, 25])).toEqual({ key: '2026-10-Q2', start: '2026-10-25', end: '2026-11-09', index: 2 });
  });
});
