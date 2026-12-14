import { useCallback, useEffect, useState } from 'react';
import { IconTrash } from '@tabler/icons-react';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { syncErrorText } from '@/components/ui/syncErrorText';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { deleteToken, listTokens, type TokenInfo } from '@/data/supabase/inbox';
import { useSession } from '@/features/auth/useSession';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';
import { BANK_TOKEN_LABEL } from './bankNotices';
import { SettingsGroup } from './ui';

/** The Shortcut's own name for the labels the app writes; anything else is one built by hand. */
const KNOWN: Record<string, string> = {
  'Atajo · Dictado': 'Step Up Dictado',
  'Atajo · SMS': 'Step Up SMS',
};

/** The device's local day of a timestamp. */
function localDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Usada hoy", "Usada ayer", "Usada hace 12 días", "Nunca se ha usado". */
export function lastUseText(t: (k: TextKey) => string, lastUsedAt: string | null, today: string): string {
  if (!lastUsedAt) return t('keys.never');
  const days = Math.round((Date.parse(today) - Date.parse(localDay(lastUsedAt))) / 86_400_000);
  if (days <= 0) return t('keys.usedToday');
  if (days === 1) return t('keys.usedYesterday');
  return fill(t('keys.usedDays'), { n: days });
}

/**
 * Claves de los Atajos (audit 2026-12-14, SEC-3; Root's D9): every key this
 * account has, when it was last used, and "Borrar" for the ones no longer in
 * use. A key never expires on its own (that would break a Shortcut used once
 * a year without warning), so the person sees it and decides.
 */
export function ShortcutKeysSection() {
  const t = useT();
  const { session } = useSession();
  const [keys, setKeys] = useState<TokenInfo[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signedIn = isSupabaseConfigured() && !!session;

  const load = useCallback(() => {
    listTokens().then(setKeys, () => setKeys([]));
  }, []);
  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);

  if (!signedIn || !keys?.length) return null;
  const today = todayISO();
  const nameOf = (label: string) => KNOWN[label] ?? (label === BANK_TOKEN_LABEL ? t('bankNotices.title') : t('keys.manual'));

  async function remove(label: string) {
    setBusy(true);
    setError('');
    try {
      await deleteToken(label);
      setAsking(null);
      load();
    } catch (e) {
      setError(syncErrorText(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsGroup title={t('keys.title')} note={t('keys.note')}>
        {keys.map((k) => (
          <div key={k.label} data-testid="shortcut-key" style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '6px 8px 6px 16px' }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 'var(--fs-15)' }}>{nameOf(k.label)}</span>
              <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{lastUseText(t, k.lastUsedAt, today)}</span>
            </span>
            <button
              type="button"
              onClick={() => { setError(''); setAsking(k.label); }}
              aria-label={fill(t('keys.deleteAria'), { label: nameOf(k.label) })}
              style={{ minHeight: 44, minWidth: 44, padding: '0 8px', border: 'none', background: 'none', font: 'inherit', fontSize: 'var(--fs-15)', color: 'var(--danger-text)', cursor: 'pointer' }}
            >
              {t('keys.delete')}
            </button>
          </div>
        ))}
      </SettingsGroup>
      {asking !== null && (
        <ConfirmSheet
          busy={busy}
          options={{
            icon: <IconTrash size={22} stroke={1.9} />,
            title: fill(t('keys.deleteQuestion'), { label: nameOf(asking) }),
            body: t('keys.deleteBody'),
            confirmLabel: t('keys.delete'),
          }}
          onResult={(choice) => { if (choice) void remove(asking); else setAsking(null); }}
        >
          {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 'var(--fs-13)', color: 'var(--danger-text)' }}>{error}</p>}
        </ConfirmSheet>
      )}
    </>
  );
}
