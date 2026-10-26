/**
 * Viajes (docs/VIAJES.md): a name, dates and, if you want, a savings pocket
 * that pays for it. Its expenses still count in their category and month;
 * the part a pocket paid lowers Mis ahorros instead of "Te queda".
 */
import type { ISODate } from '@/domain/types';

export interface TripFund {
  /** The pocket that pays; null = Sin asignar. */
  pocketId: string | null;
  /** The most it pays; null = all the pocket has. */
  amount: number | null;
}

export interface Trip {
  id: string;
  name: string;
  startDate: ISODate;
  endDate: ISODate;
  /** Optional, whole money units: what you plan to spend. */
  budget?: number;
  /** Absent = everything comes out of Te queda, as any expense. */
  fund?: TripFund;
  /** New expenses dated inside the trip (typed or from an SMS) go in it. */
  autoTag: boolean;
  createdAt: string;
  updatedAt: string;
  /** Deleted trips stay as rows so the deletion syncs. */
  deletedAt?: string;
}
