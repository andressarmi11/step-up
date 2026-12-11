import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n/language';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { formatMoney } from '@/domain/money/format';
import { categoryColor } from '@/domain/seed/categoryColor';
import { budgetKind, summarizeBudgets, type BudgetSummary } from '@/domain/budget/kind';
import type { Budget, BudgetKind, Category, Transaction } from '@/domain/types';
import { fill } from '@/lib/dateLabels';
import { shortAmount } from './shortAmount';
import { DEFAULT_PAY_DAYS, type PayDays } from '@/domain/period/period';
import { displayMonth } from '@/domain/period/display';
import { resolveChargePeriod, resolveRecordPeriod } from '@/domain/period/resolve';

/** Column heights (redesign §9c): the dashed limit grows with the budget. */
const MIN_H = 96;
const EXTRA_H = 104;
/** Desktop Análisis: the same columns, roomier (presupuestos-color plan). */
const WIDE_W = 112;
const WIDE_MIN_H = 120;
const WIDE_EXTRA_H = 120;
/** How far the fill may overflow the limit, so a blown budget still fits. */
const MAX_PCT = 114;

export interface BudgetColumn {
  category: Category;
  kind: BudgetKind;
  /** Spent (Tope) or saved (Meta): what was recorded in the category that month. */
  spent: number;
  limit: number;
  pct: number;
}

/** "$ 0" rather than a bare "0" (PRESUPUESTOS-Y-AHORRO.md). */
export function columnAmount(n: number): string {
  return Math.round(n) === 0 ? '$ 0' : shortAmount(n);
}

/** Tope and Meta totals for the stats and the headers. */
export function summarizeColumns(columns: BudgetColumn[]): BudgetSummary {
  return summarizeBudgets(columns);
}

/**
 * The budget month a transaction counts in ('YYYY-MM'): the pay-cycle month
 * of its RECORD period (the day it was made), by the name the screens show, like Inicio and
 * Análisis. Paid on the 10th, a saving on 3 October is September's money
 * ("Septiembre" = 10 Sep – 9 Oct), so it counts against September's
 * budget. By its calendar date it went to October, and Análisis showed
 * September (and the quarter holding it) with Ahorro $0.
 *
 * A card purchase counts the day it was made, not when the statement is
 * paid (audit A-7, Root 2026-11-05): a budget measures what you consumed
 * that month, and its 80 % alert has to ring then. "Te queda", "Puedes
 * gastar hoy" and Análisis' cash flow still go by the payment date, so
 * nothing counts twice.
 */
export function budgetMonthOf(tx: Transaction, payDays: PayDays = DEFAULT_PAY_DAYS): string {
  return shownMonth(resolveRecordPeriod(tx, payDays), payDays);
}

function shownMonth(key: string, payDays: PayDays): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const shown = displayMonth({ y, m }, payDays);
  return `${String(shown.y).padStart(4, '0')}-${String(shown.m).padStart(2, '0')}`;
}

/**
 * What the budgets hold in card purchases paid in a later month: they
 * count against the budget of the month they were made, but leave your
 * money ("Te queda") when the card is paid. The columns say so under them.
 */
export function cardPaidLater(budgets: Budget[], transactions: Transaction[], payDays: PayDays = DEFAULT_PAY_DAYS): number {
  const keys = new Set(budgets.filter((b) => b.amount > 0)
    .map((b) => `${b.categoryId}|${String(b.year).padStart(4, '0')}-${String(b.month).padStart(2, '0')}`));
  let total = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.status === 'cancelled' || !tx.categoryId || !tx.cyclePaymentDate) continue;
    const month = budgetMonthOf(tx, payDays);
    if (keys.has(`${tx.categoryId}|${month}`) && shownMonth(resolveChargePeriod(tx, payDays), payDays) !== month) total += tx.amount;
  }
  return total;
}

/**
 * Only categories WITH a budget, one column each, biggest limit first.
 *
 * Each budget is measured against what was spent in ITS OWN month (by pay
 * cycle with `payDays`, see budgetMonthOf; else by calendar date), so
 * the same function serves one month or several (a quarter, a year in
 * Análisis): a category's months add up, limits with limits and spending
 * with spending. A month the category had no budget in counts for
 * nothing, so three months of spending never stand against one month's
 * limit.
 */
