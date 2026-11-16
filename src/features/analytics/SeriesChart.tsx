/**
 * A drawn chart (Índigo §5): bars, a line or both (in Combinado the first
 * series is bars, the rest lines), the value over each bar or at the end
 * of each line, a summary row (each series' average and the highest) and
 * one reading line. Tapping or hovering a column or point highlights it
 * and spells it out underneath. Hand-made SVG, no chart library.
 */
import { useState } from 'react';
import { monthName } from '@/components/ui/MonthNav';
import { formatMoney } from '@/domain/money/format';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { average, changePct, type Bucket, type SeriesValues } from './chartSeries';
import type { ChartGroup, ChartSpec, SeriesKey } from './chartSpec';
import { shortAmount } from './shortAmount';

export const SERIES_COLOR: Record<SeriesKey, string> = {
  income: 'var(--positive)',
  expense: 'var(--danger)',
  saving: 'var(--q10)',
  balance: 'var(--cat-suscripciones)',
};

export function seriesName(t: (k: TextKey) => string, s: SeriesKey): string {
  return t(`chart.series.${s}` as TextKey);
}

/** Under the column ("Sep", "8") and in sentences ("Septiembre", "Día 8"). */
export function bucketLabels(t: (k: TextKey) => string, group: ChartGroup, b: Bucket): { short: string; full: string } {
  if (group === 'month') return { short: monthName(b.month).slice(0, 3), full: monthName(b.month) };
  if (group === 'day') return { short: String(b.day), full: fill(t('chart.dayLabel'), { n: b.day }) };
  const date = shortDay(b.from);
  return { short: date, full: fill(t('chart.weekLabel'), { date }) };
}

const W = 320;
const H = 150;
const TOP = 16;
const BOTTOM = 18;

