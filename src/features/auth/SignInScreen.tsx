import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Chevron } from '@/components/ui/Chevron';
import { IconCheck, IconEye, IconEyeOff, IconLock, IconMail } from '@tabler/icons-react';
import { getSupabase } from '@/data/supabase/client';
import { MIN_PASSWORD, translateError } from './authStyles';
import { useTurnstile } from './useTurnstile';
import { forgetSignedOutEmail, readSignedOutEmail, readAccountDeleted, forgetAccountDeleted } from './signedOut';
import { Logo } from '@/components/ui/Logo';
import { PasswordStrength, passwordStrength } from '@/components/ui/PasswordStrength';
import { useBreakpoint } from '@/app/useBreakpoint';
import { useT } from '@/i18n/language';
import { BrandPanel } from './BrandPanel';
import { ConsentChecks } from '@/features/legal/ConsentChecks';
import { consentMetadata } from '@/features/legal/consent';

type Mode = 'correo' | 'entrar' | 'crear' | 'olvide';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Account with email and password. It used to be a magic link, which on an
 * iPhone is awkward (you have to leave to the mail app and come back) and on top of
 * that opens the link in Safari, not the installed app — which has its own
 * storage, so the session landed on the wrong side.
 *
 * With email+password you sign in on any device, and that's what
 * makes the data follow you: signing in pulls everything down from the cloud
 * (see useCloudSync).
 *
 * Changing the password does NOT live here: it lives in NewPasswordScreen, above
 * AuthGate, because the recovery link arrives with a session already open.
 *
 * Layout (§9f, §9g 2d): on a phone or tablet, only the form, left-aligned and
 * without a card. On a desktop the screen splits: the brand panel with a
 * sample-data preview on the left, the very same form at 400px on the right.
 */
export function SignInScreen() {
  const desktop = useBreakpoint() === 'desktop';

  if (desktop) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
        <BrandPanel />
        <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}>
          <div style={{ width: 400, maxWidth: '100%' }}>
            <SignInForm />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100dvh', display: 'flex', flexDirection: 'column',
        maxWidth: 440, margin: '0 auto',
        padding: 'calc(var(--safe-top) + 56px) 24px calc(var(--safe-bottom) + 28px)',
      }}
    >
      <SignInForm />
    </div>
  );
}

/** The app's own address (with /step-up/), for the links Supabase emails. */
function appUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL;
}

/** The error a Supabase email link comes back with, if any: 'otp_expired', 'access_denied'… */
export function linkFailure(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return params.get('error_code') ?? params.get('error');
}

