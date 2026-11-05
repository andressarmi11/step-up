/**
 * Step up AI's read-only context, built on the device from the user's own
 * data: this pay-cycle month's money (like Inicio), its biggest expenses and
 * what's pending, budgets, and the engine's plan at each intensity. Nothing
 * here leaves the device.
 */
import { budgetKind } from '../../budget/kind';
import { calculateMonthBalance } from '../../period/balance';
import { daysLeft, displayMonth, periodMonthSpan } from '../../period/display';
import { calculatePeriod, periodMonthOf, periodsOfMonth, type PayDays } from '../../period/period';
import { withResolvedPeriods } from '../../period/resolve';
import { dailyAllowance } from '../../period/today';
import { addDays, parseISO, toISO } from '../../dates';
import { calculateMonthFlow } from '../../totals/available';
import { calculateOutstanding } from '../../totals/outstanding';
import { carriedFrom, type Budget, type Category, type ISODate, type RecurringRule, type SavingsIntensity, type Transaction } from '../../types';
import { savingsChange, savingsPlannedChange, savingsPlannedTotal } from '../total';
import { isDelivery, isRide } from '../plan';
import type { PlanInput, PlanResult } from '../types';
import { INTENSITIES, planAt } from './planCards';

export interface ChatInput {
  today: ISODate;
  /** Every transaction (Inicio's numbers count them all). */
  transactions: readonly Transaction[];
  /** The ones that count as spending/income (no shared "lent" or reimbursements): the engine's input. */
  analyticsTransactions: readonly Transaction[];
  categories: readonly Category[];
  recurringRules: readonly RecurringRule[];
  budgets: readonly Budget[];
  currency: string;
  payDays: PayDays;
  /** The plan's "No tocar" (the active plan's, or the default). */
  locked: readonly string[];
  /** "Lo que ya tenías" (Ajustes) and the day it counts from. */
  savingsOpening?: number;
  savingsOpeningSince?: ISODate;
  /** Mis ahorros by pocket, "Sin asignar" included (usePocketEntries). */
  pockets?: readonly PocketLine[];
}

export interface PocketLine { name: string; balance: number; goal?: number }

/**
 * Mis ahorros as Inicio shows it (Root, 2026-11-04: "el ahorro total, el de
 * todos los bolsillos", not this month's). `total`: what's saved up to the
 * end of this pay-cycle month, planned included (Inicio's card); `month`:
 * what goes in this month (planned included), `monthPlanned` the part not
 * yet done.
 */
export interface SavingsFacts {
  total: number;
  month: number;
  monthPlanned: number;
  pockets: PocketLine[];
  /** Saldo a favor that reached this pay period. */
  carry: number;
}

export interface BudgetLine {
  categoryId: string;
  kind: 'limit' | 'goal';
  spent: number;
  limit: number;
}

export interface ChatContext {
  today: ISODate;
  /** The pay-cycle month by the name the screens show. */
  month: { y: number; m: number };
  received: number;
  toReceive: number;
  paid: number;
  toPay: number;
  /** Inicio's "Te queda": income − expenses of the month, pending included. */
  left: number;
  /**
   * What's free now, in the period running today: "Puedes gastar hoy"'s
   * money (dailyAllowance.free), without pay still to come or what others
   * owe you (A-8).
   */
  free: number;
  /** Days of the period running now, today included. */
  daysNow: number;
  /** Free in this month's periods still ahead, once their pay arrives. */
  later: number;
  /** When the next of those periods starts (its pay). null when none is left. */
  laterFrom: ISODate | null;
  /** This month's expenses, biggest first. */
  expenses: Transaction[];
  pending: Transaction[];
  budgets: BudgetLine[];
  /** This month's deliveries and rides (by concept). */
  deliveries: Transaction[];
  rides: Transaction[];
  plans: Record<SavingsIntensity, PlanResult>;
  /** Days of this pay-cycle month still ahead, today included. */
  daysLeft: number;
  /** The engine's input, to redo the plans without some categories ("sin tocar comida"). */
  planBase: PlanBase;
  savings: SavingsFacts;
}

export type PlanBase = Omit<PlanInput, 'intensity' | 'mode' | 'monthlyTarget' | 'goalAmount' | 'cuts'>;

/** The plans at each intensity, with `exclude` also as "No tocar". The context's own when there's nothing to add. */
export function plansFor(ctx: Pick<ChatContext, 'plans' | 'planBase'>, exclude: readonly string[] = []): Record<SavingsIntensity, PlanResult> {
  const extra = exclude.filter((id) => !ctx.planBase.locked.includes(id));
  if (!extra.length) return ctx.plans;
  const base = { ...ctx.planBase, locked: [...ctx.planBase.locked, ...extra] };
  return Object.fromEntries(INTENSITIES.map((i) => [i, planAt(base, i)])) as Record<SavingsIntensity, PlanResult>;
}

