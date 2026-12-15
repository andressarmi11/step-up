/**
 * Sync between IndexedDB (offline source of truth) and Supabase.
 *
 * Strategy: last-write-wins by updatedAt, plus tombstones for deletions
 * (without them, the device that still has the row resurrects it on the
 * next push — see tombstones.ts).
 *
 * Order of a full cycle:
 *   1. pull remote tombstones and apply them here
 *   2. pull rows and keep the ones newer than the local copies
 *   3. push local tombstones and delete those rows over there
 *   4. push local rows newer than the remote copies
 *
 * Tombstones go BEFORE rows in each direction: otherwise a row gets
 * pushed and immediately deleted, or worse, a row that was already
 * deleted gets pulled back in.
 *
 * Movements and tombstones are INCREMENTAL: pull asks only for what the
 * server stamped (synced_at, its own clock) after this device's cursor,
 * and push compares against (id, updated_at) instead of whole rows. They
 * used to be downloaded whole, twice, on every cycle — the cost grew with
 * the age of the account instead of with what changed.
 *
 * Push doesn't download the server's versions any more either (cost audit,
 * C1): this device keeps the versions it knows the cloud has — from every
 * pull and every successful push — and only asks for the few stamped after
 * its cursor. The other lists (categories, methods, rules, settings,
 * budgets, reminders) come from the pull that runs right before; they used
 * to be downloaded a second time.
 */
import { db } from '../db';
import {
  currentUserId, listTransactionsChangedSince, listTransactionVersions, listTransactionVersionsSince,
  supabaseRepository, upsertMany,
} from '../supabase/supabaseRepository';
import {
  categoryToRow, paymentMethodToRow, recurringRuleToRow, reminderToRow, transactionToRow,
} from '../supabase/mappers';
import {
  applyRemoteDeletions, deleteRemoteTombstones, listRemoteTombstoneIds, listRemoteTombstonesSince, saveRemoteTombstones,
} from '../supabase/deletions';
import { listRemoteBudgets, saveRemoteBudgets } from '../supabase/budgets';
import { deletedIdsOf, isVoidTombstone, KNOWN_TOMBSTONES, makeTombstone, mergeTombstones, overriddenTombstones, type Tombstone } from './tombstones';
import { reconcileBudgets } from './budgets';
import { reconcileReminders, remindersToUpload } from './reminders';
import { newest as newer } from './newest';
import { goneWhileAway } from './goneWhileAway';
import { lastServerDate } from '../supabase/serverClock';
import { reconcileOccurrences } from './duplicateOccurrences';
import { syncSavingsPlans } from './savingsPlans';
import { syncPockets } from './pockets';
import { refreshShared } from './shared';
import { ensureSavingsCategory } from '../local/seed';
import { repeatedCardPayments } from '@/domain/credit-card/closesStatement';
import { OWN_SETTINGS_FIELDS, type Budget, type Category, type PaymentMethod, type RecurringRule, type Reminder, type Settings, type Transaction } from '@/domain/types';

export interface SyncResult {
  pushed: number;
  pulled: number;
  deleted: number;
}

/**
 * What the cloud had when the pull read it. The push that follows compares
 * against this instead of downloading the same lists again: nothing else
 * writes this account's rows in between (sync is one cycle at a time).
 */
export interface RemoteSnapshot {
  categories: Category[];
  methods: PaymentMethod[];
  rules: RecurringRule[];
  settings: Settings;
  budgets: Budget[];
  reminders: Reminder[];
}

/**
 * Which of the two settings survives.
 *
 * This exists because the app's most annoying bug came exactly from not
 * having it: pulling from the cloud straight into `db.settings.put(remoto)`
 * blindly. On the first login the cloud doesn't have a row yet, the
 * repository returned default values (onboardedAt = null), that
 * overwrote the local one and then got pushed — so EVERY login it went
 * back to asking for name, currency and categories, even though they'd
 * already been set up.
 *
 * Transactions already got resolved by updatedAt; Settings had nothing to
 * compare against.
 */
