import { NowRow } from './NowRow';
import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconCalendarCheck } from '@tabler/icons-react';
import { db } from '@/data/db';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { closingKey, periodClosing, type PeriodClosing } from '@/domain/period/closing';
import { calculatePeriod, normalizePayDays, payDaysOf } from '@/domain/period/period';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { SAVINGS_CATEGORY_ID, type Transaction } from '@/domain/types';
import { translate, useT } from '@/i18n/language';
import { SYSTEM_CONCEPTS } from '@/i18n/concepts';
import { fill } from '@/lib/dateLabels';
import { IS_NATIVE } from '@/lib/native';
import { todayISO } from '@/lib/todayISO';

/**
 * Cierre de quincena (novedades-producto plan, propuesta 4). On a period's
 * last day and the first days after it, Inicio offers a three-step recap:
 * what was left (or missing) against the period before, where the money
 * went, and what to do with what was left: move it to a pocket, or leave it
 * as Saldo a favor (what happens on its own). One notice per period, with
 * its switch in Ajustes › Notificaciones. No amounts leave the app.
 */

const DONE_KEY = 'stepup.closing.done';
const NOTIFIED_KEY = 'stepup.closing.notified';
const OFF_KEY = 'stepup.closing';
export const CLOSING_CHANGED = 'stepup:closing';

function readList(key: string): string[] {
  try { return JSON.parse(localStorage.getItem(key) ?? '[]') as string[]; } catch { return []; }
}
function addTo(key: string, value: string): void {
  const list = readList(key).filter((x) => x !== value);
  list.push(value);
  try { localStorage.setItem(key, JSON.stringify(list.slice(-24))); } catch { /* private mode: may show again */ }
}

export function readClosingDone(): Set<string> { return new Set(readList(DONE_KEY)); }
export function setDone(key: string): void {
  addTo(DONE_KEY, key);
  window.dispatchEvent(new Event(CLOSING_CHANGED));
}

export function closingNoticeOn(): boolean {
  try { return localStorage.getItem(OFF_KEY) !== 'off'; } catch { return true; }
}
export function setClosingNotice(on: boolean): void {
  try { if (on) localStorage.removeItem(OFF_KEY); else localStorage.setItem(OFF_KEY, 'off'); } catch { /* stays as it was */ }
}

/** A saving written by "Pasarlos a…" for this period, on any device (it syncs). */
export function movedAtClose(transactions: Array<Transaction & { chargePeriodKey: string }>, key: string): boolean {
  return transactions.some((tx) => tx.chargePeriodKey === key && tx.categoryId === SAVINGS_CATEGORY_ID && tx.status !== 'cancelled'
    && (tx.concept === SYSTEM_CONCEPTS.closing.es || tx.concept === SYSTEM_CONCEPTS.closing.en));
}

export function monthly(payDays: number[]): boolean { return normalizePayDays(payDays).length < 2; }

export function ClosingStrip({ closing, name, onOpen }: { closing: PeriodClosing; name: string; onOpen: () => void }) {
  const t = useT();
  return (
    <NowRow
      testId="closing-strip"
      icon={<IconCalendarCheck size={20} stroke={1.8} aria-hidden />}
      tint="var(--q25)"
      text={fill(t(closing.endsToday ? 'closing.strip' : 'closing.stripClosed'), { name })}
      action={t('closing.see')}
      onClick={onOpen}
    />
  );
}

/** The notice's title: the period ends today, or just closed. */
function noticeTitle(endsToday: boolean, payDays: number[]): string {
  const m = monthly(payDays);
  return translate(endsToday ? (m ? 'closing.notifyMonth' : 'closing.notifyFortnight') : (m ? 'closing.notifyClosedMonth' : 'closing.notifyClosedFortnight'));
}

/**
 * The once-per-period notice. On the phone app it's scheduled for the last
 * day at 7 p.m. (nativeNotifications.ts); on the web it shows when the app
 * opens on the last day or the days after, if notifications are allowed.
 */
export function useClosingNotice(ready: boolean): void {
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const payDays = payDaysOf(settings);
  const key = closingKey(todayISO(), payDays);
  useEffect(() => {
    if (!ready || IS_NATIVE || !key || !closingNoticeOn() || !settings.onboardedAt) return;
    if (readList(NOTIFIED_KEY).includes(key) || readClosingDone().has(key)) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
    void (async () => {
      const resolved = withResolvedPeriods(await db.transactions.toArray(), payDays);
      if (movedAtClose(resolved, key)) return;
      const closing = periodClosing(resolved, key, todayISO(), payDays);
      addTo(NOTIFIED_KEY, key);
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(noticeTitle(closing.endsToday, payDays), {
        body: translate('closing.notifyBody'), tag: `closing-${key}`, data: { url: '' },
      });
    })().catch(() => { /* Inicio still shows it */ });
  }, [ready, key, payDays, settings.onboardedAt]);
}

/** For the phone app: the running period's notice, its last day at 7 p.m., or null. */
export function nativeClosingNotice(today: string, payDays: number[], now = Date.now()): { id: string; at: Date; title: string; body: string } | null {
  if (!closingNoticeOn()) return null;
  const { key, end } = calculatePeriod(today, payDays);
  if (readClosingDone().has(key)) return null;
  const at = new Date(`${end}T19:00:00`);
  if (at.getTime() <= now) return null;
  return { id: `closing-${key}`, at, title: noticeTitle(true, payDays), body: translate('closing.notifyBody') };
}
