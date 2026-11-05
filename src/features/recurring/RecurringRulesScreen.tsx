import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/EmptyState';
import { localRepository } from '@/data/local/localRepository';
import { materializeRecurringRules } from '@/data/local/materialize';
import { saveRecurringRule } from '@/data/local/recurringEdit';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { fill } from '@/lib/dateLabels';
import { monthName } from '@/components/ui/MonthNav';
import { formatMoney } from '@/domain/money/format';
import type { RecurringRule } from '@/domain/types';
import { RecurringRuleForm } from './RecurringRuleForm';
import { EMPTY } from '@/lib/empty';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { categoryColor } from '@/domain/seed/categoryColor';
import { formatMoneyIn } from '@/lib/currencies';
import { BrandTile } from '@/components/ui/BrandIcon';
import { brandFor } from '@/domain/brands/brands';
import { DashedButton, SettingsGroup, rowStyle, useSettingsBack } from '@/features/settings/ui';
import { monthlyTotals } from './monthlyTotals';
import { SuggestedRules } from './Suggested';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';

const FREQ_LABEL: Record<RecurringRule['frequency'], TextKey> = {
  monthly: 'recurring.monthly', weekly: 'recurring.weekly',
  biweekly: 'recurring.biweekly', yearly: 'recurring.yearly', custom: 'recurring.custom',
};

