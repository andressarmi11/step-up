import { useLiveQuery } from 'dexie-react-hooks';
import type { CSSProperties } from 'react';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { TABS } from '@/components/ui/TabBar';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { formatMoney } from '@/domain/money/format';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { EMPTY } from '@/lib/empty';
import {
  applyPreset, MODE_RANGE, modeOf, navBarVars, opacityInMode, useNavBar, type NavPreset,
} from '@/lib/navBar';
import { useLook } from '@/lib/look';
import { Switch } from './ui';

const PRESETS: Array<{ key: NavPreset; label: TextKey }> = [
  { key: 'solid', label: 'navBar.solid' },
  { key: 'translucent', label: 'navBar.translucent' },
  { key: 'glass', label: 'navBar.glass' },
];

/** The note under the controls, by the chosen style. */
export function navBarNote(opacity: number): TextKey {
  const mode = modeOf(opacity);
  return mode === 'solid' ? 'navBar.noteSolid' : mode === 'glass' ? 'navBar.noteGlass' : 'navBar.noteTranslucent';
}

/** "Cristal" or "Translúcida", the chosen style: the Ajustes row's value. */
export function useNavBarLabel(): string {
  const t = useT();
  const [nav] = useNavBar();
  return t(PRESETS.find((p) => p.key === modeOf(nav.opacity))!.label);
}

/**
 * "Barra de navegación" under the themes (BARRA.md 5a): a 150 px preview
 * with rows passing behind the bar, Sólida / Translúcida / Cristal, the
 * opacity slider (15–100 %), whether the + goes glass too, and a note.
 * Every change is saved (localStorage) and the real bar follows at once.
 */
export function NavBarSection() {
  const t = useT();
  const [nav, setNav] = useNavBar();
  // The style stays as chosen; the slider only tunes it (Root, 2026-12-11).
  const preset = modeOf(nav.opacity);
  const [lo, hi] = MODE_RANGE[preset];
  // The preview draws the same variables the real bar reads, from this value.
  const [look] = useLook();
  const vars = navBarVars(nav, { look }) as CSSProperties;

  const recent = useLiveQuery(() => db.transactions.orderBy('date').reverse().limit(4).toArray(), []) ?? EMPTY;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const rows = recent.length > 0
    ? recent.map((tx) => {
        const cat = tx.categoryId ? byId.get(tx.categoryId) : undefined;
        return {
          id: tx.id, name: tx.concept, icon: cat?.icon ?? (tx.type === 'income' ? 'salary' : 'other'),
          color: cat ? categoryColor(cat) : UNCATEGORIZED_COLOR,
          amount: `${tx.type === 'income' ? '+' : ''}${formatMoney(tx.amount)}`, income: tx.type === 'income',
        };
      })
    : categories.slice(0, 4).map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: categoryColor(c), amount: '', income: false }));

  return (
    <section aria-labelledby="navbar-title">
      <h2 id="navbar-title" style={{ margin: '26px 16px 7px', fontSize: 'var(--fs-12)', fontWeight: 500, color: 'var(--text-faint)' }}>
        {t('navBar.title')}
      </h2>
      <div style={{ background: 'var(--surface)', borderRadius: 14, padding: 14 }}>
        <div
          role="img"
          aria-label={t('navBar.preview')}
          data-testid="navbar-preview"
          style={{ ...vars, position: 'relative', height: 150, borderRadius: 14, overflow: 'hidden', background: 'var(--paper)' }}
        >
          <div aria-hidden style={{ position: 'absolute', inset: 0, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((r) => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CategoryAvatar icon={r.icon} color={r.color} size={30} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-15)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
                <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 600, color: r.income ? 'var(--positive-text)' : 'var(--text)' }}>{r.amount}</span>
              </div>
            ))}
          </div>
          <div aria-hidden style={{ position: 'absolute', left: 10, right: 10, bottom: 10, display: 'flex', gap: 8 }}>
            <div
              style={{
                flex: 1, height: 46, borderRadius: 999, padding: 3, boxSizing: 'border-box',
                display: 'grid', gridTemplateColumns: `repeat(${TABS.length}, 1fr)`,
                background: 'var(--nav-bg)', backdropFilter: 'var(--nav-filter)', WebkitBackdropFilter: 'var(--nav-filter)',
                border: '1px solid var(--nav-border)', boxShadow: 'var(--nav-shadow)',
              }}
            >
              {TABS.map((tab, i) => (
                <span
                  key={tab.to}
                  style={{
                    borderRadius: 20, display: 'grid', placeItems: 'center', fontSize: 'var(--fs-12)', fontWeight: 600,
                    background: i === 0 ? 'var(--nav-active)' : 'transparent',
                    color: i === 0 ? 'var(--nav-active-ink)' : 'var(--nav-ink)',
                  }}
                >
                  {t(tab.key)}
                </span>
              ))}
            </div>
            <span
              style={{
                width: 46, height: 46, borderRadius: 999, flex: 'none', display: 'grid', placeItems: 'center', boxSizing: 'border-box',
                background: 'var(--fab-bg)', color: 'var(--fab-color)', border: '1px solid var(--fab-border)',
                backdropFilter: 'var(--fab-filter)', WebkitBackdropFilter: 'var(--fab-filter)',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label={t('navBar.style')}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', background: 'var(--paper)', borderRadius: 14, padding: 3, marginTop: 14 }}
        >
          {PRESETS.map((p) => {
            const on = preset === p.key;
            return (
              <button
                key={p.key}
                type="button"
                className="hit"
                aria-pressed={on}
                onClick={() => setNav(applyPreset(nav, p.key))}
                style={{
                  height: 34, border: 'none', borderRadius: 9, cursor: 'pointer', fontWeight: 600, fontSize: 'var(--fs-13)',
                  background: on ? 'var(--line-strong)' : 'transparent', color: on ? 'var(--text)' : 'var(--text-faint)',
                }}
              >
                {t(p.label)}
              </button>
            );
          })}
        </div>

        {/* One scale for the bar and the sheets (F-16): Transparencia, 0 = solid.
            Only inside the chosen style; Sólida has nothing to tune. */}
        {preset !== 'solid' && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
            <span style={{ fontSize: 'var(--fs-15)', flex: 'none' }}>{t('navBar.opacity')}</span>
            <input
              type="range"
              min={100 - hi}
              max={100 - lo}
              step={1}
              value={100 - nav.opacity}
              onChange={(e) => setNav({ ...nav, opacity: opacityInMode(100 - Number(e.target.value), preset) })}
              aria-label={t('navBar.opacityAria')}
              aria-valuetext={`${100 - nav.opacity}%`}
              style={{ flex: 1, minWidth: 0, height: 44, margin: 0, accentColor: 'var(--q10)' }}
            />
            <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 600, color: 'var(--text-muted)', width: 42, textAlign: 'right' }}>
              {100 - nav.opacity}%
            </span>
          </label>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-15)' }}>{t('navBar.fabGlass')}</span>
            <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('navBar.fabGlassSub')}</span>
          </span>
          <Switch on={nav.fabGlass} onChange={(fabGlass) => setNav({ ...nav, fabGlass })} label={t('navBar.fabGlass')} />
        </div>

        <p style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', margin: '12px 0 0', lineHeight: 1.45 }}>
          {t(navBarNote(nav.opacity))} {t('glassSheets.note')}
        </p>
      </div>
    </section>
  );
}