/**
 * Which of the two copies of a row survives. Same rule as elegirSettings,
 * kept separate so it can be tested without a database.
 */
export function chooseRow<T extends { updatedAt: string }>(local: T | undefined, remoteRow: T): T {
  if (!local) return remoteRow;
  return newer(remoteRow.updatedAt, local.updatedAt) ? remoteRow : local;
}

/**
 * Of each remote row, keeps whichever wins against its local copy. The
 * ones that win locally are returned as they already are here, so the
 * bulkPut that follows doesn't change them.
 */
async function keepNewest<T extends { id: string; updatedAt: string }>(
  remotas: T[],
  findLocal: (id: string) => Promise<T | undefined>,
): Promise<T[]> {
  const result: T[] = [];
  for (const remoteRow of remotas) {
    result.push(chooseRow(await findLocal(remoteRow.id), remoteRow));
  }
  return result;
}

/** The remote rows that beat their local copy (or have none): what a pull really brings. */
export async function newerThanLocal<T extends { id: string; updatedAt: string }>(
  remotas: T[],
  findLocal: (id: string) => Promise<T | undefined>,
): Promise<T[]> {
  const result: T[] = [];
  for (const remoteRow of remotas) {
    const local = await findLocal(remoteRow.id);
    if (!local || newer(remoteRow.updatedAt, local.updatedAt)) result.push(remoteRow);
  }
  return result;
}

/**
 * The newest row wins, except for the fields one device edits on its own
 * (OWN_SETTINGS_FIELDS: the last cuadre, the pay accounts, the ignored
 * merchants; audit 2026-11-15, BE-3): each keeps the side that changed it
 * last (Settings.fieldsAt). When the remote row wins but brings an older
 * field, the result gets `now` so the next push takes the merge up.
 */
export function chooseSettings(local: Settings | undefined, remoteRow: Settings, now = new Date().toISOString()): Settings {
  if (!local) return remoteRow;
  const remoteWins = newer(remoteRow.updatedAt, local.updatedAt);
  const [base, other] = remoteWins ? [remoteRow, local] : [local, remoteRow];
  let merged = base;
  for (const f of OWN_SETTINGS_FIELDS) {
    const at = other.fieldsAt?.[f];
    if (!at || !newer(at, base.fieldsAt?.[f] ?? '')) continue;
    // An emptied list comes back from the cloud as missing: [] keeps it empty when pushed.
    const value = other[f] ?? (f === 'reconcileMark' ? null : []);
    merged = { ...merged, [f]: value, fieldsAt: { ...merged.fieldsAt, [f]: at } };
  }
  if (merged !== base && remoteWins) merged = { ...merged, updatedAt: now };
  return merged;
}

/** Applies locally the deletions that come from another device. */
async function applyTombstonesLocally(tombstones: Tombstone[]): Promise<number> {
  if (tombstones.length === 0) return 0;
  const table = {
    transactions: db.transactions,
    categories: db.categories,
    paymentMethods: db.paymentMethods,
    recurringRules: db.recurringRules,
  } as const;

  let deletedCount = 0;
  for (const t of tombstones) {
    const exists = await table[t.entity].get(t.entityId);
    if (exists) {
      await table[t.entity].delete(t.entityId);
      // Same as localRepository.deleteTransaction: the reminder goes with
      // its transaction, even if the deletion comes from another device.
      if (t.entity === 'transactions') {
        await db.reminders.where('transactionId').equals(t.entityId).delete();
      }
      deletedCount += 1;
    }
  }
  return deletedCount;
}

/**
 * Re-read this much before the cursor. A row is stamped when its statement
 * starts but becomes visible when it commits; one that committed a moment
 * after a pull already read past its stamp would otherwise be skipped
 * forever. Re-reading is harmless: last-write-wins makes it a no-op.
 */
