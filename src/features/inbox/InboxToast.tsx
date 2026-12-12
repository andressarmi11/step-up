import { useBreakpoint } from '@/app/useBreakpoint';
import { useT } from '@/i18n/language';

/**
 * "Anotado · Uber $ 18.000 — Deshacer", for 5 s (BANDEJA.md). It's what
 * lets Descartar go without a confirmation. A pill at the top on the
 * phone, over the sheet or the screen alike (1.42.2).
 */
export function InboxToast({ toast, onUndo }: {
  toast: { message: string; undo?: unknown } | null;
  onUndo: () => void;
}) {
  const t = useT();
  const desktop = useBreakpoint() === 'desktop';
  const shown = toast !== null;
  // Phone (Root, 2026-12-11): the same small pill at the top as every other
  // Deshacer, out of the list's and the sheet's way; only Deshacer takes touches.
  return (
    <div
      // A status only while it says something: an empty live region would be
      // one more "status" on every screen.
      role={shown ? 'status' : undefined}
      aria-hidden={shown ? undefined : true}
      aria-live="polite"
      style={{
        position: 'fixed', zIndex: 70, left: '50%', transform: `translate(-50%, ${shown || desktop ? 0 : -8}px)`,
        width: 'max-content', maxWidth: desktop ? 560 : 'calc(100% - 32px)', whiteSpace: 'nowrap',
        ...(desktop ? { bottom: 'calc(var(--safe-bottom) + 24px)' } : { top: 'calc(var(--safe-top) + 8px)' }),
        opacity: shown ? 1 : 0, pointerEvents: 'none',
        transition: 'opacity .25s, transform .25s',
        background: 'var(--text)', color: 'var(--paper)', borderRadius: desktop ? 14 : 999, boxShadow: 'var(--shadow-3)',
        padding: toast?.undo ? '0 6px 0 16px' : '0 16px', height: desktop ? 46 : 44, display: 'flex', alignItems: 'center', gap: 4,
        fontSize: 'var(--fs-15)', fontWeight: 600,
      }}
    >
      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {toast?.message}
      </span>
      {toast?.undo ? (
        <button
          type="button"
          onClick={onUndo}
          style={{
            pointerEvents: 'auto', flex: 'none', border: 'none', background: 'none', cursor: 'pointer', height: 36, padding: '0 10px',
            color: 'var(--toast-action)', fontWeight: 600, fontSize: 'var(--fs-15)',
          }}
        >
          {t('inbox.undo')}
        </button>
      ) : null}
    </div>
  );
}
