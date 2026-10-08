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
import { resolveChargePeriod } from '@/domain/period/resolve';

/** Column heights (redesign §9c): the dashed limit grows with the budget. */
const MIN_H = 96;
const EXTRA_H = 104;
/** Desktop Análisis: every column the same 150px (ANALISIS-DESKTOP.md). */
const WIDE_H = 150;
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
 * of its charge period, by the name the screens show, like Inicio and
 * Análisis. Paid on the 10th, a saving on 3 October is September's money
 * ("Septiembre" = 10 Sep – 9 Oct), so it counts against September's
 * budget. By its calendar date it went to October, and Análisis showed
 * September (and the quarter holding it) with Ahorro $0.
 */
export function budgetMonthOf(tx: Transaction, payDays: PayDays = DEFAULT_PAY_DAYS): string {
  const [y, m] = resolveChargePeriod(tx, payDays).split('-').map(Number) as [number, number];
  const shown = displayMonth({ y, m }, payDays);
  return `${String(shown.y).padStart(4, '0')}-${String(shown.m).padStart(2, '0')}`;
}

/**
 * Only categories WITH a budget, biggest limit first.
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
  const columns = new Map<string, BudgetColumn>();
  for (const b of budgets) {
    if (b.amount <= 0 || !byCategory.has(b.categoryId)) continue;
    const kind = budgetKind(b);
    const key = `${b.categoryId}|${kind}`;
    const spent = spentByCategoryMonth.get(`${b.categoryId}|${monthOf(b.year, b.month)}`) ?? 0;
    const column = columns.get(key) ?? { category: byCategory.get(b.categoryId)!, kind, spent: 0, limit: 0, pct: 0 };
    column.spent += spent;
    column.limit += b.amount;
    columns.set(key, column);
  }
  return [...columns.values()]
    .map((c) => ({ ...c, pct: Math.round((c.spent / c.limit) * 100) }))
    .sort((a, b) => b.limit - a.limit);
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
 * the Budgets screen, where they're set.
 */
