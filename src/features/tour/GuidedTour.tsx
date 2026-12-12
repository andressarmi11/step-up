import { normalizePayDays } from '@/domain/period/period';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useDialogo } from '@/components/ui/useDialogo';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { todayISO } from '@/lib/todayISO';
import { calculatePeriod } from '@/domain/period/period';
import { haptic } from '@/lib/haptic';
import { markTourDone } from './tourFlag';
import type { TextKey } from '@/i18n/texts';

/**
 * Welcome tour over Inicio (TUTORIAL.md §2–4): up to eight steps that light up
 * the real elements (data-tour="…"), then the "Todo listo" sheet.
 *
 * Not a [role=dialog]: index.css hides the + while one is open, and step
 * 2 is precisely about the +. The dim doesn't catch taps either, so the
 * app stays usable underneath ("no bloquea la navegación").
 */
// Each target is tried in order (the buzón button only exists signed in to
// the cloud; without it, the "por confirmar" row stands in). A step whose
// targets aren't on screen (no Compartidas without the cloud, no "Puedes
// gastar hoy" on an empty Inicio) is left out, and the counter with it.
const STEPS: { target: string[]; radius: number; title: TextKey; body: TextKey }[] = [
  { target: ['saldo'], radius: 24, title: 'tour.s1.title', body: 'tour.s1.bodyTwice' },
  { target: ['hoy'], radius: 20, title: 'tour.today.title', body: 'tour.today.body' },
  { target: ['nuevo'], radius: 99, title: 'tour.s2.title', body: 'tour.s2.body' },
  { target: ['buzon', 'por-confirmar'], radius: 20, title: 'tour.s3.title', body: 'tour.s3.body' },
  { target: ['compartidas'], radius: 99, title: 'tour.shared.title', body: 'tour.shared.body' },
  { target: ['movimientos'], radius: 12, title: 'tour.moves.title', body: 'tour.moves.body' },
  { target: ['tab-analisis'], radius: 27, title: 'tour.s4.title', body: 'tour.s4.body' },
  { target: ['tab-ajustes'], radius: 27, title: 'tour.settings.title', body: 'tour.settings.body' },
];
const find = (i: number) =>
  STEPS[i]!.target.map((k) => document.querySelector<HTMLElement>(`[data-tour="${k}"]`)).find(Boolean) ?? null;
const PAD = 6;
const DIM = 'color-mix(in srgb, black 78%, transparent)';

type Box = { top: number; left: number; width: number; height: number };

