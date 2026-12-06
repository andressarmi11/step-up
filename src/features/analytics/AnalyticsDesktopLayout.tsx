import type { ReactNode, RefObject } from 'react';
import { useT } from '@/i18n/language';
import { BigAmount } from '@/components/ui/BigAmount';
import { Screen } from '@/components/ui/Screen';
import { formatMoney } from '@/domain/money/format';
import type { BudgetSummary } from '@/domain/budget/kind';
import { fill } from '@/lib/dateLabels';
import { columnAmount } from './BudgetColumns';
import { CategoryDonut, CategoryRow, ChartCard, FoldButton, type CategoryRowData } from './ChartCard';
import type { ChartId } from './chartLayout';

/**
 * Análisis on desktop, ≥ 1100px (ANALISIS-DESKTOP.md, prototype 4a). The
 * same cards AnalyticsScreen already computes, arranged in rows that fill
 * evenly:
 *   header   title · period · navigator · "Organizar gráficos" (icon)
 *   row 1    Balance (1.6fr) + Ayúdame a ahorrar (1fr), same height
 *   row 2    Presupuestos, full width
 *   row 3    Categorías in 2 columns (2fr) + Fijos/variables and Métodos stacked (1fr)
 * Nothing is calculated here. Hidden cards leave no gap: a row without its
 * second card is one column.
 *
 * Responsive inside desktop: the rows react to the width the content area
 * really has (container queries in index.css), so from 1100px with the
 * sidebar up to a wide monitor the cards never squeeze — a row that no
 * longer fits side by side stacks, and the category list goes to 2 columns
 * only when its card is wide enough for them.
 */

export interface SplitPart { key: string; label: string; value: number; color: string }

export interface DesktopSideCard {
  id: ChartId;
  title: string;
  summary: string;
  collapsed: boolean;
  onToggle: () => void;
  kind: 'fixed' | 'methods';
  parts: SplitPart[];
  total: number;
}

