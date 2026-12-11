import { IconCash } from '@tabler/icons-react';
import { NowRow } from './NowRow';
import { formatMoney } from '@/domain/money/format';
import { type Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';

/**
 * "Llegó tu pago" (novedades-producto plan, 1.4.0). When the salary (or the
 * prima) is received, Inicio offers to split it: what already has an owner
 * (what's still to pay this period), what goes to each savings pocket, and
 * what's left free. "Repartir" writes the savings in one go, with Deshacer.
 * The shares are remembered on this device for the next pay.
 */

const DONE_KEY = 'stepup.paySplit.done';
/** "Ahora no" hides a pay for that day only (audit C-7): id → the day. */
const SNOOZE_KEY = 'stepup.paySplit.snoozed';
export const TEMPLATE_KEY = 'stepup.paySplit.template';
export const NO_POCKET = 'none';

function readDone(): string[] {
  try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as string[]; } catch { return []; }
}

function readSnoozed(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '{}') as Record<string, string>; } catch { return {}; }
}

/** The pays this device split, declined, or put off until tomorrow. */
export function readHandledPays(): Set<string> {
  const today = todayISO();
  const snoozed = Object.entries(readSnoozed()).filter(([, day]) => day === today).map(([id]) => id);
  return new Set([...readDone(), ...snoozed]);
}

/** "Ahora no": back tomorrow, while it's still within its days. */
export function snooze(id: string): void {
  const today = todayISO();
  const kept = Object.fromEntries(Object.entries(readSnoozed()).filter(([, day]) => day === today));
  try { localStorage.setItem(SNOOZE_KEY, JSON.stringify({ ...kept, [id]: today })); } catch { /* shows again */ }
  window.dispatchEvent(new Event(CHANGED));
}

export function setHandled(id: string, on: boolean): void {
  const ids = readDone().filter((x) => x !== id);
  if (on) ids.push(id);
  try { localStorage.setItem(DONE_KEY, JSON.stringify(ids.slice(-50))); } catch { /* private mode: it may be offered again */ }
  window.dispatchEvent(new Event(CHANGED));
}

/** Fired when a pay is marked handled or un-marked (Deshacer). */
export const CHANGED = 'stepup:pay-split';

/** Share of the pay that went to each pocket last time ('none' = Sin asignar). */
export function readTemplate(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
}

/** Last time's share of this pay, rounded to the thousand in pesos. */
export function suggested(share: number | undefined, pay: number, currency: string): string {
  if (!share || share <= 0) return '';
  const raw = share * pay;
  const n = currency === 'COP' ? Math.round(raw / 1000) * 1000 : Math.round(raw);
  return n > 0 ? String(n) : '';
}

export function PayStrip({ pay, onOpen }: { pay: Transaction; onOpen: () => void }) {
  const t = useT();
  return (
    <NowRow
      testId="pay-strip"
      icon={<IconCash size={20} stroke={1.8} aria-hidden />}
      tint="var(--positive)"
      text={<span className="figures">{fill(t('pay.strip'), { amount: formatMoney(pay.amount) })}</span>}
      action={t('pay.split')}
      onClick={onOpen}
    />
  );
}

