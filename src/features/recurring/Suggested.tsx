import { useState } from 'react';
import { formatMoney } from '@/domain/money/format';
import type { RecurringRule } from '@/domain/types';
import { savePocket, usePockets } from '@/data/local/pockets';
import { showToast } from '@/components/ui/Toast';
import { monthName } from '@/components/ui/MonthNav';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { ControlRow, SettingsGroup, Switch, rowStyle } from '@/features/settings/ui';
import { gmfOn, setGmf } from './gmfSetting';

/**
 * Plantillas colombianas (auditoría 1.3.0, propuesta 7): the yearly money most
 * people here forget to plan for, offered as ready-made repeats. Each one opens
 * the usual form filled in; the amount is the person's.
 */
const TEMPLATES: Array<{ key: string; name: TextKey; sub: TextKey; months: number[]; day: number }> = [
  { key: 'prima', name: 'tpl.prima', sub: 'tpl.primaSub', months: [6, 12], day: 20 },
  { key: 'cesantias', name: 'tpl.cesantias', sub: 'tpl.cesantiasSub', months: [2], day: 14 },
  { key: 'intereses', name: 'tpl.interests', sub: 'tpl.interestsSub', months: [1], day: 31 },
];

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function SuggestedRules({ rules, fixedPerMonth, onPick }: {
  rules: RecurringRule[];
  /** What the repeating expenses add up to each month: the base of the emergency fund. */
  fixedPerMonth: number;
  onPick: (template: Partial<RecurringRule>) => void;
}) {
  const t = useT();
  const pockets = usePockets();
  const [gmf, setGmfState] = useState(gmfOn);
  const names = new Set(rules.map((r) => norm(r.name)));
  const left = TEMPLATES.filter((x) => !names.has(norm(t(x.name))));
  const fundName = t('tpl.fundName');
  const hasFund = pockets.some((p) => norm(p.name) === norm(fundName));

  async function createFund() {
    await savePocket({ name: fundName, goal: fixedPerMonth * 3, color: 'positive' });
    showToast(fill(t('tpl.fundCreated'), { amount: formatMoney(fixedPerMonth * 3) }));
  }

  return (
    <SettingsGroup title={t('tpl.title')} note={t('tpl.note')}>
      {left.map((x) => (
        <button
          key={x.key}
          type="button"
          data-testid={`tpl-${x.key}`}
          onClick={() => onPick({ name: t(x.name), type: 'income', frequency: 'custom', months: x.months, dayOfMonth: x.day, categoryId: null })}
          style={{ ...rowStyle, padding: '12px 14px' }}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-17)', fontWeight: 500 }}>{t(x.name)}</span>
            <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
              {x.months.map((m) => monthName(m)).join(t('tpl.and'))} · {t(x.sub)}
            </span>
          </span>
          <span style={{ color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)' }}>{t('tpl.add')}</span>
        </button>
      ))}
      {fixedPerMonth > 0 && (
        <div style={{ ...rowStyle, padding: '12px 14px', cursor: 'default' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-17)', fontWeight: 500 }}>{fundName}</span>
            <span className="figures" style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              {fill(t('tpl.fundSub'), { min: formatMoney(fixedPerMonth * 3), max: formatMoney(fixedPerMonth * 6) })}
            </span>
          </span>
          {!hasFund && (
            <button type="button" data-testid="tpl-fund" onClick={() => void createFund()}
              style={{ border: 'none', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer', minHeight: 44 }}>
              {t('tpl.fundCreate')}
            </button>
          )}
        </div>
      )}
      <ControlRow label={t('tpl.gmf')}>
        <Switch on={gmf} onChange={(on) => { setGmfState(on); setGmf(on); }} label={t('tpl.gmf')} />
      </ControlRow>
    </SettingsGroup>
  );
}