export function GuidedTour({ payDays, onClose }: {
  payDays: number[];
  /** `addFirst`: "Registrar mi primer movimiento" was tapped. */
  onClose: (addFirst: boolean) => void;
}) {
  const t = useT();
  const [step, setStep] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const final = step >= STEPS.length;

  const close = useCallback((addFirst: boolean) => {
    markTourDone();
    onClose(addFirst);
  }, [onClose]);

  // The real position of the element, plus 6 px, never past the screen's sides.
  useLayoutEffect(() => {
    if (final) return;
    const el = find(step);
    // Not on screen: on to the next step before this one paints.
    if (!el) { setStep((s) => s + 1); return; }
    if (getComputedStyle(el).position !== 'fixed') el.scrollIntoView({ block: 'nearest' });
    const measure = () => {
      const r = el.getBoundingClientRect();
      const left = Math.max(4, r.left - PAD);
      const right = Math.min(window.innerWidth - 4, r.right + PAD);
      setBox({ top: r.top - PAD, left, width: right - left, height: r.height + PAD * 2 });
    };
    measure();
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [step, final]);

  useEffect(() => { nextRef.current?.focus({ preventScroll: true }); }, [step]);
  // A dialog: Tab stays on the card, Escape skips the tour (audit C-9).
  const ref = useDialogo(() => close(false));

  const next = () => { haptic('light'); setStep((s) => s + 1); };

  if (final) {
    return (
      <div ref={ref} role="dialog" aria-modal="true" aria-label={t('tour.label')} style={{ position: 'fixed', inset: 0, zIndex: 70, background: DIM, display: 'flex', alignItems: 'flex-end', padding: 10, animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)' }}>
        <div
          style={{
            width: '100%', maxWidth: 560, margin: '0 auto',
            background: 'var(--surface)', border: 'none', borderRadius: 999,
            padding: '10px 20px calc(var(--safe-bottom) + 20px)', color: 'var(--text)',
            animation: 'slideUp var(--dur-med) var(--ease-spring-out)',
          }}
        >
          <div aria-hidden style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--handle)', margin: '0 auto 18px' }} />
          <h2 style={{ margin: 0, fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.02em' }}>{t('tour.doneTitle')}</h2>
          <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-15)', lineHeight: 1.45, color: 'var(--text-muted)' }}>{t('tour.doneBody')}</p>
          <button ref={nextRef} type="button" onClick={() => close(true)} style={{ ...primary, width: '100%', height: 52, marginTop: 20, fontSize: 'var(--fs-17)' }}>
            {t('tour.firstMovement')}
          </button>
          <button type="button" onClick={() => close(false)} style={{ ...quiet, width: '100%', height: 44, marginTop: 6 }}>
            {t('tour.goHome')}
          </button>
        </div>
      </div>
    );
  }

  const s = STEPS[step]!;
  const body = step === 0 ? stepOneBody(t, payDays) : t(s.body);
  // Only the steps whose element is on screen count.
  const shown = STEPS.map((_, i) => i === step || find(i) !== null);
  const total = shown.filter(Boolean).length;
  const n = shown.slice(0, step + 1).filter(Boolean).length;
  // Under the highlight when it sits in the top half, above it otherwise.
  const below = !box || box.top + box.height / 2 < window.innerHeight / 2;
  const cardPlace: CSSProperties = below
    ? { top: (box ? box.top + box.height : 80) + 12 }
    : { bottom: window.innerHeight - (box?.top ?? 0) + 12 };

  return (
    <div ref={ref} role="dialog" data-tour-dialog aria-modal="true" aria-label={t('tour.label')} style={{ position: 'fixed', inset: 0, zIndex: 70, pointerEvents: 'none' }}>
      <div
        data-testid="tour-highlight"
        aria-hidden
        style={{
          position: 'absolute', boxSizing: 'border-box', pointerEvents: 'none',
          ...(box ?? { top: 0, left: 0, width: 0, height: 0 }),
          borderRadius: box ? Math.min(s.radius, box.height / 2) : 0,
          border: box ? '2px solid var(--q10)' : 'none',
          boxShadow: `0 0 0 200vmax ${DIM}`,
          transition: 'all 350ms ease',
        }}
      />
      <div
        aria-live="polite"
        style={{
          position: 'absolute', left: 16, right: 16, maxWidth: 420, marginInline: 'auto', ...cardPlace,
          background: 'var(--surface)', border: 'none', borderRadius: 20, boxShadow: 'var(--shadow-2)',
          padding: '18px 18px 14px', color: 'var(--text)', pointerEvents: 'auto',
          transition: 'top 350ms ease, bottom 350ms ease',
        }}
      >
        <div style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--q10-text)' }}>{fill(t('tour.counter'), { n, total })}</div>
        <h2 style={{ margin: '4px 0 0', fontSize: 'var(--fs-22)', fontWeight: 600, letterSpacing: '-0.02em' }}>{t(s.title)}</h2>
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-15)', lineHeight: 1.45, color: 'var(--text-muted)' }}>{body}</p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
          <button type="button" onClick={() => close(false)} style={{ ...quiet, padding: '8px 0' }}>{t('tour.skip')}</button>
          <div aria-hidden style={{ display: 'flex', gap: 6 }}>
            {STEPS.map((_, i) => shown[i] && (
              <span key={i} style={{ width: i === step ? 18 : 6, height: 6, borderRadius: 3, background: i === step ? 'var(--q10)' : 'var(--line-strong)', transition: 'all 300ms' }} />
            ))}
          </div>
          <button ref={nextRef} type="button" onClick={next} style={{ ...primary, height: 44, padding: '0 22px', fontSize: 'var(--fs-15)' }}>
            {t('tour.next')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Step 1 follows "Cómo te pagan": the active fortnight or the active month. */
function stepOneBody(t: (k: TextKey) => string, payDays: number[]): string {
  const { start, end } = calculatePeriod(todayISO(), payDays);
  return normalizePayDays(payDays).length > 1
    ? fill(t('tour.s1.bodyTwice'), { a: Number(start.slice(8)), b: Number(end.slice(8)) })
    : fill(t('tour.s1.bodyOnce'), { a: shortDay(start), b: shortDay(end) });
}

const primary: CSSProperties = {
  borderRadius: 999, border: 'none', cursor: 'pointer', background: 'var(--action)', color: 'var(--on-action)', fontWeight: 600,
};
const quiet: CSSProperties = {
  border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontWeight: 600, fontSize: 'var(--fs-15)',
};
