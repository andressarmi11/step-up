import { payDaysOf } from '@/domain/period/period';
import { keepScheduledPeriod } from '@/domain/period/resolve';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { claimEntry, clearRuleMark, closeEntry, reopenEntry } from '@/data/supabase/inbox';
import { deleteRule as removeRule, listRules, ruleHit, saveRule, type InboxRule } from '@/data/supabase/inboxRules';
import { interpretText } from '@/domain/nlp/interpret';
import { canRemember, merchantKey, ruleFor } from '@/domain/nlp/merchant';
import { formatMoney } from '@/domain/money/format';
import type { Transaction } from '@/domain/types';
import { CURRENCIES } from '@/lib/currencies';
import { useFxRate } from '@/lib/fxRates';
import { haptic } from '@/lib/haptic';
import { EMPTY } from '@/lib/empty';
import { fill } from '@/lib/dateLabels';
import { nowISO, todayISO } from '@/lib/todayISO';
import { addDays, parseISO, toISO } from '@/domain/dates';
import { useT } from '@/i18n/language';
import { choose, confirmAction } from '@/components/ui/ConfirmSheet';
import { applyRule, arrivalDay, autoCap, autoRecordable, bulkable, ruleSuggestion, buildDraft, flagDuplicates, moveIndex, isWithdrawal, payFromPocket, receivedCopy, scheduledCopyOf, toCashMove, toTransaction, transferTwin, type Draft, type Edits } from './review';
import { useInbox } from './useInbox';
import { putInTrip } from '@/data/local/trips';
import { tripOn } from '@/features/trips/funding';
import { SAVINGS_CATEGORY_ID } from '@/domain/types';
import { usePocketEntries } from '@/features/pockets/PocketsSheet';

export interface InboxToastState {
  message: string;
  undo?: () => Promise<void>;
}

const TOAST_MS = 5_000;
/** How long a just-recorded row stays tinted in the Movimientos table. */
const FRESH_MS = 6_000;

/**
 * Everything the review needs, whatever draws it (BANDEJA.md, BANDEJA-WEB.md):
 * the phone's InboxSheet and the desktop's InboxPanel share it.
 *
 *  - items: what's waiting, newest first, with the user's corrections.
 *  - idx / move / goTo: where you are; moving never decides anything.
 *  - edits: per entry id, so what you typed survives moving away and back.
 *  - accept / discard / acceptAll / undo: resolving, with a 5 s undo.
 *
 * Resolving closes the entry on the server right away and "Deshacer" puts
 * it back (reopenEntry) and deletes what was recorded: if the app closes
 * during the 5 s, nothing is left half done or recorded twice.
 */
