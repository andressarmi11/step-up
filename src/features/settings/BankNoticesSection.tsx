import { useCallback, useEffect, useState } from 'react';
import { IconBell } from '@tabler/icons-react';
import { useConfirm } from '@/components/ui/ConfirmSheet';
import { createToken, ingestUrl, savedToken } from '@/data/supabase/inbox';
import { useSession } from '@/features/auth/useSession';
import { useT } from '@/i18n/language';
import { BankNotifications, type BankNoticesStatus } from '@/lib/bankNotifications';
import {
  BANK_TOKEN_LABEL, bankDisclosureAccepted, bankWordProblem, ownBankNoticesStatus, recordBankDisclosure, stopBankNotices,
} from './bankNotices';
import { SMS_BANKS } from './smsBanks';
import { ControlRow, SettingsGroup, Switch } from './ui';

/**
 * Ajustes > Avisos del banco (Android app): one switch, the bank, and the
 * way to the system's "Acceso a notificaciones". The key is made and kept
 * on the phone; the person never sees or pastes it. The first switch-on
 * shows the disclosure ("Acepto") before Android's access screen; switching
 * off deletes the key, and a setup left by another account is reset.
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
  const [failed, setFailed] = useState(false);
  const confirm = useConfirm();

  const refresh = useCallback(async () => {
    if (!uid) return;
    let s: BankNoticesStatus;
    try {
      s = await ownBankNoticesStatus(uid);
    } catch {
      setFailed(true);
      return;
    }
    setStatus(s);
    if (s.word) {
      const known = SMS_BANKS.find((b) => b.word.toLowerCase() === s.word.toLowerCase());
      setBank(known ? known.id : 'other');
      if (!known) setOtherWord(s.word);
    }
  }, [uid]);

  // Back from the system settings: the access may have changed.
  useEffect(() => {
    void refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  if (!uid) return <p style={{ ...textStyle, padding: '0 4px' }}>{t('bankNotices.signIn')}</p>;
  if (failed) return <p role="alert" style={{ ...textStyle, padding: '0 4px', color: 'var(--danger-text)' }}>{t('bankNotices.unavailable')}</p>;
  if (!status) return null;

  const wordFor = (id: string, other: string) => (id === 'other' ? other.trim() : SMS_BANKS.find((b) => b.id === id)?.word ?? '');
  const word = wordFor(bank, otherWord);

  function wordError(w: string): string {
    if (!w) return t('bankNotices.needWord');
    const problem = bankWordProblem(w);
    if (problem === 'short') return t('bankNotices.wordShort');
    if (problem === 'common') return t('bankNotices.wordCommon');
    return '';
  }

  async function toggle(on: boolean) {
    setError('');
    if (!on) {
      setBusy(true);
      // Off deletes the key too (audit 1.4.0 E-2): a new one is made on the next switch-on.
      await stopBankNotices({ uid, dropServerKey: true, keepWord: true });
      setBusy(false);
      await refresh();
      return;
    }
    const problem = wordError(word);
    if (problem) { setError(problem); return; }
    if (!bankDisclosureAccepted(uid!)) {
      const ok = await confirm({
        icon: <IconBell size={22} stroke={1.9} />,
        tone: 'q10',
        title: t('bankNotices.discloseTitle'),
        body: t('bankNotices.discloseBody'),
        confirmLabel: t('bankNotices.discloseAccept'),
        cancelLabel: t('bankNotices.discloseLater'),
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      if (!bankDisclosureAccepted(uid!)) await recordBankDisclosure(uid!);
      const token = savedToken(uid!, BANK_TOKEN_LABEL) ?? await createToken(BANK_TOKEN_LABEL);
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

  /** Saved when the bank is picked or the word field is left, never on each key (audit 1.4.0 G-1). */
  function saveWord(id: string, other: string) {
    const w = wordFor(id, other);
    const problem = wordError(w);
    setError(status?.enabled ? problem : '');
    if (status?.enabled && !problem) void BankNotifications.configure({ enabled: true, word: w });
  }

  function changeBank(id: string) {
    setBank(id);
    if (id !== 'other') saveWord(id, otherWord);
  }

  return (
    <SettingsGroup title={t('bankNotices.title')} note={t('bankNotices.privacy')}>
      <ControlRow label={t('bankNotices.toggle')}>
        <Switch on={status.enabled} onChange={(on) => void toggle(on)} label={t('bankNotices.toggle')} disabled={busy} />
      </ControlRow>
      <div style={{ padding: '12px 14px' }}>
        <label style={labelStyle}>
          {t('shortcutInstall.bankLabel')}
          <select className="app-select" value={bank} onChange={(e) => changeBank(e.target.value)} style={{ display: 'block', width: '100%', marginTop: 4 }}>
            {SMS_BANKS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            <option value="other">{t('shortcutInstall.bankOther')}</option>
          </select>
        </label>
        {bank === 'other' && (
          <label style={{ ...labelStyle, marginTop: 10 }}>
            {t('shortcutInstall.bankOtherLabel')}
            <input
              value={otherWord}
              minLength={4}
              onChange={(e) => setOtherWord(e.target.value)}
              onBlur={() => saveWord('other', otherWord)}
              style={field}
            />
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
  display: 'block', width: '100%', marginTop: 4, minHeight: 44, padding: '0 10px', borderRadius: 10,
  border: '1px solid var(--line-strong)', background: 'var(--paper)', color: 'var(--text)', fontSize: 'var(--fs-17)',
};

const pill: React.CSSProperties = {
  border: 'none', background: 'var(--q10-soft)', color: 'var(--q10-text)', minHeight: 44, padding: '0 16px',
  borderRadius: 20, fontWeight: 600, fontSize: 'var(--text-sm)', cursor: 'pointer', justifySelf: 'start',
};
