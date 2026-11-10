// Edge Function: ingest
//
// Recibe texto crudo de un Atajo de iOS y lo deja en la bandeja del
// usuario. Es el camino que hace que la automatización del SMS no tenga
// que abrir nada: el Atajo manda el mensaje acá y sigue de largo.
//
// Guarda el texto crudo: la interpretación que vale es la de la app, que
// el usuario revisa antes de anotar. Pero la notificación dice lo que
// entendió ("Gasto de $ 500.000 en Restaurante El Cielo", BANDEJA.md), y
// para eso usa EL MISMO parser de la app, empaquetado en pushText.gen.js
// (npm run build:push-text) — nunca una copia escrita en Deno.
//
// La notificación es best-effort: si no hay suscripciones, faltan las
// claves VAPID o el envío falla, el movimiento igual queda en la bandeja.
//
// Autenticación: un token de un solo propósito por usuario, guardado
// hasheado en ingest_tokens. Solo permite AGREGAR a la bandeja — no lee
// movimientos ni configuración. Si se filtra, lo peor es basura en la
// bandeja, que el usuario ve antes de confirmar.
//
// Secrets para la notificación (los mismos de send-reminders):
// VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
//
// Desplegar: supabase functions deploy ingest --no-verify-jwt
//   (--no-verify-jwt porque el Atajo no tiene sesión de Supabase; la
//    autenticación la hace esta función con su propio token.)

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { ignoredMerchant, pushText, smsIsMovement } from './pushText.gen.js';
import { isFcm, sendFcm } from '../_shared/fcm.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false },
});

const ORIGENES = new Set(['sms', 'dictado', 'atajo']);

// Per-user burst cap. A bank SMS or a dictation is one entry every few
// minutes at most; a leaked key in a loop is thousands. Counted from the
// inbox itself (indexed by user_id, created_at), so there's no extra state.
const MAX_PER_MINUTE = 20;
// And a ceiling on what's waiting: past this nobody is reviewing them.
const MAX_PENDING = 300;
// 2.000 characters of text plus the token and JSON punctuation, with room.
const MAX_BODY_BYTES = 16 * 1024;
// The same text again this soon is the same SMS sent twice (the automation
// ran twice), not a second purchase: two equal Uber rides are further apart.
const DUPLICATE_WINDOW_MS = 10 * 60_000;

async function sha256Hex(texto: string): Promise<string> {
  const datos = new TextEncoder().encode(texto);
  const hash = await crypto.subtle.digest('SHA-256', datos);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function responder(status: number, cuerpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface Subscription { id: string; endpoint: string; p256dh: string; auth: string; language?: string | null }

/** Today in Colombia: the parser resolves "mañana" / "el 5" against it. */
function todayBogota(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

/** What happened with the notification: in the response and in the function's logs. */
interface PushReport {
  subscriptions: number;
  sent: number;
  /** Why nothing (or not everything) went out, when that's the case. */
  problem?: string;
  errors?: string[];
}

/**
 * One notification per entry, saying what was understood ("4 por revisar"
 * when more are waiting). Its own `tag` per entry: with one tag per user,
 * iOS swapped a new one in silently over an older one still in
 * Notification Center, with no banner or sound (2026-10-26). Urgency high
 * so Apple doesn't hold it back in Low Power Mode; TTL 24 h so a phone
 * offline for a while still gets it. Tapping it opens the review on THIS entry.
 *
 * Never throws: the entry is already in the inbox. But it says what went
 * wrong — it used to swallow every error, and a push that never arrived
 * left nothing to look at.
 */
async function notify(userId: string, entryId: string, texto: string, pending: number): Promise<PushReport> {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return { subscriptions: 0, sent: 0, problem: 'Faltan los secrets VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY.' };
  try {
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:soporte@example.com', publicKey, privateKey);
  } catch (e) {
    return { subscriptions: 0, sent: 0, problem: `Claves VAPID inválidas: ${String(e)}` };
  }

  // `language` is migration 0018; before it, ask without it (Spanish).
  let subs: Subscription[] = [];
  const withLang = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth, language').eq('user_id', userId);
  if (withLang.error) {
    const plain = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId);
    if (plain.error) return { subscriptions: 0, sent: 0, problem: `No se pudieron leer las suscripciones: ${plain.error.message}` };
    subs = (plain.data ?? []) as Subscription[];
  } else {
    subs = (withLang.data ?? []) as Subscription[];
  }
  if (subs.length === 0) return { subscriptions: 0, sent: 0, problem: 'Esta cuenta no tiene ningún dispositivo con notificaciones activas.' };

  const { data: settings } = await admin.from('settings').select('currency').eq('user_id', userId).maybeSingle();
  const currency = (settings?.currency as string | undefined) ?? 'COP';
  const today = todayBogota();

  const errors: string[] = [];
  let sent = 0;
  await Promise.all(subs.map(async (sub) => {
    try {
      const language = sub.language === 'en' ? 'en' : 'es';
      const { title, body } = pushText(texto, { today, language, currency, pending });
      const message = { title, body, tag: `inbox-${entryId}`, url: `/?revisar=${entryId}` };
      // The Android app (FCM) instead of a browser.
      if (isFcm(sub.endpoint)) {
        const result = await sendFcm(sub.endpoint, message);
        if (result.ok) { sent++; return; }
        errors.push(result.error);
        if (result.gone) await admin.from('push_subscriptions').delete().eq('id', sub.id);
        return;
      }
      const payload = JSON.stringify(message);
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: 24 * 60 * 60, urgency: 'high', timeout: 10_000 },
      );
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      const host = (() => { try { return new URL(sub.endpoint).host; } catch { return '?'; } })();
      errors.push(`${host}: ${status ?? ''} ${(e as { body?: string }).body ?? String(e)}`.trim());
      // Gone for good: the browser unsubscribed. Same cleanup as send-reminders.
      if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', sub.id);
    }
  }));
  return { subscriptions: subs.length, sent, ...(errors.length ? { errors } : {}) };
}

