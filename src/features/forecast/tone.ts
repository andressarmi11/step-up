import type { ForecastVerdict, Verdict } from '@/domain/period/forecast';

/** A verdict's colours: always next to its words, never the only sign. */
export interface Tone { soft: string; text: string }

const OK: Tone = { soft: 'var(--positive-soft)', text: 'var(--positive-text)' };
const TIGHT: Tone = { soft: 'var(--warning-soft)', text: 'var(--warning-text)' };
const NO: Tone = { soft: 'var(--danger-soft)', text: 'var(--danger-text)' };
const NONE: Tone = { soft: 'var(--surface-sunken)', text: 'var(--text-muted)' };

export const VERDICT_TONE: Record<ForecastVerdict | Verdict, Tone> = {
  calm: OK, ok: OK, tight: TIGHT, short: NO, already: NO, no: NO, unknown: NONE,
};
