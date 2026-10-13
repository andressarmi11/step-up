import { useEffect, useState } from 'react';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { createToken, savedToken } from '@/data/supabase/inbox';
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

/**
 * The file's full address. The button downloads it to Files, and opening it
 * there imports it: iOS no longer accepts shortcuts://import-shortcut with a
 * file that isn't on iCloud ("La URL del atajo … no es válida").
 */
function fileUrl(kind: ShortcutKind): string {
  return new URL(SHORTCUT_FILES[kind], window.location.origin).href;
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

/** The Shortcut's name, as Files and the automation list show it. */
const SHORTCUT_NAME: Record<ShortcutKind, string> = {
  dictado: 'Step Up Dictado',
  sms: 'Step Up SMS',
};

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
 * clipboard, and the link downloads the Shortcut, which asks for it on "Add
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

  const uid = session?.user.id;
  const saved: Record<ShortcutKind, string | null> = {
    dictado: uid ? savedToken(uid, TOKEN_LABEL.dictado) : null,
    sms: uid ? savedToken(uid, TOKEN_LABEL.sms) : null,
  };
  const [copiedSaved, setCopiedSaved] = useState<ShortcutKind | null>(null);
  const [files, setFiles] = useState<Partial<Record<ShortcutKind, File>>>({});

  // The file is fetched ahead: iOS only opens the share sheet inside the tap.
  const readyKinds = (Object.keys(state) as ShortcutKind[]).filter((k) => state[k].step === 'ready').join();
  useEffect(() => {
    for (const kind of readyKinds.split(',').filter(Boolean) as ShortcutKind[]) {
      if (files[kind]) continue;
      void fetch(fileUrl(kind))
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then((blob) => setFiles((prev) => ({ ...prev, [kind]: new File([blob], `${SHORTCUT_NAME[kind]}.shortcut`, { type: blob.type || 'application/octet-stream' }) })))
        .catch(() => undefined);
    }
  }, [readyKinds, files]);

  const rows = ROWS.filter((r) => SHORTCUT_FILES[r.kind]);
  if (!rows.length || !isSupabaseConfigured() || !session) return null;

  const set = (kind: ShortcutKind, s: RowState) => setState((prev) => ({ ...prev, [kind]: s }));

  async function copySaved(kind: ShortcutKind) {
    const key = saved[kind];
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      setCopiedSaved(kind);
      setTimeout(() => setCopiedSaved(null), 1800);
    } catch {
      set(kind, { step: 'error', message: t('automation.clipboardBlocked') });
    }
  }

  /**
   * In the app installed on the home screen, following the link turns the
   * whole app into iOS's file preview, with no way back. The share sheet
   * opens Atajos and leaves the app where it was; the link stays for
   * browsers that can't share files.
   */
  function openFile(kind: ShortcutKind, e: React.MouseEvent) {
    const file = files[kind];
    if (!file || !navigator.canShare?.({ files: [file] })) return;
    e.preventDefault();
    void navigator.share({ files: [file] }).catch(() => undefined);
  }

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
            {s.step !== 'ready' && saved[kind] && (
              <button type="button" onClick={() => copySaved(kind)} style={{ ...pill, marginTop: 10 }}>
                {copiedSaved === kind ? t('automation.copiedTick') : t('shortcutInstall.copySaved')}
              </button>
            )}
            <div>
            </div>

            {kind === 'sms' && (
              <div style={{ marginTop: 12 }}>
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
              </div>
            )}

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
                <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 14 }}>
                  <Step n={1} text={t('shortcutInstall.downloadStep')}>
                    <a href={fileUrl(kind)} target="_blank" rel="noreferrer" download onClick={(e) => openFile(kind, e)} style={{ ...pill, display: 'flex', justifyContent: 'center', alignItems: 'center', textDecoration: 'none', minHeight: 44 }}>
                      {t('shortcutInstall.open')}
                    </a>
                  </Step>
                  <Step n={2} text={t('shortcutInstall.openHint')}>
                    <IosMock title={t('shortcutInstall.mock.downloads')} rows={[{ label: `${SHORTCUT_NAME[kind]}.shortcut`, hl: true }]} />
                  </Step>
                  <Step n={3} text={t('shortcutInstall.addStep')}>
                    <IosMock title={SHORTCUT_NAME[kind]} rows={[{ label: t('shortcutInstall.mock.keyQuestion'), value: 'mf_…', hl: true }]} button={t('shortcutInstall.mock.add')} />
                  </Step>
                  {kind === 'sms' && (
                    <>
                      <Step n={4} text={t('shortcutInstall.automationStep1')}>
                        <IosMock title={t('shortcutInstall.mock.automation')} plus rows={[{ label: t('shortcutInstall.mock.message'), hl: true }]} />
                        <a href="shortcuts://" style={{ ...pill, display: 'flex', justifyContent: 'center', alignItems: 'center', textDecoration: 'none', minHeight: 44, marginTop: 10, maxWidth: 210 }}>
                          {t('shortcutInstall.openShortcuts')}
                        </a>
                      </Step>
                      <Step n={5} text={fill(t('shortcutInstall.automationStep2'), { word: `"${bankWord || '…'}"` })}>
                        <IosMock title={t('shortcutInstall.mock.message')} rows={[
                          { label: t('shortcutInstall.mock.contains'), value: bankWord || '…', hl: true },
                          { label: t('shortcutInstall.mock.runNow'), toggle: true, hl: true },
                        ]} button={t('shortcutInstall.mock.next')} />
                      </Step>
                      <Step n={6} text={t('shortcutInstall.automationStep4')}>
                        <IosMock title={t('shortcutInstall.mock.automation')} rows={[
                          { label: t('shortcutInstall.mock.blank'), muted: true },
                          { label: SHORTCUT_NAME.sms, hl: true },
                        ]} />
                      </Step>
                    </>
                  )}
                </ol>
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

