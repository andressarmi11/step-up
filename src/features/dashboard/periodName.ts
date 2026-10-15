import { monthName } from '@/components/ui/MonthNav';
import { monthFromLabel, payPeriodLabel } from '@/i18n/periodLabels';

/**
 * What a period is called in the hero's context line. With two or more pay days it's the
 * word the person already uses; with just one, calling it a "pay period"
 * would be a lie, so it names the month instead — or when it starts from,
 * if their month isn't the calendar one.
 */
export function periodLabel(payDays: number[], index: number, month: number): string {
  if (payDays.length > 1) return `${payPeriodLabel()} ${payDays[index]}`;
  const day = payDays[0] ?? 1;
  if (day === 1) {
    const n = monthName(month);
    return n.charAt(0).toUpperCase() + n.slice(1);
  }
  return `${monthFromLabel()} ${day}`;
}