export function budgetColumns(
  categories: Category[], budgets: Budget[], transactions: Transaction[], payDays?: PayDays,
): BudgetColumn[] {
  const byCategory = new Map(categories.map((c) => [c.id, c]));
  const monthOf = (y: number, m: number) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
  const spentByCategoryMonth = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.status === 'cancelled' || !tx.categoryId) continue;
    const month = payDays ? budgetMonthOf(tx, payDays) : tx.date.slice(0, 7);
    const key = `${tx.categoryId}|${month}`;
    spentByCategoryMonth.set(key, (spentByCategoryMonth.get(key) ?? 0) + tx.amount);
  }
  // One column per category, read as its latest month's kind: a quarter
  // where Ahorro was a Tope and then became a Meta used to show two
  // "Ahorro" columns side by side.
  const columns = new Map<string, BudgetColumn>();
  const latest = new Map<string, number>();
  for (const b of budgets) {
    if (b.amount <= 0 || !byCategory.has(b.categoryId)) continue;
    const at = b.year * 12 + b.month;
    const spent = spentByCategoryMonth.get(`${b.categoryId}|${monthOf(b.year, b.month)}`) ?? 0;
    const column = columns.get(b.categoryId) ?? { category: byCategory.get(b.categoryId)!, kind: budgetKind(b), spent: 0, limit: 0, pct: 0 };
    if (at >= (latest.get(b.categoryId) ?? at)) { column.kind = budgetKind(b); latest.set(b.categoryId, at); }
    column.spent += spent;
    column.limit += b.amount;
    columns.set(b.categoryId, column);
  }
  return [...columns.values()]
    .map((c) => ({ ...c, pct: Math.round((c.spent / c.limit) * 100) }))
    .sort((a, b) => b.limit - a.limit);
}

/**
 * The movements a category's column adds up: its expenses in the months it
 * had a budget, by the same month rule as budgetColumns, newest first. So
 * the sheet a column opens in Análisis matches the column's figure in a
 * quincena, a month, a quarter or a year.
 */
