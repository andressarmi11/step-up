/**
 * "+ Crear gráfico propio" (Índigo §5.2, E3): three steps under a preview
 * that stays put. 1 Datos, 2 Cómo (type, grouping and, for "Lo que yo
 * elija", the series), 3 Nombre. The new chart goes in second place.
 */
import { useState } from 'react';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import type { ChartSpec } from './chartSpec';
import { BottomSheet, inputLabel, PreviewBox, primary, SpecFields, type Preview } from './ChartEditor';
import { SeriesChart } from './SeriesChart';
import { confirmAction } from '@/components/ui/ConfirmSheet';

type DataChoice = 'incomeExpense' | 'saving' | 'expense' | 'custom';

const PRESETS: Record<DataChoice, ChartSpec> = {
  incomeExpense: { kind: 'bar', series: ['income', 'expense'], group: 'month', count: 6 },
  saving: { kind: 'line', series: ['saving'], group: 'month', count: 12 },
  expense: { kind: 'bar', series: ['expense'], group: 'month', count: 6 },
  custom: { kind: 'combo', series: ['income', 'expense'], group: 'month', count: 6 },
};

export function ChartWizard({ preview, onCreate, onClose }: {
  preview: Preview; onCreate: (spec: ChartSpec) => void; onClose: () => void;
}) {
  const t = useT();
  const [step, setStep] = useState(1);
  const [data, setData] = useState<DataChoice>('incomeExpense');
  const [spec, setSpec] = useState<ChartSpec>(PRESETS.incomeExpense);
  const [name, setName] = useState('');
  const shown = preview(spec);
  const pick = (d: DataChoice) => { setData(d); setSpec(PRESETS[d]); };
  const stepName = t(`wizard.step${step}` as TextKey);
  // Past the first step, or with a name typed, closing loses work (DIALOGOS.md 1d).
  const close = async () => {
    if ((step > 1 || name.trim()) && !(await confirmAction({
      variant: 'center', tone: 'neg', title: t('cf.leaveTitle'), body: t('cf.leaveChart'),
      cancelLabel: t('cf.keepEditing'), confirmLabel: t('cf.leave'),
    }))) return;
    onClose();
  };

  return (
    <BottomSheet label={t('wizard.title')} title={t('wizard.title')} subtitle={`${fill(t('wizard.step'), { n: step })} · ${stepName}`} onClose={() => void close()}>
      <PreviewBox>
        <SeriesChart compact spec={spec} buckets={shown.buckets} values={shown.values} />
      </PreviewBox>

      {step === 1 && (
        <div role="radiogroup" aria-label={t('wizard.step1')} style={{ display: 'grid', gap: 8, marginTop: 16 }}>
          {(Object.keys(PRESETS) as DataChoice[]).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={data === d}
              onClick={() => pick(d)}
              style={{
                height: 48, padding: '0 16px', borderRadius: 14, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
                fontSize: 'var(--fs-15)', fontWeight: 600, color: 'var(--text)',
                border: `1px solid ${data === d ? 'var(--q10)' : 'var(--line-strong)'}`,
                background: data === d ? 'var(--q10-soft)' : 'none',
              }}
            >
              {t(`wizard.data.${d}` as TextKey)}
            </button>
          ))}
        </div>
      )}
      {step === 2 && <SpecFields spec={spec} onChange={setSpec} series={data === 'custom'} />}
      {step === 3 && (
        <label style={{ display: 'block', marginTop: 16 }}>
          <span style={inputLabel}>{t('wizard.nameLabel')}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 40))}
            placeholder={t('wizard.namePlaceholder')}
            style={{
              width: '100%', boxSizing: 'border-box', height: 48, marginTop: 8, padding: '0 14px', borderRadius: 14, fontSize: 'var(--fs-17)',
              border: '1px solid var(--line-strong)', background: 'var(--paper)', color: 'var(--text)', fontFamily: 'inherit',
            }}
          />
        </label>
      )}

      <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
        {step > 1 && (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            style={{ ...primary, flex: 'none', width: 110, background: 'var(--surface-sunken)', color: 'var(--text)' }}
          >
            {t('wizard.back')}
          </button>
        )}
        {step < 3 ? (
          <button type="button" onClick={() => setStep(step + 1)} style={primary}>{t('wizard.next')}</button>
        ) : (
          <button
            type="button"
            disabled={!name.trim()}
            onClick={() => onCreate({ ...spec, name: name.trim() })}
            style={{ ...primary, opacity: name.trim() ? 1 : 0.45, cursor: name.trim() ? 'pointer' : 'default' }}
          >
            {t('wizard.create')}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
