import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import type { HomeView } from '@/domain/types';
import { BottomSheet, noteStyle } from './ui';
import { DoneButton } from './ThemeSheet';

const VIEWS: Array<{ value: HomeView; label: TextKey; note: TextKey }> = [
  { value: 'summary', label: 'home.viewSummary', note: 'home.viewSummaryNote' },
  { value: 'list', label: 'home.viewList', note: 'home.viewListNote' },
  { value: 'calendar', label: 'home.viewCalendar', note: 'home.viewCalendarNote' },
];

/**
 * How Inicio looks, as a drawing of the screen (1.37.0): Resumen (the
 * cards and what's left to pay), Lista or Calendario. `row` = three
 * thumbnails side by side like the iPhone's Apariencia (Ajustes); `list` =
 * one per line with its note (the welcome).
 */
export function HomeViewPicker({ value, onChange, layout }: {
  value: HomeView;
  onChange: (next: HomeView) => void;
  layout: 'row' | 'list';
}) {
  const t = useT();
  const row = layout === 'row';
  return (
    <div
      role="radiogroup"
      aria-label={t('home.viewTitle')}
      style={row
        ? { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, padding: '18px 14px 14px', background: 'var(--surface)', borderRadius: 14 }
        : { background: 'var(--surface)', borderRadius: 14, overflow: 'hidden' }}
    >
      {VIEWS.map((v, i) => {
        const active = v.value === value;
        return (
          <button
            key={v.value}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={`home-view-${v.value}`}
            onClick={() => onChange(v.value)}
            style={row
              ? { border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, color: 'var(--text)', font: 'inherit' }
              : { width: '100%', border: 'none', borderTop: i ? '0.5px solid var(--line)' : 'none', background: 'none', padding: '12px 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 14, color: 'var(--text)', font: 'inherit', textAlign: 'left' }}
          >
            <Thumb view={v.value} active={active} />
            {row ? (
              <span style={{ fontSize: 'var(--text-base)', fontWeight: 500 }}>{t(v.label)}</span>
            ) : (
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 'var(--text-md)', fontWeight: 600 }}>{t(v.label)}</span>
                <span style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{t(v.note)}</span>
              </span>
            )}
            <Check active={active} />
          </button>
        );
      })}
    </div>
  );
}

/** Ajustes › Inicio: the three drawings; the choice applies at once. */
export function HomeViewSheet({ value, onChange, onClose }: { value: HomeView; onChange: (next: HomeView) => void; onClose: () => void }) {
  const t = useT();
  return (
    <BottomSheet label={t('home.viewTitle')} onClose={onClose}>
      <h2 style={{ margin: '0 0 14px', fontSize: 'var(--text-xl)', fontWeight: 700 }}>{t('home.viewTitle')}</h2>
      <HomeViewPicker value={value} onChange={onChange} layout="row" />
      <p style={noteStyle}>{t('home.viewSettingsNote')}</p>
      <DoneButton onClick={onClose} />
    </BottomSheet>
  );
}

function Check({ active }: { active: boolean }) {
  return (
    <span aria-hidden style={{
      width: 22, height: 22, borderRadius: 999, display: 'grid', placeItems: 'center', boxSizing: 'border-box', flex: 'none',
      border: active ? 'none' : '1.5px solid var(--line-strong)',
      background: active ? 'var(--q10)' : 'transparent', color: 'var(--on-accent)',
    }}>
      {active && (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      )}
    </span>
  );
}

/** A small phone with the screen drawn in blocks: what each view puts under the big number. */
function Thumb({ view, active }: { view: HomeView; active: boolean }) {
  const line = (w: string, h = 4, bg = 'var(--line-strong)') => <span style={{ display: 'block', height: h, width: w, borderRadius: 2, background: bg }} />;
  const box: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 3, padding: 4, borderRadius: 5, background: 'var(--surface)' };
  // 0 nothing, 1 spent (grey dot), 2 income (green dot).
  const marks = [0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 1, 0, 1, 0, 0, 2, 1, 0, 1, 0, 1];
  return (
    <span aria-hidden style={{
      display: 'flex', flexDirection: 'column', gap: 4, width: 58, height: 104, borderRadius: 14, flex: 'none',
      background: 'var(--paper)', padding: '10px 6px 6px', boxSizing: 'border-box', overflow: 'hidden',
      border: '1px solid var(--line-strong)', boxShadow: active ? '0 0 0 2px var(--q10)' : 'none',
    }}>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>{line('45%', 3)}{line('70%', 7, 'var(--text-faint)')}</span>
      <span style={box}>{line('60%', 3)}{line('80%', 3, 'var(--q10)')}</span>
      {view === 'summary' && (<>
        <span style={box}>{line('90%', 3)}{line('90%', 3)}{line('90%', 3)}</span>
        <span style={box}>{line('70%', 3)}{line('70%', 3)}</span>
      </>)}
      {view === 'list' && (
        <span style={box}>
          {['var(--cat-hogar)', 'var(--cat-transporte)', 'var(--q10)', 'var(--cat-compras)', 'var(--positive)'].map((c) => (
            <span key={c} style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
              <span style={{ width: 5, height: 5, borderRadius: 2, background: c, opacity: 0.6, flex: 'none' }} />{line('100%', 3)}
            </span>
          ))}
        </span>
      )}
      {view === 'calendar' && (
        <span style={{ ...box, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1.5 }}>
          {marks.map((m, i) => (
            <span key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
              <span style={{ width: 4, height: 2.5, borderRadius: 1, background: 'var(--line-strong)' }} />
              <span style={{ width: 2.5, height: 2.5, borderRadius: 999, background: m === 2 ? 'var(--positive)' : m ? 'var(--text-faint)' : 'transparent' }} />
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
