import { useEffect, useState, type ReactNode } from 'react';
import { getSupabase } from '@/data/supabase/client';
import { stopBankNotices } from '@/features/settings/bankNotices';
import { Logo } from '@/components/ui/Logo';
import { useDialogo } from '@/components/ui/useDialogo';
import { useT } from '@/i18n/language';
import { ConsentChecks } from './ConsentChecks';
import { hasConsented, recordConsent } from './consent';

/**
 * Accounts that haven't accepted the current terms (created before the age
 * check, or after UPDATED moved) accept them here once before going on.
 * The app renders underneath while it checks, so a slow or failed check
 * never shows a blank screen: the cover only appears when the answer is no.
 */
export function ConsentGate({ uid, children }: { uid: string; children: ReactNode }) {
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    let alive = true;
    void getSupabase()
      .then((supabase) => hasConsented(supabase, uid))
      .then((ok) => { if (alive) setNeeded(!ok); })
      .catch(() => { /* never lock anyone out over a failed check */ });
    return () => { alive = false; };
  }, [uid]);

  return (
    <>
      {children}
      {needed && <ConsentCover uid={uid} onDone={() => setNeeded(false)} />}
    </>
  );
}

function ConsentCover({ uid, onDone }: { uid: string; onDone: () => void }) {
  const t = useT();
  const [accepted, setAccepted] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const disabled = busy || !accepted || !adult;
  // Tab stays on the cover, not on the app behind it; Escape doesn't skip it (audit C-8).
  const ref = useDialogo(() => {});

  async function accept() {
    setBusy(true);
    setError('');
    try {
      await recordConsent(await getSupabase(), uid);
      onDone();
    } catch {
      setError(t('consent.error'));
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      // Declining the terms stops Avisos del banco too (audit 1.4.0 D-1).
      await stopBankNotices({ dropServerKey: true });
      await (await getSupabase()).auth.signOut();
    } catch {
      setError(t('consent.error'));
    }
  }

  return (
    <div
      ref={ref}
      role="dialog" aria-modal="true" aria-labelledby="consent-title"
      style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--paper)', overflowY: 'auto' }}
    >
      <div style={{
        minHeight: '100dvh', display: 'flex', flexDirection: 'column', maxWidth: 440, margin: '0 auto',
        padding: 'calc(var(--safe-top) + 56px) 24px calc(var(--safe-bottom) + 28px)',
      }}>
        <Logo size={60} />
        <h1 id="consent-title" style={{ fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15, margin: '22px 0 10px' }}>
          {t('consent.title')}
        </h1>
        <p style={{ margin: '0 0 8px', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.5 }}>{t('consent.body')}</p>

        <ConsentChecks accepted={accepted} adult={adult} onAccepted={setAccepted} onAdult={setAdult} />

        <button
          type="button" disabled={disabled} onClick={() => void accept()}
          style={{
            marginTop: 22, width: '100%', minHeight: 54, borderRadius: 14, border: 'none',
            background: disabled ? 'var(--surface-sunken)' : 'var(--q10)',
            color: disabled ? 'var(--text-dim)' : 'var(--on-accent)',
            fontWeight: 700, fontSize: 'var(--fs-17)', cursor: disabled ? 'default' : 'pointer',
          }}
        >
          {busy ? t('auth.oneMoment') : t('consent.accept')}
        </button>
        {error && <p role="alert" style={{ color: 'var(--danger-text)', fontSize: 'var(--fs-13)', margin: '12px 0 0', textAlign: 'center' }}>{error}</p>}

        <button
          type="button" onClick={() => void signOut()}
          style={{
            marginTop: 14, alignSelf: 'center', border: 'none', background: 'none', padding: '6px 0',
            minHeight: 'var(--tap)', color: 'var(--link)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer',
          }}
        >
          {t('consent.signOut')}
        </button>
      </div>
    </div>
  );
}
