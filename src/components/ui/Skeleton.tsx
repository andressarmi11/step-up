import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useT } from '@/i18n/language';
import { readChartLayout } from '@/features/analytics/chartLayout';
import { Screen } from './Screen';

/**
 * The loading pieces every main tab shares (docs: esqueleto-carga/plan-pestanas):
 * grey blocks with one light sweeping across them (.skeleton-block), and the
 * spinning circle for every other screen. A skeleton only shows while a screen
 * has nothing to draw yet (a new device, IndexedDB still answering); with the
 * data already on the phone the real screen shows and the circle spins on top.
 */
export function Block({ w, h, r, m }: { w: number | string; h: number; r?: number; m?: string }) {
  return <span className="skeleton-block" style={{ width: w, maxWidth: '100%', height: h, borderRadius: r, margin: m, flex: 'none' }} />;
}

/** Wraps the blocks: tells each where it sits so the one light lines up across all of them. */
export function SkeletonArea({ label, children }: { label?: string; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const measure = () => ref.current?.querySelectorAll<HTMLElement>('.skeleton-block').forEach((el) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--sk-x', `${r.left}px`);
      el.style.setProperty('--sk-y', `${r.top}px`);
    });
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return <div ref={ref} role="status" aria-label={label ?? t('home.loadingYourData')} aria-busy="true">{children}</div>;
}

/**
 * What each screen looked like last time, so its skeleton draws the same
 * number of rows and marked days. Only counts, never amounts or names.
 */
const SHAPE_KEY = 'stepup.shape.movements';
type MovementsShape = { rows: number; days: number[] };

export function rememberMovementsShape(shape: MovementsShape): void {
  try { localStorage.setItem(SHAPE_KEY, JSON.stringify(shape)); } catch { /* storage blocked: the default shape is fine */ }
}

function readMovementsShape(): MovementsShape {
  try {
    const raw = localStorage.getItem(SHAPE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<MovementsShape>;
      return { rows: Math.min(8, Math.max(1, Number(s.rows) || 4)), days: Array.isArray(s.days) ? s.days.filter((d) => typeof d === 'number').slice(0, 31) : [] };
    }
  } catch { /* corrupt or blocked: default */ }
  return { rows: 4, days: [] };
}

const card: CSSProperties = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', overflow: 'hidden' };
const ROW_WIDTHS = [150, 110, 170, 130, 90, 160];

function Rows({ n }: { n: number }) {
  return (
    <div style={card} className="divided">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}>
          <Block w={38} h={38} r={12} />
          <span style={{ flex: 1, minWidth: 0 }}><Block w={ROW_WIDTHS[i % ROW_WIDTHS.length]!} h={12} /><Block w={70} h={9} m="8px 0 0" /></span>
          <Block w={72} h={14} />
        </div>
      ))}
    </div>
  );
}

/** Movimientos below its title: the list grouped by day, or the month's calendar. */
export function MovementsSkeletonBody({ calendar }: { calendar: boolean }) {
  const { rows, days } = readMovementsShape();
  if (calendar) {
    const marked = new Set(days);
    return (
      <SkeletonArea>
        <Block w="100%" h={40} r={12} m="0 0 18px" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} style={{ height: 44, borderRadius: 10, ...card, display: 'grid', placeItems: 'center' }}>
              {marked.has(i + 1) ? <Block w={18} h={5} r={3} /> : null}
            </div>
          ))}
        </div>
        <Block w={120} h={11} m="20px 4px 10px" />
        <Rows n={2} />
      </SkeletonArea>
    );
  }
  const first = Math.ceil(rows / 2);
  return (
    <SkeletonArea>
      <Block w="100%" h={40} r={12} m="0 0 6px" />
      <Block w={60} h={11} m="16px 4px 10px" />
      <Rows n={first} />
      {rows > first && (<><Block w={90} h={11} m="16px 4px 10px" /><Rows n={rows - first} /></>)}
    </SkeletonArea>
  );
}

/** Análisis below its title: the two totals and as many charts as the user keeps visible. */
export function AnalyticsSkeletonBody() {
  const layout = readChartLayout();
  const visible = Math.min(4, Math.max(1, layout.order.filter((id) => !layout.hiddenIds.includes(id)).length));
  return (
    <SkeletonArea>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
        {[0, 1].map((i) => <div key={i} style={{ ...card, padding: 14 }}><Block w="55%" h={11} /><Block w="80%" h={20} m="10px 0 0" /></div>)}
      </div>
      {Array.from({ length: visible }, (_, i) => (
        <div key={i} style={{ ...card, padding: 14, marginBottom: 12 }}>
          <Block w={140} h={13} />
          {i % 2 === 0 ? (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 110, marginTop: 14 }}>
              {[60, 90, 40, 100, 70, 85].map((h, j) => <span key={j} style={{ flex: 1, display: 'flex' }}><Block w="100%" h={h} r={6} /></span>)}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 14 }}>
              <Block w={100} h={100} r={50} />
              <span style={{ flex: 1 }}><Block w="80%" h={10} /><Block w="60%" h={10} m="10px 0 0" /><Block w="70%" h={10} m="10px 0 0" /></span>
            </div>
          )}
        </div>
      ))}
    </SkeletonArea>
  );
}

/** Análisis while its data (or its code chunk, see router) loads: the real title, the rest as blocks. */
export function AnalyticsSkeleton() {
  const t = useT();
  return <Screen title={t('analytics.title')} subtitle={t('analytics.subtitle')}><AnalyticsSkeletonBody /></Screen>;
}

/** Ajustes below its title: the profile card and the grouped rows. */
export function SettingsSkeletonBody() {
  return (
    <SkeletonArea>
      <div style={{ ...card, padding: 14, display: 'flex', gap: 12, alignItems: 'center' }}>
        <Block w={48} h={48} r={24} />
        <span style={{ flex: 1 }}><Block w={130} h={13} /><Block w={170} h={10} m="8px 0 0" /></span>
      </div>
      {[3, 4, 3].map((n, g) => (
        <div key={g}>
          <Block w={80} h={11} m="20px 4px 10px" />
          <div style={card} className="divided">
            {Array.from({ length: n }, (_, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}>
                <Block w={30} h={30} r={9} /><span style={{ flex: 1 }}><Block w={120} h={12} /></span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </SkeletonArea>
  );
}

/** The circle that spins while something loads, in every screen without its own skeleton. */
export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="spinner"
      style={{ width: size, height: size, borderRadius: '50%', border: '2.5px solid var(--q10)', borderRightColor: 'transparent', display: 'block' }}
    />
  );
}

/** A whole screen still loading: the circle centred, nothing else. */
export function SpinnerScreen() {
  const t = useT();
  return (
    <div role="status" aria-label={t('home.loadingYourData')} style={{ minHeight: '40dvh', display: 'grid', placeItems: 'center' }}>
      <Spinner size={26} />
    </div>
  );
}
