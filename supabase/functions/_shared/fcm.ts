// Native push to the Android app through Firebase Cloud Messaging (HTTP v1).
// Its rows live in push_subscriptions with endpoint `fcm:<token>`
// (src/lib/nativePush.ts). Needs the FCM_SERVICE_ACCOUNT secret: the
// service account JSON from Firebase › Project settings › Service accounts.

type ServiceAccount = { client_email: string; private_key: string; project_id: string };
export type FcmMessage = { title: string; body: string; tag: string; url: string };
export type FcmResult = { ok: true } | { ok: false; gone: boolean; error: string };

export const isFcm = (endpoint: string) => endpoint.startsWith('fcm:');

let account: ServiceAccount | null | undefined;
let cached: { token: string; until: number } | undefined;

function serviceAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  try { account = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '') as ServiceAccount; } catch { account = null; }
  return account;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (s: string) => b64url(new TextEncoder().encode(s));

/** A signed JWT traded for an hour-long OAuth token, reused while it lasts. */
async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.until > now + 60) return cached.token;
  const pem = sa.private_key.replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  );
  const unsigned = `${text(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${text(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))}`;
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(signature)}` }),
  });
  if (!res.ok) throw new Error(`OAuth ${res.status}: ${await res.text()}`);
  const { access_token, expires_in } = await res.json() as { access_token: string; expires_in: number };
  cached = { token: access_token, until: now + expires_in };
  return access_token;
}

/**
 * `ttlSeconds`: how long FCM keeps it for a phone that's off. A daily notice
 * passes a few hours (as Web Push does), so "¿Anotaste lo de hoy?" never
 * lands the next morning (audit 2026-12-05, NAT-1); a reminder keeps a day.
 */
export async function sendFcm(
  endpoint: string, msg: FcmMessage, timeoutMs = 10_000,
  { ttlSeconds = 86_400, priority = 'HIGH' }: { ttlSeconds?: number; priority?: 'HIGH' | 'NORMAL' } = {},
): Promise<FcmResult> {
  const sa = serviceAccount();
  if (!sa) return { ok: false, gone: false, error: 'Falta el secret FCM_SERVICE_ACCOUNT.' };
  try {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await accessToken(sa)}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          token: endpoint.slice('fcm:'.length),
          notification: { title: msg.title, body: msg.body },
          data: { url: msg.url },
          android: { priority, ttl: `${ttlSeconds}s`, notification: { tag: msg.tag } },
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return { ok: true };
    const body = await res.text();
    // The app was uninstalled or the token rotated: drop the row.
    return { ok: false, gone: res.status === 404 || body.includes('UNREGISTERED'), error: `fcm ${res.status} ${body.slice(0, 200)}` };
  } catch (e) {
    return { ok: false, gone: false, error: `fcm ${String(e)}` };
  }
}