/** One numbered step, with its small picture under the text. */
function Step({ n, text, children }: { n: number; text: string; children?: React.ReactNode }) {
  return (
    <li style={{ display: 'grid', gridTemplateColumns: '24px 1fr', gap: 10 }}>
      <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, background: 'var(--q10-soft)', color: 'var(--q10-text)', fontWeight: 700, fontSize: 13, display: 'grid', placeItems: 'center' }}>{n}</span>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: '2px 0 8px', fontSize: 'var(--text-sm)', lineHeight: 1.45 }}>{text}</p>
        {children}
      </div>
    </li>
  );
}

type MockRow = { label: string; value?: string; hl?: boolean; toggle?: boolean; muted?: boolean };

/**
 * A small drawing of the iOS screen for that step, with what to tap
 * outlined: the same everywhere and in both themes, unlike a real
 * screenshot. Decorative: the step's text says it all.
 */
function IosMock({ title, rows, button, plus }: { title: string; rows: MockRow[]; button?: string; plus?: boolean }) {
  return (
    <div aria-hidden data-testid="ios-mock" style={{ width: 210, maxWidth: '100%', borderRadius: 16, border: '1px solid var(--line-strong)', background: 'var(--paper)', padding: 10, fontSize: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
        <span>{title}</span>
        {plus && <span style={{ ...mockHl, width: 22, height: 22, borderRadius: 11, display: 'grid', placeItems: 'center', color: '#0a84ff', fontSize: 16, lineHeight: 1 }}>+</span>}
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        {rows.map((r) => (
          <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 8px', borderRadius: 8, background: 'var(--line)', opacity: r.muted ? 0.45 : 1, ...(r.hl ? mockHl : null) }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
            {r.value && <span style={{ fontWeight: 700, color: '#0a84ff' }}>{r.value}</span>}
            {r.toggle && <span style={{ width: 26, height: 16, borderRadius: 8, background: '#34c759', position: 'relative', flex: 'none' }}><span style={{ position: 'absolute', right: 2, top: 2, width: 12, height: 12, borderRadius: 6, background: '#fff' }} /></span>}
          </div>
        ))}
      </div>
      {button && <div style={{ ...mockHl, marginTop: 8, borderRadius: 8, padding: '7px 0', textAlign: 'center', background: '#0a84ff', color: '#fff', fontWeight: 700 }}>{button}</div>}
    </div>
  );
}

const mockHl: React.CSSProperties = { outline: '2px solid #ff9f0a', outlineOffset: 1 };

const field: React.CSSProperties = {
  display: 'block', width: '100%', marginTop: 4, minHeight: 40, padding: '0 10px', borderRadius: 10,
  border: '1px solid var(--line-strong)', background: 'var(--paper)', color: 'var(--text)', fontSize: 16,
};

const pill: React.CSSProperties = {
  border: 'none', background: 'var(--q10-soft)', color: 'var(--q10-text)', height: 36, padding: '0 16px',
  borderRadius: 18, fontWeight: 600, fontSize: 'var(--text-sm)', cursor: 'pointer', flex: 'none',
};
