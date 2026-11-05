import { useLanguage } from '@/i18n/language';
import { UPDATED, documentsFor, type LegalSlug } from './documents';

/** A document's text: its entry, the blocks and the date. */
export function LegalDocBody({ slug }: { slug: LegalSlug }) {
  const { language, t } = useLanguage();
  const doc = documentsFor(language)[slug];
  return (
    <>
      <p style={{ margin: '0 0 20px', color: 'var(--text-muted)', fontSize: 'var(--text-md)' }}>
        {doc.entrada}
      </p>

      {/* Capped reading width: a legal text at 100% width on a phone is
          readable, but on a tablet it goes past 80 characters per line and
          becomes tiring to follow. */}
      <article style={{ maxWidth: '62ch' }}>
        {doc.bloques.map((bloque, i) => (
          <section key={i} style={{ marginBottom: 24 }}>
            {bloque.h && (
              <h2 style={{
                margin: '0 0 8px', fontSize: 'var(--text-md)', fontWeight: 700,
                letterSpacing: '-0.01em',
              }}>
                {bloque.h}
              </h2>
            )}
            {bloque.p?.map((parrafo, j) => (
              <p key={j} style={{
                margin: '0 0 10px', fontSize: 'var(--text-base)',
                lineHeight: 1.6, color: 'var(--text-muted)',
              }}>
                {parrafo}
              </p>
            ))}
            {bloque.ul && (
              <ul style={{
                margin: '0 0 10px', paddingLeft: 18, fontSize: 'var(--text-base)',
                lineHeight: 1.6, color: 'var(--text-muted)',
              }}>
                {bloque.ul.map((item, j) => (
                  <li key={j} style={{ marginBottom: 6 }}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </article>

      <p style={{ marginTop: 4, fontSize: 'var(--text-sm)', color: 'var(--text-faint)' }}>
        {t('legal.updated')}: {UPDATED}
      </p>
    </>
  );
}
