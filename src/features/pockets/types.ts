/**
 * Savings pockets (docs/BOLSILLOS.md): Mis ahorros split by purpose. Kept
 * out of src/domain on purpose (Root, 2026-10-20): only `pocketId` lives
 * there. A pocket's balance is never stored; balance.ts works it out.
 */
import type { ISODate } from '@/domain/types';

/** The 8 pocket colours: tokens of the current palette, light and dark (no loose hex). */
export const POCKET_COLORS = [
  'q10', 'positive', 'q25', 'cat-educacion', 'cat-hogar', 'cat-salud', 'cat-alimentacion', 'cat-entretenimiento',
] as const;
export type PocketColor = (typeof POCKET_COLORS)[number];

export function pocketColor(c: string | undefined): string {
  // 'q10' is the indigo swatch: --period-10 keeps it indigo in Grafito too.
  const name = POCKET_COLORS.includes(c as PocketColor) ? c : 'q10';
  return `var(--${name === 'q10' ? 'period-10' : name})`;
}
/** "Sin asignar" is always grey. */
export const UNASSIGNED_COLOR = 'var(--text-faint)';

export interface SavingsPocket {
  id: string;
  name: string;
  /** Optional goal, whole money units. */
  goal?: number;
  /** Optional day to reach the goal (idea 6, 1.50.0): travels inside `data`, no column. */
  targetDate?: ISODate;
  color: PocketColor;
  createdAt: string;
  updatedAt: string;
  /** Deleted pockets stay as rows so the deletion syncs; their balance falls to Sin asignar. */
  deletedAt?: string;
}

/** "Mover": money from one pocket to another (null = Sin asignar). It never changes Mis ahorros. */
export interface SavingsMove {
  id: string;
  fromPocketId: string | null;
  toPocketId: string | null;
  amount: number;
  date: ISODate;
  updatedAt: string;
  deletedAt?: string;
}