export function BudgetColumns({ categories, budgets, transactions, payDays, emptyText, width = 84, bleed = 0, wide = false }: {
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
   * Desktop Análisis (ANALISIS-DESKTOP.md, prototype 4a): the columns share
   * the card's whole width (scrolling past 8), all 150px tall, with the
   * name, "X de Y" and the % under each one instead of inside it.
   */
  wide?: boolean;
}) {
  const t = useT();
  const navigate = useNavigate();
  const columns = budgetColumns(categories, budgets, transactions, payDays);

  if (columns.length === 0) {
    return (
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px',
          border: '1.5px dashed var(--line-strong)', borderRadius: 16,
        }}
      >
        <p style={{ flex: 1, margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
          {emptyText ?? t('analytics.noBudgetsShort')}
        </p>
        <button
          type="button"
          onClick={() => navigate('/ajustes/presupuestos')}
          style={{
            flex: 'none', minHeight: 36, padding: '0 16px', borderRadius: 999, cursor: 'pointer',
            border: 'none', background: 'var(--q10)', color: 'var(--on-accent)', fontWeight: 700,
            fontSize: 'var(--text-sm)',
          }}
        >
          {t('analytics.define')}
        </button>
      </div>
    );
  }

  const maxLimit = Math.max(...columns.map((c) => c.limit));

  return (
    <div
      className={wide ? undefined : 'noscroll'}
      data-testid={wide ? 'budget-columns-wide' : undefined}
      style={wide ? {
        display: 'grid', alignItems: 'end', gap: 16, overflowX: 'auto', paddingTop: 12, paddingBottom: 2,
        gridTemplateColumns: columns.length > 8 ? `repeat(${columns.length}, 132px)` : `repeat(${columns.length}, minmax(96px, 1fr))`,
      } : {
        display: 'flex', alignItems: 'flex-end', gap: 12, overflowX: 'auto', scrollbarWidth: 'none', paddingTop: 24,
        margin: bleed ? `0 -${bleed}px` : undefined, paddingLeft: bleed || undefined, paddingRight: bleed || undefined,
      }}
    >
      {columns.map((c) => {
        const goal = c.kind === 'goal';
        const over = !goal && c.pct > 100;
        const done = goal && c.pct >= 100;
        const color = categoryColor(c.category);
        const height = wide ? WIDE_H : MIN_H + (c.limit / maxLimit) * EXTRA_H;
        // Desktop keeps a blown budget inside its box: the red border says it.
        const fillPct = Math.min(c.pct, wide ? 100 : MAX_PCT);
        const label = fill(t(goal ? 'analytics.goalColumnLabel' : 'analytics.budgetColumnLabel'), {
          name: c.category.name, spent: formatMoney(c.spent), limit: formatMoney(c.limit), pct: c.pct,
        });
        const dash = done ? 'var(--positive)'
          : goal ? 'color-mix(in srgb, var(--positive) 55%, var(--handle))'
          : over ? 'var(--danger)' : 'var(--handle)';
        const fillBg = goal
          ? 'linear-gradient(to top, color-mix(in srgb, var(--positive) 45%, var(--surface)), color-mix(in srgb, var(--positive) 22%, var(--surface)))'
          : wide
            ? `linear-gradient(to top, color-mix(in srgb, ${over ? 'var(--danger)' : color} 62%, var(--surface)), color-mix(in srgb, ${over ? 'var(--danger)' : color} 24%, var(--surface)))`
          : over
            ? 'color-mix(in srgb, var(--danger) 40%, var(--surface))'
            : `color-mix(in srgb, ${color} 34%, var(--surface))`;
        return (
          <button
            key={c.category.id}
            type="button"
            onClick={() => navigate('/ajustes/presupuestos')}
            aria-label={label}
            title={label}
            style={{
              flex: 'none', width: wide ? '100%' : width, minWidth: 0, display: 'flex', flexDirection: 'column',
              alignItems: wide ? 'stretch' : 'center', gap: wide ? 8 : 6, textAlign: 'left',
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
                    height: 18, padding: '0 7px', borderRadius: 9, fontSize: 10, fontWeight: 700,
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
                  borderRadius: 16,
                  background: fillBg,
                  transition: 'height .5s var(--ease-spring-out)',
                }}
              />
              {!wide && <span
                style={{
                  position: 'absolute', left: 0, right: 0, bottom: 10,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
                }}
              >
                <span aria-hidden style={{ color, lineHeight: 0 }}><CategoryIcon icon={c.category.icon} size={18} /></span>
                <span className="figures" style={{ fontSize: width < 84 ? 14 : 15, fontWeight: 700 }}>{columnAmount(c.spent)}</span>
                <span
                  className="figures"
                  style={{ fontSize: 11, fontWeight: 700, color: over ? 'var(--danger-text)' : goal ? 'var(--positive-text)' : 'var(--text-muted)' }}
                >
                  {c.pct}%
                </span>
              </span>}
            </span>
            {wide ? (
              <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 13, fontWeight: 600 }}>
                  <span aria-hidden style={{ color, lineHeight: 0, flex: 'none' }}><CategoryIcon icon={c.category.icon} size={15} /></span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.category.name}</span>
                </span>
                <span className="figures" style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {fill(t('budgets.statValue'), { spent: columnAmount(c.spent), limit: columnAmount(c.limit) })}
                  </span>
                  <span style={{ flex: 'none', fontWeight: 700, color: over ? 'var(--danger-text)' : goal ? 'var(--positive-text)' : 'var(--text)' }}>{c.pct}%</span>
                </span>
              </span>
            ) : (
            // The name, and the limit under it (prototype 1a).
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width, gap: 1 }}>
              <span style={{ maxWidth: width, fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.category.name}
              </span>
              <span className="figures" style={{ fontSize: 11, color: 'var(--text-faint)' }}>{columnAmount(c.limit)}</span>
            </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
