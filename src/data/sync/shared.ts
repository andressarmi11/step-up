import { payDaysOf } from '@/domain/period/period';
/**
 * Brings the shared accounts down and writes this user's own transactions
 * from them (COMPARTIDAS.md). Runs inside every sync cycle, between the pull
 * and the push, so a share written here goes up in the same cycle; and right
 * after every change made in the shared screens.
 */
import { db, type SharedCacheRow } from '../db';
import { isSupabaseConfigured } from '../supabase/client';
import { fetchSharedSnapshot, materializeRecurring, SharedError } from '../supabase/shared';
import { makeTombstone, deletedIdsOf, KNOWN_TOMBSTONES, tombstoneId } from './tombstones';
import { deleteRemoteTombstones } from '../supabase/deletions';
import { groupCurrencies } from '@/domain/shared/balance';
import { sharedMoney } from '@/domain/shared/money';
import { accountCategories, accountStatuses, reconcileShared, UPCOMING_DAYS, type EffectContext } from '@/domain/shared/effect';
import { addDays, parseISO, toISO } from '@/domain/dates';
import type { ISODate } from '@/domain/types';
import type { Transaction } from '@/domain/types';
import type { SharedGroup, SharedSnapshot } from '@/domain/shared/types';
import type { Category } from '@/domain/types';
import { withDefaults } from '../local/localRepository';
import { loadRates, loadRatesOn } from '@/lib/fxRates';
import { translate } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';
import { displayMonthOf, periodMonthOfDisplay, periodMonthSpan } from '@/domain/period/display';

export const EMPTY_SNAPSHOT: SharedSnapshot = { groups: [], invites: [] };

/**
 * The user's own category for a shared expense: one with the name whoever
 * wrote it down picked (their own custom one, or a namesake of it), else
 * the seeded one for its key if they still have it, else "Otros".
 */
export function categoryFor(
  categories: Category[], key: string, name?: string | null, type: 'expense' | 'income' = 'expense',
): string | null {
  // An income goes under one of the user's income categories (migration 0035).
  const live = categories.filter((c) => !c.isArchived && c.kind !== (type === 'income' ? 'expense' : 'income'));
  const wanted = name?.trim().toLocaleLowerCase();
  const named = wanted ? live.find((c) => c.name.trim().toLocaleLowerCase() === wanted) : undefined;
  if (named) return named.id;
  const alive = new Set(live.map((c) => c.id));
  if (alive.has(`cat-${key}`)) return `cat-${key}`;
  if (alive.has('cat-otros')) return 'cat-otros';
  return null;
}

export function memberName(group: SharedGroup, memberId: string): string {
  return group.members.find((m) => m.id === memberId)?.displayName || '—';
}

/** The status the accounts gave each row last time (effect.ts accountStatuses). */
const STATUSES = 'shared:accountStatuses';
/** The category the accounts gave each row last time (effect.ts accountCategories). */
const CATEGORIES = 'shared:accountCategories';

function readCategories(raw: string | undefined): Map<string, string | null> | null {
  if (!raw) return null;
  try { return new Map(Object.entries(JSON.parse(raw) as Record<string, string | null>)); } catch { return null; }
}

function readStatuses(raw: string | undefined): Map<string, Transaction['status']> | null {
  if (!raw) return null;
  try { return new Map(Object.entries(JSON.parse(raw) as Record<string, Transaction['status']>)); } catch { return null; }
}

/**
 * How far ahead the repeating shared movements show up: the furthest day
 * a screen has asked for (extendSharedHorizon), at least UPCOMING_DAYS from
 * today, at most two years (MAX_AHEAD_DAYS, like the user's own repeating
 * ones). Kept on the device and only ever growing, so opening the app again
 * doesn't delete the later months' rows and write them back on paging.
 */
const HORIZON = 'shared:horizon';
const MAX_AHEAD_DAYS = 730;

function horizonOf(stored: string | undefined, today: ISODate): ISODate {
  const t = parseISO(today);
  const min = toISO(addDays(t, UPCOMING_DAYS));
  const max = toISO(addDays(t, MAX_AHEAD_DAYS));
  const want = stored && stored > min ? stored : min;
  return want < max ? want : max;
}

/**
 * A screen shows the month ending on `until`: the repeating shared
 * movements reach it too, written from the cached snapshot (no network).
 */
export async function extendSharedHorizon(until: ISODate): Promise<number> {
  const stored = (await db.meta.get(HORIZON))?.value;
  if (stored && stored >= until) return 0;
  const today = todayISO();
  if (horizonOf(stored, today) >= horizonOf(until, today)) return 0;
  await db.meta.put({ id: HORIZON, value: until });
  const cached = await db.shared.get('snapshot');
  if (!cached?.available || cached.data.groups.every((g) => g.recurring.length === 0)) return 0;
  return materializeShared(cached.data);
}

