/**
 * The general reminder editor (redesign §9f "Recordatorios v2").
 *
 * Controlled and switch-less: the on/off switch for this device is
 * NotificationsSection; this only says WHEN. The segmented control picks
 * "Días antes" (stepper 1-7 + a time) or "El mismo día" (just a time):
 * movements have a date, not an hour, so there is no "x horas antes", and a
 * notification preview under it follows every change.
 *
 * Not mounted here: Ajustes → Recordatorios mounts it and persists `value`
 * to settings.reminder (see docs/rediseno/changelog-fase-7.md).
 *
 * Switching modes keeps the other mode's fields, so going back and forth
 * never loses a choice. Same for the same-day radios: each remembers its
 * own number/time while another is selected.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Segmented } from '@/components/ui/Segmented';
import { Logo } from '@/components/ui/Logo';
import { formatMoney } from '@/domain/money/format';
import type { ReminderRule } from '@/domain/types';
import { useLanguage } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { DAYS_RANGE, clamp, clockParts, formatClock, reminderPreview, typedClock } from './reminderRuleText';

export interface ReminderRuleEditorProps {
  value: ReminderRule;
  onChange(v: ReminderRule): void;
}

const card: CSSProperties = {
  background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', overflow: 'hidden',
};
const row: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, minHeight: 54, padding: '8px 14px', borderTop: '1px solid var(--line)',
};
const stepButton: CSSProperties = {
  width: 30, height: 30, flex: 'none', borderRadius: 9, border: 'none',
  background: 'var(--surface-sunken)', color: 'var(--text)', fontSize: 'var(--fs-17)', cursor: 'pointer',
};
const groupTitle: CSSProperties = {
  margin: '22px 6px 8px', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-faint)',
};

function Stepper({ value, onLess, onMore, lessLabel, moreLabel, canLess, canMore, width = 28 }: {
  value: ReactNode; onLess: () => void; onMore: () => void; lessLabel: string; moreLabel: string;
  canLess: boolean; canMore: boolean; width?: number;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 'none', background: 'var(--paper)', borderRadius: 14, padding: 3 }}>
      <button type="button" aria-label={lessLabel} disabled={!canLess} onClick={onLess} style={{ ...stepButton, opacity: canLess ? 1 : 0.4 }}>−</button>
      <span aria-live="polite" className="figures" style={{ minWidth: width, textAlign: 'center', fontSize: 'var(--fs-15)', fontWeight: 700, color: 'var(--text)' }}>
        {value}
      </span>
      <button type="button" aria-label={moreLabel} disabled={!canMore} onClick={onMore} style={{ ...stepButton, opacity: canMore ? 1 : 0.4 }}>+</button>
    </div>
  );
}

/** The time, tapped to change it (Índigo §7): the button shows it, the panel under the row takes it typed. */
function TimeButton({ label, time, open, onToggle }: { label: string; time: string; open: boolean; onToggle: () => void }) {
  const { t, language } = useLanguage();
  const clock = formatClock(time, language);
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={t('reminderRule.changeTime').replace('{label}', label).replace('{time}', clock)}
      onClick={onToggle}
      className="figures"
      style={{
        flex: 'none', minWidth: 96, height: 36, padding: '0 12px', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit',
        fontSize: 'var(--fs-15)', fontWeight: 700, color: open ? 'var(--q10-text)' : 'var(--text)',
        border: `1px solid ${open ? 'var(--q10)' : 'transparent'}`, background: open ? 'var(--q10-soft)' : 'var(--paper)',
      }}
    >
      {clock}
    </button>
  );
}

function TimePanel({ time, onChange, onDone }: { time: string; onChange: (time: string) => void; onDone: () => void }) {
  const { t } = useLanguage();
  const parts = clockParts(time);
  const [text, setText] = useState(parts.text);
  const [pm, setPm] = useState(parts.pm);
  const [bad, setBad] = useState(false);
  const commit = (raw: string, isPm: boolean) => {
    const next = typedClock(raw, isPm);
    setBad(next === null);
    if (next !== null && next !== time) onChange(next);
    return next !== null;
  };
  return (
    <div style={{ padding: '4px 14px 14px', display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 5))}
          onBlur={() => commit(text, pm)}
          onKeyDown={(e) => { if (e.key === 'Enter' && commit(text, pm)) onDone(); }}
          inputMode="decimal"
          aria-label={t('reminderRule.typeTime')}
          placeholder="8:00"
          autoFocus
          className="figures"
          style={{
            width: 96, height: 40, boxSizing: 'border-box', borderRadius: 14, padding: '0 12px', fontSize: 'var(--fs-17)', fontWeight: 700,
            border: `1px solid ${bad ? 'var(--danger)' : 'var(--line-strong)'}`, background: 'var(--paper)', color: 'var(--text)', fontFamily: 'inherit',
          }}
        />
        <div style={{ flex: 1 }}>
          <Segmented
            inset
            label={t('reminderRule.amPm')}
            value={pm ? 'pm' : 'am'}
            onChange={(v) => { setPm(v === 'pm'); commit(text, v === 'pm'); }}
            options={[{ value: 'am', label: t('reminderRule.am') }, { value: 'pm', label: t('reminderRule.pm') }]}
          />
        </div>
      </div>
      {bad && <p role="alert" style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--danger-text)' }}>{t('reminderRule.timeInvalid')}</p>}
    </div>
  );
}

