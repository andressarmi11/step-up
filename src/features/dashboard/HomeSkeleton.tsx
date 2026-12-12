import type { CSSProperties } from 'react';
import { useT } from '@/i18n/language';
import { Block, SkeletonArea } from '@/components/ui/Skeleton';
import { useLook } from '@/lib/look';

/**
 * Inicio drawn as grey blocks while the data comes down, with one light
 * sweeping across (.skeleton-block in index.css; still under reduced motion).
 * Same shapes as the minimalist Inicio: month and the two round buttons,
 * "Puedes gastar hoy" as the look draws it, the "Te queda" card, the grouped
 * list (Ingresos, Egresos, Mis ahorros) and "Falta este mes". `HomeSkeleton`
 * is the whole screen (OnboardingGate); `HomeSkeletonBody` goes under
 * Inicio's real header while its queries load.
 */
export function HomeSkeleton() {
  const t = useT();
  return (
    <div style={{ minHeight: '100dvh', paddingTop: 'calc(var(--safe-top) + var(--gap-l))' }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 var(--gap-l)' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, height: 44 }}>
          <Block w={170} h={20} r={8} />
          <span style={{ display: 'flex', gap: 8 }}>
            <span style={circle} />
            <span style={circle} />
          </span>
        </header>
        <HomeSkeletonBody label={t('home.loadingYourData')} />
      </div>
    </div>
  );
}

export function HomeSkeletonBody({ label }: { label?: string }) {
  const t = useT();
  const [look] = useLook();
  return (
    <SkeletonArea label={label}>
      {/* The hero as the look draws it (HomeHero): Tarjeta's card, Al aire on the background, Grafito's strip. */}
      {look === 'c' ? (
        <section style={{ marginBottom: 12 }}>
          <Block w={120} h={11} /><Block w={170} h={20} m="8px 0 12px" />
          <span style={{ display: 'flex', gap: 6, overflow: 'hidden' }}>
            {Array.from({ length: 8 }, (_, i) => <span key={i} style={{ flex: 'none', width: 40, height: 58, borderRadius: 14, background: 'var(--surface)' }} />)}
          </span>
        </section>
      ) : (
        <section style={{ borderRadius: 'var(--radius-card)', padding: '18px 18px 14px', marginBottom: 12, background: look === 'a' ? 'var(--surface)' : 'transparent' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between' }}><Block w={130} h={14} /><Block w={96} h={20} r={10} /></span>
          <Block w={200} h={44} r={12} m="12px 0 10px" />
          <Block w={220} h={11} />
          <span style={{ display: 'flex', gap: 3, alignItems: 'flex-end', height: 30, marginTop: 12 }}>
            {Array.from({ length: 15 }, (_, i) => <span key={i} className="skeleton-block" style={{ flex: 1, height: i < 6 ? 10 + ((i * 7) % 16) : 6, borderRadius: 3 }} />)}
          </span>
        </section>
      )}

      <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', padding: '14px 16px 14px', marginBottom: 12, display: 'grid', justifyItems: 'center' }}>
        <Block w={220} h={13} m="2px 0 10px" />
        <Block w={170} h={34} r={10} />
        <span style={{ ...heroPill, width: 260, marginTop: 10, background: 'var(--paper)' }}><Block w="80%" h={11} /></span>
      </div>

      <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden', marginBottom: 8 }}>
        {[90, 80, 110].map((w) => (
          <div key={w} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 16px', minHeight: 56, boxShadow: 'inset 0 -0.5px 0 var(--line)' }}>
            <Block w={30} h={30} r={9} />
            <span style={{ flex: 1, minWidth: 0 }}><Block w={w} h={14} /><Block w={130} h={9} m="7px 0 0" /></span>
            <Block w={84} h={15} />
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '22px 4px 8px' }}>
        <h2 style={{ fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.015em', margin: 0, padding: '12px 0' }}>
          {t('home.leftThisMonth')}
        </h2>
      </div>
      <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }}>
        {[140, 110, 160].map((w, i) => (
          <div key={w} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderBottom: i < 2 ? '0.5px solid var(--line)' : 'none' }}>
            <Block w={26} h={26} r={13} />
            <Block w={30} h={30} r={9} />
            <span style={{ flex: 1, minWidth: 0 }}><Block w={w} h={12} /><Block w={70} h={9} m="8px 0 0" /></span>
            <Block w={72} h={14} />
          </div>
        ))}
      </div>
    </SkeletonArea>
  );
}

const circle: CSSProperties = { width: 34, height: 34, borderRadius: 999, background: 'var(--surface)' };
const heroPill: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', maxWidth: '100%', height: 32, borderRadius: 999, background: 'var(--surface)' };