export function useInboxReview(synced = true) {
  const t = useT();
  const { enabled, loaded, pending, reload } = useInbox();

  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  // Pay days plus the weekend/holiday rule: what every period calculation takes.
  const schedule = payDaysOf(settings);
  const catsQ = useLiveQuery(() => localRepository.listCategories(), []);
  const methodsQ = useLiveQuery(() => localRepository.listPaymentMethods(), []);
  const cats = catsQ ?? EMPTY;
  const methods = methodsQ ?? EMPTY;
  const conceptIndex = useLiveQuery(() => db.conceptIndex.toArray(), []) ?? EMPTY;
  // "Sale de un bolsillo": the pockets with money, and what each holds today.
  const { entries: pocketEntries, pockets } = usePocketEntries();
  const fundingPockets = pockets.length > 0 ? pocketEntries.filter((e) => e.balance > 0) : EMPTY;
  /** The draft's transaction paid by its pocket, when it says one did. */
  const funded = (d: Draft, tx: Transaction): Transaction => {
    if (d.fromPocket === false) return tx;
    const pocket = pocketEntries.find((e) => e.id === d.fromPocket);
    return pocket ? payFromPocket(tx, pocket.id, pocket.balance) : tx;
  };

  const [edits, setEdits] = useState<Record<string, Edits>>({});
  // Resolved here and not yet gone from the server's list: hidden meanwhile.
  const [resolved, setResolved] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<Array<{ id: string; outcome: 'done' | 'discarded' }>>([]);
  const [open, setOpen] = useState(false);
  // Opened on one entry (its "Completar", a notification): the sheet shows it, not the list.
  const [openOnEntry, setOpenOnEntry] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Repeat copies an SMS marked received, as they were: "Deshacer" puts them back. */
  const linked = useRef(new Map<string, Transaction>());
  const [toast, setToast] = useState<InboxToastState | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  const today = todayISO();
  const main = settings.currency;
  // What's already recorded around the days that can arrive: the inbox
  // compares against it to warn of the same money twice (A-4).
  const since = toISO(addDays(parseISO(today), -45));
  const recentQ = useLiveQuery(() => db.transactions.where('date').aboveOrEqual(since).toArray(), [since]);
  const recent = recentQ ?? EMPTY;

  // Reglas del Buzón (0074): loaded with the inbox; null until the first answer.
  const [rules, setRules] = useState<InboxRule[] | null>(null);
  const reloadRules = useCallback(async () => {
    if (!enabled) { setRules(null); return; }
    try { setRules(await listRules()); } catch { setRules((r) => r ?? []); }
  }, [enabled]);
  useEffect(() => { void reloadRules(); }, [reloadRules, pending]);

  const items = useMemo(() => {
    if (!enabled) return [];
    const categoryIds = cats.map((c) => c.id);
    const known = CURRENCIES.map((c) => c.code);
    const drafts = [...pending]
      .filter((e) => !resolved.has(e.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      // Read against the day it ARRIVED, not today: "el 28" or "ayer" in a
      // message reviewed days later is still that day (audit C1).
      .map((e) => buildDraft(e, interpretText(e.text, arrivalDay(e.createdAt, today), {
        conceptIndex, categoryIds, methodRows: methods, defaultMethodId: settings.defaultPaymentMethodId ?? null,
      }), edits[e.id] ?? {}, { today, mainCurrency: main, knownCurrencies: known }))
      .map((d) => applyRule(d, rules ? ruleFor(d.concept, rules) : null, edits[d.entry.id] ?? {}, { categories: cats, methods }));
    return flagDuplicates(drafts, recent, main);
  }, [enabled, pending, resolved, edits, cats, methods, conceptIndex, settings.defaultPaymentMethodId, today, main, recent, rules]);

  // Por revisar (Índigo §2.1): what comes from a merchant the person
  // discarded before is discarded without asking.
  const ignored = settings.ignoredMerchants;
  useEffect(() => {
    if (!ignored?.length) return;
    const skip = items.filter((d) => canRemember(d.concept) && ignored.includes(merchantOf(d)));
    if (skip.length === 0) return;
    setResolved((s) => new Set([...s, ...skip.map((d) => d.entry.id)]));
    void Promise.all(skip.map((d) => closeEntry(d.entry.id, 'discarded'))).catch(() => {});
  }, [items, ignored]);

  async function rememberMerchant(d: Draft, remember: boolean) {
    const key = merchantOf(d);
    if (!key) return;
    const current = await localRepository.getSettings();
    const list = current.ignoredMerchants ?? [];
    const next = remember ? [...new Set([...list, key])].slice(-500) : list.filter((m) => m !== key);
    if (next.length === list.length && next.every((m, i) => m === list[i])) return;
    await localRepository.saveSettings({ ...current, ignoredMerchants: next, updatedAt: nowISO() });
  }

  const idx = Math.max(0, items.findIndex((d) => d.entry.id === currentId));
  const current = items[idx] ?? null;
  // The rate of the day the movement happened, like the form (audit 2026-12-09, FIN-11).
  const fx = useFxRate(current?.currency ?? main, main, undefined, current?.date);
  const fxRate = fx.status === 'same' ? 1 : fx.status === 'ready' ? fx.rate : null;

  const flash = useCallback((next: InboxToastState) => {
    clearTimeout(toastTimer.current);
    setToast(next);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const openAt = useCallback((id?: string) => {
    setCurrentId(id ?? null);
    setOpenOnEntry(!!id);
    setOpen(true);
  }, []);

  /** Jumps to the i-th waiting entry (queue click, progress segment). */
  const goTo = useCallback((i: number) => {
    const target = items[moveIndex(i, 0, items.length)];
    if (target) setCurrentId(target.entry.id);
  }, [items]);

  /** One back or ahead, without deciding anything. Stops at the ends. */
  const move = useCallback((delta: number) => {
    const target = items[moveIndex(idx, delta, items.length)];
    if (target) setCurrentId(target.entry.id);
  }, [items, idx]);

  function close() {
    setOpen(false);
    // A finished round starts over next time; an unfinished one keeps its count.
    if (items.length === 0) setDone([]);
  }

  function what(d: Draft): string {
    const c = d.concept.trim();
    return d.amount != null ? `${c} ${formatMoney(d.amount, d.currency)}` : c;
  }

  /** Moves on to the one after `id` (or the one before, at the end). */
  function advanceFrom(id: string) {
    const at = items.findIndex((d) => d.entry.id === id);
    const next = items[at + 1] ?? items[at - 1] ?? null;
    setCurrentId(next?.entry.id ?? null);
  }

  function markResolved(ids: string[], outcome: 'done' | 'discarded') {
    setResolved((s) => new Set([...s, ...ids]));
    setDone((list) => [...list, ...ids.map((id) => ({ id, outcome }))]);
  }

  function markFresh(txIds: string[]) {
    setFresh((s) => new Set([...s, ...txIds]));
    setTimeout(() => setFresh((s) => new Set([...s].filter((id) => !txIds.includes(id)))), FRESH_MS);
  }

  /** Puts entries back as they were: pending, nothing recorded, on screen. */
  async function restore(ids: string[], txIds: string[]) {
    await Promise.all(ids.map((id) => reopenEntry(id)));
    for (const txId of txIds) {
      // A repeat's copy marked received goes back to pending; anything new goes.
      const before = linked.current.get(txId);
      linked.current.delete(txId);
      if (before) await localRepository.saveTransaction({ ...before, updatedAt: nowISO() });
      else await localRepository.deleteTransaction(txId);
    }
    setResolved((s) => new Set([...s].filter((id) => !ids.includes(id))));
    setDone((list) => list.filter((d) => !ids.includes(d.id)));
    setCurrentId(ids[0] ?? null);
    setOpen(true);
    await reload();
  }

  /**
   * `auto`: Anotar sin preguntar, the entry already claimed. The movement
   * takes the entry's id, so recording it again anywhere writes the same
   * row, not another (mesa A2).
   */
  async function record(d: Draft, auto = false): Promise<string | null> {
    const tx = toTransaction(d, { id: auto ? d.entry.id : crypto.randomUUID(), now: nowISO(), methods, mainCurrency: main, fxRate: d.currency === main ? 1 : fxRate });
    if (!tx) return null;
    if (d.rule && !auto) void ruleHit(d.rule.id).catch(() => {});
    // The salary that arrived (early), or Netflix charged on its day, is its
    // repeat's pending copy: mark that one received instead of counting it
    // twice (audit N1, A-1). Only for what already happened.
    const copy = d.status === 'paid'
      ? scheduledCopyOf(tx, await db.transactions.where('status').equals('pending').toArray(), main)
      : null;
    if (!auto) await closeEntry(d.entry.id, 'done');
    if (copy) {
      linked.current.set(copy.id, copy);
      await localRepository.saveTransaction(keepScheduledPeriod(copy, funded(d, receivedCopy(copy, tx)), schedule));
      return copy.id;
    }
    // An SMS during a trip goes to it, paid as the trip says, unless the user
    // said it's from the month (a subscription, say).
    const trip = tx.type === 'expense' && d.inTrip && tx.categoryId !== SAVINGS_CATEGORY_ID
      ? tripOn(await db.trips.toArray(), tx.date) : null;
    // A trip pays with its own pocket; otherwise the one the user picked, if any.
    await localRepository.saveTransaction(trip ? await putInTrip(tx, trip, 'pocket') : funded(d, tx));
    return tx.id;
  }

  /**
   * Anotar sin preguntar: what ingest marked with a rule is recorded on
   * opening, by the same path as Anotar, once this phone has pulled what the
   * other one recorded (mesa A1) and everything it compares against has
   * loaded. What can't go on its own loses the mark and waits in Por revisar.
   * One toast for all, with Deshacer (Root's ★ B1).
   */
  const autoTried = useRef(new Set<string>());
  const ready = synced && rules !== null && catsQ !== undefined && methodsQ !== undefined && recentQ !== undefined;
  useEffect(() => {
    if (!ready || busy) return;
    const marked = items.filter((d) => d.entry.ruleId && !autoTried.current.has(d.entry.id)
      && !(canRemember(d.concept) && ignored?.includes(merchantOf(d))));
    if (marked.length === 0) return;
    for (const d of marked) autoTried.current.add(d.entry.id);
    void run(async () => {
      const history = await db.transactions.where('date').aboveOrEqual(toISO(addDays(parseISO(today), -90))).toArray();
      const ids: string[] = [];
      const txIds: string[] = [];
      const skipped: string[] = [];
      const hits = new Map<string, number>();
      for (const d of marked) {
        const cap = d.rule ? autoCap(d.rule.merchant, history) : null;
        if (!autoRecordable(d, { mainCurrency: main, today, cap })) { skipped.push(d.entry.id); continue; }
        // Another phone took it first (mesa C3): it records it, not this one.
        if (!(await claimEntry(d.entry.id))) continue;
        const txId = await record(d, true).catch(() => null);
        // Nothing recorded: the entry goes back to wait for the person.
        if (!txId) { await reopenEntry(d.entry.id).catch(() => {}); continue; }
        ids.push(d.entry.id);
        txIds.push(txId);
        hits.set(d.rule!.id, (hits.get(d.rule!.id) ?? 0) + 1);
      }
      await clearRuleMark(skipped).catch(() => {});
      for (const [id, n] of hits) void ruleHit(id, n).catch(() => {});
      if (ids.length === 0) return;
      markResolved(ids, 'done');
      markFresh(txIds);
      const first = marked.find((d) => d.entry.id === ids[0])!;
      flash({
        message: ids.length === 1 ? fill(t('inbox.autoOne'), { what: what(first) }) : fill(t('inbox.autoMany'), { n: ids.length }),
        undo: () => restore(ids, txIds),
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the list or readiness changes
  }, [ready, busy, items]);

  /** Creates or replaces a rule; with Anotar sin preguntar, only what arrives from now on records itself (C2). */
  const createRule = useCallback(async (rule: Omit<InboxRule, 'id' | 'hits'>) => {
    const saved = await saveRule(rule);
    await reloadRules();
    return saved;
  }, [reloadRules]);
  const deleteRule = useCallback(async (id: string) => {
    await removeRule(id);
    await reloadRules();
  }, [reloadRules]);
  /** "Ya anotaste 9 como Domicilios": offered when there's no rule for it yet. */
  const suggestion = (d: Draft) => (d.rule || d.type !== 'expense' ? null : ruleSuggestion(d.concept, recent));

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch {
      flash({ message: t('inbox.failed') });
    } finally {
      setBusy(false);
      void reload();
    }
  }

  const foreignReady = !current || current.currency === main || fx.status === 'ready';
  const canAccept = Boolean(current?.complete) && foreignReady && !busy;

  /** Por revisar's list can take a complete one in the main currency directly. */
  const canAcceptItem = (d: Draft) => d.complete && d.currency === main && !busy;
  const accept = (target?: Draft) => {
    const d = target ?? current;
    if (!d || !(target ? canAcceptItem(target) : canAccept)) return;
    void run(async () => {
      const txId = await record(d);
      if (!txId) return;
      haptic('medium');
      advanceFrom(d.entry.id);
      markResolved([d.entry.id], 'done');
      markFresh([txId]);
      flash({
        message: fill(t(linked.current.has(txId) ? (d.type === 'income' ? 'inbox.toastReceived' : 'inbox.toastPaidScheduled') : d.status === 'pending' ? 'inbox.toastScheduled' : 'inbox.toastRecorded'), { what: what(d) }),
        undo: () => restore([d.entry.id], [txId]),
      });
    });
  };

  const discard = (target?: Draft) => {
    const d = target ?? current;
    if (!d || busy) return;
    void (async () => {
      // "Solo este movimiento" or "Descartar siempre"; only "siempre"
      // remembers the merchant, after a second, red step (DIALOGOS.md 1c).
      const name = d.concept.trim() || what(d);
      const choice = await choose({
        tone: 'q10', icon: '!', iconTone: 'q25',
        title: fill(t('cf.discardTitle'), { what: name }),
        body: t('cf.discardBody'),
        confirmLabel: t('cf.discardOnlyThis'),
        // Not for a generic name ("Transferencia"): it would discard them all.
        extraActions: canRemember(d.concept) ? [{ key: 'always', label: t('cf.discardAlways') }] : [],
      });
      if (!choice) return;
      const always = choice === 'always';
      if (always && !(await confirmAction({
        tone: 'neg', icon: '!', iconTone: 'q25',
        title: fill(t('cf.discardAlwaysTitle'), { what: name }),
        body: t('cf.discardAlwaysBody'),
        confirmLabel: t('cf.discardAlways'),
      }))) return;
      await run(async () => {
        await closeEntry(d.entry.id, 'discarded');
        if (always) await rememberMerchant(d, true);
        haptic('light');
        advanceFrom(d.entry.id);
        markResolved([d.entry.id], 'discarded');
        flash({
          message: fill(t('inbox.toastDiscarded'), { what: what(d) }),
          undo: async () => { if (always) await rememberMerchant(d, false); await restore([d.entry.id], []); },
        });
      });
    })();
  };

  /** The other half of a move between own accounts, if it's waiting too (A-3). */
  const twinOf = (d: Draft) => transferTwin(d, items, main);

  /**
   * "Es entre mis cuentas" (A-3): a move between your own accounts isn't an
   * expense or an income, so nothing is recorded; it and its other half,
   * when that's waiting too, leave Por revisar. Deshacer brings both back.
   */
  const betweenAccounts = (target?: Draft) => {
    const d = target ?? current;
    if (!d || busy) return;
    const ids = [d.entry.id, ...[twinOf(d)].filter((x): x is Draft => x !== null).map((x) => x.entry.id)];
    void run(async () => {
      await Promise.all(ids.map((id) => closeEntry(id, 'discarded')));
      haptic('light');
      const rest = items.filter((x) => !ids.includes(x.entry.id));
      setCurrentId(rest[0]?.entry.id ?? null);
      markResolved(ids, 'discarded');
      flash({
        message: fill(t('inbox.toastBetween'), { what: what(d) }),
        undo: () => restore(ids, []),
      });
    });
  };

  /** A retiro del cajero: "Pasar a efectivo" is suggested. */
  const withdrawal = (d: Draft) => isWithdrawal(d, methods);

  /**
   * "Pasar a efectivo": a retiro isn't a spend, the money goes to the wallet.
   * Recorded as a cash move (isCashMove): out of the account, into Efectivo.
   */
  const toCash = (target?: Draft) => {
    const d = target ?? current;
    if (!d || busy || d.currency !== main) return;
    const tx = toTransaction(d, { id: crypto.randomUUID(), now: nowISO(), methods, mainCurrency: main, fxRate: 1 });
    if (!tx) return;
    void run(async () => {
      await closeEntry(d.entry.id, 'done');
      await localRepository.saveTransaction(funded(d, toCashMove(tx)));
      haptic('medium');
      advanceFrom(d.entry.id);
      markResolved([d.entry.id], 'done');
      markFresh([tx.id]);
      flash({ message: fill(t('inbox.toastCash'), { what: what(d) }), undo: () => restore([d.entry.id], [tx.id]) });
    });
  };

  const complete = bulkable(items, main);
  const acceptAll = () => {
    if (complete.length < 2 || busy) return;
    void run(async () => {
      const ids: string[] = [];
      const txIds: string[] = [];
      for (const d of complete) {
        const txId = await record(d);
        if (!txId) continue;
        ids.push(d.entry.id);
        txIds.push(txId);
      }
      haptic('medium');
      const rest = items.filter((d) => !ids.includes(d.entry.id));
      setCurrentId(rest[0]?.entry.id ?? null);
      markResolved(ids, 'done');
      markFresh(txIds);
      flash({
        message: fill(t(ids.length === 1 ? 'inbox.toastBulkOne' : 'inbox.toastBulk'), { n: ids.length }),
        undo: () => restore(ids, txIds),
      });
    });
  };

  const patch = (change: Edits, target?: Draft) => {
    const d = target ?? current;
    if (!d) return;
    const id = d.entry.id;
    setEdits((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  };

  async function undo() {
    const u = toast?.undo;
    clearTimeout(toastTimer.current);
    setToast(null);
    if (u) await run(u);
  }

  const recorded = done.filter((d) => d.outcome === 'done').length;

  return {
    enabled, loaded, open, items, idx, current,
    doneCount: done.length, recorded, discarded: done.length - recorded,
    bulkCount: complete.length, busy, canAccept, fx, toast, fresh,
    mainCurrency: main, quickCurrencies: settings.quickCurrencies, payDays: schedule,
    categories: cats, methods, today,
    openOnEntry, openAt, close, move, goTo, patch, accept, canAcceptItem, discard, acceptAll, undo, reload,
    twinOf, betweenAccounts, withdrawal, toCash, fundingPockets,
    rules: rules ?? EMPTY_RULES, createRule, deleteRule, suggestion,
  };
}

export type InboxReview = ReturnType<typeof useInboxReview>;

const EMPTY_RULES: InboxRule[] = [];

/** Who a draft comes from, as Por revisar remembers it: its concept, normalized. */
export function merchantOf(d: Pick<Draft, 'concept'>): string {
  return merchantKey(d.concept);
}