export function ReminderRuleEditor({ value, onChange }: ReminderRuleEditorProps) {
  const { t, language } = useLanguage();
  const fmt = (key: TextKey, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), t(key));
  const clock = (time: string) => formatClock(time, language);
  // Which time is being typed: the "A las" of Días antes or of El mismo día.
  const [editingTime, setEditingTime] = useState<'days' | 'at' | null>(null);

  // El mismo día is only a time. A rule saved with "1 hora antes" or "minutos
  // antes" (older versions) becomes the time it started counting from.
  const atTime = value.sameDay.kind === 'at' && typeof value.sameDay.value === 'string' ? value.sameDay.value : '09:00';
  useEffect(() => {
    if (value.mode === 'sameDay' && value.sameDay.kind !== 'at') onChange({ ...value, sameDay: { kind: 'at', value: '09:00' } });
  }, [value, onChange]);
  const setAt = (time: string) => onChange({ ...value, mode: 'sameDay', sameDay: { kind: 'at', value: time } });

  const days = Number.isFinite(value.days) ? value.days : DAYS_RANGE.min;
  const preview = reminderPreview(value);
  const concept = t('reminderRule.previewConcept');
  const headline = (() => {
    switch (preview.lead.kind) {
      case 'tomorrow': return fmt('reminderRule.dueTomorrow', { concept });
      case 'today': return fmt('reminderRule.dueToday', { concept });
      case 'inDays': return fmt('reminderRule.dueInDays', { concept, n: preview.lead.n });
      case 'inHours': return preview.lead.n === 1
        ? fmt('reminderRule.dueInOneHour', { concept })
        : fmt('reminderRule.dueInHours', { concept, n: preview.lead.n });
      case 'inMinutes': return fmt('reminderRule.dueInMinutes', { concept, n: preview.lead.n });
    }
  })();
  const previewBody = [formatMoney(100_000), t('reminderRule.previewCategory'), t('reminderRule.previewMethod')].join(' · ');
  const previewLine = `${headline} · ${previewBody}`;

  return (
    <div>
      <p style={groupTitle}>{t('reminderRule.when')}</p>
      <Segmented
        inset
        tall
        label={t('reminderRule.mode')}
        options={[
          { value: 'days', label: t('reminderRule.modeDays') },
          { value: 'sameDay', label: t('reminderRule.modeSameDay') },
        ]}
        value={value.mode}
        onChange={(mode) => onChange({ ...value, mode })}
      />

      <div style={{ ...card, marginTop: 10 }}>
        {value.mode === 'days' ? (
          <>
            <div style={{ ...row, borderTop: 'none' }}>
              <span style={{ flex: 1, fontSize: 'var(--fs-17)', color: 'var(--text)' }}>{t('reminderRule.daysBefore')}</span>
              <Stepper
                value={days}
                lessLabel={t('reminderRule.fewerDays')} moreLabel={t('reminderRule.moreDays')}
                canLess={days > DAYS_RANGE.min} canMore={days < DAYS_RANGE.max}
                onLess={() => onChange({ ...value, days: clamp(days - 1, DAYS_RANGE.min, DAYS_RANGE.max) })}
                onMore={() => onChange({ ...value, days: clamp(days + 1, DAYS_RANGE.min, DAYS_RANGE.max) })}
              />
            </div>
            <div style={row}>
              <span style={{ flex: 1, fontSize: 'var(--fs-17)', color: 'var(--text)' }}>{t('reminderRule.time')}</span>
              <TimeButton
                label={t('reminderRule.time')} time={value.time} open={editingTime === 'days'}
                onToggle={() => setEditingTime(editingTime === 'days' ? null : 'days')}
              />
            </div>
            {editingTime === 'days' && (
              <TimePanel time={value.time} onChange={(time) => onChange({ ...value, time })} onDone={() => setEditingTime(null)} />
            )}
          </>
        ) : (
          <>
            <div style={{ ...row, borderTop: 'none' }}>
              <span style={{ flex: 1, fontSize: 'var(--fs-17)', color: 'var(--text)' }}>{t('reminderRule.sameDayAt')}</span>
              <TimeButton
                label={t('reminderRule.sameDayAt')} time={atTime} open={editingTime === 'at'}
                onToggle={() => setEditingTime(editingTime === 'at' ? null : 'at')}
              />
            </div>
            {editingTime === 'at' && (
              <TimePanel time={atTime} onChange={setAt} onDone={() => setEditingTime(null)} />
            )}
          </>
        )}
      </div>

      {value.mode === 'sameDay' && (
        <p style={{ margin: '8px 6px 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('reminderRule.sameDayHint')}</p>
      )}

      <p style={groupTitle}>{t('reminderRule.preview')}</p>
      {/* A lock-screen notification, as it will arrive. */}
      <div
        role="img"
        aria-label={`${t('reminderRule.preview')}: ${previewLine}. ${fmt('reminderRule.arrivesAt', { time: clock(preview.at) })}`}
        style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 20, background: 'var(--surface-sunken)' }}
      >
        <Logo size={38} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
            <span style={{ fontWeight: 600, letterSpacing: '0.03em' }}>{t('reminderRule.appName')}</span>
            <span style={{ whiteSpace: 'nowrap' }}>{clock(preview.at)}</span>
          </div>
          <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-15)', fontWeight: 600, color: 'var(--text)' }}>{headline}</p>
          <p style={{ margin: 0, fontSize: 'var(--fs-15)', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>{previewBody}</p>
        </div>
      </div>
    </div>
  );
}
