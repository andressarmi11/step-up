import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { listPending, type InboxEntry } from '@/data/supabase/inbox';
import { useSession } from '@/features/auth/useSession';

/**
 * What automations left waiting for confirmation.
 *
 * It reloads on entry, on returning to the app — which is exactly when
 * something might have arrived, because the Shortcut runs with the app closed —
 * and once a minute while the app stays open.
 */
export function useInbox() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const enabled = isSupabaseConfigured() && userId !== null;
  const [pending, setPendientes] = useState<InboxEntry[]>([]);
  // The first answer arrived: the ?revisar= deep link waits for it.
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!isSupabaseConfigured() || !userId) {
      setPendientes([]);
      return;
    }
    try {
      setPendientes(await listPending());
    } catch {
      // Without a connection there's no inbox to show; it's not an error that
      // deserves interrupting anyone.
      setPendientes([]);
    } finally {
      setLoaded(true);
    }
  }, [userId]);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    if (!userId) return;
    function onBack() {
      if (document.visibilityState === 'visible') void reload();
    }
    document.addEventListener('visibilitychange', onBack);
    // A bank notice can arrive while the app is open (no push shows then):
    // look again every minute while the screen is visible.
    const every = window.setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onBack);
      window.clearInterval(every);
    };
  }, [userId, reload]);

  return { enabled, loaded, pending, reload };
}