const CURSOR_OVERLAP_MS = 2 * 60_000;
/**
 * The server forgets tombstones after 180 days (cleanup_expired in
 * 0009). A device whose cursor is older may hold rows deleted elsewhere
 * with no tombstone left to say so: it re-downloads everything instead of
 * trusting its copy. A margin short of 180, for clock skew.
 */
const STALE_AFTER_MS = 170 * 24 * 60 * 60_000;
/** Reminders the server also drops (cleanup_expired): 15 days past due. */
const REMINDER_KEEP_MS = 15 * 24 * 60 * 60_000;

const TX_CURSOR = 'cursor:transactions';
const TOMB_CURSOR = 'cursor:deletions';
/** id → updated_at of the movements this device knows the cloud has. */
const TX_VERSIONS = 'known:transactionVersions';
/** Ids of the tombstones this device knows the cloud has. */
const TOMB_IDS = KNOWN_TOMBSTONES;

async function readJSON<T>(key: string): Promise<T | null> {
  const raw = (await db.meta.get(key))?.value;
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}
async function writeJSON(key: string, value: unknown): Promise<void> {
  await db.meta.put({ id: key, value: JSON.stringify(value) });
}

/** Known versions, or null when this device never recorded them (seeds with the full list once). */
export async function readKnownVersions(): Promise<Map<string, string> | null> {
  const obj = await readJSON<Record<string, string>>(TX_VERSIONS);
  return obj ? new Map(Object.entries(obj)) : null;
}
async function writeKnownVersions(map: Map<string, string>): Promise<void> {
  await writeJSON(TX_VERSIONS, Object.fromEntries(map));
}
async function readKnownTombstones(): Promise<Set<string> | null> {
  const ids = await readJSON<string[]>(TOMB_IDS);
  return ids ? new Set(ids) : null;
}
async function writeKnownTombstones(ids: Set<string>): Promise<void> {
  await writeJSON(TOMB_IDS, [...ids]);
}

/**
 * Keeps the newer of each version: a row seen twice (a pull, then this
 * device's own push) never goes back to an older stamp.
 */
export function mergeVersions(into: Map<string, string>, seen: Iterable<[string, string]>): Map<string, string> {
  for (const [id, at] of seen) {
    const prev = into.get(id);
    if (prev === undefined || newer(at, prev)) into.set(id, at);
  }
  return into;
}

/**
 * Drops tombstones on this device and from its record of what the cloud has,
 * so deleting the row again uploads a fresh one. Shared by the pull and a
 * backup restore.
 */
export async function liftTombstones(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.deletions.bulkDelete(ids);
  const known = await readKnownTombstones();
  if (known) {
    for (const id of ids) known.delete(id);
    await writeKnownTombstones(known);
  }
}

async function readCursor(key: string): Promise<string | null> {
  return (await db.meta.get(key))?.value ?? null;
}
/** Compared as instants: the server writes `+00:00` with microseconds, nextCursor writes `Z`. */
function later(a: string, b: string): boolean {
  const da = Date.parse(a), db_ = Date.parse(b);
  return da !== db_ ? da > db_ : a > b;
}
async function advanceCursor(key: string, seen: string | null): Promise<void> {
  if (!seen) return;
  const prev = await readCursor(key);
  if (!prev || later(seen, prev)) await db.meta.put({ id: key, value: seen });
}

/**
 * Where the next pull starts: always CURSOR_OVERLAP_MS before the cursor.
 * Only re-reading while the cursor was fresh (under 10 minutes) skipped
 * for good a row committed late when this device came back later
 * (audit BE-4). Re-reading is cheap: what comes back at a version this
 * device already knows is dropped (pullCloudToLocal).
 */
export function since(cursor: string | null): string | null {
  if (!cursor) return null;
  return new Date(Date.parse(cursor) - CURSOR_OVERLAP_MS).toISOString();
}

