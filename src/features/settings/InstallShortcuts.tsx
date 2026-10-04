import { useState } from 'react';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { createToken } from '@/data/supabase/inbox';
import { useSession } from '@/features/auth/useSession';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { SMS_BANKS } from './smsBanks';
import { SettingsGroup, groupTitle } from './ui';

export type ShortcutKind = 'dictado' | 'sms';

/**
 * The two ready-made Shortcuts (docs/ATAJOS_IOS.md, "One-tap install"): signed
 * .shortcut files served with the app (public/atajos, built and signed on a
 * Mac with `npm run shortcuts`). Each one asks for the key when it's added,
 * so the file is the same for everybody, and its name is the Shortcut's
 * name. The env vars let the e2e build point them elsewhere.
 */
const SHORTCUT_FILES: Record<ShortcutKind, string> = {
  dictado: (import.meta.env.VITE_SHORTCUT_DICTATION_URL as string | undefined) || `${import.meta.env.BASE_URL}atajos/Step%20Up%20Dictado.shortcut`,
  sms: (import.meta.env.VITE_SHORTCUT_SMS_URL as string | undefined) || `${import.meta.env.BASE_URL}atajos/Step%20Up%20SMS.shortcut`,
};

const SHORTCUT_NAMES: Record<ShortcutKind, string> = { dictado: 'Step Up Dictado', sms: 'Step Up SMS' };

/** The file's full address: Atajos downloads it itself, from outside the app. */
function fileUrl(kind: ShortcutKind): string {
  return new URL(SHORTCUT_FILES[kind], window.location.origin).href;
}

/**
 * Opens Atajos straight on the import screen: it downloads the signed file
 * itself. A plain link to the file stayed inside the installed app, where
 * the service worker answered with the app (404 in the router), and
 * Safari would ask to download it first anyway.
 */
function importUrl(kind: ShortcutKind): string {
  return `shortcuts://import-shortcut?url=${encodeURIComponent(fileUrl(kind))}&name=${encodeURIComponent(SHORTCUT_NAMES[kind])}`;
}

/** The ingest_tokens label: one key per installed Shortcut. */
const TOKEN_LABEL: Record<ShortcutKind, string> = {
  dictado: 'Atajo · Dictado',
  sms: 'Atajo · SMS',
};

const ROWS: Array<{ kind: ShortcutKind; title: TextKey; body: TextKey }> = [
  { kind: 'dictado', title: 'shortcutInstall.dictationTitle', body: 'shortcutInstall.dictationBody' },
  { kind: 'sms', title: 'shortcutInstall.smsTitle', body: 'shortcutInstall.smsBody' },
];

const AUTOMATION_STEPS: TextKey[] = [
  'shortcutInstall.automationStep1',
  'shortcutInstall.automationStep2',
  'shortcutInstall.automationStep3',
  'shortcutInstall.automationStep4',
];

/**
 * Copies a text that isn't there yet. iOS only lets a page write the
 * clipboard inside the tap, and the key comes back from the server after
 * it: a ClipboardItem that takes a promise is written during the tap and
 * filled when the key arrives. Elsewhere, a plain write after the fact.
 */
async function copyWhenReady(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return;
    } catch {
      // Falls through to writeText, which rethrows if the key itself failed.
    }
  }
  await navigator.clipboard.writeText(await text);
}

type RowState =
  | { step: 'idle' }
  | { step: 'busy' }
  | { step: 'ready'; key: string; copied: boolean }
  | { step: 'error'; message: string };

/**
 * "Instalar con un toque": a fresh key for that Shortcut goes to the
 * clipboard, and the link opens Shortcuts, which asks for it on "Add
 * Shortcut". Opening the link is a second tap on purpose: a link the user
 * taps is what iOS hands to the Shortcuts app; one opened by script after
 * waiting for the server gets blocked or lands in Safari.
 */
