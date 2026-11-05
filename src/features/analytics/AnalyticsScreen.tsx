import { gmfEstimate } from '@/domain/totals/gmf';
import { gmfOn } from '@/features/recurring/gmfSetting';
import { payDaysOf } from '@/domain/period/period';
import { useT } from '@/i18n/language';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { Segmented } from '@/components/ui/Segmented';
import { fill } from '@/lib/dateLabels';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { MonthNav } from '@/components/ui/MonthNav';
import { heroRangeLabel, RANGE_KEY, rangeDays, shortRangeLabel, widestShortRangeLabel } from './rangeLabel';
import { isMonthly } from '@/domain/period/period';
import { displayMonthOf } from '@/domain/period/display';
import { materializeRecurringRules } from '@/data/local/materialize';
import { useDialogo } from '@/components/ui/useDialogo';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnalyticsSkeleton } from '@/components/ui/Skeleton';
import { useMatch, useNavigate } from 'react-router-dom';
import { useBreakpoint } from '@/app/useBreakpoint';
import { HelpMeSaveScreen } from '@/features/savings/HelpMeSaveScreen';
import { PlanCard } from '@/features/savings/PlanCard';
import { SubscriptionsEntry, SubscriptionsScreen } from './SubscriptionsScreen';
import { AssistantBubble } from '@/features/savings/assistant/AssistantBubble';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/EmptyState';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { formatMoney } from '@/domain/money/format';
import { calculateFixedVsVariable } from '@/domain/analytics/series';
import { calculateSpendByCategory } from '@/domain/totals/byCategory';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { budgetMonthsOf, filterByRange, rangeBounds, shiftAnchor, containsToday, type Range } from './periodAggregate';
import type { Transaction, Category } from '@/domain/types';
import { countsInAnalytics, fundedPart, SAVINGS_CATEGORY_ID } from '@/domain/types';
import { todayISO } from '@/lib/todayISO';
import { BudgetColumns, budgetColumnTransactions, budgetColumns, summarizeColumns, type BudgetColumn } from './BudgetColumns';
import { BudgetStats, budgetHeader } from '@/features/budgets/BudgetStats';
import { spendByMethod } from './byMethod';
import { ChartManager } from './ChartManager';
import { ChartEditor } from './ChartEditor';
import { ChartWizard } from './ChartWizard';
import { chartSeries } from './chartSeries';
import { BUILTIN_SPECS, type ChartSpec } from './chartSpec';
import { SeriesChart } from './SeriesChart';
import { showToast } from '@/components/ui/Toast';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { IconTrash } from '@tabler/icons-react';
import type { TextKey } from '@/i18n/texts';
import { CategoryDonut, CategoryRow, ChartCard, MerchantRow } from './ChartCard';
import { merchantGroups } from './byMerchant';
import { AnalyticsDesktopLayout } from './AnalyticsDesktopLayout';
import {
  addCustom, isCustom, removeCustom, saveChartLayout, readChartLayout, readCollapsed, saveCollapsed, SERIES_CHARTS,
  type BuiltinChartId, type ChartLayout, type ChartId,
} from './chartLayout';

/** The four cards desktop draws (AnalyticsDesktopLayout); the rest are the phone's for now. */
const DESKTOP_CHARTS: ChartId[] = ['budgets', 'spend-by-category', 'fixed-vs-variable', 'by-method'];
import { EMPTY } from '@/lib/empty';
import { useAllTransactions, useSavingsRows } from '@/data/local/allTransactions';

