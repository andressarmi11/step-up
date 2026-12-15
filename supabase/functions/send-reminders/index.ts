// Edge Function: send-reminders
//
// Corre en Deno (runtime de Supabase Edge Functions). La llama pg_cron
// cada 10 minutos (supabase/migrations/0015_reminder_v2.sql, o
// supabase/manual/0003_reminder_cron.sql en un proyecto nuevo).
//
// Que hace (recordatorios v2):
//   1. Busca reminders con status='scheduled' cuyo remind_at cae en la
//      ventana (ahora - 24 h, ahora], hasta LIMITS.batchSize por corrida y
//      LIMITS.perUserPerRun por usuario (funcion due_reminders, 0027).
//   2. Por tandas de LIMITS.chunkSize los "reclama" con un update
//      condicional (status 'scheduled' -> 'sent', sent_at = ahora). Solo
//      envia los que ese update devolvio: dos corridas solapadas nunca
//      envian el mismo recordatorio dos veces.
//   3. Busca las push_subscriptions de esos usuarios y envia un Web Push
//      firmado con VAPID a cada una (timeout por push, concurrencia acotada).
//   4. Los que no llegaron a ninguna suscripcion quedan en 'failed'.
//   Lo que no alcance (tope del lote o del tiempo de la corrida) sigue en
//   'scheduled' y lo toma la siguiente corrida. La funcion nunca se invoca
//   a si misma.
//
// Limites y reglas puras en ./policy.ts (con tests en policy.test.ts).
//
// Variables de entorno requeridas (secrets de la funcion, NUNCA en el
// codigo): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY,
// VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:tucorreo@dominio.com).
//
// Desplegar con: supabase functions deploy send-reminders --no-verify-jwt
//   (--no-verify-jwt: quien la llama es pg_cron, que no tiene sesión; la
//    autorización es CRON_SECRET, que esta función verifica ella misma.)
// Configurar secrets con: supabase secrets set VAPID_PUBLIC_KEY=... etc.

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { isFcm, sendFcm } from '../_shared/fcm.ts';
import { dailyPush, sharedPush, weekTotals, weeklyPush } from '../ingest/pushText.gen.js';
import {
  CLAIMABLE_STATUS, DIGEST, LIMITS, WEEKLY, bogotaDayStart, bogotaWeek, chunk, digestKind, dueWindow, mapWithLimit, outOfTime, reminderPayload,
  type DigestKind,
} from './policy.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:soporte@example.com';

// Sin los secrets VAPID la función ya no se cae al cargar (auditoría D-12):
// las push web fallan una a una (dentro de su try) y el resto sigue.
try {
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
} catch (err) {
  console.error('VAPID no configurado:', String(err).slice(0, 120));
}

interface ReminderRow {
  id: string;
  user_id: string;
  transaction_id: string;
  remind_at: string;
}
interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  language?: string | null;
}
interface TransactionRow {
  id: string;
  concept: string;
  amount: number;
}

/**
 * Constant-time equality. Written out because crypto.subtle.timingSafeEqual
 * exists in Deno but not in Supabase's edge runtime (it answered 500).
 */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

