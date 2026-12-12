import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Chevron } from '@/components/ui/Chevron';
import { useLanguage } from '@/i18n/language';
import { useLandingT, type AnyKey } from './landingTexts';
import { UPDATED, documentsFor, SLUGS, type LegalSlug } from '@/features/legal/documents';
import { Phone } from './PhoneScreens';
import logoUrl from './assets/logo-stepup.svg';
import appleUrl from './assets/icono-apple.svg';
import playUrl from './assets/icono-google-play.svg';
import './landing.css';

/**
 * The desktop landing (docs/LANDING.md). On desktop it replaces the whole
 * app, on every route (see main.tsx); the only other pages it serves are
 * the legal ones, in its own look, so the footer links can be read.
 *
 * It lives outside the router on purpose: the app's router mounts AuthGate,
 * sync and the rest, and none of that belongs on a public page.
 */

const STEP_MS = 5000;
const STEPS = 10;
const TYPE_MS = 75;
/** Ticks the finished word stays on screen (~2 s). */
const HOLD_TICKS = 26;
const CONTACT = 'mailto:andresarmi11@gmail.com';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

const GROUP: AnyKey[] = [
  'landing.g.install', 'landing.g.install', 'landing.g.install', 'landing.g.install', 'landing.g.install', 'landing.g.install',
  'landing.g.signIn', 'landing.g.explore', 'landing.g.explore', 'landing.g.explore',
];

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function currentPath(): string {
  const p = window.location.pathname;
  return (p.startsWith(BASE) ? p.slice(BASE.length) : p) || '/';
}

/** Path inside the landing, kept in step with the back and forward buttons. */
function usePath(): [string, (to: string) => void] {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = useCallback((to: string) => {
    window.history.pushState(null, '', BASE + to);
    setPath(to);
    window.scrollTo(0, 0);
  }, []);
  return [path, go];
}

/** An in-page link: a real href (new tab, copy link) that navigates without reloading. */
function PageLink({ to, go, className, children }: { to: string; go: (to: string) => void; className?: string; children: ReactNode }) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };
  return <a href={BASE + to} onClick={onClick} className={className}>{children}</a>;
}

export default function Landing() {
  const [path, go] = usePath();
  const t = useLandingT();

  useEffect(() => {
    document.documentElement.classList.add('lnd-on');
    return () => document.documentElement.classList.remove('lnd-on');
  }, []);

  const legal = path === '/legal' || path.startsWith('/legal/');
  const slug = legal ? path.slice('/legal/'.length).replace(/\/$/, '') : '';

  return (
    <div className="lnd-page">
      <div className="lnd-wrap">
        <header className="lnd-top">
          {legal && (
            <PageLink to="/" go={go} className="lnd-brand">
              <img src={logoUrl} alt="" width={32} height={32} style={{ borderRadius: 8 }} />Step up
            </PageLink>
          )}
          <span className="lnd-top-spacer" />
          <LanguageSwitch />
        </header>
        {legal ? <LegalPage slug={slug} go={go} /> : <Hero />}
        <footer className="lnd-foot">
          <span>© 2026 Step up™ · Andrés Palacios</span>
          <PageLink to="/legal/privacidad" go={go}>{t('landing.privacy')}</PageLink>
          <PageLink to="/legal/terminos" go={go}>{t('landing.terms')}</PageLink>
          <a href={CONTACT}>{t('landing.contact')}</a>
        </footer>
      </div>
    </div>
  );
}

function LanguageSwitch() {
  const { language, setLanguage } = useLanguage();
  const t = useLandingT();
  return (
    <div className="lnd-lang" role="group" aria-label={t('landing.language')}>
      <button type="button" lang="es" aria-label="Español" aria-pressed={language === 'es'} onClick={() => setLanguage('es')}>ES</button>
      <button type="button" lang="en" aria-label="English" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>EN</button>
    </div>
  );
}

