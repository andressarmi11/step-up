import { describe, expect, it } from 'vitest';
import { goneWhileAway, isStale, nextCursor, since } from './syncService';
import type { Transaction } from '@/domain/types';

const tx = (id: string, updatedAt: string) => ({ id, updatedAt }) as Transaction;
const DAY = 24 * 60 * 60_000;

describe('a device that has not synced in months', () => {
  const now = Date.parse('2026-09-29T12:00:00Z');

  it('is stale past 170 days, not before — and never without a cursor', () => {
    expect(isStale(new Date(now - 169 * DAY).toISOString(), now)).toBe(false);
    expect(isStale(new Date(now - 171 * DAY).toISOString(), now)).toBe(true);
    expect(isStale(null, now)).toBe(false);
  });

  it('drops what the cloud lost while it was away, keeps what it made offline', () => {
    const lastSync = '2026-03-01T00:00:00Z';
    const local = [
      tx('synced-then-deleted-elsewhere', '2026-02-10T00:00:00Z'),
      tx('generated-occurrence', '1970-01-01T00:00:00.000Z'),
      tx('made-offline', '2026-05-01T00:00:00Z'),
      tx('still-in-cloud', '2026-01-01T00:00:00Z'),
    ];
    expect(goneWhileAway(local, new Set(['still-in-cloud']), lastSync))
      .toEqual(['synced-then-deleted-elsewhere', 'generated-occurrence']);
  });

  it('works the same for categories, cards and rules (audit D-11)', () => {
    const lastSync = '2026-03-01T00:00:00Z';
    const local = [{ id: 'cat-gone', updatedAt: '2026-02-01T00:00:00Z' }, { id: 'cat-new-here', updatedAt: '2026-09-01T00:00:00Z' }];
    expect(goneWhileAway(local, new Set(), lastSync)).toEqual(['cat-gone']);
  });
});

describe('where the next pull starts', () => {
  it('always re-reads the two minutes before the cursor, however old it is (audit BE-4)', () => {
    expect(since('2026-09-29T11:58:00.000Z')).toBe('2026-09-29T11:56:00.000Z');
    expect(since('2026-09-29T10:00:00.123456+00:00')).toBe('2026-09-29T09:58:00.123Z');
  });

  it('downloads everything without a cursor', () => {
    expect(since(null)).toBeNull();
  });
});

describe('where the cursor goes after a pull', () => {
  const server = Date.parse('2026-09-29T12:00:00Z');

  it('moves an idle cursor to the server clock minus the overlap, so an old batch is re-read once, not forever', () => {
    expect(nextCursor(null, server)).toBe('2026-09-29T11:58:00.000Z');
    expect(nextCursor('2026-09-29T10:00:00.5+00:00', server)).toBe('2026-09-29T11:58:00.000Z');
  });

  it('keeps the newest stamp seen when it is later, and works without the server clock', () => {
    expect(nextCursor('2026-09-29T11:59:30.123456+00:00', server)).toBe('2026-09-29T11:59:30.123456+00:00');
    expect(nextCursor('2026-09-29T10:00:00+00:00', null)).toBe('2026-09-29T10:00:00+00:00');
    expect(nextCursor(null, null)).toBeNull();
  });

  it('a row confirmed late, after the device was away more than 10 minutes, still comes in', () => {
    // Pull at 12:00 left the cursor at 11:58. A row stamped 11:59 committed
    // at 12:01; the device comes back at 13:00 and reads from 11:56.
    const cursor = nextCursor(null, server)!;
    expect(since(cursor)! < '2026-09-29T11:59:00.000Z').toBe(true);
  });
});