export function InstallShortcuts() {
  const { session } = useSession();
  const t = useT();
  const [state, setState] = useState<Record<ShortcutKind, RowState>>({ dictado: { step: 'idle' }, sms: { step: 'idle' } });
  const [bank, setBank] = useState('bancolombia');
  const [otherWord, setOtherWord] = useState('');
  const bankWord = bank === 'other' ? otherWord.trim() : SMS_BANKS.find((b) => b.id === bank)?.word ?? '';

  const rows = ROWS.filter((r) => SHORTCUT_FILES[r.kind]);
  if (!rows.length || !isSupabaseConfigured() || !session) return null;

  const set = (kind: ShortcutKind, s: RowState) => setState((prev) => ({ ...prev, [kind]: s }));

  async function install(kind: ShortcutKind) {
    set(kind, { step: 'busy' });
    const key = createToken(TOKEN_LABEL[kind]);
    let copied = true;
    try {
      await copyWhenReady(key);
    } catch {
      copied = false;
    }
    try {
      set(kind, { step: 'ready', key: await key, copied });
    } catch (e) {
      set(kind, { step: 'error', message: e instanceof Error ? e.message : t('automation.couldNotGenerate') });
    }
  }

  return (
    <>
    <SettingsGroup title={t('shortcutInstall.title')} note={t('shortcutInstall.note')}>
      {rows.map(({ kind, title, body }) => {
        const s = state[kind];
        return (
          <div key={kind} data-testid={`install-${kind}`} style={{ padding: '14px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{t(title)}</div>
                <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', lineHeight: 1.4, marginTop: 2 }}>{t(body)}</div>
              </div>
              {s.step !== 'ready' && (
                <button type="button" onClick={() => install(kind)} disabled={s.step === 'busy'} style={pill}>
                  {s.step === 'busy' ? t('automation.generating') : t('shortcutInstall.install')}
                </button>
              )}
            </div>

            {s.step === 'ready' && (
              <div style={{ marginTop: 12 }}>
                {s.copied ? (
                  <p style={{ margin: '0 0 10px', fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--positive-text)' }}>
                    {t('shortcutInstall.keyCopied')}
                  </p>
                ) : (
                  <>
                    <p style={{ margin: '0 0 6px', fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>{t('shortcutInstall.copyByHand')}</p>
                    <code style={{ display: 'block', fontSize: 11, wordBreak: 'break-all', marginBottom: 10, userSelect: 'all' }}>{s.key}</code>
                  </>
                )}
                <a href={importUrl(kind)} style={{ ...pill, display: 'flex', justifyContent: 'center', alignItems: 'center', textDecoration: 'none', minHeight: 44 }}>
                  {t('shortcutInstall.open')}
                </a>
                <a href={fileUrl(kind)} target="_blank" rel="noreferrer" download style={{ display: 'block', textAlign: 'center', marginTop: 8, fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                  {t('shortcutInstall.downloadFile')}
                </a>
                {kind === 'sms' && (
                  <>
                    <p style={{ margin: '14px 0 6px', fontSize: 'var(--text-sm)', fontWeight: 700 }}>{t('shortcutInstall.automationTitle')}</p>
                    <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 10 }}>
                      {t('shortcutInstall.bankLabel')}
                      <select value={bank} onChange={(e) => setBank(e.target.value)} style={field}>
                        {SMS_BANKS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        <option value="other">{t('shortcutInstall.bankOther')}</option>
                      </select>
                    </label>
                    {bank === 'other' && (
                      <label style={{ display: 'block', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: 10 }}>
                        {t('shortcutInstall.bankOtherLabel')}
                        <input value={otherWord} onChange={(e) => setOtherWord(e.target.value)} style={field} />
                      </label>
                    )}
                    <ol style={{ margin: 0, paddingLeft: 20, fontSize: 'var(--text-sm)', lineHeight: 1.5 }}>
                      {AUTOMATION_STEPS.map((step) => (
                        <li key={step}>{fill(t(step), { word: `"${bankWord || '…'}"` })}</li>
                      ))}
                    </ol>
                  </>
                )}
              </div>
            )}
            {s.step === 'error' && (
              <p role="alert" style={{ color: 'var(--danger-text)', fontSize: 'var(--text-sm)', margin: '8px 0 0' }}>{s.message}</p>
            )}
          </div>
        );
      })}
    </SettingsGroup>
    {/* What follows on the screen is the key card: the do-it-yourself way. */}
    <h2 style={{ ...groupTitle, margin: '22px 6px 8px' }}>{t('shortcutInstall.byHand')}</h2>
    </>
  );
}

const field: React.CSSProperties = {
  display: 'block', width: '100%', marginTop: 4, minHeight: 40, padding: '0 10px', borderRadius: 10,
  border: '1px solid var(--line-strong)', background: 'var(--paper)', color: 'var(--text)', fontSize: 16,
};

const pill: React.CSSProperties = {
  border: 'none', background: 'var(--q10-soft)', color: 'var(--q10-text)', height: 36, padding: '0 16px',
  borderRadius: 18, fontWeight: 600, fontSize: 'var(--text-sm)', cursor: 'pointer', flex: 'none',
};
