import { describe, expect, it } from 'vitest';
import { lastServerDate, noteServerDate } from './serverClock';

describe('the server clock', () => {
  it('takes the Date header and ignores a missing or broken one', () => {
    noteServerDate('Mon, 16 Nov 2026 13:14:00 GMT');
    expect(lastServerDate()).toBe(Date.parse('2026-11-16T13:14:00Z'));
    noteServerDate(null);
    noteServerDate('nonsense');
    expect(lastServerDate()).toBe(Date.parse('2026-11-16T13:14:00Z'));
  });
});
