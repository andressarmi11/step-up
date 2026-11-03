/**
 * Aviso de presupuesto (novedades-producto plan, 1.4.0): one notice when a
 * spending limit reaches 80 % and another at 100 %, at most once per level,
 * category and budget month. Goals (Meta) never warn: going over is good news.
 */
import type { BudgetKind } from '../types';

/** 'all' = at 80 % and at 100 %; 'full' = only at 100 %. */
export type BudgetAlertMode = 'off' | 'all' | 'full';
export type BudgetAlertLevel = 80 | 100;

export interface AlertColumn {
  category: { id: string; name: string };
  kind: BudgetKind;
  spent: number;
  limit: number;
}

export interface BudgetAlert {
  categoryId: string;
  name: string;
  level: BudgetAlertLevel;
  /** Rounded down, so 79.6 % never reads "80 %". */
  pct: number;
  /** What's left of the limit; negative once it's over. */
  left: number;
}

/** Levels already notified, by `${month}|${categoryId}|${limit}`: a new limit starts over (audit F-7). */
export type SeenLevels = Record<string, BudgetAlertLevel>;

export function levelOf(spent: number, limit: number, mode: BudgetAlertMode): BudgetAlertLevel | null {
  if (mode === 'off' || limit <= 0) return null;
  if (spent >= limit) return 100;
  if (mode === 'all' && spent * 100 >= limit * 80) return 80;
  return null;
}

/**
 * What to notify now, and the levels to remember. Only the highest level a
 * category reached is sent (an expense that jumps from 50 % to 120 % sends
 * one notice, not two). Months other than `month` are dropped from memory.
 */
export function budgetAlerts(
  columns: AlertColumn[],
  month: string,
  mode: BudgetAlertMode,
  seen: SeenLevels,
): { alerts: BudgetAlert[]; seen: SeenLevels } {
  const next: SeenLevels = {};
  for (const [k, v] of Object.entries(seen)) if (k.startsWith(`${month}|`)) next[k] = v;
  const alerts: BudgetAlert[] = [];
  for (const c of columns) {
    if (c.kind !== 'limit') continue;
    const level = levelOf(c.spent, c.limit, mode);
    if (!level) continue;
    const k = `${month}|${c.category.id}|${c.limit}`;
    if ((next[k] ?? 0) >= level) continue;
    next[k] = level;
    alerts.push({
      categoryId: c.category.id,
      name: c.category.name,
      level,
      pct: Math.floor((c.spent / c.limit) * 100),
      left: c.limit - c.spent,
    });
  }
  return { alerts, seen: next };
}
