import { useNavigate, useParams } from 'react-router-dom';
import { Chevron } from '@/components/ui/Chevron';
import { Screen } from '@/components/ui/Screen';
import { useLanguage } from '@/i18n/language';
import { useT } from '@/i18n/language';
import { UPDATED, documentsFor, SLUGS, type LegalSlug } from './documents';
import { LegalDocBody } from './LegalDocBody';

const TITLE_KEY: Record<LegalSlug, 'legal.notice' | 'legal.privacy' | 'legal.terms' | 'legal.cookies' | 'legal.property' | 'legal.deleteAccount'> = {
  aviso: 'legal.notice',
  privacidad: 'legal.privacy',
  terminos: 'legal.terms',
  cookies: 'legal.cookies',
  propiedad: 'legal.property',
  'eliminar-cuenta': 'legal.deleteAccount',
};

/**
 * The index: the six documents. `inApp` is Ajustes → Legal on a phone
 * (prototype 1a: "‹ Ajustes" and the tab bar); without it, the public page
 * anyone can read before having an account.
 */
export function LegalIndexScreen({ inApp = false }: { inApp?: boolean }) {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const docs = documentsFor(language);
  const base = inApp ? '/ajustes/legal' : '/legal';

  return (
    <Screen
      title={t('legal.title')}
      subtitle={t('legal.subtitle')}
      back={inApp ? { label: t('nav.settings'), to: '/ajustes' } : undefined}
    >
      {!inApp && <BackLink onClick={() => navigate(-1)} text={t('nav.backToSettings')} />}

      <div className="divided" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }}>
        {SLUGS.map((slug) => (
          <button
            key={slug}
            type="button"
            className="row-hover"
            onClick={() => navigate(`${base}/${slug}`)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 12,
              padding: '12px 14px', background: 'none', border: 'none',
              cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600, fontSize: 'var(--fs-17)' }}>{t(TITLE_KEY[slug])}</span>
              <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                {docs[slug].entrada}
              </span>
            </span>
            <span aria-hidden style={{ flex: 'none', color: 'var(--text-dim)', display: 'flex' }}><Chevron dir="right" /></span>
          </button>
        ))}
      </div>

      <p style={{ margin: '8px 6px 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>
        {t('legal.updated')}: {UPDATED} · Step up v{import.meta.env.VITE_APP_VERSION as string}
      </p>
    </Screen>
  );
}

/** A single document. */
export function LegalDocScreen({ inApp = false }: { inApp?: boolean }) {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug: string }>();
  const { language, t } = useLanguage();

  const isValid = (s: string | undefined): s is LegalSlug =>
    !!s && (SLUGS as string[]).includes(s);

  if (!isValid(slug)) {
    return (
      <Screen title={t('legal.title')}>
        <BackLink onClick={() => navigate('/legal')} text={t('legal.title')} />
        <p style={{ color: 'var(--text-muted)' }}>{t('legal.notFound')}</p>
      </Screen>
    );
  }

  const doc = documentsFor(language)[slug];

  return (
    <Screen title={doc.title} back={inApp ? { label: t('legal.title'), to: '/ajustes/legal' } : undefined}>
      {!inApp && <BackLink onClick={() => navigate('/legal')} text={t('legal.title')} />}

      <LegalDocBody slug={slug} />
    </Screen>
  );
}

/**
 * Ajustes → Legal on desktop (§9g 2c): the six documents on the left and
 * the chosen one on the right, inside the settings panel.
 */
export function LegalPanelScreen() {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug: string }>();
  const { language, t } = useLanguage();
  const docs = documentsFor(language);
  const current = slug && (SLUGS as string[]).includes(slug) ? (slug as LegalSlug) : null;

  return (
    <Screen title={t('legal.title')} subtitle={t('legal.subtitle')}>
      <div style={{ display: 'grid', gridTemplateColumns: '260px minmax(0, 1fr)', gap: 24, alignItems: 'start' }}>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', padding: 6 }}>
          {SLUGS.map((s) => (
            <button
              key={s}
              type="button"
              className="row-hover"
              aria-current={current === s ? 'page' : undefined}
              onClick={() => navigate(`/ajustes/legal/${s}`)}
              style={{
                width: '100%', display: 'block', padding: '10px 12px', border: 'none', borderRadius: 14,
                background: current === s ? 'var(--surface-sunken)' : 'none',
                cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
              }}
            >
              <span style={{ display: 'block', fontWeight: 600, fontSize: 'var(--text-base)' }}>{t(TITLE_KEY[s])}</span>
              <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {docs[s].entrada}
              </span>
            </button>
          ))}
        </div>
        <div style={{ minWidth: 0 }}>
          {current ? (<>
            <h2 style={{ margin: '0 0 10px', fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.02em' }}>{docs[current].title}</h2>
            <LegalDocBody slug={current} />
          </>) : (
            <p style={{ margin: '10px 0', color: 'var(--text-muted)' }}>{t('desk.legalPick')}</p>
          )}
        </div>
      </div>
    </Screen>
  );
}

function BackLink({ onClick, text }: { onClick: () => void; text: string }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        marginBottom: 16, background: 'none', border: 'none',
        color: 'var(--text-muted)', fontWeight: 600, cursor: 'pointer', padding: 0,
      }}
    >
      ← {text || t('nav.back')}
    </button>
  );
}