export function AnalyticsScreen() {
  const t = useT();
  const navigate = useNavigate();
  const desktop = useBreakpoint() === 'desktop';
  // "Ayúdame a ahorrar" lives under Análisis: over it on the phone, in its
  // place on desktop (prototype 3a).
  const planRoute = useMatch('/analisis/ahorrar') !== null;
  const subsRoute = useMatch('/analisis/suscripciones') !== null;
  const [chosenRange, setRange] = useState<Range>('mes');
  const [detailCategoryId, setDetailCategoryId] = useState<string | null | undefined>(undefined);
  // A budget column tapped: the same sheet, with the movements the column adds up.
  const [budgetDetailId, setBudgetDetailId] = useState<string | null>(null);
  // A merchant or a slice of a split bar tapped: its movements, all of them.
  const [listDetail, setListDetail] = useState<{ title: string; transactions: Transaction[] } | null>(null);
  const [layout, setLayout] = useState<ChartLayout>(readChartLayout);
  // The pencil's sheet (E1) and "+ Crear gráfico propio" (E3).
  const [editing, setEditing] = useState<ChartId | null>(null);
  const [creating, setCreating] = useState(false);

  const apply = (d: ChartLayout) => { setLayout(d); saveChartLayout(d); };
  // Folded cards (§9c), remembered on this device next to the layout.
  const [collapsed, setCollapsed] = useState<ChartId[]>(readCollapsed);
  const toggleCard = (id: ChartId) => setCollapsed((prev) => {
    const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    saveCollapsed(next);
    return next;
  });

  // Shared accounts' "lent" and "reimbursement" rows aren't spending or income.
  // Kept raw too: undefined (still loading) draws the skeleton, [] the empty state.
  const allTransactions = useAllTransactions();
  const loadedTransactions = useMemo(() => allTransactions?.filter(countsInAnalytics), [allTransactions]);
  const transactions = loadedTransactions ?? EMPTY;
  // Every Ahorro row, "Sacar" included, for Ahorro acumulado.
  const savingsRows = useSavingsRows() ?? EMPTY;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const paymentMethods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  // Needed for 'quincena': it's the only range that isn't a calendar one.
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  // Pay days plus the weekend/holiday rule: what every period calculation takes.
  const schedule = payDaysOf(settings);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  // Paid once a month, a "quincena" would be the whole month again: the
  // option goes, and a choice of it made before falls back to the month.
  const monthly = isMonthly(schedule);
  const range: Range = monthly && chosenRange === 'quincena' ? 'mes' : chosenRange;


  // Filter transactions by the selected range — ALL the cards
  // (balance, pie, fijos/variables, débito/tarjeta) usan este filtro.
  const today = todayISO();
  // The day the range is built around. Starts today; the arrows move it a
  // whole range at a time, so last month's split or next quarter's plan is
  // one tap away. Switching Month → Quarter keeps it: the quarter shown is
  // the one containing the month you were on.
  const [anchor, setAnchor] = useState(today);
  const isCurrent = containsToday(range, anchor, today, schedule);
  const { from: rangeFrom, to: rangeTo } = rangeBounds(range, anchor, schedule);
  // Budgets are monthly, by the month's NAME, the one on screen: paid on
  // the 10th, 10 Sep → 9 Oct is "Septiembre", and so are its budgets; paid
  // on the 30th, 30 Sep → 29 Oct is "Octubre". ONE value feeds both the
  // budgets and the spending they're measured against (budgetMonthOf counts
  // spending in the same pay-cycle months). It used to be the calendar
  // month while on today's range, so on 7 October "Septiembre" showed
  // October's budgets, and the quarter holding September looked emptier
  // than the month.
  const pagedYM = displayMonthOf(rangeFrom, schedule);
  const budgetMonth = `${pagedYM.y}-${String(pagedYM.m).padStart(2, '0')}`;
  // A quarter or a year adds up the budgets of each of its months (by the
  // names on screen, like the month); each one is measured in its own month.
  // A pay period has none: budgets are monthly, and half of one would be a
  // made-up number.
  const budgetMonths = budgetMonthsOf(range, anchor, budgetMonth, schedule);
  const budgetMonthsKey = budgetMonths.join(',');
  const showBudgets = budgetMonths.length > 0;
  const budgets = useLiveQuery(
    async () => (await Promise.all(
      budgetMonthsKey.split(',').filter(Boolean).map((ym) => localRepository.listBudgets(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))),
    )).flat(),
    [budgetMonthsKey],
  ) ?? EMPTY;
  const rangedTransactions = useMemo(
    () => filterByRange(transactions, range, anchor, schedule),
    [transactions, range, anchor, schedule],
  );
  // Not memoised: it reads the active language's month names, and a memo
  // keyed on the dates alone kept the old language after switching.

  // A future range needs its recurring payments to exist to be a forecast.
  // One pass over the whole range (materialize reads the table once), not
  // one per month; it only adds what's missing, so paging back is free.
  // How far ahead it will generate is capped inside materialize itself.
  //
  // Paging used to just freeze for a moment while this and the charts
  // caught up, with nothing on screen to say why. Now the screen is "busy"
  // until the period is really ready, and the arrows wait for it:
  //   * React is still rendering the new period (the transition), or
  //   * this generation hasn't finished — and when it wrote new rows, until
  //     those rows have come back through the live query into `transactions`.
  // Derived during render rather than set in an effect: `ready` is written
  // only from the async callback, never synchronously in an effect.
  const rangeKey = `${rangeFrom}|${rangeTo}`;
  // Ranges already generated this visit: paging back to one is not "busy".
  const [readyKeys, setReadyKeys] = useState<ReadonlySet<string>>(() => new Set());
  // A range whose generation wrote rows: it stays busy until `transactions`
  // is no longer the array that was current BEFORE the write — so an update
  // that lands before the promise resolves still counts as arrived.
  const [arriving, setArriving] = useState<{ key: string; before: readonly Transaction[] } | null>(null);
  const latestTransactions = useRef(transactions);
  useEffect(() => { latestTransactions.current = transactions; }, [transactions]);
  useEffect(() => {
    let cancelled = false;
    const before = latestTransactions.current;
    const markReady = () => {
      if (!cancelled) setReadyKeys((keys) => (keys.has(rangeKey) ? keys : new Set(keys).add(rangeKey)));
    };
    // Hard ceiling: whatever happens below, the arrows come back.
    const ceiling = setTimeout(markReady, 2500);
    materializeRecurringRules({ from: rangeFrom, to: rangeTo })
      .then((fresh) => {
        if (cancelled) return;
        if (fresh > 0) setArriving({ key: rangeKey, before });
        markReady();
      })
      .catch((e: unknown) => {
        // Not worth interrupting anyone: the range just shows without its
        // forecast, and the next visit tries again.
        console.warn('Analytics: could not generate recurring payments for the range', e);
        markReady();
      });
    return () => { cancelled = true; clearTimeout(ceiling); };
  }, [rangeFrom, rangeTo, rangeKey]);
  const [isRendering, startTransition] = useTransition();
  const stillArriving = arriving?.key === rangeKey && arriving.before === transactions;
  const busy = isRendering || !readyKeys.has(rangeKey) || stillArriving;
  // Inert while busy: pointer-events alone left the dimmed charts reachable
  // by keyboard. React 18 has no `inert` prop, so it's set on the element.
  const chartsRef = useRef<HTMLDivElement>(null);
  useEffect(() => { chartsRef.current?.toggleAttribute('inert', busy); }, [busy]);

  // Ahorro is counted apart, never as spending (Índigo §5, Root 2026-10-15):
  // the spending cards read everything but it.
  const spendTransactions = useMemo(
    () => rangedTransactions.filter((t) => t.categoryId !== SAVINGS_CATEGORY_ID),
    [rangedTransactions],
  );
  const savedInRange = rangedTransactions
    .filter((t) => t.categoryId === SAVINGS_CATEGORY_ID && t.type === 'expense' && t.status !== 'cancelled')
    .reduce((a, t) => a + t.amount, 0);
  // Trip expenses a pocket paid (VIAJES.md): spending, but not the period's money.
  const fundedInRange = rangedTransactions
    .filter((t) => t.type === 'expense' && t.status !== 'cancelled')
    .reduce((a, t) => a + fundedPart(t), 0);

  // Spend by category (top N + "Others")
  const spendByCategory = useMemo(() => calculateSpendByCategory(spendTransactions), [spendTransactions]);
  const spendTop = spendByCategory.slice(0, 7);
  const spendOtherAmount = spendByCategory.slice(7).reduce((a, c) => a + c.amount, 0);
  const spendTotal = spendByCategory.reduce((a, c) => a + c.amount, 0);

  // Income by category (new — until now it was only expenses)
  const incomeByCategory = useMemo(() => calculateIncomeByCategory(rangedTransactions), [rangedTransactions]);
  const incomeTotal = incomeByCategory.reduce((a, c) => a + c.amount, 0);

  const fixedVsVariable = useMemo(() => calculateFixedVsVariable(spendTransactions), [spendTransactions]);
  const byMethod = useMemo(() => spendByMethod(spendTransactions, paymentMethods), [spendTransactions, paymentMethods]);
  const byMerchant = useMemo(() => merchantGroups(spendTransactions), [spendTransactions]);
  // 4×1000 estimado (propuesta 7), only when switched on in Repetidos.
  const gmf = useMemo(
    () => (gmfOn() ? gmfEstimate(spendTransactions, new Map(paymentMethods.map((m) => [m.id, m.type]))) : 0),
    [spendTransactions, paymentMethods],
  );

  // The drawn charts end on today while the range holds it, else on its last day.
  const chartEnd = isCurrent ? today : rangeTo;
  const preview = (spec: ChartSpec) => chartSeries(
    spec, chartEnd, today, transactions, savingsRows, settings.savingsOpening ?? 0, schedule,
  );

  if (planRoute && desktop) {
    // Its own header (‹ Análisis, the title): the wide screen without Screen's.
    return <div className="screen screen-wide"><HelpMeSaveScreen /></div>;
  }

  if (loadedTransactions === undefined && !desktop) return <AnalyticsSkeleton />;

  if (transactions.length === 0) {
    return (
      <Screen title={t('analytics.title')} subtitle={t('analytics.subtitle')}>
        <EmptyState title={t('analytics.noDataTitle')} body={t('analytics.noDataBody')} />
        {/* Same key in both branches: the plan (and the chat's draft) survive the data loading in. */}
        {planRoute && <HelpMeSaveScreen key="help-me-save" />}
        {subsRoute && <SubscriptionsScreen />}
      </Screen>
    );
  }

  const fixedVariableTotal = fixedVsVariable.fixed + fixedVsVariable.variable;
  const methodTotal = byMethod.debit + byMethod.credit + byMethod.cash;
  // What was set aside left the period's money too; it just isn't spending.
  const balance = incomeTotal - spendTotal - savedInRange + fundedInRange;
  const pctOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

  // Every category + "Others", for the bar and the list.
  const categoryRows = [
    ...spendTop.map((c) => {
      const cat = c.categoryId ? categoryById.get(c.categoryId) : null;
      return {
        id: c.categoryId ?? 'none',
        name: cat?.name ?? t('analytics.noCategory'),
        icon: cat?.icon ?? 'other',
        color: cat ? categoryColor(cat) : UNCATEGORIZED_COLOR,
        amount: c.amount,
      };
    }),
    ...(spendOtherAmount > 0 ? [{ id: '__other__', name: t('analytics.others'), icon: 'other', color: 'var(--text-faint)', amount: spendOtherAmount }] : []),
  ];

  const budgetCols = budgetColumns(categories, budgets, transactions, schedule);
  const budgetSummary = summarizeColumns(budgetCols);
  const budgetsEmpty = range === 'mes' ? undefined : t('analytics.noBudgetsRange');

  const methods = [
    { key: 'debit', label: t('analytics.debit'), value: byMethod.debit, color: 'var(--q10)' },
    { key: 'credit', label: t('analytics.credit'), value: byMethod.credit, color: 'var(--cat-servicios)' },
    { key: 'cash', label: t('analytics.cash'), value: byMethod.cash, color: 'var(--positive)' },
  ];
  const topMethod = methods.reduce((a, b) => (b.value > a.value ? b : a));
  const fixedParts = [
    { key: 'fixed', label: t('analytics.fixed'), value: fixedVsVariable.fixed, color: 'var(--committed)' },
    { key: 'variable', label: t('analytics.variable'), value: fixedVsVariable.variable, color: 'var(--cat-suscripciones)' },
  ];
  // Same rules as spendByMethod and calculateFixedVsVariable, to list each slice.
  const methodTypeById = new Map(paymentMethods.map((m) => [m.id, m.type]));
  const methodOf = (tx: Transaction) => {
    const type = tx.paymentMethodId ? methodTypeById.get(tx.paymentMethodId) : undefined;
    return type === 'credit' ? 'credit' : type === 'cash' ? 'cash' : 'debit';
  };
  const openMethod = (key: string) => setListDetail({
    title: methods.find((m) => m.key === key)?.label ?? '',
    transactions: spendTransactions.filter((tx) => tx.type === 'expense' && tx.status !== 'cancelled' && methodOf(tx) === key),
  });
  const openFixed = (key: string) => setListDetail({
    title: fixedParts.find((p) => p.key === key)?.label ?? '',
    transactions: spendTransactions.filter((tx) => tx.type === 'expense' && tx.status !== 'cancelled' && !tx.savingsOut
      && (key === 'fixed') === Boolean(tx.recurringRuleId)),
  });

  // Each card, indexed by id, with the summary its folded header shows.
  // PAINTED in whatever order the user chose.
  const sections: Partial<Record<ChartId, { title: string; summary: string; content: React.ReactNode; onEdit?: () => void }>> = {
    'spend-by-category': {
      title: t('analytics.spendByCategory'),
      summary: formatMoney(spendTotal),
      content: spendTotal > 0 ? (<>
        {/* Esencial: the donut, then one row per category. Tapping a row opens its detail. */}
        <CategoryDonut rows={categoryRows} total={spendTotal} />
        {categoryRows.map((r, i) => (
          <CategoryRow key={r.id} row={r} first={i === 0} total={spendTotal} onOpen={setDetailCategoryId} />
        ))}
      </>) : <p style={emptyNote}>{t('analytics.noData')}</p>,
    },
    'budgets': {
      title: t('analytics.monthBudgets'),
      summary: budgetHeader(t, budgetSummary),
      content: (<div style={{ marginTop: -8 }}>
        <BudgetStats summary={budgetSummary} />
        <BudgetColumns
          categories={categories}
          budgets={budgets}
          transactions={transactions}
          payDays={schedule}
          emptyText={budgetsEmpty}
          bleed={16}
          onOpen={setBudgetDetailId}
        />
        {budgetCols.length > 0 && (
          <button
            type="button"
            onClick={() => navigate('/ajustes/presupuestos')}
            style={{
              marginTop: 14, width: '100%', height: 40, borderRadius: 12, border: 'none', cursor: 'pointer',
              background: 'var(--surface-sunken)', color: 'var(--q10-text)', fontWeight: 600, fontSize: 14,
            }}
          >
            {t('budgets.editAll')}
          </button>
        )}
      </div>),
    },
    'fixed-vs-variable': {
      title: t('analytics.fixedVsVariable'),
      summary: fixedVariableTotal > 0 ? fill(t('analytics.fixedShare'), { pct: pctOf(fixedVsVariable.fixed, fixedVariableTotal) }) : '',
      content: (
        <SplitBar total={fixedVariableTotal} parts={fixedParts} onOpen={openFixed} />
      ),
    },
    'by-method': {
      title: t('analytics.byMethod'),
      summary: methodTotal > 0 ? fill(t('analytics.methodShare'), { pct: pctOf(topMethod.value, methodTotal), method: topMethod.label.toLowerCase() }) : '',
      content: <SplitBar total={methodTotal} parts={methods} onOpen={openMethod} />,
    },
    // Optional, fixed format (no pencil): starts hidden, added from Organizar.
    'top-merchants': {
      title: t('analytics.topMerchants'),
      summary: byMerchant[0]?.name ?? '',
      content: byMerchant.length > 0 ? (<>
        {byMerchant.slice(0, 5).map((m, i) => (
          <MerchantRow
            key={m.name} name={m.name} count={m.count} amount={m.amount} total={byMerchant[0]!.amount} first={i === 0}
            onOpen={() => setListDetail({ title: m.name, transactions: m.transactions })}
          />
        ))}
      </>) : <p style={emptyNote}>{t('analytics.noMerchants')}</p>,
    },
  };
  // The drawn ones: the factory four and the user's own, each with its pencil.
  const specOf = (id: ChartId): ChartSpec | null => layout.specs?.[id]
    ?? (SERIES_CHARTS.includes(id as BuiltinChartId) ? BUILTIN_SPECS[id as keyof typeof BUILTIN_SPECS] : null);
  for (const id of layout.order) {
    const spec = specOf(id);
    if (!spec) continue;
    const title = isCustom(id) ? spec.name ?? t('analytics.ownChart') : t(`chart.title.${id}` as TextKey);
    const shown = !layout.hiddenIds.includes(id) && !collapsed.includes(id);
    const data = shown ? preview(spec) : null;
    sections[id] = {
      title,
      summary: '',
      onEdit: () => setEditing(id),
      content: data && <SeriesChart spec={spec} buckets={data.buckets} values={data.values} />,
    };
  }

  const navProps = {
    busy,
    label: shortRangeLabel(range, anchor, schedule),
    widthSample: widestShortRangeLabel(range),
    unit: 'period' as const,
    todayIsAhead: !isCurrent && anchor < today,
    onPrev: () => startTransition(() => setAnchor((a) => shiftAnchor(range, a, -1, schedule))),
    onNext: () => startTransition(() => setAnchor((a) => shiftAnchor(range, a, 1, schedule))),
    onToday: isCurrent ? undefined : () => startTransition(() => setAnchor(today)),
  };
  const rangeOptions = (monthly ? (['mes', 'trimestre', 'año'] as const) : (['quincena', 'mes', 'trimestre', 'año'] as const)).map((r) => {
    const label = t(RANGE_KEY[r]);
    return { value: r, label: label.charAt(0).toUpperCase() + label.slice(1) };
  });
  const chartTitles = Object.fromEntries(
    (Object.keys(sections) as ChartId[]).map((id) => [id, sections[id]!.title]),
  ) as Record<ChartId, string>;
  const chartKinds = Object.fromEntries(layout.order.map((id) => {
    const spec = specOf(id);
    return [id, spec ? `${t(`chart.kind.${spec.kind}` as TextKey)} · ${t(`chart.group.${spec.group}` as TextKey)}` : t('analytics.fixedFormat')];
  })) as Record<ChartId, string>;
  const thumb = (id: ChartId) => {
    const spec = specOf(id);
    if (!spec) return null;
    const data = preview(spec);
    return <SeriesChart compact spec={spec} buckets={data.buckets} values={data.values} />;
  };
  const editSpec = editing ? specOf(editing) : null;
  const chartSheets = (<>
    {editing && editSpec && (
      <ChartEditor
        title={chartTitles[editing] ?? ''}
        spec={editSpec}
        preview={preview}
        onChange={(spec) => apply({ ...layout, specs: { ...layout.specs, [editing]: spec } })}
        onReset={isCustom(editing) ? undefined : async () => {
          const original = BUILTIN_SPECS[editing as keyof typeof BUILTIN_SPECS];
          const look = (sp: ChartSpec) => `${t(`chart.kind.${sp.kind}` as TextKey)} · ${t(`chart.group.${sp.group}` as TextKey)} · ${sp.count}`;
          if (!(await confirmAction({
            tone: 'q25',
            title: fill(t('cf.resetChartTitle'), { name: chartTitles[editing] ?? '' }),
            body: t('cf.resetChartBody'),
            rows: [{ label: t('cf.now'), value: look(editSpec) }, { label: t('cf.original'), value: look(original) }],
            confirmLabel: t('cf.reset'),
          }))) return;
          const specs = { ...layout.specs };
          delete specs[editing];
          apply({ ...layout, specs });
        }}
        onDelete={isCustom(editing) ? async () => {
          if (!(await confirmAction({
            tone: 'neg', icon: <IconTrash size={22} stroke={1.8} />,
            title: fill(t('cf.deleteChartTitle'), { name: chartTitles[editing] ?? '' }),
            body: t('cf.deleteChartBody'),
            confirmLabel: t('chart.delete'),
          }))) return;
          apply(removeCustom(layout, editing));
          setEditing(null);
          showToast(t('chart.deleted'));
        } : undefined}
        onClose={() => setEditing(null)}
      />
    )}
    {creating && (
      <ChartWizard
        preview={preview}
        onCreate={(spec) => {
          apply(addCustom(layout, spec));
          setCreating(false);
          showToast(t('wizard.created'));
        }}
        onClose={() => setCreating(false)}
      />
    )}
  </>);
  const detailSheet = detailCategoryId !== undefined && (
    <CategoryDetailSheet
      categoryId={detailCategoryId}
      category={detailCategoryId ? categoryById.get(detailCategoryId) : null}
      transactions={rangedTransactions.filter((t) => t.type === 'expense' && t.status !== 'cancelled' && t.categoryId === detailCategoryId)}
      totalSpend={spendTotal}
      onClose={() => setDetailCategoryId(undefined)}
    />
  );
  const listSheet = listDetail && (
    <CategoryDetailSheet
      categoryId={null}
      category={null}
      title={listDetail.title}
      transactions={[...listDetail.transactions].sort((a, b) => b.date.localeCompare(a.date))}
      totalSpend={spendTotal}
      onClose={() => setListDetail(null)}
    />
  );
  const budgetDetail = budgetDetailId !== null ? budgetCols.find((c) => c.category.id === budgetDetailId) : undefined;
  const budgetSheet = budgetDetail && (
    <CategoryDetailSheet
      categoryId={budgetDetail.category.id}
      category={budgetDetail.category}
      budget={budgetDetail}
      transactions={budgetColumnTransactions(budgetDetail.category.id, budgets, transactions, schedule)}
      totalSpend={spendTotal}
      onClose={() => setBudgetDetailId(null)}
    />
  );

  if (desktop) {
    // ≥ 1100px: the same cards in rows (ANALISIS-DESKTOP.md, prototype 4a).
    // Below, the layout further down, untouched.
    const shown = (id: ChartId) => !layout.hiddenIds.includes(id);
    const card = (id: ChartId) => ({
      id, title: sections[id]!.title, summary: sections[id]!.summary,
      collapsed: collapsed.includes(id), onToggle: () => toggleCard(id),
    });
    return (
      <AnalyticsDesktopLayout
        title={t('analytics.title')}
        controls={(<>
          <div style={{ width: 96 * rangeOptions.length + 8 }}>
            <Segmented labelSize={13} label={t('analytics.range')} value={range} onChange={(r) => startTransition(() => setRange(r))} options={rangeOptions} />
          </div>
          <MonthNav large {...navProps} />
          <ChartManager icon layout={layout} titles={chartTitles} onChange={apply} ids={DESKTOP_CHARTS} />
        </>)}
        chartsRef={chartsRef}
        busy={busy}
        balance={{
          heading: fill(t('analytics.balanceOf'), { period: heroRangeLabel(range, anchor, schedule) }),
          days: rangeDays(range, anchor, schedule),
          income: incomeTotal, spend: spendTotal, saved: savedInRange, balance,
        }}
        plan={<PlanCard range={range} from={rangeFrom} to={rangeTo} desktop />}
        budgets={showBudgets && shown('budgets') ? {
          ...card('budgets'),
          summary: budgetSummary,
          exceeded: budgetCols.filter((c) => c.kind !== 'goal' && c.pct > 100).length,
          onEdit: budgetCols.length > 0 ? () => navigate('/ajustes/presupuestos') : null,
          columns: <BudgetColumns wide categories={categories} budgets={budgets} transactions={transactions} payDays={schedule} emptyText={budgetsEmpty} onOpen={setBudgetDetailId} />,
        } : null}
        categories={shown('spend-by-category') ? {
          ...card('spend-by-category'),
          rows: categoryRows, total: spendTotal, onOpen: setDetailCategoryId,
          empty: <p style={emptyNote}>{t('analytics.noData')}</p>,
        } : null}
        side={layout.order.filter((id) => (id === 'fixed-vs-variable' || id === 'by-method') && shown(id)).map((id) => (
          id === 'fixed-vs-variable'
            ? { ...card(id), kind: 'fixed' as const, parts: fixedParts, total: fixedVariableTotal }
            : { ...card(id), kind: 'methods' as const, parts: methods, total: methodTotal }
        ))}
      >
        {detailSheet}
        {budgetSheet}
        {listSheet}
      </AnalyticsDesktopLayout>
    );
  }

  return (
    <Screen
      title={t('analytics.title')}
      wide
      right={(
        // Beside the title, as in the prototype. Today, once you have paged
        // away, shows up to the navigator's left.
        <MonthNav bare {...navProps} />
      )}
    >
      <div style={{ maxWidth: 560, marginInline: 'auto' }}>
        <Segmented
          labelSize={13}
          label={t('analytics.range')}
          value={range}
          onChange={(r) => startTransition(() => setRange(r))}
          options={rangeOptions}
        />
        {/* Índigo §5: under the period selector, on the right, apart from the title. */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
          <ChartManager
            layout={layout}
            titles={chartTitles}
            onChange={apply}
            kinds={chartKinds}
            thumbs={thumb}
            onCreate={() => setCreating(true)}
          />
        </div>
      </div>

      {/* Dimmed and inert while the period loads: the numbers on screen
          belong to the period you're leaving. */}
      <div
        ref={chartsRef}
        aria-busy={busy}
        style={{
          opacity: busy ? 0.45 : 1,
          pointerEvents: busy ? 'none' : undefined,
          // Dims only if loading actually takes a moment: a quick period
          // swap shows no flash. Brightening back is immediate.
          transition: busy ? 'opacity 150ms ease 150ms' : 'opacity 100ms ease',
        }}
      >
        <BalanceCard
          heading={fill(t('analytics.balanceOf'), { period: heroRangeLabel(range, anchor, schedule) })}
          days={rangeDays(range, anchor, schedule)}
          income={incomeTotal}
          spend={spendTotal}
          saved={savedInRange}
          funded={fundedInRange}
          gmf={gmf}
          balance={balance}
        />

        <PlanCard range={range} from={rangeFrom} to={rangeTo} />
        <SubscriptionsEntry />

        <div className="analytics-grid">
        {layout.order
          .filter((id) => sections[id] && !layout.hiddenIds.includes(id) && !(id === 'budgets' && !showBudgets))
          .map((id) => (
            <ChartCard
              key={id}
              title={sections[id]!.title}
              summary={sections[id]!.summary}
              collapsed={collapsed.includes(id)}
              onToggle={() => toggleCard(id)}
              onEdit={sections[id]!.onEdit}
            >
              {sections[id]!.content}
            </ChartCard>
          ))}
        </div>
      </div>

      {planRoute && <HelpMeSaveScreen key="help-me-save" />}
      {subsRoute && <SubscriptionsScreen />}

      {detailSheet}
      {budgetSheet}
      {listSheet}
      {chartSheets}
      {/* Step up AI floats over Análisis only, and hides under any sheet or screen. */}
      <AssistantBubble hidden={planRoute || subsRoute || editing !== null || creating || detailCategoryId !== undefined || budgetDetailId !== null || listDetail !== null} />
    </Screen>
  );
}

