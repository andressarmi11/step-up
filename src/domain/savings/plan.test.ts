import { describe, expect, it } from 'vitest';
import { buildPlan, isRide, monthlyEquivalent } from './plan';
import type { PlanInput } from './types';
import type { RecurringRule, Transaction } from '../types';
import { DEFAULT_CATEGORIES } from '../seed/defaultCategories';

let seq = 0;
function tx(o: Partial<Transaction>): Transaction {
  return {
    id: `t${++seq}`, type: 'expense', concept: 'x', amount: 0,
    date: '2026-09-01', categoryId: null, paymentMethodId: null, status: 'paid',
    quincenaKey: null, createdAt: '', updatedAt: '', ...o,
  };
}

/** One expense per month (Jul, Aug, Sep 2026). */
const monthly = (categoryId: string, concept: string, amounts: number[], day = 5) =>
  amounts.map((amount, i) => tx({ categoryId, concept, amount, date: `2026-0${7 + i}-${String(day).padStart(2, '0')}` }));

function rule(o: Partial<RecurringRule>): RecurringRule {
  return {
    id: 'r1', name: 'r', type: 'expense', amount: 0, categoryId: null, paymentMethodId: null,
    frequency: 'monthly', startDate: '2026-01-01', isActive: true, updatedAt: '', ...o,
  };
}

/** A typical COP user: rent, varied entertainment, deliveries and rides. */
function baseTxs(): Transaction[] {
  return [
    ...monthly('cat-hogar', 'Arriendo', [2_000_000, 2_000_000, 2_000_000]),
    ...monthly('cat-ingreso', 'Salario', [6_000_000, 6_000_000, 6_000_000]).map((t) => ({ ...t, type: 'income' as const })),
    tx({ categoryId: 'cat-entretenimiento', concept: 'Cine', amount: 100_000, date: '2026-07-10' }),
    tx({ categoryId: 'cat-entretenimiento', concept: 'Bar', amount: 200_000, date: '2026-08-10' }),
    tx({ categoryId: 'cat-entretenimiento', concept: 'Concierto', amount: 300_000, date: '2026-09-10' }),
    ...monthly('cat-alimentacion', 'Mercado Éxito', [600_000, 650_000, 720_000]),
    ...monthly('cat-alimentacion', 'Rappi', [60_000, 80_000, 70_000], 12),
    ...monthly('cat-alimentacion', 'iFood', [50_000, 40_000, 50_000], 20),
    ...monthly('cat-transporte', 'Recarga TuLlave', [100_000, 120_000, 90_000]),
    ...monthly('cat-transporte', 'Uber', [30_000, 40_000, 50_000], 15),
    ...monthly('cat-ahorro', 'Bolsillo', [300_000, 300_000, 300_000]),
  ];
}

const CATEGORIES = [
  ...DEFAULT_CATEGORIES,
  { id: 'cat-ingreso', name: 'Ingreso', icon: 'income', color: '', kind: 'income' as const, isArchived: false, sortOrder: 20, updatedAt: '' },
  { id: 'cat-mascotas', name: 'Mascotas', icon: 'pet', color: '', kind: 'expense' as const, isArchived: false, sortOrder: 21, updatedAt: '' },
];

function input(o: Partial<PlanInput> = {}): PlanInput {
  return {
    today: '2026-10-01', transactions: baseTxs(), categories: CATEGORIES, recurringRules: [],
    currency: 'COP', intensity: 'balanced', locked: [], mode: 'monthly', monthlyTarget: null, ...o,
  };
}

const cat = (r: ReturnType<typeof buildPlan>, id: string) => r.categories.find((c) => c.categoryId === id)!;