function SignInForm() {
  const t = useT();
  const desktop = useBreakpoint() === 'desktop';
  // Just signed out: the email comes back typed, with a green notice (§9f).
  const [signedOutEmail] = useState(readSignedOutEmail);
  // Step by step on one page (Root, 2026-12-10): the email, then the password or a new account.
  // The email alone never says whether it has an account (Root's D1, 2026-12-10).
  const [mode, setModo] = useState<Mode>('correo');
  useEffect(() => { if (signedOutEmail) forgetSignedOutEmail(); }, [signedOutEmail]);
  const [email, setEmail] = useState(signedOutEmail);
  const [key, setClave] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [accountDeleted] = useState(readAccountDeleted);
  useEffect(() => { if (accountDeleted) forgetAccountDeleted(); }, [accountDeleted]);
  const [notice, setNotice] = useState(() => (
    accountDeleted ? t('login.accountDeleted') : signedOutEmail ? t('login.signedOut') : ''
  ));
  // Arriving from an email link that failed (#error_code=otp_expired…):
  // say so, and clear it from the address bar.
  useEffect(() => {
    const failure = linkFailure(window.location.hash);
    if (!failure) return;
    setError(t(failure === 'otp_expired' ? 'auth.confirmLinkExpired' : 'auth.linkExpired'));
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const captchaBox = useRef<HTMLDivElement>(null);
  const captcha = useTurnstile(captchaBox);
  // Undefined when there's no captcha configured: Supabase ignores it then.
  const captchaToken = captcha.token ?? undefined;
  const waitingForCaptcha = captcha.enabled && !captcha.token;

  const emailId = useId();
  const keyId = useId();

  const emailOk = EMAIL.test(email.trim());
  const valid = mode === 'olvide' || mode === 'correo' ? emailOk
    : mode === 'crear' ? emailOk && passwordStrength(key) >= 2 && accepted && adult
    : emailOk && key.length > 0;
  const disabled = busy || !valid || waitingForCaptcha;

  function switchTo(next: Mode) {
    setModo(next);
    setError('');
    if (next !== 'entrar') setNotice('');
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (disabled) return;
    if (mode === 'correo') { switchTo('entrar'); return; }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const supabase = await getSupabase();

      if (mode === 'crear') {
        if (key.length < MIN_PASSWORD) throw new Error(t('auth.passwordTooShort').replace('{n}', String(MIN_PASSWORD)));
        // Where the confirmation email's link lands: the app itself (/step-up/).
        // Without it Supabase used the project's Site URL, the bare domain,
        // and the link opened a GitHub Pages 404.
        const { data, error: err } = await supabase.auth.signUp({
          email, password: key, options: { captchaToken, emailRedirectTo: appUrl(), data: consentMetadata() },
        });
        if (err) throw err;
        // If the project requires confirming the email, there's no session yet.
        if (!data.session) {
          setNotice(t('auth.accountCreated'));
          setModo('entrar');
        }
        return;
      }

      if (mode === 'entrar') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password: key, options: { captchaToken } });
        if (err) throw err;
        return;
      }

      // forgot
      const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: appUrl(),
        captchaToken,
      });
      if (err) throw err;
      setNotice(t('login.linkSent').replace('{email}', email));
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
      // Spent either way: a wrong password must not leave the button stuck.
      captcha.reset();
    }
  }

  const title = mode === 'correo' ? t('login.titleStart') : mode === 'crear' ? t('login.titleSignUp') : mode === 'olvide' ? t('login.titleForgot') : t('login.titleSignIn');
  const subtitle = mode === 'correo' ? t('login.startSubtitle') : mode === 'crear' ? t('auth.createSubtitle') : mode === 'olvide' ? t('auth.forgotSubtitle') : t('auth.signInSubtitle');
  const stepped = mode === 'entrar' || mode === 'crear';

  return (
    <>
      {/* Esencial (phone): the app icon, title and line centered, like an Apple sign-in. */}
      {!desktop && <LoginCover />}
      <h1 style={{ fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, margin: desktop ? '0 0 6px' : '26px 0 6px', textAlign: desktop ? undefined : 'center' }}>
        {title}
      </h1>
      <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 'var(--fs-15)', lineHeight: 1.45, textAlign: desktop ? undefined : 'center' }}>{subtitle}</p>

      {stepped && (
        <div data-testid="login-email" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 22, padding: '0 6px 0 14px', minHeight: 48, borderRadius: 14, background: 'var(--surface)' }}>
          <IconMail size={18} stroke={1.8} aria-hidden style={{ color: 'var(--text-faint)', flex: 'none' }} />
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 'var(--fs-15)' }}>{email}</span>
          <button type="button" onClick={() => { setClave(''); switchTo('correo'); }} aria-label={t('login.changeEmailLabel')} style={{ ...textButton, padding: '0 8px' }}>{t('login.changeEmail')}</button>
        </div>
      )}

      <form onSubmit={send} noValidate>
        {/* Esencial: email and password in one grouped card, iOS Settings style. */}
        <div style={{ marginTop: stepped ? 10 : 22, borderRadius: 14, overflow: 'hidden', background: 'var(--surface)' }}>
        {!stepped && (<>
        <FieldLabel htmlFor={emailId}>{t('login.email')}</FieldLabel>
        <FieldBox icon={<IconMail size={19} stroke={1.8} />}>
          <input
            id={emailId}
            type="email" required autoComplete="email" value={email} autoFocus={mode === 'correo' && !!email}
            onChange={(e) => setEmail(e.target.value)} placeholder={t('login.emailPlaceholder')}
            style={bareInput}
          />
        </FieldBox>
        </>)}

        {stepped && (
          <>
            {/* The email stays in the form, hidden, so the phone's password manager pairs them. */}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <FieldLabel htmlFor={keyId}>{t('auth.password')}</FieldLabel>
            <FieldBox icon={<IconLock size={19} stroke={1.8} />}>
              <input
                id={keyId}
                type={showKey ? 'text' : 'password'} required
                autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'}
                value={key} onChange={(e) => setClave(e.target.value)}
                placeholder={mode === 'entrar' ? t('auth.yourPassword') : t('login.passwordAtLeast').replace('{n}', String(MIN_PASSWORD))}
                style={bareInput}
              />
              <button
                type="button"
                className="hit"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? t('login.hidePassword') : t('login.showPassword')}
                style={{ border: 'none', background: 'none', padding: 4, margin: -4, minWidth: 36, minHeight: 36, display: 'grid', placeItems: 'center', color: 'var(--text-faint)', cursor: 'pointer', flex: 'none' }}
              >
                {showKey ? <IconEyeOff size={20} stroke={1.8} /> : <IconEye size={20} stroke={1.8} />}
              </button>
            </FieldBox>
          </>
        )}
        </div>

        {mode === 'crear' && (
          <>
            <PasswordStrength value={key} />
            <ConsentChecks accepted={accepted} adult={adult} onAccepted={setAccepted} onAdult={setAdult} />
          </>
        )}

        {mode === 'entrar' && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="button" onClick={() => switchTo('olvide')} style={textButton}>
              {t('auth.forgotPassword')}
            </button>
          </div>
        )}

        {captcha.enabled && (
          <div style={{ marginTop: 16 }}>
            <div
              role="status"
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                borderRadius: 14, background: 'var(--surface)', fontSize: 'var(--fs-13)', color: 'var(--text-muted)',
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 20, height: 20, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center',
                  background: captcha.token ? 'var(--positive)' : 'var(--line-strong)', color: 'var(--paper)',
                  transition: 'background var(--dur-fast) var(--ease-spring-out)',
                }}
              >
                {captcha.token && <IconCheck size={12} stroke={3.4} />}
              </span>
              <span style={{ flex: 1 }}>{captcha.token ? t('login.captchaReady') : t('login.captchaPending')}</span>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)' }}>Cloudflare</span>
            </div>
            {/* 'interaction-only': empty unless Cloudflare needs a click. */}
            <div ref={captchaBox} />
          </div>
        )}

        <button
          type="submit"
          disabled={disabled}
          // The prototype writes "Crear cuenta" here too; the accessible name
          // stays "Crear mi cuenta" so it can't be confused with the tab.
          aria-label={mode === 'crear' && !busy ? t('login.submitSignUp') : undefined}
          style={{
            marginTop: 16, width: '100%', minHeight: 50, borderRadius: 999, border: 'none',
            background: disabled ? 'var(--surface-sunken)' : 'var(--action)',
            color: disabled ? 'var(--text-dim)' : 'var(--on-action)',
            fontWeight: 600, fontSize: 'var(--fs-17)', cursor: disabled ? 'default' : 'pointer',
            transition: 'background var(--dur-fast) var(--ease-spring-out), color var(--dur-fast) var(--ease-spring-out)',
          }}
        >
          {busy ? t('auth.oneMoment')
            : mode === 'correo' ? t('login.continue')
            : mode === 'crear' ? t('auth.createAccount')
            : mode === 'olvide' ? t('auth.sendLink')
            : t('auth.signIn')}
        </button>
      </form>

      {error && <p role="alert" style={{ color: 'var(--danger-text)', fontSize: 'var(--fs-13)', margin: '12px 0 0', textAlign: 'center', lineHeight: 1.45 }}>{error}</p>}
      {notice && <p role="status" style={{ color: 'var(--positive-text)', fontSize: 'var(--fs-13)', margin: '12px 0 0', textAlign: 'center', lineHeight: 1.45 }}>{notice}</p>}

      {/* No account yet? The same screen offers one with this email, after trying (D1). */}
      {mode === 'entrar' && (
        <button type="button" onClick={() => switchTo('crear')} style={{ ...textButton, marginTop: 10, alignSelf: 'center' }}>
          {t('login.noAccountYet')}
        </button>
      )}
      {mode === 'crear' && (
        <button type="button" onClick={() => switchTo('entrar')} style={{ ...textButton, marginTop: 10, alignSelf: 'center' }}>
          {t('login.haveAccount')}
        </button>
      )}
      {mode === 'olvide' && (
        <button type="button" onClick={() => { switchTo('entrar'); setNotice(''); }} style={{ ...textButton, marginTop: 14, alignSelf: 'flex-start' }}>
          <Chevron dir="left" />{t('auth.backToSignIn')}
        </button>
      )}

      {/* On a phone, two lines at the bottom (prototype 1a); on a desktop
          the brand panel says it, and carries the legal links. */}
      {!desktop && <>
      <div style={{ flex: 1, minHeight: 24 }} />
      <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--text-faint)', textAlign: 'center', lineHeight: 1.5 }}>
        {t('login.footer')}
      </p>
      <p style={{ margin: '18px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', textAlign: 'center', lineHeight: 1.5 }}>
        {t('login.noTrackingTitle')}
      </p>
      </>}
    </>
  );
}