Deno.serve(async (req) => {
  // La funcion solo la debe llamar el cron (con el secret configurado),
  // nunca el cliente directamente.
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  // Without a secret configured, "Bearer " would be the password: anyone
  // could invoke this — and every invocation is billed. Constant-time, so
  // response timing says nothing about how much of a guess was right.
  const got = new TextEncoder().encode(req.headers.get('Authorization') ?? '');
  const want = new TextEncoder().encode(`Bearer ${secret}`);
  if (!secret || !sameBytes(got, want)) {
    return new Response('No autorizado', { status: 401 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // Test mode: one notification to one user's devices, touching no data.
  // Behind the same secret as the cron, so only whoever holds it can fire it.
  const body = await req.json().catch(() => ({})) as { test?: boolean; userId?: string };
  if (body.test && body.userId) {
    const { data: subs } = await supabase
      .from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', body.userId);
    const payload = JSON.stringify({ title: 'Step up', body: '🔔 Prueba: los recordatorios ya te llegan.', tag: `reminder-test-${Date.now()}` });
    let delivered = 0;
    const errors: string[] = [];
    for (const sub of (subs ?? []) as SubscriptionRow[]) {
      if (isFcm(sub.endpoint)) {
        const result = await sendFcm(sub.endpoint, { title: 'Step up', body: '🔔 Prueba: los avisos ya te llegan.', tag: `reminder-test-${Date.now()}`, url: '/' });
        if (result.ok) delivered += 1; else errors.push(result.error);
        continue;
      }
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { timeout: LIMITS.pushTimeoutMs, TTL: 60 * 60, urgency: 'high' },
        );
        delivered += 1;
      } catch (err) {
        errors.push(String((err as { statusCode?: number }).statusCode ?? err));
      }
    }
    return new Response(JSON.stringify({ subscriptions: subs?.length ?? 0, delivered, errors }), { status: 200 });
  }

  // The daily notices (migration 0063): their own crons, once a day.
  const kind = digestKind(body);
  if (kind === 'weekly') return new Response(JSON.stringify(await sendWeekly(supabase)), { status: 200 });
  if (kind) return new Response(JSON.stringify(await sendDigest(supabase, kind)), { status: 200 });

  // "Mateo congeló Hogar" (migration 0069): before the reminders, so a run
  // with none still sends them. A failure here never stops the reminders.
  const notices = await sendSharedNotices(supabase).catch((err) => {
    console.error('Avisos de compartidas fallidos:', String(err).slice(0, 120));
    return 0;
  });

  const startedAt = Date.now();
  const { from, to } = dueWindow(new Date(startedAt));
  // Oldest first, but at most perUserPerRun per user (migration 0027): one
  // user with thousands of reminders can't fill every run.
  const { data: dueReminders, error: remindersError } = await supabase.rpc('due_reminders', {
    p_from: from, p_to: to, p_per_user: LIMITS.perUserPerRun, p_limit: LIMITS.batchSize,
  });

  if (remindersError) {
    // Logged: cron only says "succeeded" (pg_net queued it), so this line is
    // the only trace of a failed run (audit 2026-12-09, BE-2).
    console.error('due_reminders failed', remindersError.message);
    return new Response(JSON.stringify({ error: remindersError.message }), { status: 500 });
  }
  if (!dueReminders || dueReminders.length === 0) {
    return new Response(JSON.stringify({ sent: 0, failed: 0, deferred: 0, notices }), { status: 200 });
  }

  let sent = 0;
  let failed = 0;
  let deferred = 0;

  for (const ids of chunk((dueReminders as Array<{ id: string }>).map((r) => r.id), LIMITS.chunkSize)) {
    // Out of time: the rest stays 'scheduled' for the next run. Nothing lost.
    if (outOfTime(startedAt, Date.now())) { deferred += ids.length; continue; }

    // The claim: only rows still 'scheduled' come back, so one that another
    // (overlapping) run already took is never sent twice. updated_at moves
    // too, so this 'sent' beats the device's copy on its next sync.
    const claimedAt = new Date().toISOString();
    const { data: claimedRows, error: claimError } = await supabase
      .from('reminders')
      .update({ status: 'sent', sent_at: claimedAt, updated_at: claimedAt })
      .in('id', ids)
      .eq('status', CLAIMABLE_STATUS)
      .select('id, user_id, transaction_id, remind_at');
    if (claimError) {
      console.error('No se pudieron reclamar recordatorios:', claimError.message);
      deferred += ids.length;
      continue;
    }
    const reminders = (claimedRows ?? []) as ReminderRow[];
    if (reminders.length === 0) continue;

    // Two queries per chunk instead of two per reminder.
    const userIds = [...new Set(reminders.map((r) => r.user_id))];
    const txIds = [...new Set(reminders.map((r) => r.transaction_id))];
    const [{ data: allSubs }, { data: allTx }, { data: allSettings }] = await Promise.all([
      supabase.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, language').in('user_id', userIds),
      supabase.from('transactions').select('id, user_id, concept, amount, status').in('id', txIds),
      supabase.from('settings').select('user_id, currency').in('user_id', userIds),
    ]);
    const currencyByUser = new Map(((allSettings ?? []) as Array<{ user_id: string; currency: string | null }>)
      .map((s) => [s.user_id, s.currency]));
    const subsByUser = new Map<string, SubscriptionRow[]>();
    for (const sub of (allSubs ?? []) as Array<SubscriptionRow & { user_id: string }>) {
      subsByUser.set(sub.user_id, [...(subsByUser.get(sub.user_id) ?? []), sub]);
    }
    // Keyed by owner as well: a reminder never reveals someone else's movement
    // (the FK enforces it too, since 0011).
    const txById = new Map(((allTx ?? []) as Array<TransactionRow & { user_id: string; status?: string }>)
      .map((t) => [`${t.user_id}:${t.id}`, t]));

    // Already paid or cancelled since the reminder was scheduled: nothing to
    // remind about. Dismissed, not sent — no push, no cost, no noise.
    const settled = reminders.filter((r) => {
      const status = (txById.get(`${r.user_id}:${r.transaction_id}`) as { status?: string } | undefined)?.status;
      return status === 'paid' || status === 'cancelled';
    });
    if (settled.length > 0) {
      await supabase
        .from('reminders')
        .update({ status: 'dismissed', updated_at: new Date().toISOString() })
        .in('id', settled.map((r) => r.id))
        .eq('status', 'sent');
    }
    const settledIds = new Set(settled.map((r) => r.id));
    const toSend = reminders.filter((r) => !settledIds.has(r.id));

    const delivered = await mapWithLimit(toSend, LIMITS.pushConcurrency, async (reminder) => {
      // The Android app (FCM rows) already rings its reminders itself
      // (local notifications): sending them too would ring twice.
      const subs = (subsByUser.get(reminder.user_id) ?? []).filter((s) => !isFcm(s.endpoint));
      const transaction = txById.get(`${reminder.user_id}:${reminder.transaction_id}`) ?? null;
      const currency = currencyByUser.get(reminder.user_id) ?? 'COP';

      let anySucceeded = false;
      for (const sub of subs) {
        try {
          const payload = JSON.stringify(reminderPayload(transaction, reminder.id, { language: sub.language, currency }));
          // A push service that never answers used to hold the whole run —
          // billed by wall-clock time — until the platform killed it.
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { timeout: LIMITS.pushTimeoutMs, TTL: 24 * 60 * 60, urgency: 'high' },
          );
          anySucceeded = true;
        } catch (err) {
          // Suscripcion vencida o invalida (410/404): se elimina para no
          // reintentarla siempre. Otros errores solo se registran.
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await supabase.from('push_subscriptions').delete().eq('id', sub.id);
          } else {
            // Status code only: the error object carries the device's push
            // endpoint (a capability URL) and would bloat the logs.
            console.error(`Push fallido para suscripcion ${sub.id}: ${status ?? 'sin código'}`);
          }
        }
      }
      return anySucceeded;
    });

    // Not delivered anywhere: 'failed', never back to 'scheduled' (that
    // would retry — and possibly repeat — every 10 minutes).
    const failedIds = toSend.filter((_, i) => !delivered[i]).map((r) => r.id);
    if (failedIds.length > 0) {
      await supabase
        .from('reminders')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .in('id', failedIds)
        .eq('status', 'sent');
    }
    sent += toSend.length - failedIds.length;
    failed += failedIds.length;
  }

  return new Response(JSON.stringify({ sent, failed, deferred, notices }), { status: 200 });
});

