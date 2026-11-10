/**
 * The general reminder editor (redesign §9f "Recordatorios v2").
 *
 * Controlled and switch-less: the on/off switch for this device is
 * NotificationsSection; this only says WHEN. The segmented control picks
 * "Días antes" (stepper 1-7 + a time in half-hour steps) or "El mismo día"
 * (1 hora antes · Horas antes · Minutos antes · A una hora exacta), and a
 * notification preview under it follows every change.
 *
 * Not mounted here: Ajustes → Recordatorios mounts it and persists `value`
 * to settings.reminder (see docs/rediseno/changelog-fase-7.md).
 *
 * Switching modes keeps the other mode's fields, so going back and forth
 * never loses a choice. Same for the same-day radios: each remembers its
 * own number/time while another is selected.
 */
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Segmented } from '@/components/ui/Segmented';
import { Logo } from '@/components/ui/Logo';
import { formatMoney } from '@/domain/money/format';
import type { ReminderRule } from '@/domain/types';
import { useLanguage } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import {
  DAYS_RANGE, HOURS_RANGE, MINUTES_RANGE, clamp, clockParts, formatClock, reminderPreview, sameDayOption, typedClock,
  type SameDayOption,
} from './reminderRuleText';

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
  background: 'var(--surface-sunken)', color: 'var(--text)', fontSize: 17, cursor: 'pointer',
};
const groupTitle: CSSProperties = {
  margin: '22px 6px 8px', fontSize: 13, fontWeight: 600, color: 'var(--text-faint)',
};

function Stepper({ value, onLess, onMore, lessLabel, moreLabel, canLess, canMore, width = 28 }: {
  value: ReactNode; onLess: () => void; onMore: () => void; lessLabel: string; moreLabel: string;
  canLess: boolean; canMore: boolean; width?: number;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 'none', background: 'var(--paper)', borderRadius: 14, padding: 3 }}>
      <button type="button" aria-label={lessLabel} disabled={!canLess} onClick={onLess} style={{ ...stepButton, opacity: canLess ? 1 : 0.4 }}>−</button>
      <span aria-live="polite" className="figures" style={{ minWidth: width, textAlign: 'center', fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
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
        fontSize: 15, fontWeight: 700, color: open ? 'var(--q10-text)' : 'var(--text)',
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
            width: 96, height: 40, boxSizing: 'border-box', borderRadius: 14, padding: '0 12px', fontSize: 17, fontWeight: 700,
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
      {bad && <p role="alert" style={{ margin: 0, fontSize: 12, color: 'var(--danger-text)' }}>{t('reminderRule.timeInvalid')}</p>}
    </div>
  );
}

