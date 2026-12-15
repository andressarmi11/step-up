import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addEntry } from '@/data/supabase/inbox';
import { useBreakpoint } from '@/app/useBreakpoint';
import type { Draft } from './review';
import { InboxPanel } from './InboxPanel';
import { InboxSheet } from './InboxSheet';
import { InboxToast } from './InboxToast';
import { useInboxReview, type InboxReview } from './useInboxReview';

interface InboxContextValue {
  /** Signed in with the cloud: the inbox exists. */
  enabled: boolean;
  /** What's waiting, newest first, with the user's corrections applied. */
  items: Draft[];
  /** The review is open (the sidebar item lights up). */
  open: boolean;
  /** Opens the review, on `id` or on the first one. */
  openAt: (id?: string) => void;
  /** Transactions just recorded from the inbox: the table tints them for a few seconds. */
  fresh: ReadonlySet<string>;
}

const InboxContext = createContext<InboxContextValue>({
  enabled: false, items: [], open: false, openAt: () => {}, fresh: new Set(),
});

export function useInboxContext(): InboxContextValue {
  return useContext(InboxContext);
}

/**
 * The whole review, for the phone's Por revisar screen (Índigo §2.1). Its
 * own context: it changes on every keystroke of the review, and only that
 * screen needs it, so the rest of the app doesn't re-render with it.
 */
const ReviewContext = createContext<InboxReview | null>(null);
export function useInboxReviewContext(): InboxReview | null {
  return useContext(ReviewContext);
}

/**
 * The inbox (BANDEJA.md, BANDEJA-WEB.md). Lives above the routes so the
 * header button, the sidebar item, the "Por revisar" card and a
 * notification's ?revisar=<id> all open the same review, and its undo toast
 * outlives it. A phone or tablet gets the bottom sheet, a desktop the side
 * panel; both draw useInboxReview.
 */
export function InboxProvider({ children, synced = true }: { children: ReactNode; /** This phone finished a pull: Anotar sin preguntar may run (mesa A1). */ synced?: boolean }) {
  const review = useInboxReview(synced);
  const desktop = useBreakpoint() === 'desktop';
  const [params, setParams] = useSearchParams();
  const { enabled, loaded, items, open, openAt, fresh, reload } = review;

  // A notification's deep link: /?revisar=<id>. Waits for the first load;
  // an entry already reviewed elsewhere just opens the list.
  const wanted = params.get('revisar');
  useEffect(() => {
    if (!wanted || !loaded) return;
    if (enabled && items.length > 0) openAt(items.some((d) => d.entry.id === wanted) ? wanted : undefined);
    const next = new URLSearchParams(params);
    next.delete('revisar');
    setParams(next, { replace: true });
  }, [wanted, loaded, enabled, items, openAt, params, setParams]);

  // "Compartir a Step up" (share_target, or the Android app's share sheet):
  // /?compartir=<text>. It goes into the inbox and opens on it.
  const shared = params.get('compartir');
  const sharing = useRef(false);
  useEffect(() => {
    if (!shared || !loaded || sharing.current) return;
    sharing.current = true;
    const next = new URLSearchParams(params);
    next.delete('compartir');
    next.delete('titulo');
    setParams(next, { replace: true });
    const text = shared.trim();
    if (!enabled || !text) { sharing.current = false; return; }
    void addEntry(text)
      .then(async (id) => { await reload(); openAt(id); })
      .catch(() => {})
      .finally(() => { sharing.current = false; });
  }, [shared, loaded, enabled, params, setParams, openAt, reload]);

  // The count on the app's icon (Badging API: installed PWA on iPhone,
  // Android and desktop). Nothing where it doesn't exist.
  const waiting = enabled ? items.length : 0;
  useEffect(() => { setAppBadge(waiting); }, [waiting]);

  const value = useMemo(() => ({ enabled, items, open, openAt, fresh }), [enabled, items, open, openAt, fresh]);

  return (
    <InboxContext.Provider value={value}>
      <ReviewContext.Provider value={review}>{children}</ReviewContext.Provider>
      {open && enabled && (desktop ? <InboxPanel review={review} /> : <InboxSheet review={review} initialView={review.openOnEntry ? 'detail' : 'list'} />)}
      {enabled && <InboxToast toast={review.toast} onUndo={() => void review.undo()} />}
    </InboxContext.Provider>
  );
}

/** Sets or clears the app icon's count; silent where the Badging API is missing. */
export function setAppBadge(n: number): void {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    const done = n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.();
    void done?.catch(() => {});
  } catch { /* not supported */ }
}