/**
 * Someone froze or thawed a shared account (migration 0069): every other
 * active member hears it, on every device. shared_notice_targets claims
 * each notice once, so two overlapping runs never send it twice.
 */
async function sendSharedNotices(supabase: ReturnType<typeof createClient>): Promise<number> {
  const { data, error } = await supabase.rpc('shared_notice_targets', { p_limit: 200 });
  // Before 0069 the function isn't there (PGRST202): nothing to send. Any
  // other failure is logged, so nobody misses "X congeló Y" in silence (audit 2026-12-11, BE-1).
  if (error) {
    if (error.code !== 'PGRST202') console.error('shared_notice_targets failed', error.message);
    return 0;
  }
  const targets = (data ?? []) as Array<{ user_id: string; kind: 'freeze' | 'thaw'; group_name: string; actor_name: string }>;
  if (targets.length === 0) return 0;
  const { data: subs } = await supabase
    .from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, language')
    .in('user_id', [...new Set(targets.map((x) => x.user_id))]);
  const jobs = targets.flatMap((x) => ((subs ?? []) as Array<SubscriptionRow & { user_id: string }>)
    .filter((sub) => sub.user_id === x.user_id).map((sub) => ({ sub, x })));
  let sent = 0;
  await mapWithLimit(jobs, LIMITS.pushConcurrency, async ({ sub, x }) => {
    const message = sharedPush(x.kind, { language: sub.language === 'en' ? 'en' : 'es', actor: x.actor_name, group: x.group_name });
    if (isFcm(sub.endpoint)) {
      const result = await sendFcm(sub.endpoint, message, LIMITS.pushTimeoutMs);
      if (result.ok) sent += 1;
      else if (result.gone) await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      else console.error(`Aviso de compartida fallido (Android) para suscripcion ${sub.id}: ${result.error}`);
      return;
    }
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(message),
        { timeout: LIMITS.pushTimeoutMs, TTL: 24 * 60 * 60, urgency: 'normal' },
      );
      sent += 1;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      else console.error(`Aviso de compartida fallido para suscripcion ${sub.id}: ${status ?? 'sin código'}`);
    }
  });
  return sent;
}

