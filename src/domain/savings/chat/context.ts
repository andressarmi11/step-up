/**
 * Step up AI's read-only context, built on the device from the user's own
 * data: this pay-cycle month's money (like Inicio), its biggest expenses and
 * what's pending, budgets, and the engine's plan at each intensity. Nothing
 * here leaves the device.
 */
import { budgetKind } from '../../budget/kind';
import { calculateMonthBalance } from '../../period/balance';
import { displayMonth } from '../../period/display';
import { periodMonthOf, periodsOfMonth, type PayDays } from '../../period/period';
import { withResolvedPeriods } from '../../period/resolve';
import { calculateMonthFlow } from '../../totals/available';
import { calculateOutstanding } from '../../totals/outstanding';
import type { Budget, Category, ISODate, RecurringRule, SavingsIntensity, Transaction } from '../../types';
import { isDelivery, isRide } from '../plan';
import type { PlanResult } from '../types';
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
  /** This month's expenses, biggest first. */
  expenses: Transaction[];
  pending: Transaction[];
  budgets: BudgetLine[];
  /** This month's deliveries and rides (by concept). */
  deliveries: Transaction[];
  rides: Transaction[];
  plans: Record<SavingsIntensity, PlanResult>;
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
  const counted = new Set(input.analyticsTransactions.map((t) => t.id));
  const expenses = monthTxs
    .filter((t) => t.type === 'expense' && t.status !== 'cancelled' && counted.has(t.id))
    .sort((a, b) => b.amount - a.amount);

  const spentBy = new Map<string, number>();
  for (const t of expenses) if (t.categoryId) spentBy.set(t.categoryId, (spentBy.get(t.categoryId) ?? 0) + t.amount);
  const budgets = input.budgets
    .filter((b) => b.year === shown.y && b.month === shown.m && b.amount > 0)
    .map((b) => ({ categoryId: b.categoryId, kind: budgetKind(b), spent: spentBy.get(b.categoryId) ?? 0, limit: b.amount }))
    .sort((a, b) => b.limit - a.limit);

  const base = {
    today: input.today, transactions: input.analyticsTransactions, categories: input.categories,
    recurringRules: input.recurringRules, currency: input.currency, locked: input.locked,
  };
  const plans = Object.fromEntries(INTENSITIES.map((i) => [i, planAt(base, i)])) as Record<SavingsIntensity, PlanResult>;

  return {
    today: input.today,
    month: shown,
    received: flow.received,
    toReceive: flow.toReceive,
    paid: flow.paid,
    toPay: flow.toPay,
    left: balance.leftover,
    expenses,
    pending: [...out.pending, ...out.scheduled, ...out.onCard].sort((a, b) => a.date.localeCompare(b.date)),
    budgets,
    deliveries: expenses.filter((t) => t.categoryId === 'cat-alimentacion' && isDelivery(t.concept)),
    rides: expenses.filter((t) => t.categoryId === 'cat-transporte' && isRide(t.concept)),
    plans,
  };
}
