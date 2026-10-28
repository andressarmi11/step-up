import { Capacitor, registerPlugin } from '@capacitor/core';
import { IS_NATIVE } from './native';

/**
 * Avisos del banco (Android app only): the native BankNotificationService
 * reads the notifications that carry the bank's word and sends them to the
 * ingest function, like the iOS SMS Shortcut (docs/APP_NATIVA.md).
 */
export const BANK_NOTICES_ON = IS_NATIVE && Capacitor.getPlatform() === 'android';

export interface BankNoticesStatus {
  /** The person gave Step up "Acceso a notificaciones". */
  granted: boolean;
  enabled: boolean;
  word: string;
}

interface BankNotificationsPlugin {
  status(): Promise<BankNoticesStatus>;
  configure(opts: { enabled: boolean; token?: string; url?: string; word?: string }): Promise<void>;
  openAccessSettings(): Promise<void>;
  openAppInfo(): Promise<void>;
}

export const BankNotifications = registerPlugin<BankNotificationsPlugin>('BankNotifications');