export function AnalyticsDesktopLayout({
  title, controls, chartsRef, busy, balance, plan, budgets, categories, side, children,
}: {
  title: string;
  /** The period selector, the navigator and the organise button, in that order. */
  controls: ReactNode;
  chartsRef: RefObject<HTMLDivElement>;
  busy: boolean;
  balance: { heading: string; days: string | null; income: number; spend: number; saved: number; balance: number };
  plan: ReactNode;
  budgets: null | {
    title: string;
    summary: BudgetSummary;
    exceeded: number;
    collapsed: boolean;
    onToggle: () => void;
    onEdit: (() => void) | null;
    columns: ReactNode;
  };
  categories: null | {
    title: string;
    summary: string;
    collapsed: boolean;
    onToggle: () => void;
    rows: CategoryRowData[];
    total: number;
    onOpen: (id: string | null) => void;
    empty: ReactNode;
  };
  side: DesktopSideCard[];
  /** Sheets and dialogs that hang from the screen. */
  children?: ReactNode;
}) {
  return (
    <Screen
      title={title}
      wide
      right={<div className="insights-controls">{controls}</div>}
    >
      <div
        ref={chartsRef}
        className="insights-root"
        aria-busy={busy}
        style={{
          opacity: busy ? 0.45 : 1,
          pointerEvents: busy ? 'none' : undefined,
          transition: busy ? 'opacity 150ms ease 150ms' : 'opacity 100ms ease',
        }}
      >
        <div className="insights-row insights-row1">
          <BalanceCard {...balance} />
          {plan}
        </div>

        {budgets && <BudgetsCard {...budgets} />}

        {(categories || side.length > 0) && (
          <div className={`insights-row insights-row3${categories && side.length > 0 ? ' insights-split' : ''}`}>
            {categories && <CategoriesCard {...categories} />}
            {side.length > 0 && (
              <div className={`insights-side${categories ? '' : ' insights-side-alone'}`}>
                {side.map((c) => (
                  <ChartCard key={c.id} title={c.title} summary={c.summary} collapsed={c.collapsed} onToggle={c.onToggle}>
                    {c.kind === 'fixed' ? <BigSplit parts={c.parts} total={c.total} /> : <MethodSplit parts={c.parts} total={c.total} />}
                  </ChartCard>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {children}
    </Screen>
  );
}

const card: React.CSSProperties = {
  background: 'var(--surface)', border: 'none', borderRadius: 20, minWidth: 0,
};

/** "Balance de Septiembre", the dates, the balance at 52px, spent vs. left over, and three figures. */
function BalanceCard({ heading, days, income, spend, saved, balance }: {
  heading: string; days: string | null; income: number; spend: number;
  /** Set aside: it left the money but isn't spending (Índigo §5). */
  saved: number;
  balance: number;
}) {
  const t = useT();
  // The bar is the income: what went (--danger) and what's left (--positive).
  // Spent more than came in: all of it is spending.
  const base = Math.max(income, spend);
  const spentW = base > 0 ? (spend / base) * 100 : 0;
  const leftW = base > 0 ? (Math.max(balance, 0) / base) * 100 : 0;
  const leftPct = income > 0 ? Math.round((balance / income) * 100) : 0;
  return (
    <section aria-label={heading} data-testid="balance-card" style={{ ...card, padding: 24, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 'var(--fs-15)', fontWeight: 500, color: 'var(--text-muted)' }}>{heading}</h2>
        {days && <span data-testid="range-days" className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>{days}</span>}
      </div>
      <div style={{ marginTop: 10 }}>
        <BigAmount value={balance} size={52} signed accent={balance >= 0 ? 'var(--positive-text)' : 'var(--danger-text)'} />
      </div>
      <div aria-hidden style={{ display: 'flex', gap: 4, height: 10, marginTop: 18, borderRadius: 5, background: base > 0 ? undefined : 'var(--surface-sunken)' }}>
        {spentW > 0 && <span style={{ width: `${spentW}%`, minWidth: 4, borderRadius: 5, background: 'var(--danger)' }} />}
        {leftW > 0 && <span style={{ width: `${leftW}%`, minWidth: 4, borderRadius: 5, background: 'var(--positive)' }} />}
      </div>
      <dl className="insights-figures" style={{ margin: 'auto 0 0', paddingTop: 18 }}>
        <Figure label={t('filter.income')} value={formatMoney(income)} color="var(--positive-text)" />
        <Figure label={t('analytics.expensesRow')} value={formatMoney(spend)} />
        <Figure label={t('analytics.leftOver')} value={`${leftPct} %`} color={balance < 0 ? 'var(--danger-text)' : undefined} />
      </dl>
      {saved > 0 && (
        <p className="figures" style={{ margin: '10px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
          {fill(t('analytics.savingApart'), { amount: formatMoney(saved) })}
        </p>
      )}
    </section>
  );
}

function Figure({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <dt style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{label}</dt>
      <dd className="figures" style={{ margin: '2px 0 0', fontSize: 'var(--fs-17)', fontWeight: 700, color: color ?? 'var(--text)', whiteSpace: 'nowrap' }}>{value}</dd>
    </div>
  );
}

/**
 * Presupuestos across the whole width: one header line (title, Gastos with a
 * 90px bar, Ahorro in green, how many are over, Editar), then the columns.
 */
function BudgetsCard({ title, summary, exceeded, collapsed, onToggle, onEdit, columns }: {
  title: string; summary: BudgetSummary; exceeded: number; collapsed: boolean; onToggle: () => void;
  onEdit: (() => void) | null; columns: ReactNode;
}) {
  const t = useT();
  return (
    <section aria-label={title} data-testid="budgets-card" style={{ ...card, padding: '6px 24px 22px', marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', columnGap: 22, rowGap: 4, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, flex: '1 1 auto', minWidth: 0 }}>
          <FoldButton title={title} collapsed={collapsed} onToggle={onToggle} label={fill(t('analytics.toggleCard'), { title })} padding="14px 0" grow={false}>
            <span className="insights-budget-stats" style={{ flex: 1, minWidth: 0 }}>
              {summary.spending && (
                <span data-testid="budget-stat-spending" style={statStyle}>
                  {t('budgets.statSpending')}
                  <b>{fill(t('budgets.statValue'), { spent: columnAmount(summary.spending.spent), limit: columnAmount(summary.spending.limit) })}</b>
                  <span aria-hidden style={{ width: 90, height: 6, borderRadius: 3, background: 'var(--line)', overflow: 'hidden', flex: 'none' }}>
                    <span style={{ display: 'block', height: '100%', width: `${Math.min(100, summary.spending.pct)}%`, borderRadius: 3, background: summary.spending.over ? 'var(--danger)' : 'var(--text)' }} />
                  </span>
                  <b style={{ color: summary.spending.over ? 'var(--danger-text)' : 'var(--text)' }}>{summary.spending.pct}%</b>
                </span>
              )}
              {summary.savings && (
                <span data-testid="budget-stat-savings" style={statStyle}>
                  {t('budgets.statSavings')}
                  <b>{fill(t('budgets.statValue'), { spent: columnAmount(summary.savings.spent), limit: columnAmount(summary.savings.limit) })}</b>
                  <b style={{ color: 'var(--positive-text)' }}>{summary.savings.pct}%</b>
                </span>
              )}
            </span>
          </FoldButton>
        </h2>
        {exceeded > 0 && (
          <span data-testid="budgets-exceeded" className="figures" style={{ fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--danger-text)', whiteSpace: 'nowrap' }}>
            {fill(t(exceeded === 1 ? 'analytics.exceeded' : 'analytics.exceededPl'), { n: exceeded })}
          </span>
        )}
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={t('budgets.editAll')}
            style={{ border: 'none', background: 'none', padding: 0, color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}
          >
            {t('action.edit')}
          </button>
        )}
      </div>
      {!collapsed && <div style={{ marginTop: 4 }}>{columns}</div>}
    </section>
  );
}

const statStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-13)', fontWeight: 400,
  color: 'var(--text-muted)', whiteSpace: 'nowrap',
};

/** Gastos por categoría: the bar, then the list in two halves side by side (by amount, top to bottom). */
function CategoriesCard({ title, summary, collapsed, onToggle, rows, total, onOpen, empty }: {
  title: string; summary: string; collapsed: boolean; onToggle: () => void;
  rows: CategoryRowData[]; total: number; onOpen: (id: string | null) => void; empty: ReactNode;
}) {
  const half = Math.ceil(rows.length / 2);
  const columns = [rows.slice(0, half), rows.slice(half)].filter((c) => c.length > 0);
  return (
    <div className="insights-cat">
      <ChartCard title={title} summary={summary} collapsed={collapsed} onToggle={onToggle}>
        {total > 0 ? (<>
          <CategoryDonut rows={rows} total={total} />
          <div className="insights-cat-list" data-testid="category-columns">
            {columns.map((col, c) => (
              <div key={c} className="insights-cat-col">
                {col.map((r, i) => <CategoryRow key={r.id} row={r} first={i === 0} total={total} onOpen={onOpen} />)}
              </div>
            ))}
          </div>
        </>) : empty}
      </ChartCard>
    </div>
  );
}

function Bar({ parts, total }: { parts: SplitPart[]; total: number }) {
  if (total <= 0) return <div style={{ height: 8, borderRadius: 4, background: 'var(--surface-sunken)' }} />;
  return (
    <div aria-hidden style={{ display: 'flex', gap: 3, height: 8 }}>
      {parts.filter((p) => p.value > 0).map((p) => (
        <span key={p.key} style={{ width: `${(p.value / total) * 100}%`, minWidth: 4, borderRadius: 4, background: p.color }} />
      ))}
    </div>
  );
}

const dot = (color: string): React.CSSProperties => ({ width: 8, height: 8, borderRadius: 4, background: color, flex: 'none' });

/** Fijos vs. variables: the bar and two big figures, each with its colour dot. */
function BigSplit({ parts, total }: { parts: SplitPart[]; total: number }) {
  return (
    <div>
      <Bar parts={parts} total={total} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12, marginTop: 14 }}>
        {parts.map((p) => (
          <div key={p.key} style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              <span aria-hidden style={dot(p.color)} />{p.label}
            </div>
            <div className="figures" style={{ marginTop: 2, fontSize: 'var(--fs-17)', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatMoney(p.value)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Por método de pago: the bar and one row per method; the ones at $ 0 fade to 55%. */
function MethodSplit({ parts, total }: { parts: SplitPart[]; total: number }) {
  return (
    <div>
      <Bar parts={parts} total={total} />
      <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
        {parts.map((p, i) => (
          <li
            key={p.key}
            data-testid={`method-row-${p.key}`}
            style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', fontSize: 'var(--fs-15)',
              borderTop: i === 0 ? 'none' : '1px solid var(--line)', opacity: p.value > 0 ? 1 : 0.55,
            }}
          >
            <span aria-hidden style={dot(p.color)} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.label}</span>
            <span className="figures" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{formatMoney(p.value)}</span>
            <span className="figures" style={{ width: 40, textAlign: 'right', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              {total > 0 ? Math.round((p.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
