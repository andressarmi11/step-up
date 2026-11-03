import { describe, expect, it } from 'vitest';
import { budgetAlerts, levelOf, type AlertColumn } from './alerts';

const col = (id: string, spent: number, limit: number, kind: 'limit' | 'goal' = 'limit'): AlertColumn =>
  ({ category: { id, name: id }, kind, spent, limit });

describe('levelOf', () => {
  it('80 and 100, by mode', () => {
    expect(levelOf(79_999, 100_000, 'all')).toBeNull();
    expect(levelOf(80_000, 100_000, 'all')).toBe(80);
    expect(levelOf(100_000, 100_000, 'all')).toBe(100);
    expect(levelOf(90_000, 100_000, 'full')).toBeNull();
    expect(levelOf(120_000, 100_000, 'full')).toBe(100);
    expect(levelOf(120_000, 100_000, 'off')).toBeNull();
    expect(levelOf(10, 0, 'all')).toBeNull();
  });
});

describe('budgetAlerts', () => {
  it('sends each level once per month and category', () => {
    const first = budgetAlerts([col('mercado', 82_000, 100_000)], '2026-10', 'all', {});
    expect(first.alerts).toEqual([{ categoryId: 'mercado', name: 'mercado', level: 80, pct: 82, left: 18_000 }]);
    expect(budgetAlerts([col('mercado', 90_000, 100_000)], '2026-10', 'all', first.seen).alerts).toEqual([]);
    const over = budgetAlerts([col('mercado', 110_000, 100_000)], '2026-10', 'all', first.seen);
    expect(over.alerts).toMatchObject([{ level: 100, left: -10_000, pct: 110 }]);
  });

  it('a jump past 100 sends only the 100 notice', () => {
    expect(budgetAlerts([col('mercado', 150_000, 100_000)], '2026-10', 'all', {}).alerts.map((a) => a.level)).toEqual([100]);
  });

  it('goals never warn', () => {
    expect(budgetAlerts([col('ahorro', 200_000, 100_000, 'goal')], '2026-10', 'all', {}).alerts).toEqual([]);
  });

  it('a new month starts over and forgets the old one', () => {
    const { seen } = budgetAlerts([col('mercado', 100_000, 100_000)], '2026-10', 'all', {});
    const nov = budgetAlerts([col('mercado', 85_000, 100_000)], '2026-11', 'all', seen);
    expect(nov.alerts).toHaveLength(1);
    expect(Object.keys(nov.seen)).toEqual(['2026-11|mercado|100000']);
  });

  it('79.6 % does not read 80 %', () => {
    expect(budgetAlerts([col('m', 79_600, 100_000)], '2026-10', 'all', {}).alerts).toEqual([]);
  });
});

it('raising the limit mid-month warns again at the new limit (F-7)', () => {
  const { seen } = budgetAlerts([col('r', 100_000, 100_000)], '2026-10', 'all', {});
  expect(budgetAlerts([col('r', 250_000, 300_000)], '2026-10', 'all', seen).alerts.map((a) => a.level)).toEqual([80]);
});
