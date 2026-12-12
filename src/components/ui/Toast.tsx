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
 * announces the first message too. Since 1.42.2 it sits at the top on
 * the phone and only Deshacer catches touches (Root, 2026-12-11).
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
    // Phone (Root, 2026-12-11): a small pill at the top, under the status
    // bar, instead of a wide bar over the list by the tab bar. Only Deshacer
    // takes touches: the rows under it stay usable while it shows.
    <div
      role="status"
      aria-live="polite"
      onFocus={holdToast}
      onBlur={releaseToast}
      style={{
        position: 'fixed', zIndex: 80, left: '50%', transform: `translate(-50%, ${shown || desktop ? 0 : -8}px)`,
        width: 'max-content', maxWidth: desktop ? 560 : 'calc(100% - 32px)',
        ...(desktop ? { bottom: 'calc(var(--safe-bottom) + 24px)' } : { top: 'calc(var(--safe-top) + 8px)' }),
        opacity: shown ? 1 : 0, pointerEvents: 'none', transition: 'opacity .25s, transform .25s',
        display: 'flex', alignItems: 'center', gap: 4,
        background: 'var(--text)', color: 'var(--paper)', borderRadius: desktop ? 14 : 999,
        padding: undo ? '4px 6px 4px 16px' : '10px 16px', boxShadow: 'var(--shadow-3)',
        fontSize: 'var(--fs-15)', fontWeight: 600, lineHeight: 1.3,
      }}
    >
      <span style={{ minWidth: 0 }}>{toast?.message}</span>
      {undo && (
        <button
          type="button"
          className="hit"
          onClick={() => { hideToast(); undo(); }}
          onPointerEnter={holdToast}
          onPointerLeave={releaseToast}
          style={{ pointerEvents: 'auto', flex: 'none', border: 'none', background: 'none', padding: '0 10px', minHeight: 36, color: 'var(--toast-action)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}
        >
          {t('inbox.undo')}
        </button>
      )}
    </div>
  );
}
