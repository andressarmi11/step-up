import { useState } from 'react';
import { Chevron } from '@/components/ui/Chevron';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import { formatMoney } from '@/domain/money/format';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { FREE_SLICE, type IncomeCircle } from './incomeSlices';

const HINT_KEY = 'analytics.donutHintSeen';

function hintSeen(): boolean {
  try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return true; }
}

/**
 * "Balance de <periodo>" (X5, Root 2026-11-24): the period's income as a
 * circle with only "Libre 25%" in the middle, and under it the sum that
 * makes the balance (Ingresos − Egresos − Ahorro = Balance). Tapping a
 * part lights it and the middle says what it is, with "Ver movimientos".
 * Amounts are always whole pesos, never "M".
 */
export function IncomeBalanceCard({ days, circle, names, income, spend, saved, funded, gmf, onOpen }: {
  days: string;
  circle: IncomeCircle;
  /** Each slice's name, by id. */
  names: Record<string, string>;
  income: number; spend: number; saved: number; funded: number; gmf: number;
  /** "Ver movimientos" of a part (not Libre). */
  onOpen: (id: string) => void;
}) {
  const t = useT();
  const { slices, total, pcts } = circle;
  // The circle never draws a negative Ahorro; when more went back to the
  // available than was saved (net < 0, Root 2026-12-15), the balance adds it.
  const balance = saved < 0 ? circle.balance - saved : circle.balance;
  const [picked, setPicked] = useState<string | null>(null);
  const [hint, setHint] = useState(() => !hintSeen());
  // A part that isn't in this period any more (the range changed) unselects itself.
  const index = picked === null ? -1 : slices.findIndex((s) => s.id === picked);
  const sel = index >= 0 ? slices[index]! : null;

  const pick = (id: string | null) => {
    haptic();
    setPicked(id);
    if (hint) {
      setHint(false);
      try { localStorage.setItem(HINT_KEY, '1'); } catch { /* shows again next time */ }
    }
  };
  const step = (delta: 1 | -1) => {
    // Nothing picked yet: › starts at the biggest part, ‹ at the last (FE-4).
    const i = index < 0 ? (delta === 1 ? 0 : slices.length - 1) : (index + delta + slices.length) % slices.length;
    pick(slices[i]!.id);
  };

  const size = 220, w = 22, R = (size - w) / 2 - 7, C = 2 * Math.PI * R;
  const gap = slices.length > 1 ? 3 : 0;
  // Where each part starts: the sum of the ones before it.
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((a, x) => a + (x.amount / total) * C, 0));
  const pctOf = (i: number) => pcts[i] ?? 0;
  const freePct = (() => {
    const i = slices.findIndex((s) => s.id === FREE_SLICE);
    return i >= 0 ? pctOf(i) : 0;
  })();

  const center = sel ? (
    <>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', maxWidth: 140 }}>
        <span aria-hidden style={{ width: 9, height: 9, borderRadius: '50%', flex: 'none', background: sel.id === FREE_SLICE ? 'var(--positive)' : sel.color }} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{names[sel.id]}</span>
      </span>
      <span className="figures" style={{ fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-0.02em' }}>{pctOf(index)}%</span>
      <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{formatMoney(sel.amount)}</span>
      {sel.id === FREE_SLICE ? (
        <span style={{ marginTop: 4, fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('analytics.freeNote')}</span>
      ) : (
        <button
          type="button"
          data-testid="donut-open"
          className="hit"
          onClick={() => onOpen(sel.id)}
          style={{
            marginTop: 6, padding: '6px 14px', minHeight: 36, borderRadius: 999, border: 'none', cursor: 'pointer',
            background: 'var(--text)', color: 'var(--surface)', fontSize: 'var(--fs-12)', fontWeight: 600,
          }}
        >
          {t('analytics.seeMovements')} <Chevron dir="right" size={16} />
        </button>
      )}
    </>
  ) : balance >= 0 && income > 0 ? (
    <>
      <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('analytics.free')}</span>
      <span className="figures" data-testid="donut-free" style={{ fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--positive-text)' }}>{freePct}%</span>
      <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('analytics.freeOfIncome')}</span>
    </>
  ) : (
    <>
      <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('analytics.balanceCard')}</span>
      <span className="figures" style={{ fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--danger-text)' }}>{formatMoney(balance)}</span>
      <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', maxWidth: 130 }}>{t('analytics.overspent')}</span>
    </>
  );

  const arrow = (delta: 1 | -1) => (
    <button
      type="button"
      onClick={() => step(delta)}
      aria-label={t(delta === 1 ? 'analytics.nextPart' : 'analytics.prevPart')}
      style={{
        position: 'absolute', top: '50%', [delta === 1 ? 'right' : 'left']: -8, transform: 'translateY(-50%)',
        width: 44, height: 44, borderRadius: '50%', border: 'none', display: 'grid', placeItems: 'center', cursor: 'pointer',
        background: 'var(--surface-sunken)', color: 'var(--text-muted)',
      }}
    >
      {delta === 1 ? <IconChevronRight size={18} stroke={2} aria-hidden /> : <IconChevronLeft size={18} stroke={2} aria-hidden />}
    </button>
  );

  const line = (label: string, value: string, opts: { strong?: boolean; color?: string; testId?: string } = {}) => (
    <div className="figures" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 2px', fontSize: 'var(--fs-15)', fontWeight: opts.strong ? 600 : 400 }}>
      <span style={{ color: opts.strong ? 'var(--text)' : 'var(--text-muted)' }}>{label}</span>
      <span style={{ color: opts.color ?? 'var(--text)' }}>{value}</span>
    </div>
  );

  return (
    <div data-testid="income-circle">
      {days && <p data-testid="range-days" style={{ margin: '-10px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>{days}</p>}
      {total > 0 && (
        <div style={{ position: 'relative', width: size + 72, maxWidth: '100%', margin: '8px auto 0' }}>
          <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
            <svg aria-hidden data-testid="donut" viewBox={`0 0 ${size} ${size}`} width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
              {slices.map((s, i) => {
                const len = Math.max(0.5, (s.amount / total) * C - gap);
                const offset = -starts[i]!;
                const on = sel === null || sel.id === s.id;
                return (
                  <circle
                    key={s.id}
                    data-slice={s.id}
                    cx={size / 2} cy={size / 2} r={R} fill="none"
                    stroke={s.color}
                    strokeWidth={sel?.id === s.id ? w + 8 : w}
                    strokeDasharray={`${len} ${C - len}`}
                    strokeDashoffset={offset}
                    opacity={on ? 1 : 0.25}
                    onClick={() => pick(sel?.id === s.id ? null : s.id)}
                    style={{ cursor: 'pointer', transition: 'stroke-width 150ms ease, opacity 150ms ease' }}
                    data-index={i}
                  />
                );
              })}
              {/* A part too thin for a finger gets an invisible band of 14 px
                  around it, drawn last so it wins over its neighbours (FE-4). */}
              {slices.map((s, i) => {
                const len = Math.max(0.5, (s.amount / total) * C - gap);
                if (len >= 14 || slices.length < 2) return null;
                return (
                  <circle
                    key={`hit-${s.id}`}
                    data-hit={s.id}
                    cx={size / 2} cy={size / 2} r={R} fill="none" stroke="transparent"
                    strokeWidth={w + 16}
                    strokeDasharray={`14 ${C - 14}`}
                    strokeDashoffset={-(starts[i]! - (14 - len) / 2)}
                    pointerEvents="stroke"
                    onClick={() => pick(sel?.id === s.id ? null : s.id)}
                    style={{ cursor: 'pointer' }}
                  />
                );
              })}
            </svg>
            <div
              onClick={(e) => { if (sel && e.target === e.currentTarget) pick(null); }}
              style={{ position: 'absolute', inset: w + 10, borderRadius: '50%', display: 'grid', placeContent: 'center', justifyItems: 'center', textAlign: 'center', gap: 1 }}
            >
              {center}
            </div>
          </div>
          {/* Always there, so the small parts are reachable (FE-4, Root's D2 a+b). */}
          {slices.length > 1 && arrow(-1)}
          {slices.length > 1 && arrow(1)}
        </div>
      )}
      {/* Prototype 1.42.0: every part as a row with its bar; tapping one lights it in the circle. */}
      {total > 0 && slices.length > 0 && (
        <div data-testid="donut-legend" style={{ display: 'flex', flexDirection: 'column', marginTop: 12 }}>
          {slices.map((s, i) => {
            const max = Math.max(...slices.map((x) => x.amount));
            const color = s.id === FREE_SLICE ? 'var(--positive)' : s.color;
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={sel?.id === s.id}
                aria-label={fill(t('analytics.partLabel'), { name: names[s.id] ?? '', pct: pctOf(i), amount: formatMoney(s.amount) })}
                onClick={() => pick(sel?.id === s.id ? null : s.id)}
                className="figures"
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, padding: 0, border: 'none', background: 'none',
                  color: 'var(--text)', font: 'inherit', fontSize: 'var(--fs-15)', textAlign: 'left', cursor: 'pointer',
                  opacity: sel && sel.id !== s.id ? 0.45 : 1,
                }}
              >
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: 3, flex: 'none', background: color }} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{names[s.id]}</span>
                <span aria-hidden style={{ flex: 'none', width: 72, height: 4, borderRadius: 2, background: 'var(--surface-sunken)', overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${max > 0 ? (s.amount / max) * 100 : 0}%`, borderRadius: 2, background: color }} />
                </span>
                <span style={{ flex: 'none', minWidth: 96, textAlign: 'right' }}>{formatMoney(s.amount)}</span>
              </button>
            );
          })}
        </div>
      )}
      {hint && total > 0 && !sel && (
        <p style={{ margin: '6px 0 0', textAlign: 'center', fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>{t('analytics.tapPart')}</p>
      )}

      <div style={{ marginTop: 10 }}>
        {line(t('filter.income'), `+ ${formatMoney(income)}`)}
        {line(t('analytics.expensesRow'), `− ${formatMoney(spend)}`)}
        {saved !== 0 && line(t('analytics.savingsSlice'), `${saved > 0 ? '−' : '+'} ${formatMoney(Math.abs(saved))}`)}
        {funded > 0 && (
          <div data-testid="analytics-funded">{line(t('analytics.paidWithSavings'), `+ ${formatMoney(funded)}`)}</div>
        )}
        <div style={{ height: 1, margin: '4px 0', background: 'var(--line)' }} />
        <div className="figures" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 2px', fontSize: 'var(--fs-15)', fontWeight: 600 }}>
          <span>{t('analytics.balanceCard')}</span>
          <span style={{ color: balance >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
            = <span data-testid="analytics-balance">{formatMoney(balance)}</span>
          </span>
        </div>
      </div>
      {gmf > 0 && (
        <p data-testid="analytics-gmf" className="figures" style={{ margin: '6px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
          {fill(t('analytics.gmf'), { amount: formatMoney(gmf) })}
        </p>
      )}
    </div>
  );
}