export function budgetColumnTransactions(
  categoryId: string, budgets: Budget[], transactions: Transaction[], payDays?: PayDays,
): Transaction[] {
  const months = new Set(budgets
    .filter((b) => b.categoryId === categoryId && b.amount > 0)
    .map((b) => `${String(b.year).padStart(4, '0')}-${String(b.month).padStart(2, '0')}`));
  return transactions
    .filter((tx) => tx.type === 'expense' && tx.status !== 'cancelled' && tx.categoryId === categoryId
      && months.has(payDays ? budgetMonthOf(tx, payDays) : tx.date.slice(0, 7)))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Budgets as columns (redesign §9c). The DASHED border is the limit, its
 * height proportional to the limit; the FILL rises with what's been spent,
 * in the category's colour. Over the limit, the fill sticks out of the
 * dashed box and everything turns --danger.
 *
 * A Meta (goal) fills with a --positive gradient under a faint green dashed
 * border, with a "Meta" tag on top. At 100% the border turns solid and the
 * tag reads "✓ Meta". Going over a goal is never bad: no red.
 *
 * Vertical on purpose: the question here is "which one is filling up",
 * and heights side by side compare at a glance. Tapping a column goes to
 * the Budgets screen, where they're set, unless `onOpen` takes the tap
 * (Análisis opens the category's movements).
 */
export function BudgetColumns({ categories, budgets, transactions, payDays, emptyText, width = 84, bleed = 0, wide = false, onOpen }: {
  categories: Category[];
  /** The month's budgets, or several months' (each is measured in its own month). */
  budgets: Budget[];
  transactions: Transaction[];
  /**
   * The user's pay days: spending counts in its pay-cycle month, like the
   * month Inicio and Análisis show. Without them, its calendar month (the
   * Budgets screen, which browses calendar months like the savings plan).
   */
  payDays?: PayDays;
  /** What to say with no budgets; "this month" by default. */
  emptyText?: string;
  /** Column width: 84 on Budgets, 76–80 inside the cards. */
  width?: number;
  /** The card's side padding, so the row scrolls edge to edge. */
  bleed?: number;
  /**
   * Desktop Análisis: the same columns as Ajustes › Presupuestos, a size
   * bigger, left-aligned (scrolling sideways when they don't fit), and a
   * blown budget says by how much under its limit ("+33K de más"). They
   * used to stretch across the card, all one height, the fill kept inside
   * the box: going over was hard to see.
   */
  wide?: boolean;
  /** Tapping a column opens this category instead of the Budgets screen. */
  onOpen?: (categoryId: string) => void;
}) {
  const t = useT();
  const navigate = useNavigate();
  const columns = budgetColumns(categories, budgets, transactions, payDays);

  if (columns.length === 0) {
    return (
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px',
          border: '1.5px dashed var(--line-strong)', borderRadius: 14,
        }}
      >
        <p style={{ flex: 1, margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
          {emptyText ?? t('analytics.noBudgetsShort')}
        </p>
        <button
          type="button"
            className="hit"
          onClick={() => navigate('/ajustes/presupuestos')}
          style={{
            flex: 'none', minHeight: 36, padding: '0 16px', borderRadius: 999, cursor: 'pointer',
            border: 'none', background: 'var(--action)', color: 'var(--on-action)', fontWeight: 700,
            fontSize: 'var(--text-sm)',
          }}
        >
          {t('analytics.define')}
        </button>
      </div>
    );
  }

  const maxLimit = Math.max(...columns.map((c) => c.limit));
  const onCard = payDays ? cardPaidLater(budgets, transactions, payDays) : 0;

  return (
    <>
    <div
      className={wide ? undefined : 'noscroll'}
      data-testid={wide ? 'budget-columns-wide' : undefined}
      style={wide ? {
        display: 'flex', alignItems: 'flex-end', gap: 20, overflowX: 'auto', overflowY: 'hidden', overscrollBehaviorX: 'contain', paddingTop: 24, paddingBottom: 2,
      } : {
        display: 'flex', alignItems: 'flex-end', gap: 12, overflowX: 'auto', overflowY: 'hidden', overscrollBehaviorX: 'contain', scrollbarWidth: 'none', paddingTop: 24,
        margin: bleed ? `0 -${bleed}px` : undefined, paddingLeft: bleed || undefined, paddingRight: bleed || undefined,
      }}
    >
      {columns.map((c) => {
        const goal = c.kind === 'goal';
        const over = !goal && c.pct > 100;
        const done = goal && c.pct >= 100;
        const color = categoryColor(c.category);
        const w = wide ? WIDE_W : width;
        const height = wide ? WIDE_MIN_H + (c.limit / maxLimit) * WIDE_EXTRA_H : MIN_H + (c.limit / maxLimit) * EXTRA_H;
        const fillPct = Math.min(c.pct, MAX_PCT);
        const label = fill(t(goal ? 'analytics.goalColumnLabel' : 'analytics.budgetColumnLabel'), {
          name: c.category.name, spent: formatMoney(c.spent), limit: formatMoney(c.limit), pct: c.pct,
        });
        const dash = done ? 'var(--positive)'
          : goal ? 'color-mix(in srgb, var(--positive) 55%, var(--handle))'
          : over ? 'var(--danger)' : 'var(--handle)';
        const fillBg = goal
          ? 'linear-gradient(to top, color-mix(in srgb, var(--positive) 45%, var(--surface)), color-mix(in srgb, var(--positive) 22%, var(--surface)))'
          : over
            ? 'color-mix(in srgb, var(--danger) 40%, var(--surface))'
            : `color-mix(in srgb, ${color} 34%, var(--surface))`;
        return (
          <button
            key={c.category.id}
            type="button"
            onClick={() => (onOpen ? onOpen(c.category.id) : navigate('/ajustes/presupuestos'))}
            aria-label={label}
            title={label}
            style={{
              flex: 'none', width: w, minWidth: 0, display: 'flex', flexDirection: 'column',
              alignItems: 'center', gap: 6, textAlign: 'left',
              padding: 0, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text)',
            }}
          >
            <span
              style={{
                position: 'relative', width: '100%', height, boxSizing: 'border-box',
                borderRadius: 20, border: `1.5px ${done ? 'solid' : 'dashed'} ${dash}`,
              }}
            >
              {goal && (
                <span
                  data-testid="goal-tag"
                  style={{
                    position: 'absolute', top: -9, left: '50%', transform: 'translateX(-50%)', zIndex: 1,
                    height: 18, padding: '0 7px', borderRadius: 9, fontSize: 'var(--fs-12)', fontWeight: 700,
                    display: 'flex', alignItems: 'center', whiteSpace: 'nowrap',
                    background: done ? 'var(--positive)' : 'color-mix(in srgb, var(--positive) 18%, var(--surface))',
                    color: done ? 'var(--paper)' : 'var(--positive-text)',
                  }}
                >
                  {t(done ? 'budgets.goalDone' : 'budgets.goal')}
                </span>
              )}
              <span
                aria-hidden
                style={{
                  position: 'absolute', left: 3, right: 3, bottom: 3,
                  height: fillPct > 0 ? `calc(${fillPct}% - 6px)` : 0,
                  minHeight: fillPct > 0 ? 6 : 0,
                  borderRadius: 14,
                  background: fillBg,
                  transition: 'height .5s var(--ease-spring-out)',
                }}
              />
              <span
                style={{
                  position: 'absolute', left: 0, right: 0, bottom: 10,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
                }}
              >
                <span aria-hidden style={{ color, lineHeight: 0 }}><CategoryIcon icon={c.category.icon} size={wide ? 20 : 18} /></span>
                <span className="figures" style={{ fontSize: wide ? 'var(--fs-17)' : 'var(--fs-15)', fontWeight: 700 }}>{columnAmount(c.spent)}</span>
                <span
                  className="figures"
                  style={{ fontSize: 'var(--fs-12)', fontWeight: 700, color: over ? 'var(--danger-text)' : goal ? 'var(--positive-text)' : 'var(--text-muted)' }}
                >
                  {c.pct}%
                </span>
              </span>
            </span>
            {/* The name, and the limit under it (prototype 1a). */}
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: w, gap: 1 }}>
              <span style={{ maxWidth: w, fontSize: wide ? 'var(--fs-13)' : 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.category.name}
              </span>
              <span className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>{columnAmount(c.limit)}</span>
              {wide && over && (
                <span data-testid="budget-over-by" className="figures" style={{ fontSize: 'var(--fs-12)', fontWeight: 700, color: 'var(--danger-text)', whiteSpace: 'nowrap' }}>
                  {fill(t('budgets.overByAmount'), { amount: shortAmount(c.spent - c.limit) })}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
    {onCard > 0 && (
      <p data-testid="budget-card-note" style={{ margin: '10px 0 0', fontSize: 'var(--text-xs)', lineHeight: 1.4, color: 'var(--text-muted)' }}>
        {fill(t('budgets.cardNote'), { amount: formatMoney(onCard) })}
      </p>
    )}
    </>
  );
}
