import { IconRefresh } from '@tabler/icons-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { haptic } from '@/lib/haptic';
import { isStandalone } from '@/lib/platform';
import { useT } from '@/i18n/language';
import { Spinner } from './Skeleton';

/** How far (after resistance) the finger has to drag before releasing reloads. */
const THRESHOLD = 90;

/**
 * Whether the touch began inside something that scrolls on its own (the
 * savings plan, Step up AI's chat, a list): the page behind it is always at
 * the top, so dragging down there is scrolling that box, never a reload.
 */
export function inInnerScroller(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.closest('[role="dialog"]')) return true;
    const { overflowY, position } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return true;
    // Full-screen layers (the plan) sit over the page: nothing under them should reload.
    if (position === 'fixed') return true;
  }
  return false;
}

/**
 * Reloads the app. A full reload on purpose, not a refetch: it's what
 * closing and reopening did — the only way there was to see what the
 * Shortcuts left in the inbox — and on start-up the app already runs a
 * full sync and re-reads the inbox. Local changes are safe: they live in
 * IndexedDB and that start-up sync uploads them.
 */
export function refreshApp(): void {
  haptic('medium');
  window.location.reload();
}

/**
 * Pull down from the top to refresh, like any iOS app.
 *
 * Only in the home-screen app: Safari already has its own, and both at
 * once would reload twice. Drags that start inside a sheet, a dialog, a
 * full-screen layer or anything that scrolls on its own are ignored, and so
 * are sideways drags (a chart, a row of chips): only a clear pull of the
 * page itself, from its top, reloads.
 */
export function PullToRefresh({ syncing = false }: { syncing?: boolean }) {
  const t = useT();
  const [pull, setPull] = useState(0);

  useEffect(() => {
    if (!isStandalone()) return;
    let startY: number | null = null;
    let startX = 0;
    let distance = 0;

    function onStart(e: TouchEvent) {
      startY = window.scrollY <= 0 && e.touches.length === 1 && !inInnerScroller(e.target) ? e.touches[0]!.clientY : null;
      startX = e.touches[0]?.clientX ?? 0;
      distance = 0;
    }
    function onMove(e: TouchEvent) {
      if (startY === null) return;
      const dy = e.touches[0]!.clientY - startY;
      const dx = Math.abs(e.touches[0]!.clientX - startX);
      if (window.scrollY > 0 || dy < 0 || dx > Math.abs(dy)) {
        startY = null;
        setPull(0);
        return;
      }
      // Half the finger's travel: the resistance that makes it feel pulled.
      distance = Math.max(0, e.touches[0]!.clientY - startY) / 2;
      setPull(Math.min(distance, THRESHOLD * 1.4));
    }
    function onEnd() {
      if (startY !== null && distance >= THRESHOLD) refreshApp();
      startY = null;
      distance = 0;
      setPull(0);
    }

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  // After letting go the app reloads and syncs: the same circle stays up
  // there, spinning, until the data is in, on whatever tab you were. Every
  // other sync (coming back to the app) shows it too.
  if (pull <= 0) {
    if (!syncing) return null;
    return (
      <div role="status" aria-label={t('sync.updating')} style={{ ...bubble, transform: 'translate(-50%, 0)' }}>
        <Spinner />
      </div>
    );
  }
  const ready = pull >= THRESHOLD;

  return (
    <div
      aria-hidden
      style={{
        ...bubble,
        color: ready ? 'var(--q10)' : 'var(--text-muted)',
        transform: `translate(-50%, ${pull}px) rotate(${pull * 4}deg)`,
        opacity: Math.min(1, pull / THRESHOLD),
      }}
    >
      <IconRefresh size={20} stroke={2} />
    </div>
  );
}

const bubble: CSSProperties = {
  position: 'fixed',
  top: 'calc(var(--safe-top) + 8px)',
  left: '50%',
  zIndex: 60,
  width: 40,
  height: 40,
  borderRadius: 20,
  display: 'grid',
  placeItems: 'center',
  background: 'var(--surface)',
  border: '1px solid var(--line-strong)',
  boxShadow: 'var(--shadow-2)',
};