export function buildChatContext(input: ChatInput): ChatContext {
  const { y, m } = periodMonthOf(input.today, input.payDays);
  const keys = periodsOfMonth(y, m, input.payDays);
  // Budgets go by the name the screens show (BudgetColumns.budgetMonthOf).
  const shown = displayMonth({ y, m }, input.payDays);
  const resolved = withResolvedPeriods([...input.transactions], input.payDays);
  const monthTxs = resolved.filter((t) => keys.includes(t.chargePeriodKey));
  const flow = calculateMonthFlow(monthTxs);
  const balance = calculateMonthBalance(resolved, y, m, input.payDays);
  const out = calculateOutstanding(monthTxs);
  // "Este mes" the way Inicio sees today (A-8): what's free in the period
  // running now, then what the month's later periods free once paid.
  const nowPeriod = calculatePeriod(input.today, input.payDays);
  const nowKey = nowPeriod.key;
  const at = keys.indexOf(nowKey);
  const owed = (key: string) => resolved
    .filter((t) => t.type === 'income' && t.sharedKind && t.status !== 'paid' && t.status !== 'cancelled' && t.chargePeriodKey === key)
    .reduce((a, t) => a + t.amount, 0);
  const nowBalance = balance.periods.find((p) => p.key === nowKey);
  const free = nowBalance
    ? dailyAllowance(resolved, nowKey, nowBalance.remainder, input.today, nowPeriod.end).free
    : balance.leftover;
  const ahead = at >= 0 ? balance.periods.slice(at + 1) : [];
  const later = ahead.reduce((a, p) => a + p.remainder - owed(p.key), 0);
  const laterFrom = ahead.length ? toISO(addDays(parseISO(nowPeriod.end), 1)) : null;
  const counted = new Set(input.analyticsTransactions.map((t) => t.id));
  const expenses = monthTxs
    .filter((t) => t.type === 'expense' && t.status !== 'cancelled' && !t.savingsOut && counted.has(t.id))
    .sort((a, b) => b.amount - a.amount);

  // Budgets count a card purchase the day it was made (A-7), like the
  // Presupuestos screen; the money above still goes by when it's paid.
  const spentBy = new Map<string, number>();
  for (const t of resolved) {
    if (t.type !== 'expense' || t.status === 'cancelled' || t.savingsOut || !t.categoryId || !counted.has(t.id)) continue;
    if (keys.includes(t.recordPeriodKey)) spentBy.set(t.categoryId, (spentBy.get(t.categoryId) ?? 0) + t.amount);
  }
  const budgets = input.budgets
    .filter((b) => b.year === shown.y && b.month === shown.m && b.amount > 0)
    .map((b) => ({ categoryId: b.categoryId, kind: budgetKind(b), spent: spentBy.get(b.categoryId) ?? 0, limit: b.amount }))
    .sort((a, b) => b.limit - a.limit);

  const base: PlanBase = {
    today: input.today, transactions: input.analyticsTransactions, categories: input.categories,
    recurringRules: input.recurringRules, currency: input.currency, locked: input.locked,
  };
  const plans = Object.fromEntries(INTENSITIES.map((i) => [i, planAt(base, i)])) as Record<SavingsIntensity, PlanResult>;

  const span = periodMonthSpan({ y, m }, input.payDays);
  const since = input.savingsOpeningSince;
  const opening = since && since > span.end ? 0 : input.savingsOpening ?? 0;
  const month = savingsPlannedChange(input.transactions, span.start, span.end);
  const monthPlanned = month - savingsChange(input.transactions, span.start, span.end, input.today);
  const carry = resolved
    .filter((t) => t.type === 'income' && t.status !== 'cancelled' && carriedFrom(t) !== null && t.chargePeriodKey === nowKey)
    .reduce((a, t) => a + t.amount, 0);
  const savings: SavingsFacts = {
    total: savingsPlannedTotal(input.transactions, opening, span.end),
    month, monthPlanned, carry,
    pockets: (input.pockets ?? []).filter((p) => p.balance !== 0 || p.goal).map((p) => ({ ...p })),
  };

  return {
    today: input.today,
    month: shown,
    received: flow.received,
    toReceive: flow.toReceive,
    paid: flow.paid,
    toPay: flow.toPay,
    left: balance.leftover,
    free,
    daysNow: daysLeft(input.today, nowPeriod.end) + 1,
    later,
    laterFrom,
    expenses,
    pending: [...out.pending, ...out.scheduled, ...out.onCard].sort((a, b) => a.date.localeCompare(b.date)),
    budgets,
    deliveries: expenses.filter((t) => t.categoryId === 'cat-alimentacion' && isDelivery(t.concept)),
    rides: expenses.filter((t) => t.categoryId === 'cat-transporte' && isRide(t.concept)),
    plans,
    daysLeft: daysLeft(input.today, span.end) + 1,
    planBase: base,
    savings,
  };
}
