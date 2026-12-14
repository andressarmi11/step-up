import { useMemo, useState } from 'react';
import { Screen } from '@/components/ui/Screen';
import { formatMoney } from '@/domain/money/format';
import { forecast, forecastVerdict, type Forecast, type ForecastItem } from '@/domain/period/forecast';
import { unpaidBalances } from '@/domain/credit-card/availableCredit';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { Notes, Verdict, box, fieldLabel } from './parts';
import { useMoneyNow } from './useMoneyNow';

/**
 * Cómo llegas al 25 (1.48.0): the running period's balance day by day until
 * the next pay, from what's written. The everyday spending and passing a
 * bill to the next pay are only a simulation: nothing is saved.
 */
export function ReachScreen() {
  const t = useT();
  const { today, methods, rows, base, usual } = useMoneyNow();
  const [own, setOwn] = useState<number | null>(null);
  const daily = own ?? usual;
  const [moved, setMoved] = useState<ReadonlySet<string>>(new Set());
  const f = useMemo(() => forecast(rows, base, today, daily, moved), [rows, base, today, daily, moved]);
  // The verdict's "tight" looks at the usual spending, not the slider (mesa F2).
  const verdict = forecastVerdict(f, usual, today);
  const payDay = Number(base.payDay.slice(8));
  const cardName = new Map(methods.map((m) => [m.id, m.name]));
  // Card statements already late from earlier periods: not this period's money, said apart (Root, 2026-12-14, D7).
  const overdue = unpaidBalances(methods, rows, today).filter((b) => b.paymentDate < base.start).reduce((a, b) => a + b.total, 0);
  const low = f.points.reduce((a, p) => (p.balance < a.balance ? p : a), f.points[0] ?? { date: today, balance: f.start });

  // Short in the middle and back above 0 later still lacks the lowest day's money (mesa review).
  const note = (verdict === 'already' ? fill(t('reach.alreadyNote'), { amount: formatMoney(-f.lowest), day: payDay })
    : verdict === 'short' ? fill(t('reach.shortOn'), { date: dateLabel(f.shortOn!, t, 'long'), amount: formatMoney(-f.lowest) })
    : fill(t('reach.endNote'), { amount: formatMoney(f.end) }) + '.') + (moved.size > 0 ? ` ${t('reach.withMoves')}` : '');
  const max = Math.max(usual * 3, base.perDay * 2, 50_000);
  const step = max > 500_000 ? 5_000 : 1_000;

  const toggle = (id: string) => setMoved((m) => {
    const next = new Set(m);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <Screen title={fill(t('reach.title'), { day: payDay })} subtitle={t('reach.subtitle')} back={{ label: t('nav.home'), to: '/' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 24 }}>
        <Verdict testId="reach-verdict" verdict={verdict} title={fill(t(`reach.${verdict}`), { day: payDay })} note={note} />
        {overdue > 0 && (
          <p data-testid="reach-overdue" className="figures" style={{ margin: 0, padding: '0 4px', fontSize: 'var(--fs-15)', color: 'var(--danger-text)' }}>
            {fill(t('reach.overdue'), { amount: formatMoney(overdue) })}
          </p>
        )}

        <section style={box}>
          <Chart f={f} moved={moved} today={today} label={t('reach.chart')} todayLabel={t('reach.today')} />
          <p data-testid="reach-summary" style={{ margin: '8px 0 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
            {fill(t('reach.chartSummary'), { amount: formatMoney(low.balance), date: dateLabel(low.date, t, 'long'), end: formatMoney(f.end) })}
          </p>
          <div aria-hidden style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ width: 12, height: 3, borderRadius: 2, background: 'var(--action)' }} />{t('reach.legendBalance')}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ width: 4, height: 10, borderRadius: 2, background: 'var(--text-muted)' }} />{t('reach.legendBills')}</span>
          </div>
        </section>

        <section style={{ ...box, gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <label htmlFor="reach-daily" style={{ fontSize: 'var(--fs-15)', color: 'var(--text-2)' }}>{t('reach.daily')}</label>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                id="reach-daily"
                data-testid="reach-daily"
                inputMode="numeric"
                autoComplete="off"
                value={new Intl.NumberFormat('es-CO').format(daily)}
                onChange={(e) => setOwn(Math.min(Number(e.target.value.replace(/\D/g, '').slice(0, 10) || 0), 9_999_999_999))}
                className="figures"
                style={{ width: 120, minHeight: 44, padding: '0 10px', borderRadius: 10, border: 'none', background: 'var(--surface-sunken)', color: 'var(--text)', font: 'inherit', fontSize: 'var(--fs-15)', fontWeight: 500, textAlign: 'right' }}
              />
              <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('reach.dailyPerDay')}</span>
            </span>
          </div>
          <input
            type="range"
            aria-label={t('reach.daily')}
            aria-valuetext={`${formatMoney(daily)} ${t('reach.dailyPerDay')}`}
            min={0}
            max={Math.max(max, daily)}
            step={step}
            value={daily}
            onChange={(e) => setOwn(Number(e.target.value))}
            style={{ width: '100%', minHeight: 44, accentColor: 'var(--action)' }}
          />
          <small style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('reach.dailyNote')}</small>
        </section>

        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 4px 8px' }}>
            <h2 style={{ ...fieldLabel, margin: 0 }}>{t('reach.coming')}</h2>
            {moved.size > 0 && (
              <button type="button" data-testid="reach-undo" onClick={() => setMoved(new Set())} style={{ minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: 'var(--q10-text)', font: 'inherit', fontSize: 'var(--fs-15)', fontWeight: 500, cursor: 'pointer' }}>
                {t('reach.undo')}
              </button>
            )}
          </div>
          <ul data-testid="reach-items" style={{ ...box, padding: 0, margin: 0, listStyle: 'none', overflow: 'hidden' }}>
            {f.items.length === 0 && <li style={{ padding: 16, fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{fill(t('reach.nothing'), { day: payDay })}</li>}
            {f.items.map((item, i) => (
              <Item key={item.id} item={item} first={i === 0} moved={moved.has(item.id)} onToggle={() => toggle(item.id)}
                name={item.cardId ? cardName.get(item.cardId) ?? item.concept : item.concept} />
            ))}
          </ul>
        </section>

        <Notes lines={[t('reach.simOnly'), t('afford.note')]} />
      </div>
    </Screen>
  );
}

function Item({ item, name, first, moved, onToggle }: { item: ForecastItem; name: string; first: boolean; moved: boolean; onToggle: () => void }) {
  const t = useT();
  const income = item.amount < 0;
  const movable = !income && !item.cardId;
  return (
    <li data-testid="reach-item" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '10px 16px', minHeight: 56, borderTop: first ? 'none' : '0.5px solid var(--line)' }}>
      <span aria-hidden className="figures" style={{ width: 40, height: 40, flex: 'none', borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--surface-sunken)', fontSize: 'var(--fs-15)', fontWeight: 500 }}>
        {Number(item.date.slice(8))}
      </span>
      <span style={{ flex: '1 1 140px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500, overflowWrap: 'anywhere' }}>{name}</span>
        <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
          {moved ? t('reach.moved') : income ? t('reach.income') : item.cardId ? t('reach.cardFixed') : dateLabel(item.date, t, 'long')}
        </span>
      </span>
      <span className="figures" style={{ flex: 'none', marginLeft: 'auto', fontSize: 'var(--fs-15)', fontWeight: 500, color: moved ? 'var(--text-muted)' : income ? 'var(--positive-text)' : 'var(--text)', textDecoration: moved ? 'line-through' : 'none' }}>
        {income ? `+${formatMoney(-item.amount)}` : formatMoney(item.amount)}
      </span>
      {movable && (
        <button
          type="button"
          aria-pressed={moved}
          onClick={onToggle}
          style={{ flexBasis: '100%', minHeight: 44, marginTop: -4, padding: '0 0 0 52px', border: 'none', background: 'none', textAlign: 'left', color: 'var(--q10-text)', font: 'inherit', fontSize: 'var(--fs-13)', fontWeight: 500, cursor: 'pointer' }}
        >
          {moved ? t('reach.unmove') : t('reach.move')}
        </button>
      )}
    </li>
  );
}

/** The balance line, the bills as bars on their day, today marked with the app's accent and the word Hoy. */
function Chart({ f, moved, today, label, todayLabel }: { f: Forecast; moved: ReadonlySet<string>; today: string; label: string; todayLabel: string }) {
  const W = 340; const H = 170; const L = 6; const R = 6; const T = 12; const B = 24;
  const pts = [{ date: today, balance: f.start }, ...f.points];
  const top = Math.max(...pts.map((p) => p.balance), 1);
  const bottom = Math.min(0, ...pts.map((p) => p.balance));
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, pts.length - 1);
  const y = (v: number) => T + ((top - v) * (H - T - B)) / (top - bottom || 1);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join('');
  const bars = f.items.filter((it) => it.amount > 0 && !moved.has(it.id)).map((it) => {
    const i = f.points.findIndex((p) => p.date === it.date) + 1;
    return { i, h: Math.max(4, (it.amount / (top - bottom || 1)) * (H - T - B)) };
  });
  const last = pts.length - 1;
  return (
    <svg data-testid="reach-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--line-strong)" strokeWidth={1} strokeDasharray={bottom < 0 ? '4 4' : undefined} />
      {bars.map((b, k) => <line key={k} x1={x(b.i)} x2={x(b.i)} y1={y(0)} y2={y(0) - b.h} stroke="var(--text-muted)" strokeWidth={5} strokeLinecap="round" opacity={0.7} />)}
      <path d={path} fill="none" stroke="var(--action)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(0)} cy={y(pts[0]!.balance)} r={4.5} fill="var(--action)" />
      <circle cx={x(last)} cy={y(pts[last]!.balance)} r={4} fill={pts[last]!.balance < 0 ? 'var(--danger-text)' : 'var(--action)'} />
      <text x={x(0)} y={H - 6} fontSize={11} fill="var(--text-muted)" textAnchor="start">{todayLabel}</text>
      {last > 0 && <text x={x(last)} y={H - 6} fontSize={11} fill="var(--text-muted)" textAnchor="end">{Number(pts[last]!.date.slice(8))}</text>}
    </svg>
  );
}
