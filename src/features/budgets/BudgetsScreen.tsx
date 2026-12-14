import { payDaysOf } from '@/domain/period/period';
import { useAllTransactions } from '@/data/local/allTransactions';
import { useT } from '@/i18n/language';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useActivePlan } from '@/data/local/savingsPlans';
import { Sparkle } from '@/features/savings/HelpMeSaveScreen';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { MonthNav, monthName, widestMonthLabel } from '@/components/ui/MonthNav';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { setBudgetForMonths, deleteBudgetForMonths, setBudgetKind } from '@/data/local/budgetMonths';
import { budgetKind, defaultBudgetKind } from '@/domain/budget/kind';
import type { BudgetKind } from '@/domain/types';
import { countsInAnalytics } from '@/domain/types';
import { BudgetStats, budgetSubtitle } from './BudgetStats';
import type { YearMonth } from '@/domain/budget/months';
import { fill } from '@/lib/dateLabels';
import { shiftMonthISO } from '@/features/calendar/calendarGrid';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { displayMonthOf } from '@/domain/period/display';
import { formatMoney } from '@/domain/money/format';
import { calculateBudgetStatus } from '@/domain/budget/status';
import { calculateSpendByCategory } from '@/domain/totals/byCategory';
import type { Category } from '@/domain/types';
import { todayISO } from '@/lib/todayISO';
import { BudgetAmountSheet } from './BudgetAmountSheet';
import { readAlertMode, writeAlertMode } from './useBudgetAlerts';
import { Segmented } from '@/components/ui/Segmented';
import { NotificationsOffNotice } from '@/features/notifications/NotificationsOffNotice';
import { IS_NATIVE } from '@/lib/native';
import type { BudgetAlertMode } from '@/domain/budget/alerts';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { BudgetColumns, budgetColumns, budgetMonthOf, summarizeColumns } from '@/features/analytics/BudgetColumns';
import { shortAmount } from '@/features/analytics/shortAmount';
import { SettingsGroup, Stepper, card, useSettingsBack } from '@/features/settings/ui';

/** Quick adjustments move by $50.000 (redesign §9d); the sheet takes any amount. */
const STEP = 50_000;
const MAX_BUDGET = 999_999_999_999;
import { categoryColor } from '@/domain/seed/categoryColor';
import { EMPTY } from '@/lib/empty';

