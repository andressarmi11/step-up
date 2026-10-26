import { payDaysOf } from '@/domain/period/period';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import { DEFAULT_SETTINGS, localRepository } from '@/data/local/localRepository';
import { useActivePlan, type PlanDraft } from '@/data/local/savingsPlans';
import { isSavingsCategory } from '@/domain/budget/kind';
import { addDays, parseISO, shiftMonth, toISO } from '@/domain/dates';
import { calculatePeriod, periodMonthOf } from '@/domain/period/period';
import { displayMonth, periodMonthSpan, type YM } from '@/domain/period/display';
import { buildPlan, roundingUnit } from '@/domain/savings/plan';
import { goalEndDate, planEndDate } from '@/domain/savings/progress';
import type { SavingsIntensity, SavingsPlanMode, SavingsPlanUnit } from '@/domain/types';
import { countsInAnalytics } from '@/domain/types';
import { EMPTY } from '@/lib/empty';
import { todayISO } from '@/lib/todayISO';

export type StartOption = 'this' | 'period' | 'next' | 'other' | 'keep';

/** Duration defaults and limits per unit (prototype 1a). */
export const UNIT_DEFAULT: Record<SavingsPlanUnit, number> = { days: 15, weeks: 4, months: 3, year: 1 };
export const UNIT_MAX: Record<SavingsPlanUnit, number> = { days: 90, weeks: 52, months: 24, year: 5 };
/** "Otro": up to 14 months ahead. */
export const START_MAX_OFFSET = 14;
/** Salud comes as "No tocar" by default (PRESUPUESTOS-Y-AHORRO.md). */
const DEFAULT_LOCKED = ['cat-salud'];

/**
 * The first day of the pay-cycle month `offset` months after today's: paid
 * on the 10th, on 8 October that's 10 October for offset 1. Its name (the
 * one Presupuestos and Análisis show) comes with it.
 */
function cycleMonthStart(today: string, offset: number, payDays: number[]): { start: string; shown: YM } {
  const now = periodMonthOf(today, payDays);
  const pm = shiftMonth(now.y, now.m, offset);
  return { start: periodMonthSpan(pm, payDays).start, shown: displayMonth(pm, payDays) };
}

/**
 * Everything "Ayúdame a ahorrar" shows and saves: the user's choices (mode,
 * intensity, locks, target, start, duration), the engine's plan over their
 * real data, and the draft to save. Re-opening with an active plan preloads
 * its configuration. Phone and desktop draw the same hook.
 */