/** Writes the user's shared transactions to match the snapshot. Returns how many rows changed. */
export async function materializeShared(snapshot: SharedSnapshot, now = new Date().toISOString()): Promise<number> {
  const [settings, categories, existing, tombstones, last, horizon, lastCats] = await Promise.all([
    db.settings.get('singleton').then(withDefaults),
    db.categories.toArray(),
    db.transactions.toArray(),
    db.deletions.toArray(),
    db.meta.get(STATUSES),
    db.meta.get(HORIZON),
    db.meta.get(CATEGORIES),
  ]);
  const main = settings.currency;
  const foreign = snapshot.groups.some((g) => groupCurrencies(g).some((c) => c !== main));
  const table = foreign ? await loadRates(main).catch(() => null) : null;
  // Past-dated ones take their day's rate (audit B7); the recent ones only,
  // older ones were already saved with theirs.
  const today = todayISO();
  const since = toISO(addDays(parseISO(today), -60));
  const pastDays = foreign
    ? [...new Set(snapshot.groups.flatMap((g) => g.expenses.filter((e) => e.currency !== main && e.date < today && e.date >= since).map((e) => e.date)))]
    : [];
  const past = new Map(await Promise.all(pastDays.map(async (d) => [d, await loadRatesOn(main, d).catch(() => null)] as const)));

  const ctx: EffectContext = {
    mainCurrency: main,
    rate: (c, day) => (day ? past.get(day)?.perUnit[c] : undefined) ?? table?.perUnit[c] ?? null,
    categoryIdFor: (k, name, type) => categoryFor(categories, k, name, type),
    nameOf: memberName,
    texts: {
      shareNote: (g, total) => fill(translate('shared.tx.shareNote'), { group: g, total }),
      reimbursementConcept: (n) => fill(translate('shared.tx.reimbursementConcept'), { name: n }),
      reimbursementNote: (g) => fill(translate('shared.tx.reimbursementNote'), { group: g }),
      paidConcept: (n) => fill(translate('shared.tx.paidConcept'), { name: n }),
      monthOwedConcept: (g) => fill(translate('shared.tx.monthOwedConcept'), { group: g }),
      monthOweConcept: (g) => fill(translate('shared.tx.monthOweConcept'), { group: g }),
      monthWillBeOwedConcept: (g) => fill(translate('shared.tx.monthWillBeOwedConcept'), { group: g }),
      monthWillOweConcept: (g) => fill(translate('shared.tx.monthWillOweConcept'), { group: g }),
      monthNote: (g) => fill(translate('shared.tx.monthNote'), { group: g }),
      frozenNote: (g) => fill(translate('shared.tx.frozenNote'), { group: g }),
    },
    money: sharedMoney,
    now,
    today: todayISO(),
    until: horizonOf(horizon?.value, todayISO()),
    // The month as Inicio names it (pay-cycle months).
    monthOf: (d) => {
      const { y, m } = displayMonthOf(d, payDaysOf(settings));
      return `${y}-${String(m).padStart(2, '0')}`;
    },
    monthEndsBefore: (month) => {
      const pay = payDaysOf(settings);
      const end = periodMonthSpan(periodMonthOfDisplay({ y: Number(month.slice(0, 4)), m: Number(month.slice(5, 7)) }, pay), pay).end;
      return toISO(addDays(parseISO(end), 1));
    },
  };
  const { put, del } = reconcileShared(snapshot.groups, existing.filter((t) => t.sharedKind), ctx, readStatuses(last?.value), readCategories(lastCats?.value));
  await db.meta.put({ id: STATUSES, value: JSON.stringify(Object.fromEntries(accountStatuses(snapshot.groups, ctx))) });
  await db.meta.put({ id: CATEGORIES, value: JSON.stringify(Object.fromEntries(accountCategories(snapshot.groups, ctx))) });
  if (put.length === 0 && del.length === 0) return 0;
  // What the account deleted and wants back (e.g. "Simplificar deudas" turned
  // off again): its tombstone goes, here and in the cloud, or sync drops it.
  const deleted = deletedIdsOf(tombstones, 'transactions');
  const revived = put.filter((t) => deleted.has(t.id)).map((t) => tombstoneId('transactions', t.id));
  await db.transaction('rw', [db.transactions, db.reminders, db.deletions, db.meta], async () => {
    if (revived.length > 0) {
      await db.deletions.bulkDelete(revived);
      // So that deleting it again sends the new tombstone up.
      const known = await db.meta.get(KNOWN_TOMBSTONES);
      if (known) {
        const gone = new Set(revived);
        const ids = (JSON.parse(known.value) as string[]).filter((id) => !gone.has(id));
        await db.meta.put({ id: KNOWN_TOMBSTONES, value: JSON.stringify(ids) });
      }
    }
    if (put.length > 0) await db.transactions.bulkPut(put);
    for (const id of del) {
      await db.transactions.delete(id);
      await db.reminders.where('transactionId').equals(id).delete();
      await db.deletions.put(makeTombstone('transactions', id, now));
    }
  });
  if (revived.length > 0) await deleteRemoteTombstones(revived).catch((e) => console.warn('Shared accounts: could not lift tombstones', e));
  return put.length + del.length;
}


async function save(row: Omit<SharedCacheRow, 'id'>): Promise<void> {
  await db.shared.put({ id: 'snapshot', ...row });
}

/**
 * Reads the cloud's snapshot, caches it and writes the transactions.
 * Never throws: shared accounts must not break the rest of the sync. A
 * server without migration 0022 is remembered as "not available".
 */
export async function refreshShared(): Promise<{ changed: number }> {
  if (!isSupabaseConfigured()) return { changed: 0 };
  try {
    // The repeating expenses whose day came, before reading. A server
    // without migration 0024 doesn't have it: that's no reason not to read.
    await materializeRecurring(todayISO()).catch(() => 0);
    const snapshot = await fetchSharedSnapshot();
    await save({ data: snapshot, available: true, fetchedAt: new Date().toISOString() });
    return { changed: await materializeShared(snapshot) };
  } catch (e) {
    if (e instanceof SharedError && e.code === 'unavailable') {
      await save({ data: EMPTY_SNAPSHOT, available: false, fetchedAt: new Date().toISOString() });
    } else {
      console.warn('Shared accounts: could not refresh', e);
    }
    return { changed: 0 };
  }
}