/**
 * The cursor after a pull: the newest stamp seen, or the server's clock
 * minus the overlap, whichever is later. The second one moves an idle
 * cursor forward, so a batch sitting at it (an import, a first upload, all
 * one timestamp) is re-read once, not on every cycle. Never this device's
 * clock: a wrong one would skip rows for good.
 */
export function nextCursor(seen: string | null, serverNow: number | null): string | null {
  const floor = serverNow === null ? null : new Date(serverNow - CURSOR_OVERLAP_MS).toISOString();
  if (!seen) return floor;
  if (!floor) return seen;
  return later(floor, seen) ? floor : seen;
}

export { goneWhileAway };

export function isStale(cursor: string | null, now = Date.now()): boolean {
  return cursor !== null && now - Date.parse(cursor) > STALE_AFTER_MS;
}

function reminderExpired(r: Reminder, now = Date.now()): boolean {
  return now - Date.parse(r.remindAt) > REMINDER_KEEP_MS;
}

export async function pullCloudToLocal(): Promise<SyncResult & { remote: RemoteSnapshot }> {
  const [txCursor, tombCursor] = await Promise.all([readCursor(TX_CURSOR), readCursor(TOMB_CURSOR)]);
  const stale = isStale(txCursor);

  const fullDownload = stale || !txCursor;
  // What this device already has at the same version: the overlap re-reads
  // it on purpose, and it is dropped here (audit BE-4).
  const [knownBefore, knownTombs] = await Promise.all([
    fullDownload ? null : readKnownVersions(),
    readKnownTombstones(),
  ]);
  const tombFrom = stale ? null : since(tombCursor);
  const tombPage = await listRemoteTombstonesSince(tombFrom);
  const tombSeen = nextCursor(tombPage.maxSyncedAt, lastServerDate());
  const remoteTombstones = tombFrom && knownTombs
    ? tombPage.tombstones.filter((t) => !knownTombs.has(t.id))
    : tombPage.tombstones;
  const localTombstones = await db.deletions.toArray();
  const all = mergeTombstones(localTombstones, remoteTombstones);
  await db.deletions.bulkPut(all);
  const deleted = await applyTombstonesLocally(remoteTombstones.filter((t) => !isVoidTombstone(t)));

  const [{ rows: changedTx, maxSyncedAt: txMax }, categories, methods, rules, settings, remoteBudgets, remoteReminders] = await Promise.all([
    listTransactionsChangedSince(stale ? null : since(txCursor)),
    supabaseRepository.listCategories(),
    supabaseRepository.listPaymentMethods(),
    supabaseRepository.listRecurringRules(),
    supabaseRepository.getSettings(),
    listRemoteBudgets(),
    supabaseRepository.listReminders(),
  ]);
  const txSeen = nextCursor(txMax, lastServerDate());
  const remoteTx = knownBefore
    ? changedTx.filter((t) => knownBefore.get(t.id) !== t.updatedAt)
    : changedTx;

  // A row written after its tombstone (a restored backup, audit D-2) is
  // wanted again: its tombstone goes, here, so it comes in and is never
  // filtered out of this device's push.
  const overridden = [
    ...all.filter(isVoidTombstone),
    ...overriddenTombstones(all, 'transactions', remoteTx),
    ...overriddenTombstones(all, 'categories', categories),
    ...overriddenTombstones(all, 'paymentMethods', methods),
    ...overriddenTombstones(all, 'recurringRules', rules),
  ];
  if (overridden.length > 0) {
    const ids = overridden.map((t) => t.id);
    await liftTombstones(ids);
    // Best effort: a cloud copy left behind is overridden again on the next full pull.
    await deleteRemoteTombstones(ids).catch((e) => console.warn('Sync: could not lift tombstones', e));
  }
  const live = overridden.length > 0 ? all.filter((t) => !overridden.includes(t)) : all;

  // Nothing that's been deleted comes back in, no matter where it's from.
  const deletedTx = deletedIdsOf(live, 'transactions');
  const deletedCat = deletedIdsOf(live, 'categories');
  const deletedPm = deletedIdsOf(live, 'paymentMethods');
  const deletedRr = deletedIdsOf(live, 'recurringRules');

  // A stale device: the same as for movements below, for categories, cards
  // and rules deleted elsewhere whose tombstones the server already forgot.
  // Without it push saw them as new and brought them back (audit D-11).
  if (stale && txCursor) {
    const [localCat, localPm, localRr] = await Promise.all([
      db.categories.toArray(), db.paymentMethods.toArray(), db.recurringRules.toArray(),
    ]);
    const ids = (rows: Array<{ id: string }>) => new Set(rows.map((r) => r.id));
    await Promise.all([
      db.categories.bulkDelete(goneWhileAway(localCat, ids(categories), txCursor)),
      db.paymentMethods.bulkDelete(goneWhileAway(localPm, ids(methods), txCursor)),
      db.recurringRules.bulkDelete(goneWhileAway(localRr, ids(rules), txCursor)),
    ]);
  }

  // Keeps the newest from each side, same as with transactions.
  //
  // This used to be a blind bulkPut, and the effect was NOT just losing a
  // change made offline: since the cycle always starts by pulling and
  // saving doesn't trigger a push, renaming a category, archiving it,
  // changing a card's cutoff day, or turning off a recurring rule would
  // undo ITSELF on the very next visibilitychange, with a single device
  // and with internet. A row with no updatedAt gives NaN and loses, which
  // is the old behavior: the migration comes for free.
  await db.categories.bulkPut(
    await keepNewest(categories.filter((c) => !deletedCat.has(c.id)), (id) => db.categories.get(id)),
  );
  await db.paymentMethods.bulkPut(
    await keepNewest(methods.filter((m) => !deletedPm.has(m.id)), (id) => db.paymentMethods.get(id)),
  );
  await db.recurringRules.bulkPut(
    await keepNewest(rules.filter((r) => !deletedRr.has(r.id)), (id) => db.recurringRules.get(id)),
  );
  await db.settings.put(chooseSettings(await db.settings.get('singleton'), settings));

  // Budgets: paired by category+month, not by id — see presupuestos.ts.
  // They go AFTER categories because in Postgres they point to them
  // with an FK.
  const planBudgets = reconcileBudgets(await db.budgets.toArray(), remoteBudgets);
  if (planBudgets.deleteLocal.length > 0) await db.budgets.bulkDelete(planBudgets.deleteLocal);
  if (planBudgets.saveLocal.length > 0) await db.budgets.bulkPut(planBudgets.saveLocal);

  // Reminders: plain last-write-wins by id, none of the budgets' back and
  // forth, because their id IS the transaction's — two devices generate
  // the same one. Pulling them matters so the 'sent' the server sets when
  // it sends the notification doesn't get overwritten back by this copy.
  //
  // Expired ones (15 days past due) are dropped on both sides, same rule
  // as the server's cleanup — kept here, push would upload them right back.
  const expired = (await db.reminders.toArray()).filter((r) => reminderExpired(r)).map((r) => r.id);
  if (expired.length > 0) await db.reminders.bulkDelete(expired);
  const liveReminders = remoteReminders.filter((r) => !deletedTx.has(r.transactionId) && !reminderExpired(r));
  // Only the ones the cloud has newer: keepNewest returns every row, and
  // counting those made each sync report every reminder as "downloaded".
  const remindersToSave = await newerThanLocal(liveReminders, (id) => db.reminders.get(id));
  if (remindersToSave.length > 0) await db.reminders.bulkPut(remindersToSave);

  let localAll = await db.transactions.toArray();

  if (stale && txCursor) {
    const gone = goneWhileAway(localAll, new Set(remoteTx.map((t) => t.id)), txCursor);
    if (gone.length > 0) {
      await db.transactions.bulkDelete(gone);
      localAll = await db.transactions.toArray();
    }
  }

  // A recurring occurrence with two ids is the SAME occurrence, and the
  // pair (recurringRuleId, periodKey) is a unique index in Dexie: letting
  // both through to bulkPut threw ConstraintError and, since this call is
  // the last one in the pull, killed the entire cycle. See ocurrenciasDuplicadas.ts.
  const plan = reconcileOccurrences(
    remoteTx.filter((tx) => !deletedTx.has(tx.id)),
    localAll,
  );

  if (plan.toDelete.length > 0) {
    const now = new Date().toISOString();
    await db.transactions.bulkDelete(plan.toDelete);
    // With a tombstone: without it, the other device, which still has the
    // row with the old id, uploads it again and the collision comes back.
    await db.deletions.bulkPut(plan.toDelete.map((id) => makeTombstone('transactions', id, now)));
  }

  const localById = new Map(localAll.map((t) => [t.id, t]));
  const toPut: Transaction[] = [];
  for (const tx of plan.toSave) {
    const local = localById.get(tx.id);
    if (!local || newer(tx.updatedAt, local.updatedAt)) toPut.push(tx);
  }
  if (toPut.length > 0) await saveTolerant(toPut);

  // The versions the cloud has, as far as this device knows. A full
  // download (first sync, or a stale device) replaces them; an
  // incremental one adds what changed. Push compares against these.
  const seenVersions: Array<[string, string]> = remoteTx.map((t) => [t.id, t.updatedAt]);
  if (fullDownload) await writeKnownVersions(new Map(seenVersions));
  else if (knownBefore) await writeKnownVersions(mergeVersions(knownBefore, seenVersions));
  // (No record yet and an incremental pull: push seeds it with one full list.)

  // Read again: liftTombstones may have changed it above.
  const tombIds = await readKnownTombstones();
  if (tombIds) {
    for (const t of remoteTombstones) tombIds.add(t.id);
    await writeKnownTombstones(tombIds);
  }

  // Only now: everything up to here is merged locally.
  await advanceCursor(TX_CURSOR, txSeen);
  await advanceCursor(TOMB_CURSOR, tombSeen);

  return {
    pushed: 0,
    pulled: toPut.length + planBudgets.saveLocal.length + remindersToSave.length,
    deleted,
    remote: { categories, methods, rules, settings, budgets: remoteBudgets, reminders: remoteReminders },
  };
}

