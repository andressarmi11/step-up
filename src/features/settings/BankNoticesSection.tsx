import { useCallback, useEffect, useState } from 'react';
import { createToken, ingestUrl, savedToken } from '@/data/supabase/inbox';
import { useSession } from '@/features/auth/useSession';
import { useT } from '@/i18n/language';
import { BankNotifications, type BankNoticesStatus } from '@/lib/bankNotifications';
import { SMS_BANKS } from './smsBanks';
import { ControlRow, SettingsGroup, Switch } from './ui';

/** Its own ingest key, so regenerating a Shortcut's doesn't stop it. */
const TOKEN_LABEL = 'Android · Avisos del banco';

/**
 * Ajustes > Avisos del banco (Android app): one switch, the bank, and the
 * way to the system's "Acceso a notificaciones". The key is made and kept
 * on the phone; the person never sees or pastes it.
 */
export function BankNoticesSection() {
  const t = useT();
  const { session } = useSession();
  const uid = session?.user.id;
  const [status, setStatus] = useState<BankNoticesStatus | null>(null);
  const [bank, setBank] = useState('bancolombia');
  const [otherWord, setOtherWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const s = await BankNotifications.status();
    setStatus(s);
    if (s.word) {
      const known = SMS_BANKS.find((b) => b.word.toLowerCase() === s.word.toLowerCase());
      setBank(known ? known.id : 'other');
      if (!known) setOtherWord(s.word);
    }
  }, []);

  // Back from the system settings: the access may have changed.
  useEffect(() => {
    void refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  if (!status || !uid) return null;

  const wordFor = (id: string, other: string) => (id === 'other' ? other.trim() : SMS_BANKS.find((b) => b.id === id)?.word ?? '');
  const word = wordFor(bank, otherWord);

  async function toggle(on: boolean) {
    setError('');
    if (!on) {
      await BankNotifications.configure({ enabled: false });
      await refresh();
      return;
    }
    if (!word) { setError(t('bankNotices.needWord')); return; }
    setBusy(true);
    try {
      const token = savedToken(uid!, TOKEN_LABEL) ?? await createToken(TOKEN_LABEL);
      await BankNotifications.configure({ enabled: true, token, url: ingestUrl(), word });
      const s = await BankNotifications.status();
      setStatus(s);
      if (!s.granted) await BankNotifications.openAccessSettings();
    } catch {
      setError(t('automation.couldNotGenerate'));
    } finally {
      setBusy(false);
    }
  }

  function changeBank(id: string, other = otherWord) {
    setBank(id);
    setOtherWord(other);
    const w = wordFor(id, other);
    if (status?.enabled && w) void BankNotifications.configure({ enabled: true, word: w });
  }

  return (
    <SettingsGroup title={t('bankNotices.title')} note={t('bankNotices.privacy')}>
      <ControlRow label={t('bankNotices.toggle')}>
        <Switch on={status.enabled} onChange={(on) => void toggle(on)} label={t('bankNotices.toggle')} disabled={busy} />
      </ControlRow>
      <div style={{ padding: '12px 14px' }}>
        <label style={labelStyle}>
          {t('shortcutInstall.bankLabel')}
          <select value={bank} onChange={(e) => changeBank(e.target.value)} style={field}>
            {SMS_BANKS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            <option value="other">{t('shortcutInstall.bankOther')}</option>
          </select>
        </label>
        {bank === 'other' && (
          <label style={{ ...labelStyle, marginTop: 10 }}>
            {t('shortcutInstall.bankOtherLabel')}
            <input value={otherWord} onChange={(e) => changeBank('other', e.target.value)} style={field} />
          </label>
        )}
      </div>
      {status.enabled && !status.granted && (
        <div style={{ padding: '12px 14px', display: 'grid', gap: 10 }}>
          <p style={textStyle}>{t('bankNotices.needsAccess')}</p>
          <button type="button" onClick={() => void BankNotifications.openAccessSettings()} style={pill}>{t('bankNotices.grant')}</button>
          <p style={{ ...textStyle, color: 'var(--text-muted)' }}>{t('bankNotices.restrictedHint')}</p>
          <button type="button" onClick={() => void BankNotifications.openAppInfo()} style={pill}>{t('bankNotices.openAppInfo')}</button>
        </div>
      )}
      {status.enabled && status.granted && (
        <p style={{ ...textStyle, padding: '12px 14px', fontWeight: 600, color: 'var(--positive-text)' }}>{t('bankNotices.working')}</p>
      )}
      {error && <p role="alert" style={{ ...textStyle, padding: '12px 14px', color: 'var(--danger-text)' }}>{error}</p>}
    </SettingsGroup>
  );
}

const labelStyle: React.CSSProperties = { display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' };
const textStyle: React.CSSProperties = { margin: 0, fontSize: 'var(--text-sm)', lineHeight: 1.45 };

const field: React.CSSProperties = {
  display: 'block', width: '100%', marginTop: 4, minHeight: 40, padding: '0 10px', borderRadius: 10,
  border: '1px solid var(--line-strong)', background: 'var(--paper)', color: 'var(--text)', fontSize: 16,
};

const pill: React.CSSProperties = {
  border: 'none', background: 'var(--q10-soft)', color: 'var(--q10-text)', minHeight: 40, padding: '0 16px',
  borderRadius: 20, fontWeight: 600, fontSize: 'var(--text-sm)', cursor: 'pointer', justifySelf: 'start',
};
