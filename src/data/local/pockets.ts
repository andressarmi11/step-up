/** Savings pockets on this device (BOLSILLOS.md); they travel through sync like savings plans. */
import { useLiveQuery } from 'dexie-react-hooks';
import type { PocketColor, SavingsMove, SavingsPocket } from '@/features/pockets/types';
import type { ISODate } from '@/domain/types';
import { nowISO } from '@/lib/todayISO';
import { db } from '../db';
import { requestSyncSoon } from '../sync/useCloudSync';

const NONE: never[] = [];

/** Live pockets, oldest first. */
export function usePockets(): SavingsPocket[] {
  return useLiveQuery(async () => (await db.savingsPockets.toArray())
    .filter((p) => !p.deletedAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt)), []) ?? NONE;
}

export function useMoves(): SavingsMove[] {
  return useLiveQuery(() => db.savingsMoves.toArray(), []) ?? NONE;
}

export async function savePocket(draft: { id?: string; name: string; goal?: number; targetDate?: ISODate; color: PocketColor }): Promise<SavingsPocket> {
  const now = nowISO();
  const prev = draft.id ? await db.savingsPockets.get(draft.id) : undefined;
  const pocket: SavingsPocket = {
    id: prev?.id ?? crypto.randomUUID(), name: draft.name, color: draft.color,
    ...(draft.goal ? { goal: draft.goal } : {}),
    // A date only means something next to a goal.
    ...(draft.goal && draft.targetDate ? { targetDate: draft.targetDate } : {}),
    createdAt: prev?.createdAt ?? now, updatedAt: now,
  };
  await db.savingsPockets.put(pocket);
  requestSyncSoon();
  return pocket;
}

/** Its balance falls to Sin asignar by itself (features/pockets/balance.ts). */
export async function deletePocket(id: string): Promise<void> {
  const now = nowISO();
  await db.transaction('rw', [db.savingsPockets, db.recurringRules, db.trips], async () => {
    await db.savingsPockets.update(id, { deletedAt: now, updatedAt: now });
    // A repeating saving into it goes to Sin asignar from now on, instead of
    // pointing at a pocket nobody sees (audit D-12).
    await db.recurringRules.filter((r) => r.pocketId === id).modify((r) => { r.pocketId = null; r.updatedAt = now; });
    // A trip it paid for keeps paying, from Sin asignar, where the pocket's
    // money went (audit 2026-10-26 A-2).
    await db.trips.filter((t) => t.fund?.pocketId === id).modify((t) => { t.fund = { ...t.fund!, pocketId: null }; t.updatedAt = now; });
  });
  requestSyncSoon();
}

export async function addMove(fromPocketId: string | null, toPocketId: string | null, amount: number, date: string): Promise<void> {
  await db.savingsMoves.put({ id: crypto.randomUUID(), fromPocketId, toPocketId, amount, date, updatedAt: nowISO() });
  requestSyncSoon();
}