/** Local rows that win against their cloud copy — the only ones worth uploading. */
function newerThanRemote<T extends { id: string; updatedAt: string }>(local: T[], remote: T[]): T[] {
  const remoteById = new Map(remote.map((r) => [r.id, r]));
  return local.filter((l) => {
    const r = remoteById.get(l.id);
    return !r || newer(l.updatedAt, r.updatedAt);
  });
}

export async function pushLocalToCloud(snapshot?: RemoteSnapshot): Promise<SyncResult> {
  const userId = await currentUserId();

  // 1. Deletions first: push the tombstone and delete over there. Only the
  //    ones the cloud doesn't have yet — re-sending the whole history on
  //    every cycle grew without limit, and the delete's id list, which
  //    travels in the URL, eventually got too long for the server.
  //    Which ones it has: the ids this device recorded (from its pulls and
  //    pushes), or the full list once, to start the record.
  // Ahorro back first if a stale pull took it (seed.ts): movements point to it.
  if (await db.categories.count() > 0) await ensureSavingsCategory();
  const [allTombstones, recorded] = await Promise.all([db.deletions.toArray(), readKnownTombstones()]);
  const tombstones = allTombstones.filter((t) => !isVoidTombstone(t));
  const known = recorded ?? await listRemoteTombstoneIds();
  const newTombstones = tombstones.filter((t) => !known.has(t.id));
  await saveRemoteTombstones(newTombstones);
  await applyRemoteDeletions(newTombstones);
  for (const t of newTombstones) known.add(t.id);
  await writeKnownTombstones(known);

  const deletedTx = deletedIdsOf(tombstones, 'transactions');
  // Every pending movement gets its reminder, wherever it came from.
  await reconcileReminders();
  const deletedCat = deletedIdsOf(tombstones, 'categories');
  const deletedPm = deletedIdsOf(tombstones, 'paymentMethods');
  const deletedRr = deletedIdsOf(tombstones, 'recurringRules');

  const [
    localTx, remoteVersions, categories, remoteCategories, methods, remoteMethods, rules, remoteRules,
    settings, remoteSettings, localBudgets, remoteBudgets, localReminders, remoteReminders,
  ] = await Promise.all([
    db.transactions.toArray(),
    currentRemoteVersions(),
    db.categories.toArray(),
    snapshot?.categories ?? supabaseRepository.listCategories(),
    db.paymentMethods.toArray(),
    snapshot?.methods ?? supabaseRepository.listPaymentMethods(),
    db.recurringRules.toArray(),
    snapshot?.rules ?? supabaseRepository.listRecurringRules(),
    db.settings.get('singleton'),
    snapshot?.settings ?? supabaseRepository.getSettings(),
    db.budgets.toArray(),
    snapshot?.budgets ?? listRemoteBudgets(),
    db.reminders.toArray(),
    snapshot?.reminders ?? supabaseRepository.listReminders(),
  ]);

  // Categories and methods before transactions: Postgres's FKs reject a
  // transaction whose category doesn't exist over there yet.
  const catUp = newerThanRemote(categories.filter((c) => !deletedCat.has(c.id)), remoteCategories);
  const pmUp = newerThanRemote(methods.filter((m) => !deletedPm.has(m.id)), remoteMethods);
  const rrUp = newerThanRemote(rules.filter((r) => !deletedRr.has(r.id)), remoteRules);
  await upsertMany('categories', catUp.map((c) => categoryToRow(userId, c)));
  await upsertMany('payment_methods', pmUp.map((m) => paymentMethodToRow(userId, m)));
  await upsertMany('recurring_rules', rrUp.map((r) => recurringRuleToRow(userId, r)));
  if (settings && newer(settings.updatedAt, remoteSettings.updatedAt)) await supabaseRepository.saveSettings(settings);

  // Budgets: after categories, which is what their FK points to, and only
  // the ones that win by date. Skips the budget whose category was
  // deleted: the FK would reject it and take down the entire push.
  const planBudgets = reconcileBudgets(localBudgets, remoteBudgets);
  await saveRemoteBudgets(planBudgets.subir.filter((b) => !deletedCat.has(b.categoryId)));

  const txUp = localTx.filter((tx) => {
    if (deletedTx.has(tx.id)) return false;
    const remoteVersion = remoteVersions.get(tx.id);
    return remoteVersion === undefined || newer(tx.updatedAt, remoteVersion);
  });
  // A movement can't point to a category or card the cloud doesn't have:
  // Postgres rejects the whole batch (409) and the account stops syncing
  // for good. Such a link goes up empty; this device keeps its own.
  const cloudCat = new Set([...remoteCategories, ...catUp].map((c) => c.id));
  const cloudPm = new Set([...remoteMethods, ...pmUp].map((m) => m.id));
  await upsertMany('transactions', txUp.map((tx) => transactionToRow(userId, {
    ...tx,
    categoryId: tx.categoryId && !cloudCat.has(tx.categoryId) ? null : tx.categoryId,
    paymentMethodId: tx.paymentMethodId && !cloudPm.has(tx.paymentMethodId) ? null : tx.paymentMethodId,
  })));
  // Uploaded: the cloud now has these versions.
  for (const id of deletedTx) remoteVersions.delete(id);
  await writeKnownVersions(mergeVersions(remoteVersions, txUp.map((tx) => [tx.id, tx.updatedAt])));

  // Reminders LAST: their FK points to transactions, so the transaction
  // has to already exist over there. See recordatorios.ts for why orphans
  // get filtered out.
  const aliveIds = new Set(localTx.filter((t) => !deletedTx.has(t.id)).map((t) => t.id));
  const remUp = remindersToUpload(localReminders, remoteReminders, aliveIds);
  await upsertMany('reminders', remUp.map((r) => reminderToRow(userId, r)));

  return {
    pushed: catUp.length + pmUp.length + rrUp.length + txUp.length + remUp.length + planBudgets.subir.length,
    pulled: 0,
    deleted: newTombstones.length,
  };
}

