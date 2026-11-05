import { useId, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '@/i18n/language';
import { documentsFor, type LegalSlug } from './documents';
import { LegalDocBody } from './LegalDocBody';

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
      {doc && <LegalOverlay slug={doc} onClose={() => setDoc(null)} />}
    </>
  );
}

/** One legal document over the screen, with a back button that only closes it. */
function LegalOverlay({ slug, onClose }: { slug: LegalSlug; onClose: () => void }) {
  const { language, t } = useLanguage();
  return (
    <div
      role="dialog" aria-modal="true" aria-label={documentsFor(language)[slug].title}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
      style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--paper)', overflowY: 'auto' }}
    >
      <div style={{ maxWidth: 640, margin: '0 auto', padding: 'calc(var(--safe-top) + 20px) 20px calc(var(--safe-bottom) + 28px)' }}>
        <button
          type="button" onClick={onClose} autoFocus
          style={{
            minHeight: 'var(--tap)', background: 'none', border: 'none', padding: 0,
            color: 'var(--q10)', fontWeight: 600, fontSize: 15, cursor: 'pointer',
          }}
        >
          ← {t('nav.back')}
        </button>
        <h1 style={{ margin: '10px 0 10px', fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15 }}>
          {documentsFor(language)[slug].title}
        </h1>
        <LegalDocBody slug={slug} />
      </div>
    </div>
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
      <label htmlFor={id} style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.5, cursor: 'pointer' }}>
        {children}
      </label>
    </div>
  );
}

const legalLink: CSSProperties = { color: 'var(--q10)', fontWeight: 600, textDecoration: 'none' };
