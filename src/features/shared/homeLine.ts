import { formatMoney } from '@/domain/money/format';
import type { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';

/** Inicio's line for the shared accounts. Own file: Inicio imports it without the Compartidas screen (F-8). */
export function homeLine(owed: number, owe: number, hasGroups: boolean, t: ReturnType<typeof useT>): string {
  if (!hasGroups) return t('shared.homeEmpty');
  return fill(t('shared.homeSub'), { owe: formatMoney(owe), owed: formatMoney(owed) });
}
