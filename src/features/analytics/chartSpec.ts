/**
 * How a series chart is drawn (Índigo §5.1): bars, a line or both, which
 * money it shows, grouped by day, week or month, and how far back.
 */
export type SeriesKey = 'income' | 'expense' | 'saving' | 'balance';
export type ChartKind = 'bar' | 'line' | 'combo';
export type ChartGroup = 'day' | 'week' | 'month';

export interface ChartSpec {
  kind: ChartKind;
  series: SeriesKey[];
  group: ChartGroup;
  /** How many days, weeks or months. */
  count: number;
  /** Only on one's own charts. */
  name?: string;
}

export const SERIES_KEYS: SeriesKey[] = ['income', 'expense', 'saving', 'balance'];
export const CHART_KINDS: ChartKind[] = ['bar', 'line', 'combo'];
export const CHART_GROUPS: ChartGroup[] = ['day', 'week', 'month'];

/** The periods each grouping offers: 14 days, 8 weeks, 6 or 12 months. */
export const PERIODS: Record<ChartGroup, number[]> = { day: [14], week: [8], month: [6, 12] };

export const BUILTIN_SPECS = {
  'income-vs-expenses': { kind: 'bar', series: ['income', 'expense'], group: 'month', count: 6 },
  'spend-trend': { kind: 'line', series: ['expense'], group: 'month', count: 6 },
  'daily-spend': { kind: 'bar', series: ['expense'], group: 'day', count: 14 },
  'savings-accumulated': { kind: 'line', series: ['saving'], group: 'month', count: 12 },
} satisfies Record<string, ChartSpec>;

/** Changing the grouping keeps the period when it still fits, else its first one. */
export function withGroup(spec: ChartSpec, group: ChartGroup): ChartSpec {
  return { ...spec, group, count: PERIODS[group].includes(spec.count) ? spec.count : PERIODS[group][0]! };
}

/** Turns a series on or off; the last one stays on. Kept in the canonical order. */
export function toggleSeries(spec: ChartSpec, key: SeriesKey): ChartSpec {
  const on = spec.series.includes(key);
  if (on && spec.series.length === 1) return spec;
  const next = on ? spec.series.filter((s) => s !== key) : [...spec.series, key];
  return { ...spec, series: SERIES_KEYS.filter((s) => next.includes(s)) };
}

/** What's read back from storage: anything malformed is dropped. */
export function cleanSpec(raw: unknown): ChartSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!CHART_KINDS.includes(r.kind as ChartKind) || !CHART_GROUPS.includes(r.group as ChartGroup)) return null;
  const series = Array.isArray(r.series) ? SERIES_KEYS.filter((s) => (r.series as unknown[]).includes(s)) : [];
  if (series.length === 0) return null;
  const group = r.group as ChartGroup;
  const count = PERIODS[group].includes(r.count as number) ? (r.count as number) : PERIODS[group][0]!;
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 40) : undefined;
  return { kind: r.kind as ChartKind, series, group, count, ...(name ? { name } : {}) };
}