/**
 * "Tienes N movimientos por confirmar" (10 a. m.) or "¿Anotaste lo de hoy?"
 * (8 p. m.) to every device of whoever has something to hear: the database
 * picks them (inbox_digest_targets / daily_nudge_targets, 0063). Browsers and
 * the Android app alike; one fixed tag, so today's replaces yesterday's.
 */
async function sendDigest(supabase: ReturnType<typeof createClient>, kind: Exclude<DigestKind, 'weekly'>) {
  const startedAt = Date.now();
  const { data, error } = kind === 'inbox'
    ? await supabase.rpc('inbox_digest_targets', { p_fresh_days: DIGEST.freshDays, p_limit: DIGEST.maxUsers })
    : await supabase.rpc('daily_nudge_targets', { p_since: bogotaDayStart(new Date(startedAt)), p_limit: DIGEST.maxUsers });
  if (error) return { kind, error: error.message };
  const targets = (data ?? []) as Array<{ user_id: string; pending?: number }>;
  const pendingByUser = new Map(targets.map((r) => [r.user_id, r.pending ?? 0]));

  let users = 0;
  let sent = 0;
  for (const ids of chunk([...pendingByUser.keys()], LIMITS.chunkSize)) {
    if (outOfTime(startedAt, Date.now())) break;
    const { data: subs } = await supabase
      .from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, language').in('user_id', ids);
    const reached = new Set<string>();
    await mapWithLimit((subs ?? []) as Array<SubscriptionRow & { user_id: string }>, LIMITS.pushConcurrency, async (sub) => {
      const message = dailyPush(kind, { language: sub.language === 'en' ? 'en' : 'es', pending: pendingByUser.get(sub.user_id) });
      if (isFcm(sub.endpoint)) {
        const result = await sendFcm(sub.endpoint, message, LIMITS.pushTimeoutMs, { ttlSeconds: DIGEST.ttlSeconds, priority: 'NORMAL' });
        if (result.ok) { sent += 1; reached.add(sub.user_id); }
        else if (result.gone) await supabase.from('push_subscriptions').delete().eq('id', sub.id);
        else console.error(`Aviso diario fallido (Android) para suscripcion ${sub.id}: ${result.error}`);
        return;
      }
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(message),
          { timeout: LIMITS.pushTimeoutMs, TTL: DIGEST.ttlSeconds, urgency: 'normal' },
        );
        sent += 1;
        reached.add(sub.user_id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await supabase.from('push_subscriptions').delete().eq('id', sub.id);
        else console.error(`Aviso diario fallido para suscripcion ${sub.id}: ${status ?? 'sin código'}`);
      }
    });
    users += reached.size;
  }
  return { kind, targets: targets.length, users, sent };
}

/**
 * "Resumen del lunes" (migration 0072), 8 a. m. on Mondays: last week's
 * spending against the week before and what's due this week, counted by
 * weekTotals (the app's own rules, bundled in pushText.gen.js). Whoever has
 * nothing to tell gets nothing. Sent once, never retried, one fixed tag.
 */