/**
 * Acepta GET con parámetros y POST con JSON.
 *
 * El GET existe para que armar el Atajo sea una sola pegada: en
 * "Obtener contenido de la URL" el usuario pega UNA dirección y arrastra
 * la variable al final, sin tocar método ni cuerpo ni campos JSON. Que la
 * clave viaje en la URL es aceptable acá porque solo sirve para agregar
 * texto a la bandeja de su dueño: no lee nada ni borra nada.
 */
Deno.serve(async (req) => {
  let datos: { token?: string; texto?: string; origen?: string } = {};

  if (req.method === 'GET') {
    const url = new URL(req.url);
    datos = {
      token: url.searchParams.get('token') ?? undefined,
      texto: url.searchParams.get('texto') ?? undefined,
      origen: url.searchParams.get('origen') ?? undefined,
    };
  } else if (req.method === 'POST') {
    // Refuse oversized bodies BEFORE parsing them: the text is capped at
    // 2.000 characters anyway, and parsing megabytes of JSON is billed CPU.
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
      return responder(413, { error: 'El cuerpo es demasiado grande.' });
    }
    // content-length can be missing (chunked): the cap holds on what's read too (audit D-6).
    let cuerpo: unknown;
    try {
      const raw = await req.text();
      if (raw.length > MAX_BODY_BYTES) return responder(413, { error: 'El cuerpo es demasiado grande.' });
      cuerpo = JSON.parse(raw);
    } catch {
      return responder(400, { error: 'Cuerpo inválido: se esperaba JSON.' });
    }
    // `null`, a list or a bare string are valid JSON too: they answered 500.
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
      return responder(400, { error: 'Cuerpo inválido: se esperaba un objeto JSON.' });
    }
    const c = cuerpo as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
    datos = { token: str(c.token), texto: str(c.texto), origen: str(c.origen) };
  } else {
    return responder(405, { error: 'Usa GET o POST.' });
  }

  const token = (datos.token ?? '').trim();
  const texto = (datos.texto ?? '').trim();

  if (!token) return responder(401, { error: 'Falta el token.' });
  if (!texto) return responder(400, { error: 'Falta el texto.' });
  if (texto.length > 2000) return responder(400, { error: 'El texto es demasiado largo.' });

  const origen = ORIGENES.has(datos.origen ?? '') ? datos.origen! : 'atajo';

  const { data: fila, error: errToken } = await admin
    .from('ingest_tokens')
    .select('id, user_id')
    .eq('token_hash', await sha256Hex(token))
    .maybeSingle();

  // Mismo mensaje y mismo tiempo de respuesta para token inexistente y
  // token equivocado: no hay nada que aprender probando.
  if (errToken || !fila) return responder(401, { error: 'Token inválido.' });

  // A bank SMS that isn't a movement (a code, a notice, an ad) is dropped
  // here: no inbox row, no notification. 200 so the Shortcut stays quiet.
  if (origen === 'sms' && !smsIsMovement(texto)) {
    console.log('ingest sms ignored');
    return responder(200, { ok: true, ignored: true });
  }

  // One SMS, several readings (2026-11-10): the Shortcut sends the message
  // read two or three ways, since iOS can hand one of them over cut. A
  // reading that the pending entry of the last 2 minutes already contains
  // is the same SMS; a longer one that starts like it completes that entry.
  if (origen === 'sms') {
    const { data: cercanas } = await admin.from('inbox').select('id, texto')
      .eq('user_id', fila.user_id).eq('status', 'pending').eq('origen', 'sms')
      .gte('created_at', new Date(Date.now() - 2 * 60_000).toISOString()).limit(20);
    // Compare letters and digits only: one reading keeps line breaks and
    // symbols the other cleaned up.
    const clave = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '');
    const nueva = clave(texto);
    for (const fila2 of cercanas ?? []) {
      const previo = clave(String(fila2.texto ?? ''));
      if (previo.startsWith(nueva)) {
        console.log('ingest reading already in');
        return responder(200, { ok: true, duplicate: true });
      }
      if (nueva.startsWith(previo)) {
        await admin.from('inbox').update({ texto: texto.replace(/\s+/g, ' ') }).eq('id', fila2.id);
        console.log('ingest longer reading', previo.length, '->', texto.length);
        return responder(200, { ok: true, completed: true });
      }
    }
  }

  // Same text from the same user a moment ago: already in the inbox (audit C4).
  const { count: twin } = await admin.from('inbox').select('id', { count: 'exact', head: true })
    .eq('user_id', fila.user_id).eq('texto', texto)
    .gte('created_at', new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString());
  if ((twin ?? 0) > 0) {
    console.log('ingest duplicate ignored');
    return responder(200, { ok: true, duplicate: true });
  }

  const minuteAgo = new Date(Date.now() - 60_000).toISOString();
  const [{ count: recent }, { count: pending }] = await Promise.all([
    admin.from('inbox').select('id', { count: 'exact', head: true })
      // status = pending so it rides the partial index inbox_pendientes_idx
      // instead of scanning every user's inbox; spam stays pending anyway.
      .eq('user_id', fila.user_id).eq('status', 'pending').gte('created_at', minuteAgo),
    admin.from('inbox').select('id', { count: 'exact', head: true })
      .eq('user_id', fila.user_id).eq('status', 'pending'),
  ]);
  if ((recent ?? 0) >= MAX_PER_MINUTE) {
    return responder(429, { error: 'Demasiados mensajes seguidos. Intenta en un minuto.' });
  }
  if ((pending ?? 0) >= MAX_PENDING) {
    return responder(429, { error: 'La bandeja está llena: revisa lo que tienes pendiente.' });
  }

  // From a merchant the person chose "Descartar siempre" for: the app would
  // discard it on opening, so it goes in already discarded and never rings (C10).
  // After the per-minute cap, so a leaked key can't fill this path either (audit D-5).
  const { data: prefs } = await admin.from('settings').select('ignored_merchants').eq('user_id', fila.user_id).maybeSingle();
  const ignored = Array.isArray(prefs?.ignored_merchants) ? (prefs.ignored_merchants as string[]) : [];
  if (ignoredMerchant(texto, todayBogota(), ignored)) {
    await admin.from('inbox').insert({ user_id: fila.user_id, texto, origen, status: 'discarded' });
    console.log('ingest ignored merchant');
    return responder(200, { ok: true, ignored: true });
  }

  const { data: creada, error: errInsert } = await admin
    .from('inbox')
    .insert({ user_id: fila.user_id, texto, origen })
    .select('id')
    .single();

  if (errInsert || !creada) return responder(500, { error: 'No se pudo guardar.' });

  // Never fails the ingestion: the entry is already in the inbox.
  const push = await notify(fila.user_id, creada.id as string, texto, (pending ?? 0) + 1)
    .catch((e): PushReport => ({ subscriptions: 0, sent: 0, problem: String(e) }));
  if (push.problem || push.errors) console.error('ingest push', JSON.stringify(push));
  else console.log('ingest push', JSON.stringify(push));

  await admin
    .from('ingest_tokens')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', fila.id);

  // How the notification went: only counts. The reasons stay in the logs: an
  // endpoint's error body never goes back to the caller (audit D-4).
  return responder(200, { ok: true, push: { subscriptions: push.subscriptions, sent: push.sent } });
});
