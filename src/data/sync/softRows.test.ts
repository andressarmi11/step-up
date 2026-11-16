import { describe, expect, it } from 'vitest';
import { planSoftSync, purgeable } from './softRows';

const DAY = 24 * 60 * 60_000;
const now = Date.parse('2027-04-10T12:00:00Z');
const ago = (days: number) => new Date(now - days * DAY).toISOString();
const row = (id: string, updatedAt: string, deletedAt?: string) => ({ id, updatedAt, ...(deletedAt ? { deletedAt } : {}) });

describe('rows deleted with deletedAt (pockets, moves, trips, plans) — audit BE-2', () => {
  it('a pocket deleted 175 days ago is dropped here and not uploaded again', () => {
    const old = row('pocket-old', ago(175), ago(175));
    expect(purgeable(old, now)).toBe(true);
    const plan = planSoftSync([old], [], null, now);
    expect(plan.dropLocal).toEqual(['pocket-old']);
    expect(plan.push).toEqual([]);
  });

  it('one deleted recently still travels, and a live one is never purged', () => {
    const recent = row('pocket-recent', ago(10), ago(10));
    const live = row('pocket-live', ago(400));
    const plan = planSoftSync([recent, live], [], null, now);
    expect(plan.dropLocal).toEqual([]);
    expect(plan.push.map((r) => r.id)).toEqual(['pocket-recent', 'pocket-live']);
  });

  it('a purgeable row still in the cloud is not pulled back in', () => {
    const plan = planSoftSync([], [row('pocket-old', ago(175), ago(175))], null, now);
    expect(plan.pull).toEqual([]);
  });

  it('a device away for months does not bring back a pocket deleted and purged elsewhere', () => {
    const lastCursor = ago(200);
    const local = [
      row('pocket-purged-elsewhere', ago(250)),
      row('pocket-made-offline', ago(5)),
      row('pocket-still-there', ago(300)),
    ];
    const plan = planSoftSync(local, [row('pocket-still-there', ago(300))], lastCursor, now);
    expect(plan.dropLocal).toEqual(['pocket-purged-elsewhere']);
    expect(plan.push.map((r) => r.id)).toEqual(['pocket-made-offline']);
  });

  it('last write wins as before', () => {
    const plan = planSoftSync([row('a', ago(2)), row('b', ago(5))], [row('a', ago(3)), row('b', ago(1))], null, now);
    expect(plan.push.map((r) => r.id)).toEqual(['a']);
    expect(plan.pull.map((r) => r.id)).toEqual(['b']);
  });
});
