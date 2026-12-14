import { useState } from 'react';
import { syncErrorText } from '@/components/ui/syncErrorText';
import { IconCheck, IconLogout } from '@tabler/icons-react';
import { getSupabase } from '@/data/supabase/client';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { clearLocalDevice } from './clearLocalDevice';
import { SIGNED_OUT_EMAIL_KEY } from '@/features/auth/signedOut';
import { removePushSubscription } from '@/data/supabase/pushSubscriptions';
import { stopBankNotices } from './bankNotices';

/** Best-effort: a push problem never blocks signing out. Wiping the phone also unsubscribes the browser. */
async function dropPushSubscription(unsubscribe: boolean): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    await removePushSubscription(subscription.endpoint);
    if (unsubscribe) await subscription.unsubscribe();
  } catch { /* offline or unsupported: nothing to undo */ }
}

/**
 * ¿Cerrar sesión? (redesign §9f). The data stays in the account; the
 * optional checkbox also wipes this device (clearLocalDevice), for a phone
 * that isn't yours. Signing out makes AuthGate show the login screen.
 */
export function LogoutSheet({ email, onClose }: { email: string; onClose: () => void }) {
  const t = useT();
  const [wipe, setWipe] = useState(false);
  const [everywhere, setEverywhere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const supabase = await getSupabase();
      // Before signOut, while the session can still delete its own row:
      // otherwise this device keeps getting the account's reminders and
      // inbox pushes after signing out.
      await dropPushSubscription(wipe);
      // Same for Avisos del banco: else the next account's SMS reach this
      // one's inbox (audit 1.4.0 D-1).
      await stopBankNotices({ dropServerKey: true });
      // Only this device, unless asked for all (audit 2026-12-14, Root's D9):
      // supabase-js signs out every session by default, so signing out on one
      // phone used to close the others too. Ticked, a lost phone loses its
      // session as well (this one included).
      const { error: err } = await supabase.auth.signOut({ scope: everywhere ? 'global' : 'local' });
      if (err) throw err;
      // §9f: the login screen comes back with this email already typed and
      // a green notice. sessionStorage: it survives the wipe's reload (which
      // clears localStorage) and dies with the tab.
      try { sessionStorage.setItem(SIGNED_OUT_EMAIL_KEY, email); } catch { /* private mode */ }
      // After signOut, never before: a failed sign-out must not leave the
      // user logged in with an empty phone.
      if (wipe) {
        await clearLocalDevice();
        // The login screen already showed (and consumed) it for a moment
        // before this reload: leave it again for the fresh page.
        try { sessionStorage.setItem(SIGNED_OUT_EMAIL_KEY, email); } catch { /* private mode */ }
        // A fresh start: nothing in memory from the account survives either
        // (open queries, module caches), and the login screen loads blank.
        window.location.reload();
      }
    } catch (e) {
      setError(syncErrorText(e instanceof Error ? e.message : String(e)));
      setBusy(false);
    }
  }

  return (
    <ConfirmSheet
      busy={busy}
      options={{
        tone: 'q10',
        icon: <IconLogout size={22} stroke={1.9} />,
        title: t('set.logoutQuestion'),
        body: email ? fill(t('set.logoutBody'), { email }) : t('set.logoutBodyNoEmail'),
        confirmLabel: t('cloud.signOut'),
      }}
      onResult={(choice) => { if (choice) void confirm(); else onClose(); }}
    >
      <Check checked={everywhere} onChange={setEverywhere} label={t('set.everywhere')} hint={t('set.everywhereHint')} />
      <Check checked={wipe} onChange={setWipe} label={t('set.wipeDevice')} hint={t('set.wipeDeviceHint')} />
      {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 'var(--text-sm)', color: 'var(--danger-text)' }}>{error}</p>}
    </ConfirmSheet>
  );
}

/** One of the sheet's options: a row with a red box that ticks. */
function Check({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label style={{
      display: 'flex', alignItems: 'center', gap: 12, marginTop: 12, background: 'var(--surface-sunken)',
      borderRadius: 14, padding: '12px 14px', cursor: 'pointer', textAlign: 'left', position: 'relative',
    }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
      />
      <span aria-hidden style={{
        width: 22, height: 22, borderRadius: 7, flex: 'none', display: 'grid', placeItems: 'center',
        border: `2px solid ${checked ? 'var(--danger)' : 'var(--line-strong)'}`,
        background: checked ? 'var(--danger)' : 'transparent', color: 'var(--on-accent)',
      }}>
        {checked && <IconCheck size={13} stroke={3.2} />}
      </span>
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', fontSize: 'var(--text-md)', fontWeight: 600 }}>{label}</span>
        <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{hint}</span>
      </span>
    </label>
  );
}