describe('buildPlan', () => {
  it('uses the 3 complete months before today and averages per category', () => {
    const r = buildPlan(input());
    expect(r.historyMonths).toBe(3);
    expect(r.enoughHistory).toBe(true);
    expect(r.income).toBe(6_000_000);
    expect(r.alreadySaving).toBe(300_000);
    expect(r.categories.some((c) => c.categoryId === 'cat-ahorro')).toBe(false);
    expect(cat(r, 'cat-entretenimiento').avg).toBe(200_000);
    // Biggest avg first.
    const avgs = r.categories.map((c) => c.avg);
    expect(avgs).toEqual([...avgs].sort((a, b) => b - a));
  });

  it('fixed and locked categories are never cut', () => {
    const r = buildPlan(input({ locked: ['cat-entretenimiento'] }));
    const hogar = cat(r, 'cat-hogar');
    expect(hogar.fixed).toBe(true);
    expect([hogar.cap, hogar.cut]).toEqual([0, 0]);
    const ent = cat(r, 'cat-entretenimiento');
    expect(ent.locked).toBe(true);
    expect([ent.cap, ent.cut]).toEqual([0, 0]);
    expect(ent.reason).not.toBeNull();
  });

  it('active recurring rules covering ≥ 80 % make a category fixed', () => {
    const txs = [...baseTxs(), ...monthly('cat-mascotas', 'Veterinaria', [90_000, 110_000, 100_000])];
    const rules = [rule({ categoryId: 'cat-mascotas', amount: 40_000, frequency: 'biweekly' })];
    expect(cat(buildPlan(input({ transactions: txs, recurringRules: rules })), 'cat-mascotas').fixed).toBe(true);
    const inactive = [{ ...rules[0]!, isActive: false }];
    expect(cat(buildPlan(input({ transactions: txs, recurringRules: inactive })), 'cat-mascotas').fixed).toBe(false);
  });

  it('a stable concept every month makes a category fixed', () => {
    const txs = [...baseTxs(), ...monthly('cat-mascotas', 'Guardería Perro', [200_000, 205_000, 210_000])];
    const r = buildPlan(input({ transactions: txs }));
    expect(cat(r, 'cat-mascotas').fixed).toBe(true);
    expect(cat(r, 'cat-mascotas').cut).toBe(0);
  });

  it('day-to-day categories never turn fixed from repetition: a monthly Netflix is still cuttable', () => {
    const subs = [
      ...monthly('cat-suscripciones', 'Netflix', [45_000, 45_000, 45_000]),
      ...monthly('cat-suscripciones', 'Spotify', [17_000, 17_000, 17_000]),
    ];
    const r = buildPlan(input({
      transactions: [...baseTxs(), ...subs],
      recurringRules: [rule({ categoryId: 'cat-suscripciones', amount: 62_000 })],
    }));
    expect(cat(r, 'cat-suscripciones').fixed).toBe(false);
  });

  it('a concept bought several times a month is a habit, not a fixed charge', () => {
    const pets = [1, 2, 3, 4].flatMap((w) => monthly('cat-mascotas', 'Concentrado', [50_000, 50_000, 50_000], w * 6));
    expect(cat(buildPlan(input({ transactions: [...baseTxs(), ...pets] })), 'cat-mascotas').fixed).toBe(false);
  });

  it('monthly equivalents of each frequency', () => {
    expect(monthlyEquivalent(rule({ amount: 1200, frequency: 'yearly' }))).toBe(100);
    expect(monthlyEquivalent(rule({ amount: 120, frequency: 'weekly' }))).toBe(520);
    expect(monthlyEquivalent(rule({ amount: 300, frequency: 'custom', interval: { every: 3, unit: 'months' } }))).toBe(100);
    expect(monthlyEquivalent(rule({ amount: 600, frequency: 'custom', months: [1, 7] }))).toBe(100);
  });

  it('never cuts below the floor, at every intensity', () => {
    for (const intensity of ['gentle', 'balanced', 'intense'] as const) {
      const r = buildPlan(input({ intensity }));
      for (const c of r.categories) {
        expect(c.cut).toBeLessThanOrEqual(c.cap);
        expect(c.avg - c.cut).toBeGreaterThanOrEqual(c.floor);
      }
    }
  });

  it('caps by intensity × weight, rounded to 1.000 COP', () => {
    const r = buildPlan(input({ intensity: 'intense' }));
    expect(cat(r, 'cat-entretenimiento').cap).toBe(60_000); // 200k × 0.3 × 1
    for (const c of r.categories) expect(c.cap % 1_000).toBe(0);
  });

  it('a target above Σcap is respected: spread down to the floors, and flagged', () => {
    const r = buildPlan(input());
    const want = r.maxCut + 100_000;
    const more = buildPlan(input({ monthlyTarget: want }));
    expect(more.total).toBe(want);
    expect(more.over).toBe(true);
    expect(more.shortBy).toBe(0);
    expect(more.level).toBe('stretch');
    for (const c of more.categories) {
      expect(c.avg - c.cut).toBeGreaterThanOrEqual(c.floor);
      if (c.cut > c.cap) expect(c.effort).toBe('stretch');
    }
  });

  it('beyond the floors it cuts deeper, and says what it cannot reach', () => {
    const r = buildPlan(input());
    const hard = buildPlan(input({ monthlyTarget: r.maxStretch + 100_000 }));
    expect(hard.total).toBe(r.maxStretch + 100_000);
    expect(hard.level).toBe('hard');
    const huge = buildPlan(input({ monthlyTarget: 10_000_000 }));
    expect(huge.level).toBe('short');
    expect(huge.shortBy).toBe(10_000_000 - huge.total);
    // Fixed (rent) is never cut by the engine.
    expect(cat(huge, 'cat-hogar').cut).toBe(0);
    for (const c of huge.categories) expect(c.cut).toBeLessThanOrEqual(c.avg);
  });

  it('a one-off with no pattern is not sensible, but can be cut when more is asked', () => {
    const txs = [...baseTxs(), tx({ categoryId: 'cat-viajes', concept: 'Tiquetes', amount: 9_000_000, date: '2026-08-03' })];
    const sensible = buildPlan(input({ transactions: txs }));
    expect(cat(sensible, 'cat-viajes').cap).toBe(0);
    expect(cat(sensible, 'cat-viajes').stretch).toBeGreaterThan(0);
    const more = buildPlan(input({ transactions: txs, monthlyTarget: 1_000_000 }));
    expect(more.total).toBe(1_000_000);
    expect(cat(more, 'cat-viajes').cut).toBeGreaterThan(0);
  });

  it('cuts set by hand are kept, even on a fixed category, and the rest makes up the target', () => {
    const r = buildPlan(input({ monthlyTarget: 300_000, cuts: { 'cat-hogar': 200_000 } }));
    const hogar = cat(r, 'cat-hogar');
    expect([hogar.cut, hogar.custom, hogar.effort]).toEqual([200_000, true, 'hard']);
    expect(r.total).toBe(300_000);
    // Never more than the whole average.
    const capped = buildPlan(input({ cuts: { 'cat-entretenimiento': 5_000_000 } }));
    expect(cat(capped, 'cat-entretenimiento').cut).toBe(200_000);
  });

  it('a hand cut above the target raises the total', () => {
    const r = buildPlan(input({ monthlyTarget: 100_000, cuts: { 'cat-entretenimiento': 150_000 } }));
    expect(r.total).toBe(150_000);
    expect(r.categories.filter((c) => !c.custom).every((c) => c.cut === 0)).toBe(true);
  });

  it('a target under Σcap is spread proportionally and not flagged', () => {
    const r = buildPlan(input({ intensity: 'intense' }));
    const half = buildPlan(input({ intensity: 'intense', monthlyTarget: r.maxCut / 2 }));
    expect(half.over).toBe(false);
    expect(Math.abs(half.total - r.maxCut / 2)).toBeLessThanOrEqual(10_000 * half.categories.length);
  });

  it('goal mode: months = ceil(goal / (total + setAside))', () => {
    const r = buildPlan(input({ mode: 'goal', goalAmount: 1_000_000 }));
    expect(r.total).toBeGreaterThan(0);
    expect(r.setAside).toBeGreaterThan(0);
    expect(r.goalMonths).toBe(Math.ceil(1_000_000 / (r.total + r.setAside)));
    expect(buildPlan(input()).goalMonths).toBeNull();
  });

  it('nothing to cut asks to unlock a category', () => {
    const ids = CATEGORIES.map((c) => c.id);
    const r = buildPlan(input({ locked: ids, mode: 'goal', goalAmount: 1_000_000 }));
    expect(r.total).toBe(0);
    expect(r.needsUnlock).toBe(true);
    // What's left over still gets there; with no income recorded, nothing does.
    expect(r.goalMonths).toBe(Math.ceil(1_000_000 / r.setAside));
    const noIncome = baseTxs().filter((t) => t.type !== 'income');
    expect(buildPlan(input({ transactions: noIncome, locked: ids, mode: 'goal', goalAmount: 1_000_000 })).goalMonths).toBeNull();
  });

  it('an outlier does not inflate the average and is listed', () => {
    const txs = [
      ...baseTxs(),
      ...monthly('cat-compras', 'Ropa', [100_000, 120_000, 110_000]),
      tx({ categoryId: 'cat-compras', concept: 'Televisor', amount: 2_500_000, date: '2026-08-20' }),
    ];
    const c = cat(buildPlan(input({ transactions: txs })), 'cat-compras');
    expect(c.avg).toBe(110_000);
    expect(c.outliers).toEqual([{ concept: 'Televisor', amount: 2_500_000, date: '2026-08-20' }]);
    expect(c.reason).toEqual({ kind: 'oneOff', concept: 'Televisor', amount: 2_500_000 });
  });

  it('a category with no backing data is not suggested', () => {
    const txs = [...baseTxs(), tx({ categoryId: 'cat-compras', concept: 'Zapatos', amount: 300_000, date: '2026-07-03' })];
    const c = cat(buildPlan(input({ transactions: txs })), 'cat-compras');
    expect(c.reason).toBeNull();
    expect([c.cap, c.cut]).toEqual([0, 0]);
  });

  it('reasons: deliveries and rides with their counts', () => {
    const r = buildPlan(input());
    expect(cat(r, 'cat-alimentacion').reason).toEqual({ kind: 'deliveries', perMonth: 2, amountPerMonth: 116_667 });
    expect(cat(r, 'cat-transporte').reason).toEqual({ kind: 'rides', perMonth: 1, amountPerMonth: 40_000 });
    expect(isRide('Uber Eats pedido')).toBe(false);
    expect(isRide('Taxi aeropuerto')).toBe(true);
  });

  it('floors: food keeps the groceries, transport keeps the bus', () => {
    const r = buildPlan(input({ intensity: 'intense' }));
    const food = cat(r, 'cat-alimentacion');
    // avg 773.333 minus 116.667 of deliveries; the monthly groceries are not outliers.
    expect(food.avg).toBe(773_333);
    expect(food.outliers).toEqual([]);
    expect(food.floor).toBe(656_667);
    expect(food.avg - food.cut).toBeGreaterThanOrEqual(656_667);
    const transport = cat(r, 'cat-transporte');
    expect(transport.floor).toBe(103_333); // 143.333 − 40.000 of rides
  });

  it('reasons: above average, top subscription, top concepts', () => {
    const txs = [
      ...baseTxs(),
      ...monthly('cat-suscripciones', 'Netflix', [40_000, 40_000, 40_000]),
      tx({ categoryId: 'cat-suscripciones', concept: 'Spotify', amount: 20_000, date: '2026-07-02' }),
      tx({ categoryId: 'cat-suscripciones', concept: 'Spotify', amount: 22_000, date: '2026-08-02' }),
      tx({ categoryId: 'cat-otros', concept: 'regalo', amount: 50_000, date: '2026-07-02' }),
      tx({ categoryId: 'cat-otros', concept: 'Regalo', amount: 60_000, date: '2026-08-02' }),
      tx({ categoryId: 'cat-otros', concept: 'Papelería', amount: 40_000, date: '2026-09-02' }),
    ];
    const r = buildPlan(input({ transactions: txs }));
    expect(cat(r, 'cat-entretenimiento').reason).toEqual({ kind: 'aboveAverage', pct: 50, month: 9 });
    expect(cat(r, 'cat-suscripciones').reason).toEqual({ kind: 'topSubscription', concept: 'Netflix', amountPerMonth: 40_000, count: 2 });
    expect(cat(r, 'cat-otros').reason).toEqual({ kind: 'topConcepts', concepts: ['Regalo', 'Papelería'] });
  });

  it('USD rounds to 1', () => {
    const txs = [
      tx({ categoryId: 'cat-entretenimiento', concept: 'Movies', amount: 123, date: '2026-07-10' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Bar', amount: 157, date: '2026-08-10' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Concert', amount: 300, date: '2026-09-10' }),
    ];
    const r = buildPlan(input({ transactions: txs, currency: 'USD', intensity: 'intense' }));
    const ent = cat(r, 'cat-entretenimiento');
    expect(ent.avg).toBe(193);
    expect(ent.cap).toBe(58); // 193 × 0.3 = 57.9 → 58
    expect(r.total).toBe(58);
  });

  it('a single month of history counts as one month', () => {
    const txs = [
      tx({ categoryId: 'cat-entretenimiento', concept: 'Cine', amount: 100_000, date: '2026-09-03' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Bar', amount: 200_000, date: '2026-09-18' }),
    ];
    const r = buildPlan(input({ transactions: txs }));
    expect(r.historyMonths).toBe(1);
    expect(cat(r, 'cat-entretenimiento').avg).toBe(300_000);
  });

  it('cancelled and current-month transactions are ignored', () => {
    const txs = [
      ...baseTxs(),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Fiesta', amount: 900_000, date: '2026-08-11', status: 'cancelled' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Fiesta', amount: 900_000, date: '2026-10-01' }),
    ];
    expect(cat(buildPlan(input({ transactions: txs })), 'cat-entretenimiento').avg).toBe(200_000);
  });

  it('no history: not enough, empty', () => {
    const r = buildPlan(input({ transactions: [tx({ categoryId: 'cat-compras', amount: 100, date: '2026-10-01' })] }));
    expect(r.historyMonths).toBe(0);
    expect(r.enoughHistory).toBe(false);
    expect(r.categories).toEqual([]);
    expect(r.needsUnlock).toBe(false);
    expect(buildPlan(input({ transactions: [] })).enoughHistory).toBe(false);
  });

  it('money summary adds up', () => {
    const r = buildPlan(input());
    const fixed = r.categories.filter((c) => c.fixed).reduce((a, c) => a + c.avg, 0);
    const daily = r.categories.filter((c) => !c.fixed).reduce((a, c) => a + c.avg, 0);
    expect(r.fixedTotal).toBe(fixed);
    expect(r.dailyTotal).toBe(daily - r.total);
    expect(r.free).toBe(r.income - r.fixedTotal - r.dailyTotal - r.alreadySaving - r.total);
  });
});

