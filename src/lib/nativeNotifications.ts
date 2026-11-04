/**
 * Notifications in the Android/iOS app (docs/APP_NATIVA.md). Its WebView
 * has no Web Push, so reminders are local notifications: the phone itself
 * fires them at remindAt, no server and no network needed. Server-made
 * notices (Atajos) come by native push on Android (nativePush.ts).
 */
import { LocalNotifications } from '@capacitor/local-notifications';
import { liveQuery } from 'dexie';
import { db } from '@/data/db';
import { formatMoney } from '@/domain/money/format';
import { translate } from '@/i18n/language';
import { registerNativePush, unregisterNativePush } from '@/lib/nativePush';

export type NativePermission = 'granted' | 'denied' | 'default';

/** Off by the person's switch: the permission can't be taken back from the app. */
const OFF_KEY = 'stepup.localReminders';
/** iOS keeps at most 64 pending; the nearest ones are what matter. */
const MAX_SCHEDULED = 60;

function read(display: string): NativePermission {
  return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'default';
}

export async function nativePermission(): Promise<NativePermission> {
  return read((await LocalNotifications.checkPermissions()).display);
}

export function remindersOn(): boolean {
  try { return localStorage.getItem(OFF_KEY) !== 'off'; } catch { return true; }
}

/** The system's "Allow notifications?" (Android 13+, iOS). Turns reminders on. */
export async function enableNativeNotifications(): Promise<NativePermission> {
  const permission = read((await LocalNotifications.requestPermissions()).display);
  if (permission === 'granted') {
    try { localStorage.removeItem(OFF_KEY); } catch { /* keeps the default: on */ }
    await scheduleLocalReminders();
  }
  return permission;
}

export async function disableNativeNotifications(): Promise<void> {
  try { localStorage.setItem(OFF_KEY, 'off'); } catch { /* nothing to remember it in */ }
  await cancelAll();
  await unregisterNativePush();
}

async function cancelAll(): Promise<void> {
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
}

/** Notification ids are 32-bit ints; a reminder's is its uuid, hashed. */
function intId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  return Math.abs(h) || 1;
}

/**
 * Lines the phone's pending notifications up with the reminders: the next
 * ones still due, for movements still pending. Same text as the server's
 * push (send-reminders/policy.ts). Runs after every sync and at start.
 */
export async function scheduleLocalReminders(now = Date.now()): Promise<number> {
  if (!remindersOn() || (await nativePermission()) !== 'granted') return 0;
  void registerNativePush();
  const [reminders, txs] = await Promise.all([db.reminders.toArray(), db.transactions.toArray()]);
  const txById = new Map(txs.map((t) => [t.id, t]));
  const due = reminders
    .filter((r) => r.status === 'scheduled' && Date.parse(r.remindAt) > now)
    .flatMap((r) => {
      const tx = txById.get(r.transactionId);
      return tx && (tx.status === 'pending' || tx.status === 'scheduled') ? [{ r, tx }] : [];
    })
    .sort((a, b) => a.r.remindAt.localeCompare(b.r.remindAt))
    .slice(0, MAX_SCHEDULED);
  await cancelAll();
  // Cierre de quincena: one notice on the running period's last day (PeriodClosing.tsx).
  const closing = await closingNotice();
  if (closing) {
    await LocalNotifications.schedule({
      notifications: [{
        id: intId(closing.id), title: closing.title, body: closing.body,
        schedule: { at: closing.at, allowWhileIdle: true }, isExactNotification: false,
      }],
    });
  }
  // ¿Anotaste lo de hoy? (propuesta 9): off unless chosen in Notificaciones.
  const nudge = await nudgeNotices(txs);
  if (nudge.length) await LocalNotifications.schedule({ notifications: nudge });
  if (due.length) {
    await LocalNotifications.schedule({
      notifications: due.map(({ r, tx }) => ({
        id: intId(r.id),
        title: 'Step up',
        body: translate('push.reminderBody')
          .replace('{concept}', tx.concept)
          .replace('{amount}', formatMoney(Number(tx.amount))),
        schedule: { at: new Date(r.remindAt), allowWhileIdle: true },
        // The manifest drops SCHEDULE_EXACT_ALARM (Play), so exact alarms are
        // never allowed: the default (exact) opened "Alarmas y recordatorios"
        // on every schedule. Inexact rings a few minutes late at most.
        isExactNotification: false,
      })),
    });
  }
  return due.length;
}