/**
 * The versions of the cloud's movements a push compares against: the
 * recorded ones plus whatever the server stamped after this device's
 * cursor (normally nothing — the pull just ran). The first time, with no
 * record yet, the full list, once.
 */
async function currentRemoteVersions(): Promise<Map<string, string>> {
  const [known, cursor] = await Promise.all([readKnownVersions(), readCursor(TX_CURSOR)]);
  const from = since(cursor);
  if (!known || !from) return listTransactionVersions();
  return mergeVersions(known, await listTransactionVersionsSince(from));
}

export async function syncBidirectional(): Promise<SyncResult> {
  // Before the pull moves it: pockets and plans need to know whether this
  // device was away long enough for the server to purge what it deleted.
  const txCursor = await readCursor(TX_CURSOR);
  const staleCursor = isStale(txCursor) ? txCursor : null;
  const pull = await pullCloudToLocal();
  // Shared accounts write this user's own transactions (COMPARTIDAS.md):
  // after the pull, so they merge with what's there, and before the push,
  // so what they write goes up in this same cycle. Never throws.
  const shared = await refreshShared();
  // Two phones offline paid the same card statement (audit 2026-12-05,
  // BE-6): the repeat is cancelled here, before the push, so it travels.
  await cancelRepeatedCardPayments();
  const push = await pushLocalToCloud(pull.remote);
  // After budgets: a plan's budgets travel with the budgets' own sync.
  const plans = await syncSavingsPlans(staleCursor);
  const pockets = await syncPockets(staleCursor);
  // The Android/iOS app lines its reminders up by itself on every local
  // change, what this sync wrote included (nativeNotifications.watchLocalReminders).
  return {
    pushed: push.pushed + plans.pushed + pockets.pushed,
    pulled: pull.pulled + plans.pulled + pockets.pulled + shared.changed,
    deleted: pull.deleted,
  };
}

