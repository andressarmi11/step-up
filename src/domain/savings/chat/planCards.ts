/**
 * Step up AI's three plan cards (Suave / Equilibrado / Intenso): what the
 * engine saves at each intensity, its biggest cuts and a realistic verdict
 * against the user's goal. The figures always come from buildPlan.
 */
import type { SavingsIntensity } from '../../types';
import { buildPlan } from '../plan';
import type { CategoryPlan, PlanInput, PlanResult } from '../types';

export const INTENSITIES: readonly SavingsIntensity[] = ['gentle', 'balanced', 'intense'];

export type Verdict =
  | { kind: 'reaches'; need: number }
  | { kind: 'short'; need: number; realisticMonths: number | null }
  | { kind: 'goalMonths'; months: number | null }
  | { kind: 'noGoal' };

export interface PlanCardData {
  intensity: SavingsIntensity;
  /** Extra a month the engine finds at this intensity. */
  total: number;
  /** The three biggest cuts: never fixed nor "No tocar" (the engine gives them 0). */
  top: CategoryPlan[];
  verdict: Verdict;
  recommended: boolean;
}

/** The plan at one intensity, as "Lo máximo sensato" (monthly mode, no target). */
export function planAt(base: Omit<PlanInput, 'intensity' | 'mode' | 'monthlyTarget' | 'goalAmount' | 'cuts'>, intensity: SavingsIntensity): PlanResult {
  return buildPlan({ ...base, intensity, mode: 'monthly', monthlyTarget: null });
}

/**
 * The three cards. Recommended: the gentlest that reaches a goal with a
 * term, Intenso when none does, Equilibrado otherwise.
 */
export function planCards(plans: Record<SavingsIntensity, PlanResult>, goal: number | null, months: number | null): PlanCardData[] {
  const need = goal && months ? Math.ceil(goal / months) : null;
  const reaches = (i: SavingsIntensity) => need !== null && plans[i].total >= need;
  const recommended: SavingsIntensity = need === null ? 'balanced' : INTENSITIES.find(reaches) ?? 'intense';
  return INTENSITIES.map((intensity) => {
    const p = plans[intensity];
    const top = p.categories.filter((c) => c.cut > 0 && !c.fixed && !c.locked).sort((a, b) => b.cut - a.cut).slice(0, 3);
    const realistic = goal && p.total > 0 ? Math.ceil(goal / p.total) : null;
    const verdict: Verdict = need !== null
      ? (p.total >= need ? { kind: 'reaches', need } : { kind: 'short', need, realisticMonths: realistic })
      : goal ? { kind: 'goalMonths', months: realistic } : { kind: 'noGoal' };
    return { intensity, total: p.total, top, verdict, recommended: intensity === recommended };
  });
}
