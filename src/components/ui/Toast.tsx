import { useEffect, useState } from 'react';
import { useBreakpoint } from '@/app/useBreakpoint';
import { useT } from '@/i18n/language';

/**
 * A one-line message for 4 s ("Plan eliminado…"), from anywhere: the screen
 * that shows it may be gone by the time it should read (deleting the plan
 * closes the plan screen). The inbox has its own, with Deshacer. `undo`
 * adds a Deshacer button, for reversible actions that don't get a
 * confirmation (marking as paid, DIALOGOS.md §1).
 *
 * Audit 2026-11-15 FE-6: the timer waits while a finger, the pointer or the
 * keyboard focus is on it (WCAG 2.2.1), Deshacer is 44 px to the finger
 * (.hit), and the status region is always in the page, so a screen reader
 * announces the first message too.
 */
type ToastState = { message: string; undo?: () => void } | null;
type Listener = (toast: ToastState) => void;
const listeners = new Set<Listener>();
let timer: ReturnType<typeof setTimeout> | undefined;
let current: ToastState = null;

function startTimer() {
  clearTimeout(timer);
  timer = setTimeout(hideToast, current?.undo ? 5_000 : 4_000);
}

export function showToast(message: string, undo?: () => void): void {
  current = { message, undo };
  for (const l of listeners) l(current);
  startTimer();
}

/** On it (focus or pointer): it stays. Off it: the full time again. */
function holdToast() { clearTimeout(timer); }
function releaseToast() { if (current) startTimer(); }

function hideToast() {
  clearTimeout(timer);
  current = null;
  for (const l of listeners) l(null);
}

export function ToastHost() {
  const t = useT();
  const [toast, setToast] = useState<ToastState>(null);
  const desktop = useBreakpoint() === 'desktop';
  useEffect(() => {
    listeners.add(setToast);
    return () => { listeners.delete(setToast); };
  }, []);
  const shown = toast !== null;
  const undo = toast?.undo;
  return (
    <div
      role="status"
      aria-live="polite"
      onFocus={holdToast}
      onBlur={releaseToast}
      onPointerEnter={holdToast}
      onPointerLeave={releaseToast}
      style={{
        position: 'fixed', zIndex: 80, left: desktop ? '50%' : 16, right: desktop ? 'auto' : 16,
        transform: desktop ? 'translateX(-50%)' : undefined, maxWidth: desktop ? 560 : undefined,
        bottom: `calc(var(--safe-bottom) + ${desktop ? 24 : 100}px)`,
        opacity: shown ? 1 : 0, pointerEvents: undo ? 'auto' : 'none', transition: 'opacity .3s',
        display: 'flex', alignItems: 'center', gap: 12,
        background: 'var(--text)', color: 'var(--paper)', borderRadius: 14, padding: '13px 16px',
        fontSize: 'var(--fs-15)', fontWeight: 600, lineHeight: 1.35,
      }}
    >
      <span style={{ flex: 1 }}>{toast?.message}</span>
      {undo && (
        <button
          type="button"
          className="hit"
          onClick={() => { hideToast(); undo(); }}
          style={{ border: 'none', background: 'none', padding: '0 4px', minHeight: 32, color: 'var(--toast-action)', fontWeight: 700, fontSize: 'var(--fs-15)', cursor: 'pointer' }}
        >
          {t('inbox.undo')}
        </button>
      )}
    </div>
  );
}