function Hero() {
  const t = useLandingT();
  useEffect(() => { document.title = t('landing.docTitle'); }, [t]);

  return (
    <main className="lnd-hero">
      <div className="lnd-copy">
        <img className="lnd-logo" src={logoUrl} alt="Step up" width={96} height={96} />
        <h1 className="lnd-h1">Step up<sup className="lnd-tm" aria-hidden="true">™</sup></h1>
        <Tagline />
        <div className="lnd-stores">
          <StoreBadge icon={appleUrl} name="App Store" />
          <StoreBadge icon={playUrl} name="Google Play" />
        </div>
        <p className="lnd-desc">{t('landing.desc')}</p>
        <p className="lnd-desc">{t('landing.desc2')}</p>
        <p className="lnd-web">
          {t('landing.openWeb')}{' '}
          <a href="https://stepup-finance.com/" target="_blank" rel="noopener">
            stepup-finance.com ↗<span className="lnd-sr"> {t('landing.newTab')}</span>
          </a>
        </p>
      </div>
      <Tutorial />
    </main>
  );
}

/** Not a link until the apps are in the stores. */
function StoreBadge({ icon, name }: { icon: string; name: string }) {
  const t = useLandingT();
  return (
    <div className="lnd-store">
      <img src={icon} alt="" width={26} height={26} />
      <span className="lnd-store-text">
        <span className="lnd-store-soon">{t('landing.soon')}</span>
        <span className="lnd-store-name">{name}</span>
      </span>
    </div>
  );
}

/** "Tu plata," and the typewriter line, the caret inside the same span. */
function Tagline() {
  const { language } = useLanguage();
  const t = useLandingT();
  const words = [t('landing.word1'), t('landing.word2')];
  const still = reducedMotion();
  const [typing, setTyping] = useState({ wi: 0, n: 0, del: false, hold: 0 });

  // A new language starts over from the first word.
  useEffect(() => { setTyping({ wi: 0, n: 0, del: false, hold: 0 }); }, [language]);

  useEffect(() => {
    if (still) return;
    const id = window.setTimeout(() => {
      setTyping((s) => {
        const word = words[s.wi % 2]!;
        if (!s.del && s.n < word.length) return { ...s, n: s.n + 1, hold: 0 };
        if (!s.del) return s.hold >= HOLD_TICKS ? { ...s, del: true, hold: 0 } : { ...s, hold: s.hold + 1 };
        if (s.n > 0) return { ...s, n: s.n - 1 };
        return { wi: (s.wi + 1) % 2, n: 0, del: false, hold: 0 };
      });
    }, TYPE_MS);
    return () => window.clearTimeout(id);
  });

  const typed = still ? words[0]! : words[typing.wi % 2]!.slice(0, typing.n);
  return (
    <p className="lnd-tagline">
      <span className="lnd-sr">{t('landing.tag')} {words[0]}</span>
      <span aria-hidden>{t('landing.tag')}</span>
      <span className="lnd-typed" aria-hidden>{typed}<span className="lnd-caret" /></span>
    </p>
  );
}

function Arrow({ dir, label, onClick }: { dir: 'prev' | 'next'; label: string; onClick: () => void }) {
  return (
    <button type="button" className="lnd-arrow" aria-label={label} onClick={onClick}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F4F6FA" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={dir === 'prev' ? 'M15 5l-7 7l7 7' : 'M9 5l7 7l-7 7'} />
      </svg>
    </button>
  );
}

/**
 * The ten-step tutorial: advances every 5 s, in a loop, never pausing on
 * hover. A manual move restarts the step's time; pause keeps what is left.
 * The dot's amber fill is a CSS animation paused in step with the timer.
 */
