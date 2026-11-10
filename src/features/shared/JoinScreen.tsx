/**
 * /u/:code — someone opened an invite link (COMPARTIDAS.md, "Invitar").
 * It shows which account it is and asks before joining. The link may arrive
 * before there's a session: the code is kept in localStorage at start-up
 * and brought back here once the person has signed in.
 */
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { joinByCode, previewInvite, type InvitePreview } from '@/data/supabase/shared';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { useSession } from '@/features/auth/useSession';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { showToast } from '@/components/ui/Toast';
import { ghostButton, primaryButton, peopleText, Tile, TYPE_LOOK } from './ui';
import { sharedEnabled, useSharedAction } from './useShared';

const KEY = 'stepup.pendingJoin';
const CODE_RE = /^[A-Za-z0-9]{6,12}$/;

/** At start-up, before the sign-in screen can take the URL's place. */
export function rememberPendingJoin(): void {
  try {
    const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
    const m = window.location.pathname.match(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}u/([^/]+)/?$`));
    if (m?.[1] && CODE_RE.test(m[1])) localStorage.setItem(KEY, m[1]);
  } catch { /* no storage: the link still works when already signed in */ }
}

function takePending(): string | null {
  try {
    const code = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    return code && CODE_RE.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** In the app shell: after signing in somewhere else, go back to the invite. */
export function usePendingJoin(): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith('/u/')) return;
    const code = takePending();
    if (code) navigate(`/u/${code}`, { replace: true });
    // Only once, when the shell first mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function JoinScreen() {
  const t = useT();
  const navigate = useNavigate();
  const { code = '' } = useParams();
  const { session } = useSession();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const myName = settings.displayName.trim() || session?.user.email?.split('@')[0] || '';
  const { busy, run } = useSharedAction();
  const [preview, setPreview] = useState<InvitePreview | null | 'loading' | 'error'>('loading');

  useEffect(() => {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    if (!sharedEnabled() || !CODE_RE.test(code)) { setPreview(null); return; }
    let alive = true;
    previewInvite(code).then((p) => { if (alive) setPreview(p); }, () => { if (alive) setPreview('error'); });
    return () => { alive = false; };
  }, [code]);

  const join = async () => {
    if (!preview || typeof preview === 'string') return;
    const id = await run(() => joinByCode(code, myName));
    if (!id) return;
    showToast(fill(t('shared.joined'), { group: preview.name }));
    navigate(`/compartidas/${id}`, { replace: true });
  };

  let body;
  if (!sharedEnabled()) {
    body = (
      <>
        <p style={{ color: 'var(--text-muted)' }}>{t('shared.needsAccount')}</p>
        <button type="button" onClick={() => navigate('/', { replace: true })} style={{ ...ghostButton, marginTop: 8 }}>{t('nav.home')}</button>
      </>
    );
  } else if (preview === 'loading') {
    body = <p role="status" style={{ color: 'var(--text-muted)' }}>{t('shared.loading')}</p>;
  } else if (preview === 'error' || preview === null) {
    body = (
      <>
        <p role="status" style={{ color: 'var(--text-muted)', lineHeight: 1.5 }}>{preview === 'error' ? t('shared.err.unknown') : t('shared.join.invalid')}</p>
        <button type="button" onClick={() => navigate('/', { replace: true })} style={{ ...ghostButton, marginTop: 8 }}>{t('nav.home')}</button>
      </>
    );
  } else {
    const look = TYPE_LOOK[preview.type];
    body = (
      <>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
          <Tile icon={look.icon} color={look.color} size={64} radius={18} />
          <div style={{ fontSize: 22, fontWeight: 700 }} data-testid="join-group-name">{preview.name}</div>
          <p style={{ margin: 0, fontSize: 15, color: 'var(--text-muted)', lineHeight: 1.5, maxWidth: 380 }}>
            {preview.alreadyMember ? t('shared.join.already') : fill(t('shared.join.sub'), { people: peopleText(t, preview.memberCount) })}
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 24 }}>
          {preview.alreadyMember ? (
            <button type="button" onClick={() => navigate(`/compartidas/${preview.id}`, { replace: true })} style={primaryButton(true)}>
              {t('shared.join.open')}
            </button>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => void join()} style={primaryButton(!busy)}>{t('shared.join')}</button>
              <button type="button" onClick={() => navigate('/', { replace: true })} style={{ ...ghostButton, minHeight: 48 }}>{t('shared.join.notNow')}</button>
            </>
          )}
        </div>
      </>
    );
  }

  return (
    <div className="screen">
      <h1 style={{ margin: '8px 0 20px', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>{t('shared.join.title')}</h1>
      <div style={{ background: 'var(--surface)', border: 'none', borderRadius: 20, padding: 24 }}>{body}</div>
    </div>
  );
}