export function BudgetsScreen() {
  const t = useT();
  const back = useSettingsBack();
  const navigate = useNavigate();
  const activePlan = useActivePlan();
  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  // Pay days plus the weekend/holiday rule: what every period calculation takes.
  const schedule = payDaysOf(settings);
  // Budgets are per category AND month, so the screen browses months. The
  // month is the pay-cycle one, by the name Inicio and Análisis give it:
  // paid on the 10th, on 7 October it's still "Septiembre" (10 Sep – 9 Oct),
  // and spending counts where Análisis counts it.
  const { y: nowYear, m: nowMonth } = displayMonthOf(today, schedule);
  // null = follow "today" (settings load after the first render).
  const [chosen, setChosen] = useState<YearMonth | null>(null);
  const { year, month } = chosen ?? { year: nowYear, month: nowMonth };
  const setView = (f: (v: YearMonth) => YearMonth) => setChosen(f({ year, month }));
  const inCurrentMonth = year === nowYear && month === nowMonth;

  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const budgets = useLiveQuery(() => localRepository.listBudgets(year, month), [year, month]) ?? EMPTY;
  // Shared accounts' "lent" and "reimbursement" rows aren't spending or income.
  const all = useAllTransactions();
  const transactions = useMemo(() => all?.filter(countsInAnalytics) ?? EMPTY, [all]);
  const [editing, setEditing] = useState<Category | null>(null);

  const monthPrefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  const monthTransactions = useMemo(
    () => transactions.filter((t) => budgetMonthOf(t, schedule) === monthPrefix),
    [transactions, monthPrefix, schedule],
  );

  const spendByCategory = useMemo(() => {
    const totals = calculateSpendByCategory(monthTransactions);
    return new Map(totals.map((t) => [t.categoryId, t.amount]));
  }, [monthTransactions]);

  const budgetByCategory = useMemo(() => new Map(budgets.filter((b) => b.amount > 0).map((b) => [b.categoryId, b])), [budgets]);
  const expenseCategories = categories.filter((c) => !c.isArchived && (c.kind === 'expense' || c.kind === 'both'));

  async function handleSaveBudget(months: YearMonth[], amount: number) {
    if (!editing) return;
    await setBudgetForMonths(editing.id, months, amount, defaultBudgetKind(editing));
    setEditing(null);
  }

  async function handleRemove(removing: Category) {
    const budget = budgetByCategory.get(removing.id);
    const goal = budget ? budgetKind(budget) === 'goal' : false;
    const spent = spendByCategory.get(removing.id) ?? 0;
    const ok = await confirmAction({
      tone: 'neg',
      title: fill(t('budgets.removeQuestion'), { name: removing.name, month: monthName(month), monthLower: monthName(month) }),
      body: goal ? t('cf.goalProgressLost') : t('budgets.removeBody'),
      rows: budget ? [{
        label: t(goal ? 'cf.savedSoFar' : 'cf.spentSoFar'),
        value: `${formatMoney(spent)} / ${formatMoney(budget.amount)}`,
      }] : undefined,
      confirmLabel: t('budgets.yesRemove'),
    });
    if (!ok) return;
    // Only the month being viewed: removing "everywhere" from a screen that
    // shows one month would delete things the user can't see.
    await deleteBudgetForMonths(removing.id, [{ year, month }]);
    setEditing(null);
  }

  const budgeted = expenseCategories.filter((c) => budgetByCategory.has(c.id));
  const summary = summarizeColumns(budgetColumns(categories, budgets, transactions, schedule));

  return (
    <Screen
      title={t('budgets.title')}
      subtitle={(
        <>
          {t('budgets.introLead')}{' '}
          <b style={{ color: 'var(--text)', fontWeight: 600 }}>{t('budgets.limit')}</b>: {t('budgets.limitExplain')}{' '}
          <b style={{ color: 'var(--positive-text)', fontWeight: 600 }}>{t('budgets.goal')}</b>: {t('budgets.goalExplain')}
        </>
      )}
      back={back}
      right={(
        <MonthNav
          bare
          label={`${monthName(month).slice(0, 3)} ${year}`}
          widthSample={widestMonthLabel(true)}
          todayIsAhead={year * 12 + month < nowYear * 12 + nowMonth}
          onPrev={() => setView((v) => shiftMonthISO(v.year, v.month, -1))}
          onNext={() => setView((v) => shiftMonthISO(v.year, v.month, 1))}
          onToday={inCurrentMonth ? undefined : () => setChosen(null)}
        />
      )}
    >
      <button
        type="button"
        onClick={() => navigate('/analisis/ahorrar?desde=presupuestos')}
        style={{
          width: '100%', margin: '0 0 12px', height: 48, borderRadius: 14, cursor: 'pointer', border: 'none',
          background: 'var(--surface)', color: 'var(--positive-text)',
          fontWeight: 600, fontSize: 'var(--fs-15)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        }}
      >
        <Sparkle size={17} />
        {t(activePlan ? 'save.adjustMine' : 'save.buildWith')}
      </button>

      {budgeted.length > 0 && (
        <div style={{ ...card, padding: 16, marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 'var(--fs-17)' }}>{`${monthName(month).slice(0, 3)} ${year}`}</span>
            <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', textAlign: 'right' }}>{budgetSubtitle(t, summary)}</span>
          </div>
          <div style={{ marginTop: 12 }}><BudgetStats summary={summary} /></div>
          <BudgetColumns categories={categories} budgets={budgets} transactions={transactions} payDays={schedule} />
        </div>
      )}

      <SettingsGroup style={{ marginTop: 0 }}>
        {expenseCategories.map((c) => {
          const spent = spendByCategory.get(c.id) ?? 0;
          const budget = budgetByCategory.get(c.id);
          const color = categoryColor(c);
          const kind = budget ? budgetKind(budget) : defaultBudgetKind(c);
          const goal = kind === 'goal';
          const over = !!budget && !goal && calculateBudgetStatus(spent, budget.amount).state === 'exceeded';
          const goalDone = !!budget && goal && spent >= budget.amount;
          const line = !budget
            ? spent > 0 ? fill(t('budgets.spentAmount'), { amount: formatMoney(spent) }) : t('set.noLimit')
            : goal
              ? fill(t(goalDone ? 'budgets.goalLineDone' : 'budgets.goalLine'), {
                saved: formatMoney(spent), goal: formatMoney(budget.amount), left: formatMoney(budget.amount - spent),
              })
              : fill(t('budgets.spentOf'), { spent: formatMoney(spent), budget: formatMoney(budget.amount) }) + (over ? ` · ${t('set.youWentOver')}` : '');
          return (
            <div key={c.id} data-testid={`budget-row-${c.id}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', minHeight: 56 }}>
              {/* The icon and the name open the sheet too, not only the amount. */}
              <button type="button" tabIndex={-1} aria-hidden onClick={() => setEditing(c)} style={{
                width: 30, height: 30, borderRadius: 8, flex: 'none', display: 'grid', placeItems: 'center', padding: 0, border: 'none', cursor: 'pointer',
                background: 'var(--surface-sunken)', color,
              }}>
                <CategoryIcon icon={c.icon} size={17} />
              </button>
              <span style={{ flex: 1, minWidth: 0 }}>
                <button
                  type="button"
                  className="hit"
                  onClick={() => setEditing(c)}
                  style={{ display: 'block', maxWidth: '100%', padding: 0, border: 'none', background: 'none', color: 'var(--text)', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--fs-17)', fontWeight: 500 }}
                >
                  {/* The ellipsis lives inside, so .hit's 44 px area isn't clipped (audit 2026-12-14, FE-3). */}
                  <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                </button>
                <span
                  className="figures"
                  style={{ display: 'block', fontSize: 'var(--fs-12)', color: over ? 'var(--danger-text)' : budget && goal ? 'var(--positive-text)' : 'var(--text-muted)' }}
                >
                  {line}
                </span>
                {/* Esencial: the category's bar, red once it went over. */}
                {budget && budget.amount > 0 && (
                  <span aria-hidden style={{ display: 'block', height: 4, borderRadius: 2, background: 'var(--surface-sunken)', overflow: 'hidden', marginTop: 5 }}>
                    <span style={{
                      display: 'block', height: '100%', borderRadius: 2,
                      width: `${Math.min(100, (spent / budget.amount) * 100)}%`,
                      background: over ? 'var(--danger)' : goal ? 'var(--positive)' : color,
                    }} />
                  </span>
                )}
                {budget && (
                  <KindToggle
                    name={c.name}
                    kind={kind}
                    onChange={(k) => void setBudgetKind(c.id, { year, month }, k)}
                  />
                )}
              </span>
              {budget ? (
                <Stepper
                  label={fill(t('set.budgetOf'), { name: c.name, amount: formatMoney(budget.amount) })}
                  value={budget.amount}
                  min={STEP}
                  max={MAX_BUDGET}
                  step={STEP}
                  width={44}
                  format={shortAmount}
                  onValueClick={() => setEditing(c)}
                  onChange={(v) => void setBudgetForMonths(c.id, [{ year, month }], v)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing(c)}
                  aria-label={`${t('budgets.define')}: ${c.name}`}
                  style={{
                    flex: 'none', border: 'none', background: 'none', color: 'var(--q10-text)',
                    height: 44, padding: '0 2px', fontWeight: 500, fontSize: 'var(--text-md)', cursor: 'pointer',
                  }}
                >
                  {t('analytics.define')}
                </button>
              )}
            </div>
          );
        })}
      </SettingsGroup>

      <AlertModeGroup />

      {editing && (
        <BudgetAmountSheet
          category={editing}
          key={`${editing.id}-${year}-${month}`}
          viewed={{ year, month }}
          currentAmount={budgetByCategory.get(editing.id)?.amount ?? 0}
          onSave={handleSaveBudget}
          onRemove={() => void handleRemove(editing)}
          onCancel={() => setEditing(null)}
        />
      )}
    </Screen>
  );
}

/** Aviso de presupuesto: when a spending limit warns (useBudgetAlerts). Kept on this device. */
function AlertModeGroup() {
  const t = useT();
  const [mode, setMode] = useState<BudgetAlertMode>(readAlertMode);
  // Local notices need only the permission (web) or the app's switch (native),
  // so the web check is the permission itself, not a push subscription.
  const webOff = !IS_NATIVE && (typeof Notification === 'undefined' || Notification.permission !== 'granted');
  return (
    <>
    <SettingsGroup title={t('budgetAlert.title')} note={t('budgetAlert.note')}>
      <div data-testid="budget-alert-mode" style={{ padding: 10 }}>
        <Segmented
          label={t('budgetAlert.title')}
          value={mode}
          onChange={(m) => { setMode(m); writeAlertMode(m); }}
          options={[
            { value: 'all', label: t('budgetAlert.optAll') },
            { value: 'full', label: t('budgetAlert.optFull') },
            { value: 'off', label: t('budgetAlert.optOff') },
          ]}
        />
      </div>
    </SettingsGroup>
    {mode !== 'off' && <NotificationsOffNotice off={IS_NATIVE ? undefined : webOff} />}
    </>
  );
}

/** The mini Tope | Meta under the name (prototype 1a, Ajustes → Presupuestos). */
function KindToggle({ name, kind, onChange }: { name: string; kind: BudgetKind; onChange: (k: BudgetKind) => void }) {
  const t = useT();
  return (
    <span
      role="group"
      aria-label={fill(t('budgets.kindOf'), { name })}
      style={{ display: 'inline-grid', gridTemplateColumns: '1fr 1fr', background: 'var(--paper)', borderRadius: 8, padding: 2, marginTop: 5 }}
    >
      {(['limit', 'goal'] as const).map((k) => {
        const on = kind === k;
        return (
          <button
            key={k}
            type="button"
            className="hit"
            aria-pressed={on}
            onClick={() => { if (!on) onChange(k); }}
            style={{
              height: 22, padding: '0 9px', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600, fontSize: 'var(--fs-12)',
              background: on ? 'var(--line-strong)' : 'transparent',
              color: on ? (k === 'goal' ? 'var(--positive-text)' : 'var(--text)') : 'var(--text-faint)',
            }}
          >
            {t(k === 'goal' ? 'budgets.goal' : 'budgets.limit')}
          </button>
        );
      })}
    </span>
  );
}
