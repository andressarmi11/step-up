import { describe, expect, it } from 'vitest';
import { colombianHolidays, easterSunday, isBusinessDay, shiftToBusinessDay } from './holidays';

describe('Colombian holidays', () => {
  it('Easter', () => {
    expect(easterSunday(2026)).toEqual({ y: 2026, m: 4, d: 5 });
    expect(easterSunday(2027)).toEqual({ y: 2027, m: 3, d: 28 });
  });

  it('the official 2026 calendar', () => {
    expect([...colombianHolidays(2026)].sort()).toEqual([
      '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18',
      '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12',
      '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25',
    ]);
  });

  it('the official 2027 calendar', () => {
    expect([...colombianHolidays(2027)].sort()).toEqual([
      '2027-01-01', '2027-01-11', '2027-03-22', '2027-03-25', '2027-03-26', '2027-05-01', '2027-05-10',
      '2027-05-31', '2027-06-07', '2027-07-05', '2027-07-20', '2027-08-07', '2027-08-16', '2027-10-18',
      '2027-11-01', '2027-11-15', '2027-12-08', '2027-12-25',
    ]);
  });

  it('weekends and holidays are not business days', () => {
    expect(isBusinessDay('2026-10-23')).toBe(true);
    expect(isBusinessDay('2026-10-25')).toBe(false); // Sunday
    expect(isBusinessDay('2026-12-25')).toBe(false); // Friday, Christmas
  });

  it('moves a pay day to the business day before or after', () => {
    expect(shiftToBusinessDay('2026-10-25', 'before')).toBe('2026-10-23');
    expect(shiftToBusinessDay('2026-10-25', 'after')).toBe('2026-10-26');
    expect(shiftToBusinessDay('2026-12-25', 'before')).toBe('2026-12-24');
    // Monday 12 Oct 2026 is a holiday: back to Friday the 9th.
    expect(shiftToBusinessDay('2026-10-10', 'before')).toBe('2026-10-09');
    expect(shiftToBusinessDay('2026-10-10', 'after')).toBe('2026-10-13');
    expect(shiftToBusinessDay('2026-10-25', 'same')).toBe('2026-10-25');
  });
});
