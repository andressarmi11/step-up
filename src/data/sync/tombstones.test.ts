import { describe, expect, it } from 'vitest';
import { deletedIdsOf, isVoidTombstone, makeTombstone, mergeTombstones, overriddenTombstones, tombstoneId } from './tombstones';

describe('tombstoneId', () => {
  it('is stable and idempotent', () => {
    expect(tombstoneId('transactions', 'abc')).toBe('transactions:abc');
    expect(makeTombstone('transactions', 'abc', '2026-01-01').id).toBe('transactions:abc');
  });

  it('does not mix entities with the same id', () => {
    expect(tombstoneId('categories', 'x')).not.toBe(tombstoneId('transactions', 'x'));
  });
});

describe('deletedIdsOf', () => {
  it('filters by entity', () => {
    const ts = [
      makeTombstone('transactions', 't1', '2026-01-01'),
      makeTombstone('categories', 'c1', '2026-01-01'),
      makeTombstone('transactions', 't2', '2026-01-01'),
    ];
    expect(deletedIdsOf(ts, 'transactions')).toEqual(new Set(['t1', 't2']));
    expect(deletedIdsOf(ts, 'categories')).toEqual(new Set(['c1']));
  });
});

describe('mergeTombstones', () => {
  it('keeps the original deletion date', () => {
    const old = makeTombstone('transactions', 't1', '2026-01-01T00:00:00Z');
    const copy = makeTombstone('transactions', 't1', '2026-05-05T00:00:00Z');
    expect(mergeTombstones([copy], [old])).toEqual([old]);
  });

  it('merges without duplicating', () => {
    const a = [makeTombstone('transactions', 't1', '2026-01-01')];
    const b = [makeTombstone('categories', 'c1', '2026-01-01')];
    expect(mergeTombstones(a, b)).toHaveLength(2);
  });
});

describe('overriddenTombstones', () => {
  const t1 = makeTombstone('categories', 'c1', '2026-05-01T00:00:00Z');
  it('a row written after its deletion (a restored backup) overrides the tombstone', () => {
    expect(overriddenTombstones([t1], 'categories', [{ id: 'c1', updatedAt: '2026-06-01T00:00:00Z' }])).toEqual([t1]);
  });
  it('an older copy, a generated one, or another entity does not', () => {
    expect(overriddenTombstones([t1], 'categories', [{ id: 'c1', updatedAt: '2026-04-01T00:00:00Z' }])).toEqual([]);
    expect(overriddenTombstones([t1], 'categories', [{ id: 'c1', updatedAt: '1970-01-01T00:00:00.000Z' }])).toEqual([]);
    expect(overriddenTombstones([t1], 'transactions', [{ id: 'c1', updatedAt: '2026-06-01T00:00:00Z' }])).toEqual([]);
  });
});

describe('isVoidTombstone', () => {
  it('ignores a tombstone for Ahorro, which movements point to and the app recreates', () => {
    expect(isVoidTombstone(makeTombstone('categories', 'cat-ahorro', '2026-10-13'))).toBe(true);
    expect(isVoidTombstone(makeTombstone('categories', 'cat-compras', '2026-10-13'))).toBe(false);
    expect(isVoidTombstone(makeTombstone('transactions', 'cat-ahorro', '2026-10-13'))).toBe(false);
  });
});