/**
 * The cover (prototype option 5, Root 2026-12-10): fifteen days of a pay
 * period, each its own height, today in amber, breathing forever. Still when
 * the phone asks for less motion. The real logo stays on top of it.
 */
const COVER_DAYS = [38, 22, 54, 30, 64, 18, 46, 72, 26, 58, 34, 80, 42, 24, 50];
const COVER_TODAY = 9;
function LoginCover() {
  const t = useT();
  return (
    <div data-testid="login-cover" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
      <Logo size={60} />
      <div aria-hidden className="login-strip" style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 84 }}>
        {COVER_DAYS.map((h, i) => (
          <span key={i} style={{
            width: 10, height: h, borderRadius: 999, transformOrigin: 'bottom',
            background: i === COVER_TODAY ? 'var(--q25)' : i < COVER_TODAY ? 'var(--text)' : 'var(--line-strong)',
            animationDelay: `${(i * 0.17).toFixed(2)}s`,
          }} />
        ))}
      </div>
      <p style={{ margin: 0, fontSize: 'var(--fs-17)', fontWeight: 600, textAlign: 'center' }}>{t('login.coverLine')}</p>
    </div>
  );
}

/** Esencial: the label is read, not shown — the placeholder says it inside the grouped card. */
function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} style={{
      position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
    }}>
      {children}
    </label>
  );
}

/** The input's frame: icon on the left, whatever else (the eye) on the right. */
function FieldBox({ icon, children, divider = false }: { icon: ReactNode; children: ReactNode; divider?: boolean }) {
  return (
    <div
      className="login-field"
      style={{
        display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '0 14px',
        background: 'var(--surface)', boxShadow: divider ? 'inset 0 1px 0 var(--line)' : undefined,
      }}
    >
      <span aria-hidden style={{ display: 'flex', color: 'var(--text-faint)', flex: 'none' }}>{icon}</span>
      {children}
    </div>
  );
}

const bareInput: CSSProperties = {
  flex: 1, minWidth: 0, minHeight: 50, border: 'none', background: 'none', outline: 'none',
  color: 'var(--text)', fontSize: 'var(--fs-17)', padding: 0,
};

const textButton: CSSProperties = {
  border: 'none', background: 'none', padding: '6px 0', minHeight: 'var(--tap)',
  color: 'var(--q10)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer',
};