export function ReminderRuleEditor({ value, onChange }: ReminderRuleEditorProps) {
  const { t, language } = useLanguage();
  const fmt = (key: TextKey, vars: Record<string, string | number>) =>
    Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), t(key));
  const clock = (time: string) => formatClock(time, language);
  const groupName = useId();
  // Which time is being typed: the "A las" of Días antes, or "A una hora exacta".
  const [editingTime, setEditingTime] = useState<'days' | 'at' | null>(null);

  // The selected radio shows what `value` says (it can change from outside,
  // e.g. settings loading after mount); the others show what they held the
  // last time they were chosen, or the §9f defaults.
  const option = sameDayOption(value);
  const { kind: currentKind, value: currentValue } = value.sameDay;
  const [heldHours, setHours] = useState(2);
  const [heldMinutes, setMinutes] = useState(30);
  const [heldAt, setAtTime] = useState('08:00');
  const hours = option === 'hours' && typeof currentValue === 'number'
    ? clamp(currentValue, HOURS_RANGE.min, HOURS_RANGE.max) : heldHours;
  const minutes = currentKind === 'minutes' && typeof currentValue === 'number'
    ? clamp(currentValue, MINUTES_RANGE.min, MINUTES_RANGE.max) : heldMinutes;
  const atTime = currentKind === 'at' && typeof currentValue === 'string' ? currentValue : heldAt;

  const setSameDay = (sameDay: ReminderRule['sameDay']) => onChange({ ...value, mode: 'sameDay', sameDay });
  const choose = (o: SameDayOption) => {
    if (o === 'oneHour') setSameDay({ kind: 'hours', value: 1 });
    if (o === 'hours') setSameDay({ kind: 'hours', value: hours });
    if (o === 'minutes') setSameDay({ kind: 'minutes', value: minutes });
    if (o === 'at') setSameDay({ kind: 'at', value: atTime });
  };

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

  const radio = (o: SameDayOption, label: string, control?: ReactNode) => {
    const id = `${groupName}-${o}`;
    const on = value.mode === 'sameDay' && option === o;
    return (
      <div key={o} style={{ ...row, borderTop: o === 'oneHour' ? 'none' : row.borderTop }}>
        {/* A real radio, drawn as the prototype's ring (22px, 10px dot). */}
        <span style={{ position: 'relative', width: 22, height: 22, flex: 'none' }}>
          <input
            id={id} type="radio" name={groupName} checked={on}
            onChange={() => choose(o)}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' }}
          />
          <span
            aria-hidden
            style={{
              width: 22, height: 22, borderRadius: 999, display: 'grid', placeItems: 'center', pointerEvents: 'none',
              border: `2px solid ${on ? 'var(--q10)' : 'var(--handle)'}`,
            }}
          >
            <span style={{ width: 10, height: 10, borderRadius: 5, background: on ? 'var(--q10)' : 'transparent' }} />
          </span>
        </span>
        <label htmlFor={id} style={{ flex: 1, fontSize: 17, color: 'var(--text)', cursor: 'pointer', padding: '6px 0' }}>
          {label}
        </label>
        {control}
      </div>
    );
  };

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
              <span style={{ flex: 1, fontSize: 17, color: 'var(--text)' }}>{t('reminderRule.daysBefore')}</span>
              <Stepper
                value={days}
                lessLabel={t('reminderRule.fewerDays')} moreLabel={t('reminderRule.moreDays')}
                canLess={days > DAYS_RANGE.min} canMore={days < DAYS_RANGE.max}
                onLess={() => onChange({ ...value, days: clamp(days - 1, DAYS_RANGE.min, DAYS_RANGE.max) })}
                onMore={() => onChange({ ...value, days: clamp(days + 1, DAYS_RANGE.min, DAYS_RANGE.max) })}
              />
            </div>
            <div style={row}>
              <span style={{ flex: 1, fontSize: 17, color: 'var(--text)' }}>{t('reminderRule.time')}</span>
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
          <div role="radiogroup" aria-label={t('reminderRule.sameDayOptions')}>
            {radio('oneHour', t('reminderRule.oneHour'))}
            {radio('hours', t('reminderRule.hoursBefore'), (
              <Stepper
                value={hours} width={64}
                lessLabel={t('reminderRule.fewerHours')} moreLabel={t('reminderRule.moreHours')}
                canLess={hours > HOURS_RANGE.min} canMore={hours < HOURS_RANGE.max}
                onLess={() => { const n = clamp(hours - 1, HOURS_RANGE.min, HOURS_RANGE.max); setHours(n); setSameDay({ kind: 'hours', value: n }); }}
                onMore={() => { const n = clamp(hours + 1, HOURS_RANGE.min, HOURS_RANGE.max); setHours(n); setSameDay({ kind: 'hours', value: n }); }}
              />
            ))}
            {radio('minutes', t('reminderRule.minutesBefore'), (
              <Stepper
                value={minutes} width={64}
                lessLabel={t('reminderRule.fewerMinutes')} moreLabel={t('reminderRule.moreMinutes')}
                canLess={minutes > MINUTES_RANGE.min} canMore={minutes < MINUTES_RANGE.max}
                onLess={() => { const n = clamp(minutes - MINUTES_RANGE.step, MINUTES_RANGE.min, MINUTES_RANGE.max); setMinutes(n); setSameDay({ kind: 'minutes', value: n }); }}
                onMore={() => { const n = clamp(minutes + MINUTES_RANGE.step, MINUTES_RANGE.min, MINUTES_RANGE.max); setMinutes(n); setSameDay({ kind: 'minutes', value: n }); }}
              />
            ))}
            {radio('at', t('reminderRule.atTime'), (
              <TimeButton
                label={t('reminderRule.atTime')} time={atTime} open={editingTime === 'at'}
                onToggle={() => { if (option !== 'at' || value.mode !== 'sameDay') choose('at'); setEditingTime(editingTime === 'at' ? null : 'at'); }}
              />
            ))}
            {editingTime === 'at' && (
              <TimePanel
                time={atTime}
                onChange={(v) => { setAtTime(v); setSameDay({ kind: 'at', value: v }); }}
                onDone={() => setEditingTime(null)}
              />
            )}
          </div>
        )}
      </div>

      {value.mode === 'sameDay' && (
        <p style={{ margin: '8px 6px 0', fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('reminderRule.sameDayHint')}</p>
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
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
            <span style={{ fontWeight: 600, letterSpacing: '0.03em' }}>{t('reminderRule.appName')}</span>
            <span style={{ whiteSpace: 'nowrap' }}>{clock(preview.at)}</span>
          </div>
          <p style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>{headline}</p>
          <p style={{ margin: 0, fontSize: 15, color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>{previewBody}</p>
        </div>
      </div>
    </div>
  );
}
