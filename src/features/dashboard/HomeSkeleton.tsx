import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Logo } from '@/components/ui/Logo';
import { useT } from '@/i18n/language';

/**
 * Inicio drawn as grey blocks while the data comes down, with one light
 * sweeping across (.skeleton-block in index.css; still under reduced motion).
 * Same sizes as DashboardScreen, so each block turns into its number without
 * the page jumping. `HomeSkeleton` is the whole screen (OnboardingGate);
 * `HomeSkeletonBody` goes under Inicio's real header while its queries load.
 */
export function HomeSkeleton() {
  const t = useT();
  return (
    <div style={{ minHeight: '100dvh', paddingTop: 'calc(var(--safe-top) + var(--gap-l))' }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 var(--gap-l)' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: 44 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Logo size={22} />
            <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.015em', whiteSpace: 'nowrap' }}>Step up</span>
          </span>
          <span style={{ display: 'flex', gap: 8 }}>
            <span style={{ ...pill, width: 40 }} />
            <span style={{ ...pill, width: 136 }} />
          </span>
        </header>
        <HomeSkeletonBody label={t('home.loadingYourData')} />
      </div>
    </div>
  );
}

export function HomeSkeletonBody({ label }: { label?: string }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  // Each block learns where it sits on screen, so the one light lines up
  // across all of them (see .skeleton-block).
  useLayoutEffect(() => {
    const measure = () => ref.current?.querySelectorAll<HTMLElement>('.skeleton-block').forEach((el) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--sk-x', `${r.left}px`);
      el.style.setProperty('--sk-y', `${r.top}px`);
    });
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  return (
    <div ref={ref} role="status" aria-label={label ?? t('home.loadingYourData')} aria-busy="true">
      <section style={{ padding: '34px 0 30px', display: 'grid', justifyItems: 'center' }}>
        <Block w={250} h={14} m="3px 0 10px" />
        <Block w={230} h={52} r={12} />
        <Block w={200} h={12} m="14px 0 0" />
        <Block w={160} h={10} m="8px 0 0" />
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
        <div style={{ ...card, border: '1px solid color-mix(in srgb, var(--q10) 28%, var(--line))', background: 'color-mix(in srgb, var(--q10) 9%, var(--surface))' }}>
          <Block w="60%" h={12} /><Block w="85%" h={22} m="10px 0 0" /><Block w="70%" h={10} m="8px 0 0" />
        </div>
        <div style={{ ...card, border: '1px solid color-mix(in srgb, var(--q25) 30%, var(--line))', background: 'color-mix(in srgb, var(--q25) 8%, var(--surface))' }}>
          <Block w="55%" h={12} /><Block w="75%" h={22} m="10px 0 0" /><Block w="80%" h={10} m="8px 0 0" />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, borderRadius: 'var(--radius-card)', overflow: 'hidden', background: 'var(--line)', border: '1px solid var(--line)' }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{ background: 'var(--surface)', padding: '14px 16px' }}>
            <Block w="55%" h={10} m="2px 0 0" /><Block w="75%" h={18} m="8px 0 0" />
          </div>
        ))}
      </div>

      <h2 style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.015em', margin: '30px 0 10px', padding: '8px 0' }}>
        {t('home.leftThisMonth')}
      </h2>
      <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', overflow: 'hidden' }} className="divided">
        {[140, 110, 160].map((w) => (
          <div key={w} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}>
            <Block w={26} h={26} r={13} />
            <Block w={38} h={38} r={12} />
            <span style={{ flex: 1, minWidth: 0 }}><Block w={w} h={12} /><Block w={70} h={9} m="8px 0 0" /></span>
            <Block w={72} h={14} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Block({ w, h, r, m }: { w: number | string; h: number; r?: number; m?: string }) {
  return <span className="skeleton-block" style={{ width: w, maxWidth: '100%', height: h, borderRadius: r, margin: m, flex: 'none' }} />;
}

const pill: CSSProperties = { height: 34, borderRadius: 999, border: '1px solid var(--line)', background: 'var(--surface)' };
const card: CSSProperties = { padding: 14, borderRadius: 20, minWidth: 0, minHeight: 104 };
