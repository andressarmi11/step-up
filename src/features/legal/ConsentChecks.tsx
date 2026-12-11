import { Suspense, lazy, useId, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '@/i18n/language';
import type { LegalSlug } from './meta';

// The texts (46 KB, both languages) load only when a document is opened,
// not with Crear cuenta or the consent screen (audit F-8).
const LegalOverlay = lazy(() => import('./LegalOverlay').then((m) => ({ default: m.LegalOverlay })));

/**
 * The two boxes every account accepts (legal plan 2026-10-26): the terms
 * and privacy policy, and being 18 or older. Separate and never pre-ticked,
 * so each one is a real choice. Used by Crear cuenta and by ConsentGate.
 */
export function ConsentChecks({ accepted, adult, onAccepted, onAdult }: {
  accepted: boolean;
  adult: boolean;
  onAccepted: (value: boolean) => void;
  onAdult: (value: boolean) => void;
}) {
  const { t } = useLanguage();
  // The document opens on top of this screen, not as a new page: an iPhone
  // home-screen app opens "new tabs" in place, and its back button then led
  // to Legal or Ajustes with no way back here. Closing it keeps the boxes.
  const [doc, setDoc] = useState<LegalSlug | null>(null);
  const open = (slug: LegalSlug) => (e: MouseEvent) => { e.preventDefault(); setDoc(slug); };
  return (
    <>
      <CheckRow checked={accepted} onChange={onAccepted}>
        {t('login.acceptPrefix')}{' '}
        <Link to="/legal/terminos" onClick={open('terminos')} style={legalLink}>{t('login.terms')}</Link>
        {' '}{t('login.acceptJoin')}{' '}
        <Link to="/legal/privacidad" onClick={open('privacidad')} style={legalLink}>{t('login.privacy')}</Link>
      </CheckRow>
      <CheckRow checked={adult} onChange={onAdult}>{t('login.adult')}</CheckRow>
      {doc && <Suspense fallback={null}><LegalOverlay slug={doc} onClose={() => setDoc(null)} /></Suspense>}
    </>
  );
}

/** A real checkbox, drawn as the prototype's 24px rounded square. */
function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode }) {
  const id = useId();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14 }}>
      <span style={{ position: 'relative', width: 24, height: 24, flex: 'none' }}>
        <input
          id={id}
          type="checkbox" required checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' }}
        />
        <span aria-hidden style={{
          width: 24, height: 24, borderRadius: 7, display: 'grid', placeItems: 'center', pointerEvents: 'none',
          border: `1.5px solid ${checked ? 'var(--q10)' : 'var(--line-strong)'}`,
          background: checked ? 'var(--q10)' : 'var(--surface)', color: 'var(--on-accent)',
        }}>
          {checked && (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5l10 -10" /></svg>
          )}
        </span>
      </span>
      <label htmlFor={id} style={{ fontSize: 'var(--fs-13)', color: 'var(--text)', lineHeight: 1.5, cursor: 'pointer' }}>
        {children}
      </label>
    </div>
  );
}

const legalLink: CSSProperties = { color: 'var(--link)', fontWeight: 600, textDecoration: 'none' };