/**
 * Análisis's balance (Índigo §5), not Inicio's: left-aligned, "Balance de
 * Septiembre" with the days it covers when they aren't the calendar's, the
 * balance at 26px, and a bar each for Ingresos and Gastos. What was set
 * aside is said apart: it left the money but isn't spending. The Saldo a
 * favor never counts as income here.
 */
function BalanceCard({ heading, days, income, spend, saved, funded, gmf, balance }: {
  heading: string; days: string; income: number; spend: number; saved: number; funded: number; gmf: number; balance: number;
}) {
  const t = useT();
  const top = Math.max(income, spend, 1);
  const bar = (label: string, value: number, color: string) => (
    <div style={{ marginTop: 10 }}>
      <div className="figures" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
        <span style={{ color: 'var(--text-muted)' }}>{label}</span>
        <b style={{ color: 'var(--text)' }}>{formatMoney(value)}</b>
      </div>
      <div style={{ height: 8, marginTop: 5, borderRadius: 4, background: 'var(--surface-sunken)', overflow: 'hidden' }}>
        <span style={{ display: 'block', height: '100%', width: `${(value / top) * 100}%`, minWidth: value > 0 ? 4 : 0, borderRadius: 4, background: color }} />
      </div>
    </div>
  );
  return (
    <section style={{ margin: '14px 0 12px', padding: 16, background: 'var(--surface)', border: 'none', borderRadius: 'var(--radius-card)' }}>
      <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>{heading}</h2>
      {/* The real days when they aren't the calendar's: "Octubre" paid on
          the 30th is 30 Sep – 29 Oct, and the screen says so. */}
      {days && <p data-testid="range-days" style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-faint)' }}>{days}</p>}
      <p
        data-testid="analytics-balance"
        className="figures"
        style={{ margin: '8px 0 4px', fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em', color: balance >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}
      >
        {formatMoney(balance)}
      </p>
      {bar(t('filter.income'), income, 'var(--positive)')}
      {bar(t('filter.expenses'), spend, 'var(--danger)')}
      {saved > 0 && (
        <p className="figures" style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
          {fill(t('analytics.savingApart'), { amount: formatMoney(saved) })}
        </p>
      )}
      {funded > 0 && (
        <p data-testid="analytics-funded" className="figures" style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
          {t('analytics.paidWithSavings')}: {formatMoney(funded)}
        </p>
      )}
      {gmf > 0 && (
        <p data-testid="analytics-gmf" className="figures" style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
          {fill(t('analytics.gmf'), { amount: formatMoney(gmf) })}
        </p>
      )}
    </section>
  );
}

/** A bar split in parts (8px), with the legend underneath. */
function SplitBar({ total, parts, onOpen }: {
  total: number;
  parts: Array<{ key: string; label: string; value: number; color: string }>;
  /** Tapping a label lists that slice's movements. */
  onOpen?: (key: string) => void;
}) {
  if (total <= 0) return <div style={{ height: 8, borderRadius: 4, background: 'var(--surface-sunken)' }} />;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div aria-hidden style={{ display: 'flex', gap: 3, height: 8, marginBottom: 8 }}>
        {shown.map((p) => (
          <span key={p.key} style={{ width: `${(p.value / total) * 100}%`, minWidth: 4, borderRadius: 4, background: p.color }} />
        ))}
      </div>
      {/* Prototype 1a: "Fijos · $ 5.716.900", spread across the width. */}
      <div className="figures" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
        {parts.map((p) => (onOpen && p.value > 0 ? (
          <button
            key={p.key}
            type="button"
            data-testid={`split-${p.key}`}
            onClick={() => onOpen(p.key)}
            style={{ border: 'none', background: 'none', padding: '4px 0', margin: '-4px 0', font: 'inherit', color: 'inherit', cursor: 'pointer', textDecoration: 'underline', textDecorationColor: 'var(--line)', textUnderlineOffset: 3 }}
          >
            {p.label} · {formatMoney(p.value)}
          </button>
        ) : (
          <span key={p.key}>{p.label} · {formatMoney(p.value)}</span>
        )))}
      </div>
    </div>
  );
}


const emptyNote: React.CSSProperties = { margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-faint)' };

function CategoryDetailSheet({
  category, title, budget, transactions, totalSpend, onClose,
}: {
  categoryId: string | null;
  category: Category | null | undefined;
  /** A merchant or a slice instead of a category: its name on top. */
  title?: string;
  /** Opened from a budget column: its spent of limit on top. */
  budget?: BudgetColumn;
  transactions: Transaction[];
  totalSpend: number;
  onClose: () => void;
}) {
  const total = transactions.reduce((a, t) => a + t.amount, 0);
  const pct = totalSpend > 0 ? Math.round((total / totalSpend) * 100) : 0;
  const avg = transactions.length ? Math.round(total / transactions.length) : 0;

  const t = useT();
  const dialogRef = useDialogo(onClose);
  // "Ver N más" opens the whole list in place.
  const [all, setAll] = useState(false);
  const shown = all ? transactions : transactions.slice(0, 20);
  const name = title ?? category?.name ?? t('analytics.noCategory');
  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? category?.name ?? t('analytics.categoryDetail')}
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'color-mix(in srgb, black 40%, transparent)',
        display: 'flex', alignItems: 'flex-end', zIndex: 60,
        animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div data-sheet
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface)',
          borderRadius: '28px 28px 0 0', padding: '10px 20px calc(var(--safe-bottom) + 20px)',
          maxHeight: '80vh', overflowY: 'auto',
          animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <div style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--handle)', margin: '0 auto 14px' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <CategoryAvatar
            icon={category?.icon ?? 'other'}
            color={category ? categoryColor(category) : UNCATEGORIZED_COLOR}
            size={44}
          />
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 700 }}>{name}</h2>
            <p style={{ margin: '2px 0 0', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
              {transactions.length} {transactions.length === 1 ? t('transactions.transaction') : t('transactions.transactionsPl')}
            </p>
            {budget && (
              <p
                data-testid="budget-detail-line"
                className="figures"
                style={{
                  margin: '2px 0 0', fontSize: 'var(--text-sm)', fontWeight: 600,
                  color: budget.kind === 'goal' ? 'var(--positive-text)' : budget.pct > 100 ? 'var(--danger-text)' : 'var(--text-muted)',
                }}
              >
                {fill(t(budget.kind === 'goal' ? 'analytics.goalDetailLine' : 'analytics.budgetDetailLine'), {
                  spent: formatMoney(budget.spent), limit: formatMoney(budget.limit), pct: budget.pct,
                })}
              </p>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 16 }}>
          <StatBox label={t('analytics.total')} value={formatMoney(total)} />
          <StatBox label={t('analytics.percentOfSpend')} value={`${pct}%`} />
          <StatBox label={t('analytics.average')} value={formatMoney(avg)} />
        </div>

        {transactions.length > 0 ? (
          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em' }}>{t('transactions.title')}</h3>
            {shown.map((tx, idx) => (
              <div key={tx.id} data-testid="detail-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 4px', borderBottom: idx < shown.length - 1 ? '1px solid var(--line)' : 'none' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 'var(--text-md)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.concept}</div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{tx.date}</div>
                </div>
                <span className="figures" style={{ fontWeight: 600 }}>{formatMoney(tx.amount)}</span>
              </div>
            ))}
            {!all && transactions.length > 20 && (
              <button
                type="button"
                data-testid="detail-show-all"
                onClick={() => setAll(true)}
                style={{
                  display: 'block', width: '100%', marginTop: 10, minHeight: 40, border: 'none', borderRadius: 'var(--radius-s)',
                  background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--text-sm)', cursor: 'pointer',
                }}
              >
                {fill(t('analytics.andNMore'), { n: transactions.length - 20 })}
              </button>
            )}
          </div>
        ) : (
          <p style={{ color: 'var(--text-faint)' }}>{t('analytics.noTransactionsInCategory')}</p>
        )}

        <button
          type="button"
          onClick={onClose}
          style={{
            width: '100%', marginTop: 16, minHeight: 44, borderRadius: 'var(--radius-s)',
            border: 'none', background: 'var(--surface-sunken)', color: 'var(--text)',
            fontWeight: 600, fontSize: 'var(--text-base)', cursor: 'pointer',
          }}
        >
          {t('action.close')}
        </button>
      </div>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: 'var(--surface-sunken)', borderRadius: 'var(--radius-s)', padding: '10px 12px' }}>
      <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: 2 }}>{label}</div>
      <div className="figures" style={{ fontSize: 'var(--text-md)', fontWeight: 700 }}>{value}</div>
    </div>
  );
}

function calculateIncomeByCategory(transactions: Transaction[]): Array<{ categoryId: string | null; amount: number; count: number }> {
  const map = new Map<string | null, { categoryId: string | null; amount: number; count: number }>();
  for (const tx of transactions) {
    if (tx.type !== 'income' || tx.status === 'cancelled') continue;
    const current = map.get(tx.categoryId) ?? { categoryId: tx.categoryId, amount: 0, count: 0 };
    current.amount += tx.amount;
    current.count += 1;
    map.set(tx.categoryId, current);
  }
  return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
}



