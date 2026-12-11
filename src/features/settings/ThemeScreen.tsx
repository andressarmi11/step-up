import { useLiveQuery } from 'dexie-react-hooks';
import { Navigate } from 'react-router-dom';
import { useBreakpoint } from '@/app/useBreakpoint';
import { Screen } from '@/components/ui/Screen';
import { localRepository } from '@/data/local/localRepository';
import { useT } from '@/i18n/language';
import { GlassSheetsSection } from './GlassSheetsSection';
import { LookSection } from './LookSection';
import { NavBarSection } from './NavBarSection';
import { TextSizeSection } from './TextSizeSection';
import { ThemeOptions } from './ThemeSheet';
import { useSettingsBack } from './ui';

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
      <LookSection />
      <ThemeOptions settings={settings} />
      <TextSizeSection />
      <NavBarSection />
      <GlassSheetsSection />
    </Screen>
  );
}
