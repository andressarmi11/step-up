/**
 * Native push on Android (FCM, docs/APP_NATIVA.md): what the server sends
 * (a movement from Atajos/SMS) reaches the app even when it's closed.
 * Reminders stay local (nativeNotifications.ts). Off until the Firebase
 * config is in the repo (VITE_FCM, vite.config.ts); iOS would need APNs.
 */
import { Capacitor } from '@capacitor/core';
import { isAppPath } from './appPath';
import { IS_NATIVE } from '@/lib/native';

export const FCM_ON = IS_NATIVE && import.meta.env.VITE_FCM === '1' && Capacitor.getPlatform() === 'android';

const TOKEN_KEY = 'stepup.fcmToken';
let started: Promise<void> | undefined;

/** Once per run: gets this phone's token and saves it for the account. */
export function registerNativePush(): Promise<void> {
  if (!FCM_ON) return Promise.resolve();
  started ??= (async () => {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const { saveFcmToken } = await import('@/data/supabase/pushSubscriptions');
    await PushNotifications.addListener('registration', ({ value }) => {
      void saveFcmToken(value)
        .then(() => { try { localStorage.setItem(TOKEN_KEY, value); } catch { /* removal just won't find it */ } })
        .catch(() => { started = undefined; });
    });
    await PushNotifications.addListener('registrationError', () => { started = undefined; });
    // Tapping it opens what it's about, like the web push (public/push-sw.js).
    await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const url = (notification.data as { url?: string } | undefined)?.url;
      if (isAppPath(url, window.location.origin)) window.location.assign(url);
    });
    await PushNotifications.register();
  })().catch(() => { started = undefined; });
  return started;
}

/** Ajustes › turn off: the server stops sending to this phone. */
export async function unregisterNativePush(): Promise<void> {
  if (!FCM_ON) return;
  let token: string | null = null;
  try { token = localStorage.getItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch { /* none saved */ }
  const { PushNotifications } = await import('@capacitor/push-notifications');
  if (token) await (await import('@/data/supabase/pushSubscriptions')).removePushSubscription(`fcm:${token}`).catch(() => {});
  await PushNotifications.unregister().catch(() => {});
  started = undefined;
}
