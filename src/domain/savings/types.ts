/**
 * The savings engine's shapes (PRESUPUESTOS-Y-AHORRO.md, part B).
 * plan.ts builds a PlanResult; progress.ts reads an active plan against a
 * period. Both are pure: no Dexie, no clock, no language. The "why" of
 * each cut is data (a Reason); the screens turn it into ES/EN text.
 */
import type { Category, ISODate, RecurringRule, SavingsIntensity, SavingsPlanMode, Transaction } from '../types';

export const INTENSITY_RATE: Record<SavingsIntensity, number> = { gentle: 0.1, balanced: 0.2, intense: 0.3 };
/** Of what's left over each month on average, the part each intensity suggests putting aside on payday. */
export const SET_ASIDE_SHARE: Record<SavingsIntensity, number> = { gentle: 0.3, balanced: 0.5, intense: 0.7 };

export interface PlanInput {
  /** The reference day (the screens pass today). */
  today: ISODate;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  recurringRules: readonly RecurringRule[];
  /** Main currency: COP rounds to 10.000, anything else to 10. */
  currency: string;
  intensity: SavingsIntensity;
  /** Category ids marked "No tocar". */
  locked: readonly string[];
  mode: SavingsPlanMode;
  /** Monthly mode: what the user asks for; null = the most that's sensible (Σcap). */
  monthlyTarget: number | null;
  /** Goal mode. */
  goalAmount?: number;
  /**
   * What the user set by hand for some categories (monthly cut). Kept as is
   * (up to the category's average), even for fixed ones: the user decides.
   * The rest of the target is spread over the other categories.
   */
  cuts?: Readonly<Record<string, number>>;
}

/**
 * How hard a cut is: within the sensible cap, down to the floor (needs real
 * habit changes), or below the floor (or a fixed category).
 */
export type Effort = 'ok' | 'stretch' | 'hard';

/** Why a category is cut, backed by the user's own data. */
export type Reason =
  | { kind: 'deliveries'; perMonth: number; amountPerMonth: number }
  | { kind: 'rides'; perMonth: number; amountPerMonth: number }
  | { kind: 'aboveAverage'; pct: number; month: number }
  | { kind: 'oneOff'; concept: string; amount: number }
  | { kind: 'topSubscription'; concept: string; amountPerMonth: number; count: number }
  | { kind: 'topConcepts'; concepts: string[] }
  /** This calendar month already ran hot: spent so far against the monthly average. */
  | { kind: 'thisMonth'; spent: number; avg: number };

export interface CategoryPlan {
  categoryId: string;
  /** Monthly average over the window, without outliers. */
  avg: number;
  /** The least it can sensibly go down to. */
  floor: number;
  /** Flexibility weight w (0 = never cut). */
  weight: number;
  /** Rent, loans, stable recurring: never cut. */
  fixed: boolean;
  /** "No tocar" (by the user). */
  locked: boolean;
  /** The most it can lose a month: min(avg − floor, round(avg × rate × w)); 0 if fixed/locked/no reason. */
  cap: number;
  /**
   * The most it can lose before going below its floor (avg − floor, to the
   * rounding unit); 0 if fixed, locked or never cut (weight 0).
   */
  stretch: number;
  /** What the plan takes from it a month. Over cap only when the user asks for more than the sensible. */
  cut: number;
  /** The user set this cut by hand. */
  custom: boolean;
  /** How hard `cut` is for this category. */
  effort: Effort;
  /** Null = no data backs a cut, so the category isn't suggested. */
  reason: Reason | null;
  /** Expenses left out of the average (> 2.5 × the category's median). */
  outliers: Array<{ concept: string; amount: number; date: ISODate }>;
}

export interface PlanResult {
  /** Complete months of history used (0–3). Under 1 → not enough history. */
  historyMonths: number;
  enoughHistory: boolean;
  /** Every expense category with spending in the window, biggest avg first. */
  categories: CategoryPlan[];
  /** Σcap: "Lo máximo sensato hoy". */
  maxCut: number;
  /** Σstretch: the most without going below any floor. */
  maxStretch: number;
  /** Σcut: what the plan saves a month. */
  total: number;
  /** What was asked (monthly mode) or maxCut. */
  want: number;
  /** Asked for more than maxCut: it's spread anyway, and the screen says how hard it is. */
  over: boolean;
  /** The hardest cut in the plan, or 'short' when not even cutting all the day-to-day reaches `want`. */
  level: Effort | 'short';
  /** want − total when the day-to-day spending alone can't reach it (0 otherwise). */
  shortBy: number;
  /** Goal mode: months to reach it (ceil(goal / (total + setAside))); null without a goal or nothing to save. */
  goalMonths: number | null;
  /** Σcut is 0: nothing left to cut, ask to free a category. */
  needsUnlock: boolean;
  /** For "Cómo quedaría tu plata" (monthly averages). */
  income: number;
  /** Savings categories (the savings icon). */
  alreadySaving: number;
  fixedTotal: number;
  /** Non-fixed expenses minus the plan's cuts. */
  dailyTotal: number;
  /** income − fixed − daily − saving − plan, at least 0. */
  free: number;
  /**
   * What can be put aside on payday from what's left over on average (income
   * − every expense, one-offs included), by intensity. Not part of `total`:
   * it isn't a cut and no budget tracks it.
   */
  setAside: number;
  /** income − every expense, one-offs included, a month on average (0 with a partial month). */
  surplus: number;
  /** No complete month yet: built from this month so far (enoughHistory with historyMonths 0). */
  partial: boolean;
  /** Categories already over their usual pace this month, biggest overrun first. */
  hot: Array<{ categoryId: string; spent: number; avg: number }>;
}

export interface ProgressInput {
  plan: {
    startDate: ISODate;
    endDate: ISODate;
    monthlyTarget: number;
    cuts: ReadonlyArray<{ categoryId: string; avg: number; cut: number; limit: number }>;
  };
  /** The period on screen, inclusive. */
  from: ISODate;
  to: ISODate;
  /** Quincena: a pay period counts as half a month at most. */
  isPayPeriod: boolean;
  today: ISODate;
  transactions: readonly Transaction[];
}

export type ProgressResult =
  | { covers: false; reason: 'notStarted' | 'ended' }
  | {
      covers: true;
      /** Plan months inside the period (0.5 for a pay period). */
      planMonths: number;
      /** Plan months inside the period that have already gone by. */
      elapsedMonths: number;
      /** monthlyTarget × planMonths, rounded to 1.000. */
      goal: number;
      /** Σ over cut categories of max(0, avg × elapsed − spent so far). */
      saved: number;
      /** Fraction of the period's plan time already gone (the white pace line), 0–1. */
      pace: number;
      started: boolean;
      rows: Array<{
        categoryId: string;
        /** Spent in the elapsed part of the overlap. */
        spent: number;
        /** limit × planMonths. */
        top: number;
        /** Over the pace line (spent / top > pace + 3 %). */
        ahead: boolean;
        /** Over the whole period's top already. */
        exceeded: boolean;
      }>;
      /** Plan months from start to the end of the year (for "Proyección a diciembre"). */
      monthsToDecember: number;
      /** monthlyTarget × monthsToDecember. */
      projection: number;
    };
