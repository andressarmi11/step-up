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
import { autoRuleFor, cutReading, ignoredMerchant, pushText, READINGS_WINDOW_MS, sameSmsReading, smsIsMovement } from './pushText.gen.js';
import { sendFcm } from '../_shared/fcm.ts';
// Pure rules (validation, caps, duplicates, push payload): ./policy.ts, tested in policy.test.ts.
import {
  LIMITS, capRefusal, duplicateSince, isRefusal, pushChannel, pushLanguage, pushMessage, readJsonBody,
  subscriptionGone, validateInput, type RawInput,
} from './policy.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false },
});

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
async function notify(userId: string, entryId: string, texto: string, pending: number, auto = false): Promise<PushReport> {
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
      const message = pushMessage(entryId, pushText(texto, { today, language: pushLanguage(sub.language), currency, pending, auto }));
      // The Android app (FCM) instead of a browser.
      if (pushChannel(sub.endpoint) === 'fcm') {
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
        { TTL: LIMITS.pushTtlSeconds, urgency: 'high', timeout: 10_000 },
      );
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      const host = (() => { try { return new URL(sub.endpoint).host; } catch { return '?'; } })();
      errors.push(`${host}: ${status ?? ''} ${(e as { body?: string }).body ?? String(e)}`.trim());
      // Gone for good: the browser unsubscribed. Same cleanup as send-reminders.
      if (subscriptionGone(status)) await admin.from('push_subscriptions').delete().eq('id', sub.id);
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
  let datos: RawInput = {};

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
    if (Number(req.headers.get('content-length') ?? 0) > LIMITS.maxBodyBytes) {
      return responder(413, { error: 'El cuerpo es demasiado grande.' });
    }
    // content-length can be missing (chunked): the cap holds on what's read too (audit D-6).
    let read;
    try {
      read = readJsonBody(await req.text());
    } catch {
      return responder(400, { error: 'Cuerpo inválido: se esperaba JSON.' });
    }
    if (isRefusal(read)) return responder(read.status, { error: read.error });
    datos = read;
  } else {
    return responder(405, { error: 'Usa GET o POST.' });
  }

  const input = validateInput(datos);
  if (isRefusal(input)) return responder(input.status, { error: input.error });
  const { token, texto, origen } = input;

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
  // read two or three ways, since iOS can hand one of them over cut.
  // sameSmsReading (pushText.ts, tested there) decides when a reading is the
  // pending entry of the last 2 minutes, and when it completes it (FIN-7).
  if (origen === 'sms') {
    const { data: cercanas } = await admin.from('inbox').select('id, texto, created_at')
      .eq('user_id', fila.user_id).eq('status', 'pending').eq('origen', 'sms')
      .gte('created_at', new Date(Date.now() - 2 * 60_000).toISOString()).limit(20);
    for (const fila2 of cercanas ?? []) {
      const previo = String(fila2.texto ?? '');
      const same = sameSmsReading(texto, previo, Date.now() - Date.parse(String(fila2.created_at)));
      if (same === 'duplicate') {
        console.log('ingest reading already in');
        return responder(200, { ok: true, duplicate: true });
      }
      if (same === 'complete') {
        await admin.from('inbox').update({ texto: texto.replace(/\s+/g, ' ') }).eq('id', fila2.id);
        console.log('ingest longer reading', previo.length, '->', texto.length);
        return responder(200, { ok: true, completed: true });
      }
    }
  }

  // Same text from the same user a moment ago: already in the inbox (audit C4).
  const { count: twin } = await admin.from('inbox').select('id', { count: 'exact', head: true })
    .eq('user_id', fila.user_id).eq('texto', texto)
    // A cut reading only within seconds: the same cut text later is another payment (FIN-8).
    .gte('created_at', origen === 'sms' && cutReading(texto)
      ? new Date(Date.now() - READINGS_WINDOW_MS).toISOString()
      : duplicateSince(Date.now()));
  if ((twin ?? 0) > 0) {
    console.log('ingest duplicate ignored');
    return responder(200, { ok: true, duplicate: true });
  }

  const minuteAgo = new Date(Date.now() - 60_000).toISOString();
  const [{ count: recent }, { count: pending }] = await Promise.all([
    admin.from('inbox').select('id', { count: 'exact', head: true })
      // Every row of the last minute, whatever its status (audit SEC-6):
      // discarded or already reviewed ones were sent all the same.
      .eq('user_id', fila.user_id).gte('created_at', minuteAgo),
    admin.from('inbox').select('id', { count: 'exact', head: true })
      .eq('user_id', fila.user_id).eq('status', 'pending'),
  ]);
  const capped = capRefusal(recent ?? 0, pending ?? 0);
  if (capped) return responder(capped.status, { error: capped.error });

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

  // Reglas del Buzón (0074): a bank SMS under a rule with "Anotar sin
  // preguntar" is marked, and the app records it on opening (with every
  // check the app makes: amount ceiling, repeated, complete). Only SMS: a
  // dictation or a Shortcut text is never recorded unseen (mesa C1). If the
  // table isn't there yet, the entry just goes in as always.
  let ruleId: string | null = null;
  if (origen === 'sms') {
    const { data: rules } = await admin.from('inbox_rules').select('id, merchant')
      .eq('user_id', fila.user_id).eq('auto', true).limit(100);
    ruleId = autoRuleFor(texto, todayBogota(), (rules ?? []) as Array<{ id: string; merchant: string }>);
  }

  const { data: creada, error: errInsert } = await admin
    .from('inbox')
    .insert(ruleId ? { user_id: fila.user_id, texto, origen, rule_id: ruleId } : { user_id: fila.user_id, texto, origen })
    .select('id')
    .single();

  if (errInsert || !creada) return responder(500, { error: 'No se pudo guardar.' });

  // Never fails the ingestion: the entry is already in the inbox.
  const push = await notify(fila.user_id, creada.id as string, texto, (pending ?? 0) + 1, ruleId !== null)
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