/**
 * Ayúdame a ahorrar v2 (docs/presupuestos/PRESUPUESTOS-Y-AHORRO.md, "Casos de uso"):
 * the case Root reported. Little history (one night out in July, a couple of
 * rides a month), and a hot October: entertainment and rides way over.
 */
describe('buildPlan — use cases', () => {
  function rootTxs(): Transaction[] {
    return [
      ...monthly('cat-ingreso', 'Salario', [8_300_000, 8_300_000, 8_300_000]).map((t) => ({ ...t, type: 'income' as const })),
      ...monthly('cat-hogar', 'Arriendo', [2_500_000, 2_500_000, 2_500_000]),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Concierto', amount: 282_000, date: '2026-07-20' }),
      ...monthly('cat-alimentacion', 'Rappi', [32_000, 32_000, 32_000], 8),
      ...monthly('cat-alimentacion', 'Rappi', [32_000, 32_000, 32_000], 22),
      ...monthly('cat-transporte', 'Uber', [9_000, 9_000, 9_000], 3),
      ...monthly('cat-transporte', 'Didi', [9_000, 9_000, 9_000], 18),
      // October so far.
      tx({ categoryId: 'cat-entretenimiento', concept: 'Reserva paseo', amount: 200_000, date: '2026-10-11' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Discoteca', amount: 115_800, date: '2026-10-12' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Six pack', amount: 28_000, date: '2026-10-12' }),
      tx({ categoryId: 'cat-transporte', concept: 'Uber Rides', amount: 24_941, date: '2026-10-12' }),
      tx({ categoryId: 'cat-transporte', concept: 'Uber Rides', amount: 16_932, date: '2026-10-10' }),
      tx({ categoryId: 'cat-transporte', concept: 'Didi', amount: 10_600, date: '2026-10-10' }),
      tx({ categoryId: 'cat-transporte', concept: 'Uber Rides', amount: 12_937, date: '2026-10-12' }),
    ];
  }
  const rootPlan = (o: Partial<PlanInput> = {}) => buildPlan(input({ today: '2026-10-12', transactions: rootTxs(), ...o }));

  it('a hot month puts the category in the plan, with this month as the reason', () => {
    const r = rootPlan();
    const ent = cat(r, 'cat-entretenimiento');
    expect(ent.avg).toBe(94_000);
    expect(ent.reason).toEqual({ kind: 'thisMonth', spent: 343_800, avg: 94_000 });
    expect(ent.cut).toBeGreaterThan(0);
    expect(cat(r, 'cat-transporte').cut).toBeGreaterThan(0);
    expect(r.hot.map((h) => h.categoryId)).toEqual(['cat-entretenimiento', 'cat-transporte']);
  });

  it('the three intensities differ, and the gentle one is never zero', () => {
    const [g, b, i] = (['gentle', 'balanced', 'intense'] as const).map((intensity) => rootPlan({ intensity }));
    expect(g!.total).toBeGreaterThan(0);
    expect(b!.total).toBeGreaterThan(g!.total);
    expect(i!.total).toBeGreaterThan(b!.total);
    expect(b!.setAside).toBeGreaterThan(g!.setAside);
    expect(i!.setAside).toBeGreaterThan(b!.setAside);
  });

  it('rides count in full: transport with only Uber cuts like a night out', () => {
    const tr = cat(rootPlan({ intensity: 'intense' }), 'cat-transporte');
    expect(tr.cap).toBe(5_000); // 18.000 × 0.3, not × 0.4 weight
  });

  it('what is left over can be put aside: income − every expense, one-offs included', () => {
    const r = rootPlan();
    const spend = 2_500_000 + 282_000 / 3 + 64_000 + 18_000;
    expect(r.surplus).toBe(Math.round(8_300_000 - spend));
    expect(r.setAside).toBe(Math.floor((r.surplus * 0.5) / 1_000) * 1_000);
  });

  it('no complete month yet: after a week, a preliminary plan from this month', () => {
    const txs = [
      tx({ type: 'income', categoryId: 'cat-ingreso', concept: 'Salario', amount: 6_000_000, date: '2026-10-01' }),
      tx({ categoryId: 'cat-hogar', concept: 'Arriendo', amount: 2_000_000, date: '2026-10-02' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Bar', amount: 100_000, date: '2026-10-05' }),
      tx({ categoryId: 'cat-entretenimiento', concept: 'Cine', amount: 50_000, date: '2026-10-09' }),
    ];
    expect(buildPlan(input({ today: '2026-10-05', transactions: txs })).enoughHistory).toBe(false);
    const r = buildPlan(input({ today: '2026-10-15', transactions: txs }));
    expect(r.enoughHistory).toBe(true);
    expect(r.partial).toBe(true);
    expect(cat(r, 'cat-hogar').avg).toBe(2_000_000); // rent isn't spread over the days gone by
    expect(cat(r, 'cat-entretenimiento').avg).toBe(Math.round(150_000 / (15 / 31)));
    expect(r.income).toBe(6_000_000);
    expect(r.setAside).toBe(0);
    expect(r.total).toBeGreaterThan(0);
  });
});