export function SeriesChart({ spec, buckets, values, compact = false }: {
  spec: ChartSpec; buckets: Bucket[]; values: SeriesValues;
  /** The thumbnails and the editor's preview: the drawing alone, not interactive. */
  compact?: boolean;
}) {
  const t = useT();
  const [sel, setSel] = useState<number | null>(null);
  const n = buckets.length;
  const series = spec.series;
  const barSeries = spec.kind === 'bar' ? series : spec.kind === 'combo' ? series.slice(0, 1) : [];
  const lineSeries = series.filter((s) => !barSeries.includes(s));
  const all = series.flatMap((s) => values[s]);
  const max = Math.max(0, ...all);
  const min = Math.min(0, ...all);
  const span = max - min || 1;
  const plotH = H - TOP - BOTTOM;
  const y = (v: number) => TOP + ((max - v) / span) * plotH;
  const slot = W / Math.max(1, n);
  const barW = Math.min(22, (slot * 0.72) / Math.max(1, barSeries.length));
  const cx = (i: number) => slot * i + slot / 2;
  const labels = buckets.map((b) => bucketLabels(t, spec.group, b));
  const everyX = Math.ceil(n / 7);
  const barLabels = !compact && n * barSeries.length <= 12;

  const detail = sel !== null && (() => {
    const parts = series.map((s) => `${seriesName(t, s)} ${formatMoney(values[s][sel] ?? 0)}`);
    if (series.includes('income') && series.includes('expense') && !series.includes('balance')) {
      parts.push(`${t('chart.left')} ${formatMoney((values.income[sel] ?? 0) - (values.expense[sel] ?? 0))}`);
    }
    return `${labels[sel]!.full}: ${parts.join(' · ')}`;
  })();

  const lead = series[0]!;
  const leadValues = values[lead];
  const last = leadValues[n - 1] ?? 0;
  const pct = changePct(leadValues);
  const readVars = {
    series: seriesName(t, lead), label: labels[n - 1]?.full ?? '', amount: shortAmount(last),
    pct: Math.abs(pct ?? 0), prev: labels[n - 2]?.full ?? '',
  };
  const reading = pct === null ? fill(t('chart.readOnly'), readVars)
    : fill(t(pct > 0 ? 'chart.readMore' : pct < 0 ? 'chart.readLess' : 'chart.readSame'), readVars);
  const maxAt = leadValues.reduce((best, v, i) => (v > (leadValues[best] ?? -Infinity) ? i : best), 0);

  const svg = (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      aria-label={reading}
      style={{ display: 'block', overflow: 'visible' }}
      onPointerLeave={compact ? undefined : () => setSel(null)}
    >
      <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeWidth={1} />
      {barSeries.map((s, k) => values[s].map((v, i) => {
        const x = cx(i) - (barW * barSeries.length) / 2 + k * barW;
        const top = Math.min(y(v), y(0));
        const h = Math.max(1, Math.abs(y(v) - y(0)));
        return (
          <g key={`${s}-${i}`} opacity={sel === null || sel === i ? 1 : 0.4}>
            <rect x={x + 1} y={top} width={Math.max(2, barW - 2)} height={h} rx={3} fill={SERIES_COLOR[s]} />
            {barLabels && v !== 0 && (
              <text x={x + barW / 2} y={top - 4} textAnchor="middle" fontSize={8} fill="var(--text-muted)" className="figures">{shortAmount(v)}</text>
            )}
          </g>
        );
      }))}
      {lineSeries.map((s) => {
        const pts = values[s].map((v, i) => `${cx(i)},${y(v)}`).join(' ');
        const lastV = values[s][n - 1] ?? 0;
        return (
          <g key={s}>
            <polyline points={pts} fill="none" stroke={SERIES_COLOR[s]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {values[s].map((v, i) => (
              <circle key={i} cx={cx(i)} cy={y(v)} r={sel === i || i === n - 1 ? 3.5 : 2} fill={SERIES_COLOR[s]} />
            ))}
            {!compact && (
              <text x={cx(n - 1)} y={y(lastV) - 7} textAnchor="end" fontSize={9} fontWeight={700} fill="var(--text)" className="figures">{shortAmount(lastV)}</text>
            )}
          </g>
        );
      })}
      {labels.map((l, i) => ((n - 1 - i) % everyX === 0) && (
        <text key={i} x={cx(i)} y={H - 4} textAnchor="middle" fontSize={9} fill={sel === i ? 'var(--text)' : 'var(--text-faint)'}>{l.short}</text>
      ))}
      {!compact && buckets.map((_, i) => (
        <rect
          key={i}
          x={slot * i}
          y={0}
          width={slot}
          height={H}
          fill="transparent"
          role="button"
          tabIndex={0}
          aria-label={fill(t('chart.pointLabel'), { label: labels[i]!.full })}
          onPointerEnter={() => setSel(i)}
          onClick={() => setSel(i)}
          onFocus={() => setSel(i)}
          style={{ cursor: 'pointer', outline: 'none' }}
        />
      ))}
    </svg>
  );
  if (compact) return svg;

  return (
    <div>
      {series.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginBottom: 8, fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
          {series.map((s) => (
            <span key={s} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: SERIES_COLOR[s] }} />{seriesName(t, s)}
            </span>
          ))}
        </div>
      )}
      {svg}
      <p data-testid="chart-detail" className="figures" style={{ margin: '8px 0 0', minHeight: 18, fontSize: 'var(--fs-13)', fontWeight: 600, color: detail ? 'var(--text)' : 'var(--text-faint)' }}>
        {detail || t('chart.hint')}
      </p>
      <div className="figures" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 8, fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
        {series.map((s) => (
          <span key={s}>{fill(t('chart.avg'), { series: seriesName(t, s).toLowerCase(), amount: formatMoney(average(values[s])) })}</span>
        ))}
        {n > 0 && <span>{fill(t('chart.max'), { amount: formatMoney(leadValues[maxAt] ?? 0), label: labels[maxAt]!.short })}</span>}
      </div>
      <p data-testid="chart-reading" style={{ margin: '6px 0 0', fontSize: 'var(--fs-13)', color: 'var(--text)' }}>{reading}</p>
    </div>
  );
}