export function usePlanDraft() {
  const today = todayISO();
  const active = useActivePlan();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  // Pay days plus the weekend/holiday rule: what every period calculation takes.
  const schedule = payDaysOf(settings);
  // Shared accounts' "lent" and "reimbursement" rows aren't spending or income.
  const transactions = useLiveQuery(() => db.transactions.filter(countsInAnalytics).toArray(), []);
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const rules = useLiveQuery(() => db.recurringRules.toArray(), []) ?? EMPTY;
  const currency = settings.currency;
  const unitStep = roundingUnit(currency) * 50; // 50.000 COP / 50 USD
  const goalStep = unitStep * 10; // 500.000 COP / 500 USD

  const [mode, setMode] = useState<SavingsPlanMode>('monthly');
  const [intensity, setIntensityRaw] = useState<SavingsIntensity>('balanced');
  const [locked, setLocked] = useState<string[]>(DEFAULT_LOCKED);
  const [target, setTarget] = useState<number | null>(null);
  /** Cuts the user set by hand, by category. */
  const [cuts, setCuts] = useState<Record<string, number>>({});
  const [goalName, setGoalName] = useState('');
  const [goalAmount, setGoalAmount] = useState(goalStep * 6);
  const [start, setStart] = useState<StartOption>('this');
  const [startOffset, setStartOffset] = useState(2);
  const [keptStart, setKeptStart] = useState<string | null>(null);
  const [unit, setUnitRaw] = useState<SavingsPlanUnit>('months');
  const [n, setN] = useState(UNIT_DEFAULT.months);
  const [untilGoal, setUntilGoal] = useState(true);
  const [preloaded, setPreloaded] = useState(false);

  // Re-opening with a plan: its configuration, once.
  useEffect(() => {
    if (preloaded || active === undefined) return;
    setPreloaded(true);
    if (!active) return;
    setMode(active.mode);
    setIntensityRaw(active.intensity);
    setLocked(active.locked);
    setTarget(active.requestedMonthly);
    setGoalName(active.goalName ?? '');
    if (active.goalAmount) setGoalAmount(active.goalAmount);
    setUnitRaw(active.unit);
    setN(active.n);
    setUntilGoal(active.untilGoal);
    setStart('keep');
    setKeptStart(active.startDate);
  }, [active, preloaded]);

  const plan = useMemo(() => buildPlan({
    today, transactions: transactions ?? [], categories, recurringRules: rules, currency,
    intensity, locked, mode, monthlyTarget: mode === 'monthly' ? target : null,
    goalAmount: mode === 'goal' ? goalAmount : undefined, cuts,
  }), [today, transactions, categories, rules, currency, intensity, locked, mode, target, goalAmount, cuts]);

  // Start dates are real days from today on: today, the next pay day, or
  // the first day of a coming pay-cycle month. Never a day already gone.
  const nextPeriodStart = toISO(addDays(parseISO(calculatePeriod(today, schedule).end), 1));
  const later = cycleMonthStart(today, start === 'other' ? startOffset : 1, schedule);
  const startDate = start === 'keep' && keptStart ? keptStart
    : start === 'period' ? nextPeriodStart
    : start === 'next' || start === 'other' ? later.start
    : today;
  const byGoal = mode === 'goal' && untilGoal;
  // A goal also counts what's put aside on payday; a monthly target is the cuts the user asked for.
  const perMonth = mode === 'goal' ? plan.total + plan.setAside : plan.total;
  const endDate = byGoal
    ? goalEndDate(startDate, Math.max(1, plan.goalMonths ?? 1))
    : planEndDate(startDate, unit, n);
  const weekly = !byGoal && (unit === 'days' || unit === 'weeks');

  const goalCategory = categories.find((c) => !c.isArchived && isSavingsCategory(c)) ?? null;
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const draft: PlanDraft = {
    mode, intensity, locked, unit, n, untilGoal: mode === 'goal' && untilGoal, startDate, endDate,
    monthlyTarget: plan.total,
    requestedMonthly: mode === 'monthly' ? target : null,
    goalName: mode === 'goal' && goalName.trim() ? goalName.trim().slice(0, 80) : undefined,
    goalAmount: mode === 'goal' ? goalAmount : undefined,
    cuts: plan.categories.filter((c) => c.cut > 0).map((c) => ({ categoryId: c.categoryId, avg: c.avg, cut: c.cut, limit: c.avg - c.cut })),
    goalCategoryId: goalCategory?.id ?? null,
    goalMonthly: plan.alreadySaving + perMonth,
  };

  return {
    loading: transactions === undefined || active === undefined,
    today, active: active ?? null, currency, payDays: schedule, plan, perMonth, categoryById, draft,
    mode, setMode: (m: SavingsPlanMode) => setMode(m),
    intensity, setIntensity: (i: SavingsIntensity) => { setIntensityRaw(i); setTarget(null); setCuts({}); },
    locked, toggleLocked: (id: string) => {
      setLocked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
      setCuts((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)));
    },
    target: target ?? plan.maxCut, hasTarget: target !== null, unitStep,
    setTarget: (v: number) => setTarget(Math.max(unitStep, v)),
    /** A category's cut by hand. In monthly mode the target moves with it, so the other cuts stay where they were. */
    setCut: (id: string, v: number) => {
      const current = plan.categories.find((c) => c.categoryId === id);
      const next = Math.max(0, v);
      setCuts((o) => ({ ...o, [id]: next }));
      if (mode === 'monthly' && current) setTarget(Math.max(0, plan.total + next - current.cut));
    },
    hasCustomCuts: Object.keys(cuts).length > 0,
    /** Back to the engine's suggestion for every category. */
    resetCuts: () => { setCuts({}); setTarget(null); },
    cutStep: roundingUnit(currency) * 10, // 10.000 COP / 10 USD a tap
    goalName, setGoalName, goalAmount, goalStep, setGoalAmount: (v: number) => setGoalAmount(Math.max(goalStep, v)),
    start, setStart: (s: StartOption) => setStart(s), startOffset,
    setStartOffset: (o: number) => setStartOffset(Math.min(START_MAX_OFFSET, Math.max(1, o))),
    startDate, endDate, nextPeriodStart, weekly, startMonthShown: later.shown,
    unit, setUnit: (u: SavingsPlanUnit) => { setUnitRaw(u); setN(UNIT_DEFAULT[u]); },
    n, setN: (v: number) => setN(Math.min(UNIT_MAX[unit], Math.max(1, v))),
    untilGoal, setUntilGoal, byGoal,
    /**
     * Step up AI's "Usar este plan": loads an intensity and, with a goal,
     * its amount and term. Only the draft: nothing is saved until "Crear".
     */
    applyPreset: (p: { intensity: SavingsIntensity; goal: number | null; months: number | null; exclude?: string[]; target?: number }) => {
      setIntensityRaw(p.intensity);
      if (p.exclude?.length) setLocked((l) => [...new Set([...l, ...p.exclude!])]);
      setTarget(p.target ?? null);
      setCuts({});
      if (!p.goal) {
        // A monthly amount, or just a term: monthly mode, for that long if said.
        setMode('monthly');
        if (p.months) {
          const years = p.months > UNIT_MAX.months && p.months % 12 === 0;
          setUnitRaw(years ? 'year' : 'months');
          setN(years ? Math.min(UNIT_MAX.year, p.months / 12) : Math.min(UNIT_MAX.months, p.months));
        }
        return;
      }
      setMode('goal');
      setGoalAmount(Math.max(goalStep, p.goal));
      if (!p.months) {
        setUntilGoal(true);
        return;
      }
      const years = p.months > UNIT_MAX.months && p.months % 12 === 0;
      setUnitRaw(years ? 'year' : 'months');
      setN(years ? Math.min(UNIT_MAX.year, p.months / 12) : Math.min(UNIT_MAX.months, p.months));
      setUntilGoal(false);
    },
  };
}

export type PlanDraftState = ReturnType<typeof usePlanDraft>;