let tapListening = false;

async function nudgeNotices(txs: Array<{ createdAt: string }>) {
  const { readNudge, nudgeTimes, enteredToday } = await import('@/features/notifications/dailyNudge');
  const time = readNudge();
  if (!time) return [];
  if (!tapListening) {
    tapListening = true;
    // A tap opens the + (Nuevo movimiento).
    void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      const url = (notification.extra as { url?: string } | undefined)?.url;
      if (url) window.location.assign(url);
    });
  }
  const now = new Date();
  return nudgeTimes(time, now, enteredToday(txs, now)).map((at) => ({
    id: intId(`nudge-${at.toDateString()}`),
    title: translate('nudge.title'),
    body: translate('nudge.body'),
    schedule: { at, allowWhileIdle: true },
    isExactNotification: false,
    extra: { url: '/movimientos?nuevo=1' },
  }));
}

async function closingNotice() {
  try {
    const [{ nativeClosingNotice }, { localRepository }, { payDaysOf }, { todayISO }] = await Promise.all([
      import('@/features/dashboard/PeriodClosing'), import('@/data/local/localRepository'),
      import('@/domain/period/period'), import('@/lib/todayISO'),
    ]);
    const settings = await localRepository.getSettings();
    return settings.onboardedAt ? nativeClosingNotice(todayISO(), payDaysOf(settings)) : null;
  } catch { return null; }
}

/**
 * Lines them up again whenever movements or reminders change on this
 * phone (debounced), not only after a sync: offline, a pending expense
 * jotted down got no notification and one marked paid still rang (audit C13).
 */
export function watchLocalReminders(delayMs = 1500): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  liveQuery(() => Promise.all([db.transactions.toArray(), db.reminders.toArray()]))
    .subscribe({
      next: () => {
        clearTimeout(timer);
        timer = setTimeout(() => { void scheduleLocalReminders().catch(() => {}); }, delayMs);
      },
      error: () => {},
    });
}

/** "Enviar una de prueba" in Ajustes: one now, nothing on the server. */
export async function sendNativeTest(): Promise<void> {
  await LocalNotifications.schedule({
    notifications: [{
      id: Math.floor(Date.now() / 1000) % 2_000_000_000,
      title: translate('set.notifyTestTitle'),
      body: translate('set.notifyTestBody'),
      isExactNotification: false,
    }],
  });
}

/**
 * One notice right now, if notifications are on and allowed (budget alerts,
 * features/budgets/useBudgetAlerts.ts). False when nothing was shown.
 */
export async function notifyNow(id: string, title: string, body: string): Promise<boolean> {
  if (!remindersOn() || (await nativePermission()) !== 'granted') return false;
  await LocalNotifications.schedule({
    notifications: [{ id: intId(id), title, body, isExactNotification: false }],
  });
  return true;
}

const ASKED_KEY = 'stepup.notifyAsked';

/**
 * Once per install, on Inicio after the welcome tour (or the first time for
 * someone who already had an account): our own sheet first, then the
 * system's prompt, so "No" in our sheet keeps the system's for later.
 */
export async function askNotificationsOnce(): Promise<void> {
  try {
    if (localStorage.getItem(ASKED_KEY)) return;
    localStorage.setItem(ASKED_KEY, '1');
  } catch { return; }
  if ((await nativePermission()) !== 'default') return;
  const { confirmAction } = await import('@/components/ui/ConfirmSheet');
  const yes = await confirmAction({
    tone: 'q10',
    title: translate('native.askNotifyTitle'),
    body: translate('native.askNotifyBody'),
    confirmLabel: translate('native.askNotifyYes'),
    cancelLabel: translate('native.askNotifyLater'),
  });
  if (yes) await enableNativeNotifications();
}
