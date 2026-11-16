import { useEffect, useState } from 'react';
import { IconSparkles } from '@tabler/icons-react';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { IS_NATIVE } from '@/lib/native';
import { APP_VERSION, VERSION_URL, minorOf, newerPublished, type PublishedVersion } from '@/lib/appVersion';
import { Sheet } from '@/components/ui/Sheet';
import { SheetHeader } from '@/components/ui/SheetHeader';
import { Button } from '@/components/ui/Button';

/**
 * "Hay una versión nueva" and "Qué cambió" (audit 2026-11-15, T-10).
 *  - Web: the service worker waits (registerType 'prompt'); a discreet bar
 *    offers "Recargar", so an update never swaps files under an open sheet.
 *  - Android/iOS app: compares its version with /version.json and links the
 *    APK when the web publishes one.
 *  - Once per MINOR, 2–3 plain lines on what changed (not the CHANGELOG).
 */

/** Plain lines per MINOR; a MINOR without an entry shows nothing. */
const WHATS_NEW: Record<string, TextKey[]> = {
  '1.31': ['whatsNew.1_31.a', 'whatsNew.1_31.b'],
};
const SEEN_KEY = 'stepup.whatsNewSeen';

/**
 * The lines to show, given the MINOR seen last. A first run (nothing stored)
 * shows nothing: whoever just installed doesn't need "what changed".
 */
export function whatsNewFor(seen: string | null, current = APP_VERSION): TextKey[] | null {
  const minor = minorOf(current);
  if (seen === null || seen === minor) return null;
  return WHATS_NEW[minor] ?? null;
}

function readSeen(): string | null {
  try { return localStorage.getItem(SEEN_KEY); } catch { return minorOf(APP_VERSION); }
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, minorOf(APP_VERSION)); } catch { /* shows again next time, no harm */ }
}

async function fetchPublished(): Promise<PublishedVersion | null> {
  try {
    // A WebView fetch to stepup-finance.com is served from the app's own
    // files (same version); CapacitorHttp goes out to the network.
    const { CapacitorHttp } = await import('@capacitor/core');
    const r = await CapacitorHttp.get({ url: `${VERSION_URL}?t=${Date.now()}`, connectTimeout: 8000, readTimeout: 8000 });
    return r.status === 200 ? newerPublished(typeof r.data === 'string' ? JSON.parse(r.data) : r.data) : null;
  } catch {
    return null; // offline: ask again on the next start
  }
}

/** Outside the app: the APK is on stepup-finance.com, which the app itself would catch. */
async function openApk(url: string) {
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url });
}

export function UpdateNotice() {
  const t = useT();
  const [reload, setReload] = useState<null | (() => void)>(null);
  const [published, setPublished] = useState<PublishedVersion | null>(null);
  const [lines, setLines] = useState<TextKey[] | null>(null);

  useEffect(() => {
    const seen = readSeen();
    setLines(whatsNewFor(seen));
    if (seen === null) markSeen();

    if (IS_NATIVE) {
      void fetchPublished().then(setPublished);
      return;
    }
    let cancelled = false;
    void import('virtual:pwa-register').then(({ registerSW }) => {
      if (cancelled) return;
      const update = registerSW({
        onNeedRefresh: () => setReload(() => () => void update(true)),
        // An installed PWA can stay open for days: look for a deploy every hour.
        onRegisteredSW: (_url, r) => { if (r) setInterval(() => void r.update().catch(() => {}), 60 * 60 * 1000); },
      });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const closeWhatsNew = () => { markSeen(); setLines(null); };
  const bar = reload
    ? { text: t('update.web'), action: t('error.reload'), onClick: reload }
    : published
      ? {
          text: t('update.native').replace('{v}', published.version),
          action: published.apk ? t('update.download') : null,
          onClick: () => { if (published.apk) void openApk(published.apk); },
        }
      : null;

  return (
    <>
      {bar && (
        <div
          role="status"
          data-testid="update-bar"
          style={{
            margin: '0 var(--gap-l) var(--gap-m)', padding: '8px 12px', borderRadius: 'var(--radius-s)',
            maxWidth: 560, marginInline: 'auto',
            background: 'var(--q10-soft)', border: '1px solid var(--q10)', display: 'flex', gap: 8, alignItems: 'center',
          }}
        >
          <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--text)', flex: 1, lineHeight: 1.35 }}>
            {bar.text}{!bar.action && published && ` ${t('update.soon')}`}
          </p>
          {bar.action && (
            <button
              type="button" onClick={bar.onClick} className="hit"
              style={{ background: 'none', border: 'none', color: 'var(--q10)', fontWeight: 700, fontSize: 'var(--text-xs)', cursor: 'pointer', padding: '4px 0', flex: 'none' }}
            >
              {bar.action}
            </button>
          )}
        </div>
      )}
      {lines && (
        <Sheet label={t('whatsNew.title')} onClose={closeWhatsNew}>
          <SheetHeader title={t('whatsNew.title')} subtitle={`Step up ${APP_VERSION}`} onClose={closeWhatsNew} />
          <ul style={{ listStyle: 'none', padding: 0, margin: '16px 0 20px', display: 'grid', gap: 12 }}>
            {lines.map((k) => (
              <li key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 'var(--text-base)', lineHeight: 'var(--lh-normal)' }}>
                <IconSparkles size={18} stroke={1.75} aria-hidden style={{ flex: 'none', marginTop: 2, color: 'var(--q10)' }} />
                <span>{t(k)}</span>
              </li>
            ))}
          </ul>
          <Button full onClick={closeWhatsNew}>{t('whatsNew.ok')}</Button>
        </Sheet>
      )}
    </>
  );
}
