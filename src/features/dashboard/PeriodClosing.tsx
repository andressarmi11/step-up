import { feedbackHref } from '@/lib/feedback';
import { NowRow } from './NowRow';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconCalendarCheck, IconX } from '@tabler/icons-react';
import { Sheet } from '@/components/ui/Sheet';
import { showToast } from '@/components/ui/Toast';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { db } from '@/data/db';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { usePocketEntries } from '@/features/pockets/PocketsSheet';
import { formatMoney } from '@/domain/money/format';
import { closingKey, periodClosing, type PeriodClosing } from '@/domain/period/closing';
import { calculatePeriod, normalizePayDays, payDaysOf } from '@/domain/period/period';
import { withResolvedPeriods } from '@/domain/period/resolve';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import { SAVINGS_CATEGORY_ID, type Category, type Transaction } from '@/domain/types';
import { translate, useT } from '@/i18n/language';
import { SYSTEM_CONCEPTS } from '@/i18n/concepts';
import { fill } from '@/lib/dateLabels';
import { haptic } from '@/lib/haptic';
import { IS_NATIVE } from '@/lib/native';
import { runSafe } from '@/lib/runSafe';
import { nowISO, todayISO } from '@/lib/todayISO';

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
function setDone(key: string): void {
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

function monthly(payDays: number[]): boolean { return normalizePayDays(payDays).length < 2; }

export function ClosingStrip({ closing, name, onOpen }: { closing: PeriodClosing; name: string; onOpen: () => void }) {
  const t = useT();
  return (
    <NowRow
      testId="closing-strip"
      icon={<IconCalendarCheck size={17} stroke={2.2} aria-hidden />}
      tint="var(--q25)"
      text={fill(t(closing.endsToday ? 'closing.strip' : 'closing.stripClosed'), { name })}
      action={t('closing.see')}
      onClick={onOpen}
    />
  );
}

export function ClosingSheet({ closing, name, payDays, categories, onClose }: {
  closing: PeriodClosing;
  /** "Quincena del 10" / "Octubre" */
  name: string;
  payDays: number[];
  categories: readonly Category[];
  onClose: () => void;
}) {
  const t = useT();
  const { entries } = usePocketEntries();
  const [step, setStep] = useState(0);
  const [pocketKey, setPocketKey] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const isMonthly = monthly(payDays);
  const { leftover, changePct, top, spent } = closing;
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  // Defaults to a pocket called Emergencias (the mockup's), else the first one.
  const fallback = entries.find((e) => e.id && /emergenc/i.test(e.name)) ?? entries[0];
  const chosen = entries.find((e) => e.id === pocketKey) ?? fallback;
  const chosenName = entries.length === 1 ? t('home.mySavings') : chosen?.name ?? '';
  const prev = t(isMonthly ? 'closing.prevMonth' : 'closing.prevFortnight');
  const compare = changePct === null ? null
    : changePct === 0 ? fill(t('closing.same'), { prev })
      // "203 % más" scares without saying much when the one before was small.
      : changePct >= 100 ? fill(t('closing.double'), { prev })
        : fill(t(changePct < 0 ? 'closing.less' : 'closing.more'), { pct: String(Math.abs(changePct)), prev });
  const steps = ['closing.stepSummary', 'closing.stepWhere', 'closing.stepDecide'] as const;
  const maxTop = top[0]?.amount ?? 1;

  async function move() {
    if (busy || leftover <= 0) return;
    setBusy(true);
    haptic('medium');
    const now = nowISO();
    const today = todayISO();
    const row: Transaction = {
      id: crypto.randomUUID(), type: 'expense', concept: t('closing.concept'), amount: leftover,
      // Inside the period it closes: its Saldo a favor goes down by as much (carry.ts).
      date: today < closing.end ? today : closing.end,
      categoryId: SAVINGS_CATEGORY_ID, paymentMethodId: null, status: 'paid', quincenaKey: null,
      ...(chosen?.id ? { pocketId: chosen.id } : {}),
      createdAt: now, updatedAt: now,
    };
    const saved = await runSafe(async () => { await localRepository.saveTransaction(row); return true; });
    setBusy(false);
    if (!saved) return;
    setDone(closing.key);
    showToast(fill(t('closing.toast'), { amount: formatMoney(leftover), name: chosenName }), () => {
      void runSafe(async () => { await localRepository.deleteTransaction(row.id); return true; });
    });
    onClose();
  }

  function keep() {
    setDone(closing.key);
    onClose();
  }

  const label = closing.endsToday ? 'closing.endsToday' : isMonthly ? 'closing.closedMonth' : 'closing.closed';
  const card: React.CSSProperties = { marginTop: 14, padding: 16, borderRadius: 20, border: '1px solid var(--line)', background: 'var(--surface)' };

  return (
    <Sheet label={t('closing.dialog')} onClose={onClose} maxHeight="92%">
      {/* Neutral, like Inicio's header: the solid blue card looked like nothing else (design review 2026-11-10). */}
      <div data-testid="closing-sheet" style={{ padding: '2px 2px 6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{t(steps[step]!)}</span>
          <button type="button" onClick={onClose} aria-label={t('closing.done')} style={{ display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: 999, background: 'var(--surface-sunken)', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}>
            <IconX size={16} stroke={2} aria-hidden />
          </button>
        </div>
        <div style={{ display: 'flex', gap: 5, marginTop: 10 }}>
          {steps.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-label={t(s)}
              aria-current={i === step ? 'step' : undefined}
              onClick={() => setStep(i)}
              style={{ flex: 1, height: 4, padding: 0, border: 'none', borderRadius: 2, cursor: 'pointer', background: i <= step ? 'var(--q10)' : 'var(--line-strong)' }}
            />
          ))}
        </div>
        <div style={{ textAlign: 'center', padding: '18px 0 4px' }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>{fill(t(label), { name })}</p>
          <h2 style={{ margin: '6px 0 0', fontSize: 15, fontWeight: 400, color: 'var(--text-muted)' }}>
            {t(leftover >= 0 ? 'closing.left' : 'closing.short')}
            <span className="figures" style={{ display: 'block', marginTop: 2, fontSize: 34, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.03em', color: leftover >= 0 ? 'var(--positive-text)' : 'var(--danger-text)' }}>
              {formatMoney(Math.abs(leftover))}
            </span>
          </h2>
          {compare && <p data-testid="closing-compare" style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{compare}</p>}
        </div>
      </div>

      {step === 0 && (
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15 }}>
            <span>{t('closing.spent')}</span>
            <span className="figures" style={{ fontWeight: 700 }}>{formatMoney(spent)}</span>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 15, lineHeight: 1.45, color: 'var(--text-muted)' }}>
            {leftover > 0 ? t('closing.good') : t(isMonthly ? 'closing.tightMonth' : 'closing.tightFortnight')}
          </p>
        </div>
      )}

      {step === 1 && (
        <div style={card} data-testid="closing-top">
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{t('closing.where')}</h3>
          {top.length === 0 && (
            <p style={{ margin: '8px 0 0', fontSize: 15, color: 'var(--text-muted)' }}>
              {fill(t('closing.whereNone'), { period: t(isMonthly ? 'today.periodMonth' : 'today.periodFortnight') })}
            </p>
          )}
          {top.map((row, i) => {
            const cat = row.categoryId ? byId.get(row.categoryId) : undefined;
            const color = cat ? categoryColor(cat) : UNCATEGORIZED_COLOR;
            return (
              <div key={row.categoryId ?? 'none'} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: i < top.length - 1 ? '1px solid var(--line)' : 'none' }}>
                <CategoryAvatar icon={cat?.icon ?? 'other'} color={color} size={38} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat?.name ?? t('analytics.noCategory')}</span>
                  <span aria-hidden style={{ display: 'block', marginTop: 6, height: 6, borderRadius: 3, background: 'var(--paper)' }}>
                    <span style={{ display: 'block', height: 6, borderRadius: 3, width: `${Math.max(4, (row.amount / maxTop) * 100)}%`, background: color }} />
                  </span>
                </span>
                <span className="figures" style={{ fontWeight: 700 }}>{formatMoney(row.amount)}</span>
              </div>
            );
          })}
        </div>
      )}

      {step === 2 && (
        <div style={card}>
          {leftover > 0 ? (<>
            <h3 className="figures" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{fill(t('closing.what'), { amount: formatMoney(leftover) })}</h3>
            {entries.length > 2 && (
              <div role="group" aria-label={t('closing.pocket')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                {entries.filter((e) => e.id).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={e.id === chosen?.id}
                    onClick={() => setPocketKey(e.id)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 14, cursor: 'pointer', fontSize: 15,
                      border: `1px solid ${e.id === chosen?.id ? 'var(--q10)' : 'var(--line)'}`, color: 'var(--text)',
                      background: e.id === chosen?.id ? 'color-mix(in srgb, var(--q10) 10%, var(--surface))' : 'var(--surface)',
                    }}
                  >
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: e.color }} />{e.name}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              data-testid="closing-move"
              onClick={() => void move()}
              disabled={busy}
              style={{
                width: '100%', marginTop: 14, height: 52, borderRadius: 14, border: 'none', fontSize: 17, fontWeight: 700,
                background: 'var(--q10)', color: 'var(--on-accent)', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.45 : 1,
              }}
            >
              {fill(t('closing.move'), { name: chosenName })}
            </button>
            <button
              type="button"
              onClick={keep}
              style={{ width: '100%', marginTop: 6, height: 44, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
            >
              {t('closing.keep')}
            </button>
          </>) : (<>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>{t('closing.nothing')}</p>
            <button
              type="button"
              onClick={keep}
              style={{ width: '100%', marginTop: 14, height: 52, borderRadius: 14, border: 'none', fontSize: 17, fontWeight: 700, background: 'var(--q10)', color: 'var(--on-accent)', cursor: 'pointer' }}
            >
              {t('closing.done')}
            </button>
          </>)}
        </div>
      )}

      {step === 2 && (
        // Escríbenos (propuesta 8): the one question that tells Root what the period lacked.
        <a
          data-testid="closing-feedback"
          href={feedbackHref(t('feedback.subject'), t('feedback.closingQuestion'), t('closing.feedbackScreen'), { version: t('feedback.version'), platform: t('feedback.platform'), screen: t('feedback.screen') })}
          style={{ display: 'block', textAlign: 'center', marginTop: 12, minHeight: 44, lineHeight: '44px', color: 'var(--q10-text)', fontSize: 15, fontWeight: 500, textDecoration: 'none' }}
        >
          {t('feedback.closingLink')}
        </a>
      )}

      {step < 2 && (
        <button
          type="button"
          onClick={() => setStep((s) => s + 1)}
          style={{ width: '100%', marginTop: 14, height: 52, borderRadius: 14, border: 'none', fontSize: 17, fontWeight: 700, background: 'var(--q10)', color: 'var(--on-accent)', cursor: 'pointer' }}
        >
          {t('closing.next')}
        </button>
      )}
    </Sheet>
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
