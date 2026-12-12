import { payDaysOf } from '@/domain/period/period';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { Segmented } from '@/components/ui/Segmented';
import { monthName } from '@/components/ui/MonthNav';
import { localRepository } from '@/data/local/localRepository';
import { useT } from '@/i18n/language';
import { monthFromLabel, payPeriodLabel } from '@/i18n/periodLabels';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';
import { ControlRow, SettingsGroup, card, groupTitle, noteStyle, useSettingsBack } from './ui';
import { showToast } from '@/components/ui/Toast';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { payPreview } from './payPreview';
import { PayShiftPicker } from './PayShiftPicker';

/** Two pay days need at least a day between them: pago1 + 2 ≤ pago2. */
const MIN_GAP = 2;

/**
 * Cómo te pagan (redesign §9d): once or twice a month and on which days.
 * Everything else — periods, groups, "te queda" — hangs from this, so a
 * 30-day preview shows how this month splits before leaving the screen.
 */
export function PayDaysScreen() {
  const t = useT();
  const back = useSettingsBack();
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  if (!settings) return null;

  const twice = settings.payDays.length > 1;
  const pay1 = settings.payDays[0] ?? (twice ? 10 : 1);
  const pay2 = settings.payDays[1] ?? 25;
  const daysText = (days: number[]) => (days.length > 1
    ? fill(t('cf.daysTwo'), { a: days[0]!, b: days[1]! })
    : fill(t('cf.daysOne'), { a: days[0] ?? 1 }));
  // Every period hangs from these days: asked first (DIALOGOS.md 2i).
  const save = async (payDays: number[]): Promise<boolean> => {
    const ok = await confirmAction({
      tone: 'q25',
      title: t('cf.payDaysTitle'),
      body: t('cf.payDaysBody'),
      rows: [{ label: t('cf.now'), value: daysText(settings.payDays) }, { label: t('cf.new'), value: daysText(payDays) }],
      confirmLabel: t('cf.payDaysChange'),
    });
    if (ok) await localRepository.saveSettings({ ...settings, payDays });
    return ok;
  };

  const [year, month] = todayISO().split('-').map(Number) as [number, number];
  const preview = payPreview(year, month, payDaysOf(settings));
  const colorOf = (index: number) => (twice && index === 2 ? 'var(--q25)' : 'var(--period-10)');
  const monthLabel = monthName(month);

  function periodLabel(startDay: number): string {
    if (twice) return `${payPeriodLabel()} ${startDay}`;
    return startDay === 1 ? monthLabel : `${monthFromLabel()} ${startDay}`;
  }

  return (
    <Screen title={t('settings.howYouGetPaid')} subtitle={t('set.payIntro')} back={back}>
      <Segmented
        tall
        label={t('settings.moneyComesIn')}
        value={twice ? 'two' : 'one'}
        onChange={(v) => {
          if ((v === 'two') === twice) return;
          // Monthly starts on day 1, the calendar month: inheriting the
          // first pay day would shift the month without being asked to.
          void save(v === 'two' ? [10, 25] : [1]);
        }}
        options={[
          { value: 'two', label: t('settings.twiceAMonth') },
          { value: 'one', label: t('settings.onceAMonth') },
        ]}
      />

      {/* Índigo §7: the days are typed (1–31). One that collides with the
          other is moved to the nearest valid day, and the screen says so. */}
      <SettingsGroup style={{ marginTop: 14 }}>
        {twice ? (
          <ControlRow label={t('set.firstPay')} dot="var(--q10)" badge={String(pay1)}>
            <DayField label={t('set.firstPay')} value={pay1} min={1} max={pay2 - MIN_GAP} onChange={(v) => save([v, pay2])} />
          </ControlRow>
        ) : (
          <ControlRow label={t('settings.monthStartsOn')} dot="var(--q10)" badge={String(pay1)}>
            <DayField label={t('settings.monthStartsOn')} value={pay1} min={1} max={31} onChange={(v) => save([v])} />
          </ControlRow>
        )}
        {twice && (
          <ControlRow label={t('set.secondPay')} dot="var(--q25)" badge={String(pay2)}>
            <DayField label={t('set.secondPay')} value={pay2} min={pay1 + MIN_GAP} max={31} onChange={(v) => save([pay1, v])} />
          </ControlRow>
        )}
      </SettingsGroup>

      <div style={{ margin: '18px 6px 0' }}>
        <PayShiftPicker
          value={settings.payDayShift ?? 'same'}
          onChange={(payDayShift) => void localRepository.saveSettings({ ...settings, payDayShift })}
        />
      </div>

      <div style={{ margin: '24px 16px 7px' }}>
        <h2 style={groupTitle}>
          {fill(t('set.previewOf'), { month: monthLabel })}
        </h2>
      </div>
      <div style={{ ...card, padding: 16 }}>
        <div aria-hidden style={{ display: 'flex', gap: 2, height: 28 }}>
          {preview.days.map((d, i) => (
            <span
              key={i}
              title={String(d.day)}
              style={{
                flex: 1, borderRadius: 3, background: colorOf(d.index),
                opacity: !twice && d.fromPrevMonth ? 0.4 : 1,
              }}
            />
          ))}
        </div>
        <div aria-hidden style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', marginTop: 6 }}>
          <span>1</span><span>15</span><span>30</span>
        </div>
        <ul style={{ listStyle: 'none', padding: 0, margin: '14px 0 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {preview.periods.map((p) => (
            <li key={p.index} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: colorOf(p.index), flex: 'none' }} />
              <span style={{ flex: 1, fontWeight: 600, fontSize: 'var(--fs-15)', whiteSpace: 'nowrap' }}>{periodLabel(settings.payDays[p.index - 1] ?? p.startDay)}</span>
              <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', textAlign: 'right' }}>
                {fill(t(p.endsNextMonth ? 'set.rangeNextMonth' : 'set.rangeSameMonth'), { from: p.startDay, to: p.endDay })}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p style={{ ...noteStyle, fontSize: 'var(--text-sm)', lineHeight: 1.5 }}>
        {/* With two pay days, the prototype's concrete example on this month's dates. */}
        {settings.payDays.length === 2
          ? fill(t('set.payCrossNoteTwo'), { next: monthName((month % 12) + 1), day: settings.payDays[1]!, month: monthLabel })
          : t('set.payCrossNote')}
      </p>
    </Screen>
  );
}

/** A day of the month, typed. Out of range it's moved to the closest valid day. */
function DayField({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => Promise<boolean>;
}) {
  const t = useT();
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  function commit() {
    const n = Number(text);
    if (!text.trim() || !Number.isFinite(n)) { setText(String(value)); return; }
    const typed = Math.round(n);
    const next = Math.min(max, Math.max(min, typed));
    setText(String(next));
    // Moved because it collided with the other pay day: say why.
    if (next !== typed && typed >= 1 && typed <= 31) showToast(fill(t('set.payDayAdjusted'), { day: next }));
    // Cancelled: the field goes back to the saved day.
    if (next !== value) void onChange(next).then((ok) => { if (!ok) setText(String(value)); });
  }
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value.slice(0, 2))}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      className="figures"
      style={{
        width: 64, height: 38, boxSizing: 'border-box', borderRadius: 14, textAlign: 'center', fontSize: 'var(--fs-17)', fontWeight: 600,
        border: '1px solid var(--line-strong)', background: 'var(--paper)', color: 'var(--text)', fontFamily: 'inherit', flex: 'none',
      }}
    />
  );
}
