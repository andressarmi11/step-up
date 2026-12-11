import type { CSSProperties } from 'react';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { LOOKS, useLook, type Look } from '@/lib/look';

const LABEL: Record<Look, TextKey> = { a: 'look.a', b: 'look.b', c: 'look.c' };
const NOTE: Record<Look, TextKey> = { a: 'look.noteA', b: 'look.noteB', c: 'look.noteC' };

/** A phone-shaped thumbnail of each look: what changes is the top of Inicio and the bar. */
function Thumb({ look }: { look: Look }) {
  const line = (w: string, h = 4, o = 1): CSSProperties => ({ height: h, width: w, borderRadius: 2, background: 'var(--text)', opacity: o });
  return (
    <span aria-hidden style={{
      display: 'flex', flexDirection: 'column', gap: 4, width: 58, height: 104, borderRadius: 14, boxSizing: 'border-box',
      background: 'var(--paper)', padding: '10px 6px 6px', overflow: 'hidden', border: '1px solid var(--line-strong)',
    }}>
      {look === 'a' && (
        <span style={{ height: 30, borderRadius: 7, background: 'linear-gradient(160deg, var(--hero-card), var(--hero-card-2))', padding: 5, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ height: 3, width: '50%', borderRadius: 2, background: 'var(--on-hero)', opacity: 0.7 }} />
          <span style={{ height: 7, width: '70%', borderRadius: 2, background: 'var(--on-hero)' }} />
        </span>
      )}
      {look === 'b' && (
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '2px 2px 6px' }}>
          <span style={line('45%', 3, 0.5)} />
          <span style={line('80%', 9)} />
        </span>
      )}
      {look === 'c' && (
        <span style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '2px 2px 4px' }}>
          <span style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
            {Array.from({ length: 7 }, (_, i) => <span key={i} style={{ height: 8, borderRadius: 2, background: i === 3 ? 'var(--q25)' : 'var(--text)', opacity: i === 3 ? 1 : 0.18 }} />)}
          </span>
          <span style={line('75%', 8)} />
        </span>
      )}
      <span style={{ flex: 1, borderRadius: 6, background: 'var(--surface)' }} />
      <span style={{ display: 'flex', gap: 3 }}>
        <span style={{ flex: 1, height: 10, borderRadius: 5, background: look === 'c' ? 'var(--nav-graphite)' : 'var(--surface)' }} />
        <span style={{ width: 10, height: 10, borderRadius: 5, background: look === 'c' ? 'var(--text)' : 'var(--q10)' }} />
      </span>
    </span>
  );
}

/** "Estilo": Tarjeta, Al aire or Grafito, above the themes in Tema y barra. Applies at once. */
export function LookSection() {
  const t = useT();
  const [look, setLook] = useLook();
  return (
    <section aria-labelledby="look-title">
      <h2 id="look-title" style={{ margin: '0 16px 7px', fontSize: 'var(--fs-12)', fontWeight: 500, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
        {t('look.title')}
      </h2>
      <div role="group" aria-label={t('look.title')} style={{
        display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, padding: '18px 14px 14px', background: 'var(--surface)', borderRadius: 14,
      }}>
        {LOOKS.map((l) => {
          const active = l === look;
          return (
            <button key={l} type="button" aria-pressed={active} onClick={() => setLook(l)} style={{
              border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, color: 'var(--text)',
            }}>
              <span style={{ borderRadius: 14, boxShadow: active ? '0 0 0 2px var(--q10)' : 'none' }}><Thumb look={l} /></span>
              <span style={{ fontSize: 'var(--text-base)', fontWeight: 500 }}>{t(LABEL[l])}</span>
              <span aria-hidden style={{
                width: 22, height: 22, borderRadius: 999, display: 'grid', placeItems: 'center', boxSizing: 'border-box',
                border: active ? 'none' : '1.5px solid var(--line-strong)', background: active ? 'var(--q10)' : 'transparent', color: 'var(--on-accent)',
              }}>
                {active && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
              </span>
            </button>
          );
        })}
      </div>
      <p style={{ margin: '7px 16px 18px', fontSize: 'var(--text-xs)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t(NOTE[look])}</p>
    </section>
  );
}