export function RecurringRulesScreen() {
  const back = useSettingsBack();
  const t = useT();
  const [params, setParams] = useSearchParams();
  const rules = useLiveQuery(() => localRepository.listRecurringRules(), []) ?? EMPTY;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const paymentMethods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [creating, setCreating] = useState(false);
  const [template, setTemplate] = useState<Partial<RecurringRule> | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState('');

  // The notice clears itself: it reports something already done, it asks nothing.
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(id);
  }, [notice]);

  /** "Ene, Jun, Dic · día 5", "Cada 2 meses · día 15", or the plain frequency. */
  function describe(r: RecurringRule): string {
    let base: string;
    if (r.frequency === 'custom' && r.months?.length) {
      // monthName is capitalised and language-aware; the short form is its first 3 letters.
      base = r.months.map((m) => monthName(m).slice(0, 3)).join(', ');
    } else if (r.frequency === 'custom' && r.interval) {
      const { every, unit } = r.interval;
      base = every === 1
        ? t(unit === 'months' ? 'recurring.everyMonth' : 'recurring.everyWeek')
        : fill(t(unit === 'months' ? 'recurring.everyMonths' : 'recurring.everyWeeks'), { n: every });
    } else base = t(FREQ_LABEL[r.frequency]);
    return `${base}${r.dayOfMonth ? ` · ${t('recurring.dayShort')} ${r.dayOfMonth}` : ''}${!r.isActive ? ` · ${t('recurring.paused')}` : ''}`;
  }

  useEffect(() => {
    if (params.get('nuevo') === '1') {
      setCreating(true);
      const next = new URLSearchParams(params);
      next.delete('nuevo');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  async function handleSave(rule: RecurringRule) {
    if (editing) {
      // Also carries the edit to the pending copies already generated.
      const { updated, removed } = await saveRecurringRule(rule);
      const n = updated + removed;
      if (n > 0) setNotice(n === 1 ? t('recurring.updatedOne') : fill(t('recurring.updatedN'), { n }));
    } else {
      await localRepository.saveRecurringRule(rule);
    }
    setEditing(null);
    setCreating(false);
    await materializeRecurringRules(); // generates the future instances right away
  }

  async function handleDelete() {
    if (!editing) return;
    await localRepository.deleteRecurringRule(editing.id);
    setConfirmDelete(false);
    setEditing(null);
  }

  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  const totals = monthlyTotals(rules);
  const byCategory = new Map(categories.map((c) => [c.id, c]));
  // By day of the month: the order they hit the account.
  const byDay = (a: RecurringRule, b: RecurringRule) =>
    (a.dayOfMonth ?? 99) - (b.dayOfMonth ?? 99) || a.name.localeCompare(b.name);
  const income = rules.filter((r) => r.type === 'income').sort(byDay);
  const expenses = rules.filter((r) => r.type !== 'income').sort(byDay);

  function ruleRow(r: RecurringRule) {
    const category = r.categoryId ? byCategory.get(r.categoryId) : undefined;
    const color = category ? categoryColor(category) : 'var(--text-muted)';
    const brand = brandFor(r.name);
    return (
      <button
        key={r.id}
        type="button"
        onClick={() => setEditing(r)}
        style={{ ...rowStyle, padding: '12px 14px', opacity: r.isActive ? 1 : 0.5 }}
      >
        {/* Esencial (Repetidos): Netflix, Spotify… with their in-app brand tile. */}
        {brand ? <BrandTile brand={brand} size={32} /> : (
          <span aria-hidden style={{
            width: 32, height: 32, borderRadius: 8, flex: 'none', display: 'grid', placeItems: 'center',
            background: `color-mix(in srgb, ${color} 16%, var(--surface))`, color,
          }}>
            <CategoryIcon icon={category?.icon} size={19} />
          </span>
        )}
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 16, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
          <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
            {describe(r)}
          </span>
        </span>
        <span className="figures" style={{ textAlign: 'right', flex: 'none' }}>
          <span className="figures" style={{ display: 'block', fontSize: 16, fontWeight: 700, color: r.type === 'income' ? 'var(--positive-text)' : 'var(--text)' }}>
            {r.type === 'income' ? '+ ' : ''}{formatMoney(r.amount)}
          </span>
          {r.currency && r.originalAmount != null && r.currency !== settings?.currency && (
            <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-faint)' }}>
              {formatMoneyIn(r.originalAmount, r.currency)} {r.currency}
            </span>
          )}
        </span>
      </button>
    );
  }

  return (
    <Screen title={t('recurring.title')} subtitle={t('recurring.subtitle')} back={back}>
      {rules.length === 0 ? (
        <EmptyState title={t('recurring.emptyTitle')} body={t('recurring.emptyBody')} />
      ) : (
        <>
          <div style={{
            display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, background: 'var(--line)',
            borderRadius: 12, overflow: 'hidden',
          }}>
            <div style={{ background: 'var(--surface)', padding: '12px 14px' }}>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t('set.inPerMonth')}</div>
              <div className="figures" style={{ fontSize: 17, fontWeight: 700, color: 'var(--positive-text)' }}>+ {formatMoney(totals.income)}</div>
            </div>
            <div style={{ background: 'var(--surface)', padding: '12px 14px' }}>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{t('set.outPerMonth')}</div>
              <div className="figures" style={{ fontSize: 17, fontWeight: 700 }}>− {formatMoney(totals.expense)}</div>
            </div>
          </div>
          {income.length > 0 && (
            <SettingsGroup title={t('set.incomeGroup')}>
              {income.map(ruleRow)}
            </SettingsGroup>
          )}
          {expenses.length > 0 && (
            <SettingsGroup title={t('set.expensesGroup')}>
              {expenses.map(ruleRow)}
            </SettingsGroup>
          )}
        </>
      )}

      <DashedButton onClick={() => { setTemplate(undefined); setCreating(true); }}>{t('recurring.newOne')}</DashedButton>

      <SuggestedRules rules={rules} fixedPerMonth={totals.expense} onPick={(tpl) => { setTemplate(tpl); setCreating(true); }} />

      {(editing || creating) && settings && (
        <RecurringRuleForm
          existing={editing}
          template={editing ? undefined : template}
          categories={categories}
          paymentMethods={paymentMethods}
          mainCurrency={settings.currency}
          quickCurrencies={settings.quickCurrencies}
          onSave={handleSave}
          onDelete={editing ? () => setConfirmDelete(true) : undefined}
          onCancel={() => { setEditing(null); setCreating(false); }}
        />
      )}
      {notice && (
        <p role="status" style={{ margin: '12px 0 0', padding: '10px 12px', borderRadius: 'var(--radius-s)', background: 'var(--q10-soft)', color: 'var(--text)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
          {notice}
        </p>
      )}

      {confirmDelete && editing && (
        <ConfirmDeleteRule name={editing.name} onConfirm={handleDelete} onCancel={() => setConfirmDelete(false)} />
      )}
    </Screen>
  );
}

function ConfirmDeleteRule({ name, onConfirm, onCancel }: { name: string; onConfirm: () => void; onCancel: () => void }) {
  const t = useT();
  return (
    <ConfirmSheet
      options={{ tone: 'neg', title: fill(t('recurring.deleteQuestion'), { name }), body: t('recurring.deleteBody'), confirmLabel: t('transactions.yesDelete') }}
      onResult={(choice) => (choice ? onConfirm() : onCancel())}
    />
  );
}
