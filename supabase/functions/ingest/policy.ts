// Pure rules of the ingest Edge Function (audit 2026-11-15, QA-4): what the
// request must carry, when a text is the same one again, the caps, and what
// the notification looks like on each channel. No Deno, no database: tested
// with vitest in policy.test.ts, like send-reminders/policy.ts.

export const LIMITS = {
  /** A bank SMS or a dictation is one entry every few minutes; a leaked key in a loop is thousands. */
  maxPerMinute: 20,
  /** Past this nobody is reviewing them. */
  maxPending: 300,
  /** 2.000 characters of text plus the token and JSON punctuation, with room. */
  maxBodyBytes: 16 * 1024,
  maxTextLength: 2000,
  /**
   * The same text again this soon is the same SMS sent twice (the automation
   * ran twice), not a second purchase. 2 minutes (audit FIN-7): two equal
   * Nequi messages without a time 3 minutes apart are two movements.
   */
  duplicateWindowMs: 2 * 60_000,
  /** Push: kept 24 h for a phone offline a while. */
  pushTtlSeconds: 24 * 60 * 60,
} as const;

export const ORIGINS = ['sms', 'dictado', 'atajo'] as const;
export type Origin = (typeof ORIGINS)[number];

export interface RawInput { token?: string; texto?: string; origen?: string }
export interface Input { token: string; texto: string; origen: Origin }
export interface Refusal { status: number; error: string }

/** Turns a POST body (already read as text) into fields, or says why not. */
export function readJsonBody(raw: string): RawInput | Refusal {
  if (raw.length > LIMITS.maxBodyBytes) return { status: 413, error: 'El cuerpo es demasiado grande.' };
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { status: 400, error: 'Cuerpo inválido: se esperaba JSON.' };
  }
  // `null`, a list or a bare string are valid JSON too: they answered 500.
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 400, error: 'Cuerpo inválido: se esperaba un objeto JSON.' };
  }
  const c = body as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return { token: str(c.token), texto: str(c.texto), origen: str(c.origen) };
}

export const isRefusal = (v: unknown): v is Refusal =>
  !!v && typeof v === 'object' && 'status' in v && 'error' in v;

/** Token and text present, text not too long; an unknown origin counts as "atajo". */
export function validateInput(d: RawInput): Input | Refusal {
  const token = (d.token ?? '').trim();
  const texto = (d.texto ?? '').trim();
  if (!token) return { status: 401, error: 'Falta el token.' };
  if (!texto) return { status: 400, error: 'Falta el texto.' };
  if (texto.length > LIMITS.maxTextLength) return { status: 400, error: 'El texto es demasiado largo.' };
  const origen = (ORIGINS as readonly string[]).includes(d.origen ?? '') ? (d.origen as Origin) : 'atajo';
  return { token, texto, origen };
}

/** Since when a row with the same text counts as this one again. */
export const duplicateSince = (now: number): string => new Date(now - LIMITS.duplicateWindowMs).toISOString();

/** Per-minute cap (every row, whatever its status, audit SEC-6) and pending ceiling. */
export function capRefusal(lastMinute: number, pending: number): Refusal | null {
  if (lastMinute >= LIMITS.maxPerMinute) return { status: 429, error: 'Demasiados mensajes seguidos. Intenta en un minuto.' };
  if (pending >= LIMITS.maxPending) return { status: 429, error: 'La bandeja está llena: revisa lo que tienes pendiente.' };
  return null;
}

export interface PushMessage { title: string; body: string; tag: string; url: string }

/** Its own tag per entry (iOS swapped one tag silently), and tapping opens THIS entry. */
export function pushMessage(entryId: string, text: { title: string; body: string }): PushMessage {
  return { title: text.title, body: text.body, tag: `inbox-${entryId}`, url: `/?revisar=${entryId}` };
}

/** The Android app registers "fcm:<token>"; everything else is a browser (Web Push). */
export const pushChannel = (endpoint: string): 'fcm' | 'webpush' => (endpoint.startsWith('fcm:') ? 'fcm' : 'webpush');

/** The subscription's language for the text; anything but English is Spanish. */
export const pushLanguage = (language: string | null | undefined): 'es' | 'en' => (language === 'en' ? 'en' : 'es');

/** A Web Push endpoint that answers this is gone for good: delete the subscription. */
export const subscriptionGone = (status: number | undefined): boolean => status === 404 || status === 410;