async function sendWeekly(supabase: ReturnType<typeof createClient>) {
  const startedAt = Date.now();
  const { monday, from, sunday } = bogotaWeek(new Date(startedAt));
  const { data, error } = await supabase.rpc('weekly_summary_targets', { p_since: `${monday}T05:00:00.000Z`, p_limit: DIGEST.maxUsers });
  if (error) {
    console.error('weekly_summary_targets failed', error.message);
    return { kind: 'weekly', error: error.message };
  }
  const targets = (data ?? []) as Array<{ user_id: string; currency: string | null }>;
  const currencyByUser = new Map(targets.map((x) => [x.user_id, x.currency || 'COP']));

  let users = 0;
  let sent = 0;
  let quiet = 0;
  for (const ids of chunk([...currencyByUser.keys()], WEEKLY.usersPerRead)) {
    if (outOfTime(startedAt, Date.now())) break;
    // Expenses dated from two Mondays back, plus older ones that fall due this week (a card's statement, a moved payment).
    const rows: Array<Record<string, unknown>> = [];
    for (let page = 0; ; page++) {
      const { data: got, error: rowsError } = await supabase
        .from('transactions')
        .select('id, user_id, type, amount, date, status, concept, category_id, payment_method_id, shared_kind, savings_out, cycle_payment_date, pay_on, created_at')
        .in('user_id', ids)
        .eq('type', 'expense')
        .neq('status', 'cancelled')
        .or(`date.gte.${from},and(cycle_payment_date.gte.${monday},cycle_payment_date.lte.${sunday}),and(pay_on.gte.${monday},pay_on.lte.${sunday})`)
        .order('id')
        .range(page * WEEKLY.pageSize, (page + 1) * WEEKLY.pageSize - 1);
      if (rowsError) { console.error('Resumen del lunes: no se pudieron leer movimientos', rowsError.message); break; }
      rows.push(...(got ?? []));
      if ((got ?? []).length < WEEKLY.pageSize) break;
    }
    const byUser = new Map<string, unknown[]>();
    for (const r of rows) {
      byUser.set(r.user_id as string, [...(byUser.get(r.user_id as string) ?? []), {
        id: r.id, type: r.type, amount: Number(r.amount), date: r.date, status: r.status, concept: r.concept,
        categoryId: r.category_id, paymentMethodId: r.payment_method_id, sharedKind: r.shared_kind,
        savingsOut: r.savings_out, cyclePaymentDate: r.cycle_payment_date, payOn: r.pay_on, createdAt: r.created_at,
      }]);
    }
    const totalsByUser = new Map(ids.map((id) => [id, weekTotals(byUser.get(id) ?? [], monday)]));
    const { data: subs } = await supabase
      .from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, language').in('user_id', ids);
    const reached = new Set<string>();
    const silent = new Set<string>();
    await mapWithLimit((subs ?? []) as Array<SubscriptionRow & { user_id: string }>, LIMITS.pushConcurrency, async (sub) => {
      const message = weeklyPush(totalsByUser.get(sub.user_id)!, {
        language: sub.language === 'en' ? 'en' : 'es', currency: currencyByUser.get(sub.user_id) ?? 'COP',
      });
      if (!message) { silent.add(sub.user_id); return; }
      if (isFcm(sub.endpoint)) {
        const result = await sendFcm(sub.endpoint, message, LIMITS.pushTimeoutMs, { ttlSeconds: WEEKLY.ttlSeconds, priority: 'NORMAL' });
        if (result.ok) { sent += 1; reached.add(sub.user_id); }
        else if (result.gone) await supabase.from('push_subscriptions').delete().eq('id', sub.id);
        else console.error(`Resumen del lunes fallido (Android) para suscripcion ${sub.id}: ${result.error}`);
        return;
      }
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(message),
          { timeout: LIMITS.pushTimeoutMs, TTL: WEEKLY.ttlSeconds, urgency: 'normal' },
        );
        sent += 1;
        reached.add(sub.user_id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await supabase.from('push_subscriptions').delete().eq('id', sub.id);
        else console.error(`Resumen del lunes fallido para suscripcion ${sub.id}: ${status ?? 'sin código'}`);
      }
    });
    users += reached.size;
    quiet += silent.size;
  }
  return { kind: 'weekly', monday, targets: targets.length, users, quiet, sent };
}
