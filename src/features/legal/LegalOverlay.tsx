import { useLanguage } from '@/i18n/language';
import { documentsFor } from './documents';
import type { LegalSlug } from './meta';
import { LegalDocBody } from './LegalDocBody';

/** One legal document over the screen, with a back button that only closes it. */
export function LegalOverlay({ slug, onClose }: { slug: LegalSlug; onClose: () => void }) {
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
            color: 'var(--link)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer',
          }}
        >
          ← {t('nav.back')}
        </button>
        <h1 style={{ margin: '10px 0 10px', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15 }}>
          {documentsFor(language)[slug].title}
        </h1>
        <LegalDocBody slug={slug} />
      </div>
    </div>
  );
}
