import { useEffect, useState } from 'react';
import { useT } from '@/i18n/language';
import { IS_NATIVE } from '@/lib/native';
import { VERSION_URL, newerPublished } from '@/lib/appVersion';
import { onNewVersion } from '@/lib/swUpdate';

/**
 * "Hay una versión nueva" (audit 2026-11-15 T-10, resumed 2026-12-11 D3).
 *  - Web: the service worker waits (registerType 'prompt', lib/swUpdate.ts);
 *    a discreet bar offers "Recargar", so an update never swaps files under
 *    an open sheet.
 *  - Android/iOS app: compares its version with /version.json and says a
 *    newer one exists (no download link until a signed APK is published).
 */

async function fetchPublished(): Promise<string | null> {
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

export function UpdateNotice() {
  const t = useT();
  const [reload, setReload] = useState<null | (() => void)>(null);
  const [published, setPublished] = useState<string | null>(null);

  useEffect(() => {
    if (IS_NATIVE) {
      void fetchPublished().then(setPublished);
      return;
    }
    return onNewVersion((r) => setReload(() => r));
  }, []);

  if (!reload && !published) return null;

  return (
    <div
      role="status"
      data-testid="update-bar"
      style={{
        margin: '0 auto var(--gap-m)', padding: '4px 4px 4px 12px', borderRadius: 'var(--radius-s)',
        width: 'calc(100% - 2 * var(--gap-l))', maxWidth: 560, boxSizing: 'border-box', minHeight: 44,
        background: 'var(--q10-soft)', border: '1px solid var(--q10)', display: 'flex', gap: 8, alignItems: 'center',
      }}
    >
      <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--text)', flex: 1, lineHeight: 1.35 }}>
        {reload ? t('update.web') : t('update.native').replace('{v}', published ?? '')}
      </p>
      {reload && (
        <button
          type="button" onClick={reload}
          style={{
            background: 'none', border: 'none', color: 'var(--q10)', fontWeight: 600, fontSize: 'var(--text-xs)',
            cursor: 'pointer', minHeight: 44, minWidth: 44, padding: '0 12px', flex: 'none',
          }}
        >
          {t('error.reload')}
        </button>
      )}
    </div>
  );
}
