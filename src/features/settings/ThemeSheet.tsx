import { useLiveQuery } from 'dexie-react-hooks';
import { Navigate } from 'react-router-dom';
import { useBreakpoint } from '@/app/useBreakpoint';
import { Screen } from '@/components/ui/Screen';
import { localRepository } from '@/data/local/localRepository';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import type { Settings } from '@/domain/types';
import { GlassSheetsSection } from './GlassSheetsSection';
import { NavBarSection } from './NavBarSection';
import { useSettingsBack } from './ui';

type Theme = Settings['theme'];

const THEMES: Array<{ value: Theme; label: TextKey; note: TextKey; bg: string; ink: string; card: string }> = [
  {
    value: 'system', label: 'settings.themeSystem', note: 'set.themeNoteSystem',
    // Split diagonally: half light, half dark, like the phone's own setting.
    bg: 'linear-gradient(135deg, var(--thumb-light-paper) 50%, var(--thumb-dark-paper) 50%)',
    ink: 'var(--thumb-mid-ink)', card: 'var(--thumb-mid-card)',
  },
  {
    value: 'light', label: 'settings.themeLight', note: 'set.themeNoteLight',
    bg: 'var(--thumb-light-paper)', ink: 'var(--thumb-light-ink)', card: 'var(--thumb-light-card)',
  },
  {
    value: 'dark', label: 'settings.themeDark', note: 'set.themeNoteDark',
    bg: 'var(--thumb-dark-paper)', ink: 'var(--thumb-dark-ink)', card: 'var(--thumb-dark-card)',
  },
];

/**
 * Tema y barra (redesign §9e, BARRA.md): on a phone or tablet its own screen
 * under Ajustes — the three themes, then how see-through the tab bar is.
 * Everything applies at once: useTheme writes data-theme on <html>, and the
 * bar reads --nav-* from src/lib/navBar.ts. On desktop there's no tab bar:
 * the theme lives in the Idioma y tema panel.
 */
export function ThemeScreen() {
  const t = useT();
  const back = useSettingsBack();
  const desktop = useBreakpoint() === 'desktop';
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  if (desktop) return <Navigate to="/ajustes/preferencias" replace />;
  if (!settings) return null;
  return (
    <Screen title={t('settings.themeAndBar')} subtitle={t('set.themeInstant')} back={back}>
      <ThemeOptions settings={settings} />
      <NavBarSection />
      <GlassSheetsSection />
    </Screen>
  );
}

/** The three thumbnails and the note: the sheet on the phone, a card on desktop. */
export function ThemeOptions({ settings }: { settings: Settings }) {
  const t = useT();
  const current = THEMES.find((x) => x.value === settings.theme) ?? THEMES[0]!;

  function choose(theme: Theme) {
    void localRepository.saveSettings({ ...settings, theme });
  }

  // Esencial (Apariencia): Claro, Oscuro, Automático as the iPhone shows them,
  // each a phone-shaped thumbnail over a round check.
  const order: Theme[] = ['light', 'dark', 'system'];
  return (
    <>
      <div role="group" aria-label={t('settings.theme')} style={{
        display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, padding: '18px 14px 14px',
        background: 'var(--surface)', borderRadius: 12,
      }}>
        {order.map((value) => THEMES.find((x) => x.value === value)!).map((th) => {
          const active = th.value === settings.theme;
          return (
            <button
              key={th.value}
              type="button"
              aria-pressed={active}
              onClick={() => choose(th.value)}
              style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, color: 'var(--text)' }}
            >
              <span aria-hidden style={{
                display: 'flex', flexDirection: 'column', gap: 4, width: 58, height: 104, borderRadius: 12,
                background: th.bg, padding: '12px 7px 8px', boxSizing: 'border-box', overflow: 'hidden',
                border: '1px solid var(--line-strong)',
                boxShadow: active ? '0 0 0 2px var(--q10)' : 'none',
              }}>
                <span style={{ height: 4, width: '50%', borderRadius: 2, background: th.ink, opacity: 0.5 }} />
                <span style={{ height: 8, width: '78%', borderRadius: 3, background: th.ink }} />
                <span style={{ flex: 1, borderRadius: 6, background: th.card }} />
                <span style={{ height: 10, borderRadius: 5, background: th.card }} />
              </span>
              <span style={{ fontSize: 'var(--text-base)', fontWeight: 500 }}>
                {t(th.label)}
              </span>
              <span aria-hidden style={{
                width: 22, height: 22, borderRadius: 11, display: 'grid', placeItems: 'center', boxSizing: 'border-box',
                border: active ? 'none' : '1.5px solid var(--line-strong)',
                background: active ? 'var(--q10)' : 'transparent', color: 'var(--on-accent)',
              }}>
                {active && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p style={{ margin: '7px 16px 0', fontSize: 'var(--text-xs)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t(current.note)}</p>
    </>
  );
}

/** "Listo": closes a sheet whose choices already applied. */
export function DoneButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        marginTop: 16, width: '100%', height: 50, borderRadius: 16, border: 'none',
        background: 'var(--surface-sunken)', color: 'var(--text)', fontWeight: 600,
        fontSize: 'var(--text-md)', cursor: 'pointer',
      }}
    >
      {t('set.done')}
    </button>
  );
}
