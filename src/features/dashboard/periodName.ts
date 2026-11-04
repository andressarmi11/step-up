import { monthName } from '@/components/ui/MonthNav';
import { normalizePayDays, rangeFromKey } from '@/domain/period/period';
import { translate } from '@/i18n/language';
import { monthFromLabel, payPeriodLabel } from '@/i18n/periodLabels';
import { fill } from '@/lib/dateLabels';

/**
 * What a period is called in the hero's context line. With two or more pay days it's the
 * word the person already uses; with just one, calling it a "pay period"
 * would be a lie, so it names the month instead — or when it starts from,
 * if their month isn't the calendar one.
 */
export function periodLabel(schedule: number[], index: number, month: number): string {
  const payDays = normalizePayDays(schedule);
  if (payDays.length > 1) return `${payPeriodLabel()} ${payDays[index]}`;
  const day = payDays[0] ?? 1;
  if (day === 1) {
    const n = monthName(month);
    return n.charAt(0).toUpperCase() + n.slice(1);
  }
  return `${monthFromLabel()} ${day}`;
}

/** "De la Quincena del 25" / "De Septiembre": where a Saldo a favor came from. */
export function carryNote(fromKey: string, payDays: number[]): string {
  const days = normalizePayDays(payDays);
  const name = periodLabel(days, rangeFromKey(fromKey, payDays).index - 1, Number(fromKey.slice(5, 7)));
  return fill(translate(days.length > 1 ? 'home.carryNoteFortnight' : 'home.carryNoteMonth'), { period: name });
}

/** "Quincena del 10" / "Octubre": a period's name from its key. */
export function periodNameOf(key: string, payDays: number[]): string {
  return periodLabel(normalizePayDays(payDays), rangeFromKey(key, payDays).index - 1, Number(key.slice(5, 7)));
}
