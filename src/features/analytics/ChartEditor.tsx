/**
 * Editing a drawn chart (Índigo §5.1, E1): a sheet with a live preview and
 * Tipo, Qué mostrar (at least one), Agrupar por and Periodo. Every change
 * is saved at once. "Restablecer el original" on the ones that come with
 * the app, "Eliminar gráfico" on one's own.
 */
import type { ReactNode } from 'react';
import { IconX } from '@tabler/icons-react';
import { Segmented } from '@/components/ui/Segmented';
import { useDialogo } from '@/components/ui/useDialogo';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import type { Bucket, SeriesValues } from './chartSeries';
import {
  CHART_GROUPS, CHART_KINDS, PERIODS, SERIES_KEYS, toggleSeries, withGroup, type ChartSpec,
} from './chartSpec';
import { SERIES_COLOR, SeriesChart } from './SeriesChart';

export type Preview = (spec: ChartSpec) => { buckets: Bucket[]; values: SeriesValues };

export function ChartEditor({ title, spec, preview, onChange, onReset, onDelete, onClose }: {
  title: string; spec: ChartSpec; preview: Preview;
  onChange: (spec: ChartSpec) => void;
  /** Only on the charts that come with the app. */
  onReset?: () => void;
  /** Only on one's own. */
  onDelete?: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const data = preview(spec);
  return (
    <BottomSheet label={fill(t('chart.edit'), { title })} title={t('chart.editTitle')} subtitle={title} onClose={onClose}>
      <PreviewBox>
        <SeriesChart compact spec={spec} buckets={data.buckets} values={data.values} />
      </PreviewBox>
      <SpecFields spec={spec} onChange={onChange} />
      {onReset && <SheetButton onClick={onReset}>{t('chart.reset')}</SheetButton>}
      {onDelete && <SheetButton danger onClick={onDelete}>{t('chart.delete')}</SheetButton>}
      <button type="button" onClick={onClose} style={{ ...primary, marginTop: 14 }}>{t('chart.done')}</button>
    </BottomSheet>
  );
}

/** Tipo, Qué mostrar, Agrupar por and Periodo; Qué mostrar can be left out (the wizard's fixed data). */
export function SpecFields({ spec, onChange, series = true }: { spec: ChartSpec; onChange: (s: ChartSpec) => void; series?: boolean }) {
  const t = useT();
  return (
    <>
      <Label>{t('chart.type')}</Label>
      <Segmented
        inset
        label={t('chart.type')}
        value={spec.kind}
        onChange={(kind) => onChange({ ...spec, kind })}
        options={CHART_KINDS.map((k) => ({ value: k, label: t(`chart.kind.${k}` as TextKey) }))}
      />
      {series && (
        <>
          <Label>{t('chart.show')}</Label>
          <div role="group" aria-label={t('chart.show')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {SERIES_KEYS.map((s) => {
              const on = spec.series.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  className="chip"
                  data-active={on || undefined}
                  onClick={() => onChange(toggleSeries(spec, s))}
                >
                  <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: SERIES_COLOR[s] }} />
                  {t(`chart.series.${s}` as TextKey)}
                </button>
              );
            })}
          </div>
        </>
      )}
      <Label>{t('chart.groupBy')}</Label>
      <Segmented
        inset
        label={t('chart.groupBy')}
        value={spec.group}
        onChange={(g) => onChange(withGroup(spec, g))}
        options={CHART_GROUPS.map((g) => ({ value: g, label: t(`chart.group.${g}` as TextKey) }))}
      />
      <Label>{t('chart.period')}</Label>
      <div role="group" aria-label={t('chart.period')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {PERIODS[spec.group].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={spec.count === n}
            className="chip"
            data-active={spec.count === n || undefined}
            onClick={() => onChange({ ...spec, count: n })}
          >
            {fill(t(`chart.period.${spec.group}` as TextKey), { n })}
          </button>
        ))}
      </div>
    </>
  );
}

export function BottomSheet({ label, title, subtitle, onClose, children }: {
  label: string; title: string; subtitle?: string; onClose: () => void; children: ReactNode;
}) {
  const t = useT();
  const ref = useDialogo<HTMLDivElement>(onClose);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 70, background: 'color-mix(in srgb, black 40%, transparent)',
        display: 'flex', alignItems: 'flex-end', animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
      }}
    >
      <div data-sheet
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface)', borderRadius: '28px 28px 0 0',
          padding: '10px 20px calc(var(--safe-bottom) + 20px)', maxHeight: '90dvh', overflowY: 'auto', boxSizing: 'border-box',
          animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <div style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--handle)', margin: '0 auto 12px' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 700, fontSize: 19 }}>{title}</span>
            {subtitle && <span style={{ display: 'block', fontSize: 13, color: 'var(--text-muted)' }}>{subtitle}</span>}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('action.close')}
            style={{ width: 30, height: 30, borderRadius: 15, border: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', color: 'var(--text-muted)', cursor: 'pointer', flex: 'none' }}
          >
            <IconX size={15} stroke={2} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PreviewBox({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div aria-label={t('chart.preview')} role="group" style={{ marginTop: 14, padding: '14px 12px 8px', borderRadius: 16, background: 'var(--paper)' }}>
      {children}
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div style={{ margin: '16px 2px 8px', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>{children}</div>;
}

function SheetButton({ onClick, danger = false, children }: { onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: '100%', height: 44, marginTop: 16, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none',
        color: danger ? 'var(--danger-text)' : 'var(--text-muted)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
      }}
    >
      {children}
    </button>
  );
}

export const primary: React.CSSProperties = {
  width: '100%', height: 50, borderRadius: 16, border: 'none', background: 'var(--q10)', color: 'var(--on-accent)',
  fontWeight: 700, fontSize: 16, cursor: 'pointer', fontFamily: 'inherit',
};

export const inputLabel: React.CSSProperties = { display: 'block', margin: '0 2px', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' };