async function cancelRepeatedCardPayments(): Promise<void> {
  const ids = repeatedCardPayments(await db.transactions.toArray());
  if (ids.length === 0) return;
  const now = new Date().toISOString();
  const rows = await db.transactions.bulkGet(ids);
  await db.transactions.bulkPut(rows.filter((r): r is Transaction => !!r).map((r) => ({ ...r, status: 'cancelled' as const, updatedAt: now })));
}

/**
 * One bad row can't kill the sync cycle.
 *
 * bulkPut throws if ANY row violates an index, and since the pull ends
 * here, a single collision left the user with nothing synced —neither
 * pull nor push— and the same error repeating on every attempt.
 *
 * conciliarOcurrencias already removes the known case; this is the belt
 * in case another one shows up. Same approach as materialize.ts's
 * bulkAdd: retry row by row and log whatever didn't make it in, instead
 * of losing the 149 that were actually fine.
 */
async function saveTolerant(rows: Transaction[]): Promise<void> {
  try {
    await db.transactions.bulkPut(rows);
  } catch {
    let failed = 0;
    for (const row of rows) {
      try {
        await db.transactions.put(row);
      } catch {
        failed += 1;
      }
    }
    if (failed > 0) {
      console.warn(`Sync: ${failed} de ${rows.length} movimientos no se pudieron guardar localmente.`);
    }
  }
}