function Tutorial() {
  const { language } = useLanguage();
  const t = useLandingT();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(() => !reducedMotion());
  // Every move (manual or timed) bumps `round`: a full 5 s again, and a
  // fresh dot fill even when the same dot is clicked.
  const [round, setRound] = useState(0);
  const left = useRef(STEP_MS);
  const fresh = useRef(true);

  const go = useCallback((i: number) => {
    left.current = STEP_MS;
    fresh.current = true;
    setStep((i + STEPS) % STEPS);
    setRound((r) => r + 1);
  }, []);

  useEffect(() => {
    if (!playing) return;
    fresh.current = false;
    const started = Date.now();
    const id = window.setTimeout(() => go(step + 1), left.current);
    return () => {
      window.clearTimeout(id);
      // Paused: keep what is left of this step. Moved: go() already reset it.
      if (!fresh.current) left.current = Math.max(0, left.current - (Date.now() - started));
    };
  }, [playing, step, round, go]);

  const n = step + 1;
  return (
    <section className="lnd-demo" aria-label={t('landing.tutorial')}>
      <div className="lnd-stage">
        <Arrow dir="prev" label={t('landing.prev')} onClick={() => go(step - 1)} />
        <Phone step={step} t={t} language={language} />
        <Arrow dir="next" label={t('landing.next')} onClick={() => go(step + 1)} />
      </div>
      <div className="lnd-caption">
        <div aria-live="polite">
          <span className="lnd-group">{t(GROUP[step]!)}</span>
          <span className="lnd-stepof">· {t('landing.stepOf').replace('{n}', String(n))}</span>
          <h2 className="lnd-step-title">{t(`landing.s${n}.t` as AnyKey)}</h2>
          <p className="lnd-step-desc">{t(`landing.s${n}.d` as AnyKey)}</p>
        </div>
        <div className="lnd-controls">
          <button type="button" className="lnd-play" aria-label={playing ? t('landing.pause') : t('landing.play')} onClick={() => setPlaying((p) => !p)}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="#F4F6FA" aria-hidden>
              {playing ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : <path d="M3 1l8 5l-8 5z" />}
            </svg>
          </button>
          <div className="lnd-dots">
            {Array.from({ length: STEPS }, (_, i) => (
              <button
                key={i}
                type="button"
                className={`lnd-dot${i === step ? ' lnd-now' : i < step ? ' lnd-done' : ''}`}
                aria-label={t('landing.step').replace('{n}', String(i + 1))}
                aria-current={i === step ? 'step' : undefined}
                onClick={() => go(i)}
              >
                {/* key: a fresh fill on every move */}
                <span key={round} className="lnd-dot-fill" style={{ animationPlayState: playing ? 'running' : 'paused' }} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const TITLE_KEY: Record<LegalSlug, AnyKey> = {
  aviso: 'legal.notice',
  privacidad: 'legal.privacy',
  terminos: 'legal.terms',
  cookies: 'legal.cookies',
  propiedad: 'legal.property',
  'eliminar-cuenta': 'legal.deleteAccount',
};

/** /legal and /legal/<slug> on desktop: the same documents as the app, in the landing's look. */
function LegalPage({ slug, go }: { slug: string; go: (to: string) => void }) {
  const { language } = useLanguage();
  const t = useLandingT();
  const docs = documentsFor(language);
  const doc = (SLUGS as string[]).includes(slug) ? docs[slug as LegalSlug] : null;

  useEffect(() => {
    document.title = `${doc ? doc.title : t('legal.title')} · Step up`;
  }, [doc, t]);

  if (!doc) {
    return (
      <main className="lnd-legal">
        <PageLink to="/" go={go}><Chevron dir="left" />{t('landing.backHome')}</PageLink>
        <h1>{t('legal.title')}</h1>
        <p className="lnd-legal-lead">{slug ? t('legal.notFound') : t('legal.subtitle')}</p>
        <div className="lnd-legal-list">
          {SLUGS.map((s) => (
            <PageLink key={s} to={`/legal/${s}`} go={go} className="lnd-legal-card">
              <span style={{ flex: 1 }}><strong>{t(TITLE_KEY[s])}</strong><small>{docs[s].entrada}</small></span>
              <Chevron dir="right" />
            </PageLink>
          ))}
        </div>
        <p className="lnd-legal-meta">{t('legal.updated')}: {UPDATED} · Step up v{import.meta.env.VITE_APP_VERSION as string}</p>
      </main>
    );
  }

  return (
    <main className="lnd-legal">
      <PageLink to="/legal" go={go}><Chevron dir="left" />{t('legal.title')}</PageLink>
      <h1>{doc.title}</h1>
      <p className="lnd-legal-lead">{doc.entrada}</p>
      <article className="lnd-legal-doc">
        {doc.bloques.map((b, i) => (
          <section key={i}>
            {b.h && <h2>{b.h}</h2>}
            {b.p?.map((p, j) => <p key={j}>{p}</p>)}
            {b.ul && <ul>{b.ul.map((li, j) => <li key={j}>{li}</li>)}</ul>}
          </section>
        ))}
        <p className="lnd-legal-meta">{t('legal.updated')}: {UPDATED}</p>
      </article>
    </main>
  );
}
