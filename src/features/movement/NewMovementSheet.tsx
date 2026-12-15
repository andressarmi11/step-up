import { useEffect, useMemo, useRef, useState } from 'react';
import { runSafe } from '@/lib/runSafe';
import { Sheet } from '@/components/ui/Sheet';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconBell, IconBellOff, IconCalendar, IconCheck, IconChevronDown, IconChevronLeft, IconMicrophone, IconPlayerStopFilled, IconRepeat } from '@tabler/icons-react';
import { choose, confirmAction } from '@/components/ui/ConfirmSheet';
import { useVisualViewport } from '@/app/useVisualViewport';
import { ChipRow } from '@/components/ui/ChipRow';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { CurrencyList, DestinationList, MethodList } from './DetailLists';
import { useToAvailable } from '@/features/pockets/toAvailable';
import { MiniCalendar, relativeDayLabel } from '@/components/ui/MiniCalendar';
import { Segmented } from '@/components/ui/Segmented';
import { db } from '@/data/db';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { createInstallmentPlan } from '@/data/local/installmentPlans';
import { materializeRecurringRules } from '@/data/local/materialize';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { addExpense, editExpense, editRecurring } from '@/data/supabase/shared';
import { shareTxId } from '@/domain/shared/effect';
import { cleanTyped, installmentShown, installmentTyped, installmentValue, parseTyped, parseTypedUnits, retyped, scaleOf, toUnits } from '@/domain/shared/money';
import type { SharedExpense, SharedGroup, SharedKind } from '@/domain/shared/types';
import { sharedCategory } from '@/features/shared/Forms';
import { SplitSection, useSplit } from '@/features/shared/SplitSection';
import { useSharedAction, useSharedState } from '@/features/shared/useShared';
import { calculateCreditCardCycle, initialStatus } from '@/domain/credit-card/cycle';
import { inferFromConcept, normalize } from '@/domain/inference/conceptInference';
import { formatMoney, shownTyped, unshownTyped } from '@/domain/money/format';
import { interpretText } from '@/domain/nlp/interpret';
import { DEFAULT_CATEGORIES } from '@/domain/seed/defaultCategories';
import { categoryColor } from '@/domain/seed/categoryColor';
import { savingsTotal } from '@/domain/savings/total';
import { SAVINGS_CATEGORY_ID, type Category, type RecurringRule, type Transaction } from '@/domain/types';
import { FxLine, type Prefill } from '@/features/transactions/TransactionForm';
import { type PocketEntry, usePocketEntries } from '@/features/pockets/entries';
import { putInTrip, useTrips } from '@/data/local/trips';
import { fundLeft, tripOn, type PayWith } from '@/features/trips/funding';
import { TripRows } from '@/features/trips/TripRows';
import { showToast } from '@/components/ui/Toast';
import { listen, type Recognizer } from '@/lib/speech';
import { maybeScheduleReminder } from '@/features/notifications/scheduleReminder';
import { useT } from '@/i18n/language';
import { CURRENCIES, convert, quickCurrencyList, registerExtraCurrencies } from '@/lib/currencies';
import { useFxRate } from '@/lib/fxRates';
import { fill } from '@/lib/dateLabels';
import { shortDay } from '@/lib/formatShortDate';
import { EMPTY } from '@/lib/empty';
import { haptic } from '@/lib/haptic';
import { nowISO, todayISO } from '@/lib/todayISO';
import { useSavingsRows } from '@/data/local/allTransactions';

export type MovementKind = 'expense' | 'income' | 'saving';

/** What the + (or a link) opens the sheet with. */
export interface MovementPrefill extends Partial<Prefill> {
  kind?: MovementKind;
  /** ¿Me alcanza? (1.48.0): the instalments tried out, 2–48; anything else is one. */
  installments?: number;
}

/** What a shared account's "Agregar" opens the sheet with (migration 0035): the account, and the movement when editing one. */
export interface SharedTarget {
  group: SharedGroup;
  expense?: SharedExpense;
  onSaved: () => void;
}

/** What the amount field shows for a saved shared amount (smallest units): "80000", "20.5". */
function typedOf(amount: number, currency: string): string {
  const scale = scaleOf(currency);
  if (scale === 1) return String(amount);
  return amount % scale === 0 ? String(amount / scale) : (amount / scale).toFixed(2);
}

/** This month's `day` (the last one when the month is shorter): where a shared monthly repeat starts. */
function dayThisMonth(today: string, day: number): string {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${today.slice(0, 8)}${String(Math.min(day, last)).padStart(2, '0')}`;
}

/**
 * "Nuevo movimiento" (Índigo §3): one sheet for everything new. The + opens
 * it directly; Gasto | Ingreso | Ahorro, "Se repite cada mes", the bell and
 * the mic all live inside it, so there's no menu in between.
 *
 * A shared account adds or edits its movements with this same sheet (Root,
 * 2026-10-19): `shared`, or an account picked under "Dividir", adds who
 * paid or received it and how it's split. Personal edits keep TransactionForm.
 */
export function NewMovementSheet({ prefill, onClose, shared }: { prefill?: MovementPrefill; onClose: () => void; shared?: SharedTarget }) {
  const t = useT();
  const navigate = useNavigate();
  const today = todayISO();
  const editing = shared?.expense ?? null;
  const { snapshot } = useSharedState();
  const { busy, run } = useSharedAction();
  // A double tap on Guardar saved two movements or two repeats (audit FE-2).
  const [savingNow, setSavingNow] = useState(false);
  const savingRef = useRef(false);
  const [pickedGroup, setPickedGroup] = useState<string | null>(null);
  const group = shared?.group ?? snapshot.groups.find((g) => g.id === pickedGroup) ?? null;

  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const methods = useLiveQuery(() => localRepository.listPaymentMethods(), []) ?? EMPTY;
  const conceptIndex = useLiveQuery(() => db.conceptIndex.toArray(), []) ?? EMPTY;
  const savingsRows = useSavingsRows() ?? EMPTY;

  const mainCurrency = settings.currency;
  const defaultMethodId = settings.defaultPaymentMethodId ?? methods.find((m) => m.isDefault)?.id ?? null;

  const [kind, setKind] = useState<MovementKind>(editing
    ? editing.kind === 'income' ? 'income' : editing.kind === 'saving' || editing.kind === 'withdrawal' ? 'saving' : 'expense'
    : prefill?.kind ?? (prefill?.type === 'income' ? 'income' : 'expense'));
  const [takeOut, setTakeOut] = useState(editing?.kind === 'withdrawal');
  // Sacar · ¿A dónde va? (Root's option A, 2026-12-15): back to the available by default.
  const [toAvailable, setToAvailable] = useState(true);
  const back = useToAvailable();
  const [amountText, setAmountText] = useState(editing ? typedOf(editing.amount, editing.currency) : prefill?.amountText ?? '');
  const [concept, setConcept] = useState(editing?.concept ?? prefill?.concept ?? '');
  // What it opened with: leaving with anything else typed asks first (DIALOGOS.md 1d).
  const startRef = useRef({ amountText, concept });
  const [categoryId, setCategoryId] = useState<string | null>(prefill?.categoryId ?? null);
  const [methodId, setMethodId] = useState<string | null | undefined>(prefill?.paymentMethodId);
  const [currency, setCurrency] = useState(
    editing?.currency ?? (prefill?.currency && CURRENCIES.some((c) => c.code === prefill.currency) ? prefill.currency : ''),
  );
  const [date, setDate] = useState(editing?.date ?? prefill?.date ?? today);
  // Repetir (Root's option 3, 2026-12-10): none, weekly, every two weeks, monthly on a day, yearly, or every N weeks/months.
  const [freq, setFreq] = useState<'' | 'weekly' | 'biweekly' | 'monthly' | 'yearly' | 'custom'>('');
  const [every, setEvery] = useState('2');
  const [unit, setUnit] = useState<'weeks' | 'months'>('months');
  const repeat = freq !== '';
  const setRepeat = (on: boolean | ((r: boolean) => boolean)) => setFreq((f) => ((typeof on === 'function' ? on(f !== '') : on) ? f || 'monthly' : ''));
  // One detail at a time, as a page inside the sheet (‹ Atrás), never expanding in place.
  const [page, setPage] = useState<'' | 'currency' | 'date' | 'method' | 'cuotas' | 'split' | 'repeat' | 'pocket'>('');
  const openPage = (next: typeof page) => setPage(next);
  const [repeatDay, setRepeatDay] = useState(String(Number((prefill?.date ?? today).slice(8, 10))));
  const [reminder, setReminder] = useState<Transaction['reminder']>(null);
  const [installments, setInstallments] = useState(() => {
    const n = prefill?.installments;
    return n && Number.isInteger(n) && n > 1 && n <= 48 ? n : 1;
  });
  const [installmentText, setInstallmentText] = useState('');
  // "¿Ya lo tenías ahorrado?": the amount becomes the savings starting point (Root, 2026-10-19).
  const [already, setAlready] = useState(false);
  // The pocket of this saving (BOLSILLOS.md §4); null = Sin asignar.
  const [pocketId, setPocketId] = useState<string | null>(null);
  const { entries: pocketEntries, pockets } = usePocketEntries();
  const [welcomeDone, setWelcomeDone] = useState(false);
  // The mic dictates right here (Root, 2026-10-19): what's heard fills this sheet.
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [micError, setMicError] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [typedText, setTypedText] = useState('');
  const recRef = useRef<Recognizer | null>(null);
  const [touched, setTouched] = useState(false);
  const inferredRef = useRef<string | null>(null);

  const saving = kind === 'saving';
  const income = kind === 'income';
  // A shared one stays in the currency it's typed in (the account's by default), savings too.
  const cur = group ? currency || group.currency : saving ? mainCurrency : currency || mainCurrency;
  const method = saving || group ? null : methodId === undefined ? defaultMethodId : methodId;
  const methodRow = methods.find((m) => m.id === method);
  // An income on a card is a refund or reversal (propuesta 5): it goes on the statement too.
  const isCredit = methodRow?.type === 'credit';

  // Category lists by kind; Ahorro lives only in its own tab.
  const cats = useMemo(
    () => categories.filter((c) => !c.isArchived && c.id !== SAVINGS_CATEGORY_ID && (c.kind === 'both' || c.kind === kind)),
    [categories, kind],
  );

  // Editing a shared one starts on the category it was saved with: by name, else by key.
  const savedName = editing?.categoryName?.trim().toLocaleLowerCase();
  const pickedCategory = categoryId ?? (editing
    ? (cats.find((c) => !!savedName && c.name.trim().toLocaleLowerCase() === savedName) ?? cats.find((c) => c.id === `cat-${editing.categoryKey}`))?.id ?? null
    : null);
  const sharedKind: SharedKind = saving ? (takeOut ? 'withdrawal' : 'saving') : income ? 'income' : 'expense';

  // Learned category and method as the concept is typed (same as the form).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const key = normalize(concept);
      if (!key || key === inferredRef.current || saving) return;
      const result = inferFromConcept(concept, conceptIndex, { categoryId, paymentMethodId: method });
      if (result.confidence !== 'fallback' && result.source) {
        if (categoryId === null && result.categoryId && cats.some((c) => c.id === result.categoryId)) setCategoryId(result.categoryId);
        if (methodId === undefined && result.paymentMethodId) setMethodId(result.paymentMethodId);
        inferredRef.current = key;
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [concept, conceptIndex, categoryId, method, methodId, cats, saving]);

  const original = parseTypedUnits(amountText, cur);
  const fx = useFxRate(cur, mainCurrency, undefined, date);
  const fxRate = fx.status === 'same' ? 1 : fx.status === 'ready' ? fx.rate : null;
  const amount = original !== null && fxRate !== null ? convert(original, fxRate) : null;

  const total = savingsTotal(savingsRows, settings.savingsOpening ?? 0, today);
  const asOpening = saving && !takeOut && !group && !editing && already;
  // With pockets, "Tu ahorro" and the Sacar limit are about the chosen one (what you already had goes to Sin asignar).
  const showPockets = saving && !group && !editing && !asOpening && pockets.length > 0;
  const saved = showPockets ? pocketEntries.find((e) => e.id === pocketId)?.balance ?? 0 : total;
  // What you already had replaces the old starting point; it never leaves the available.
  const savedAfter = already ? saved - (settings.savingsOpening ?? 0) + (amount ?? 0) : saved + (takeOut ? -(amount ?? 0) : amount ?? 0);
  const showWelcome = saving && !takeOut && !group && !editing && !welcomeDone && settings.savingsOpening === undefined && total === 0;
  const day = Number(repeatDay);
  const everyN = Number(every);
  const dayOk = freq === 'custom'
    ? Number.isInteger(everyN) && everyN >= 1 && everyN <= (unit === 'months' ? 12 : 26)
    : freq !== 'monthly' || (Number.isInteger(day) && day >= 1 && day <= 31);
  // The savings check is only about my own: a shared one takes out the account's.
  const tooMuch = !group && saving && takeOut && amount !== null && amount > saved;
  // The concept is optional: an empty one takes the category's name, else Gasto/Ingreso.
  const defaultName = saving
    ? t(takeOut ? 'move.conceptOut' : 'move.conceptIn')
    : categories.find((c) => c.id === pickedCategory)?.name || t(income ? 'set.kindIncome' : 'set.kindExpense');

  // Shared: in the currency's smallest unit (cents for dollars, shared/money.ts).
  const sharedAmount = group ? parseTyped(amountText, cur) : 0;
  const split = useSplit({ group, editing, amount: sharedAmount, currency: cur, concept: concept.trim() || defaultName });
  const canSave = group
    ? sharedAmount > 0 && split.valid && (!repeat || dayOk) && !busy
    : amount !== null && amount > 0 && (!repeat || dayOk) && !tooMuch && !savingNow;

  const title = editing ? t('shared.editTitle') : saving
    ? t(repeat ? 'move.titleSavingRec' : 'move.titleSaving')
    : income ? t(repeat ? 'move.titleIncomeRec' : 'form.newIncome') : t(repeat ? 'move.titleExpenseRec' : 'form.newExpense');
  const money = (n: number) => formatMoney(n, mainCurrency);

  // Viajes (VIAJES.md): a new expense dated inside a trip goes in it; its pocket pays unless "Mi disponible".
  const trips = useTrips();
  const tripHere = !income && !saving && !group && !repeat ? tripOn(trips, date) : null;
  const [tripOff, setTripOff] = useState(false);
  const [payWith, setPayWith] = useState<PayWith>('pocket');
  const trip = tripHere && !tripOff ? tripHere : null;
  const tripRows = useLiveQuery(() => (tripHere ? db.transactions.where('tripId').equals(tripHere.id).toArray() : []), [tripHere?.id]) ?? EMPTY;
  const tripPocket = tripHere?.fund ? pocketEntries.find((e) => e.id === tripHere.fund!.pocketId) : undefined;
  const tripLeft = tripHere?.fund ? fundLeft(tripHere, tripRows, tripPocket?.balance ?? 0) : 0;
  const saveLabel = editing ? t('shared.saveChanges') : asOpening ? t('move.openingSave') : repeat
    ? t('move.saveRecurring')
    : saving
      ? fill(t(takeOut ? 'move.takeOutAmount' : 'move.setAsideAmount'), {
        amount: group ? (sharedAmount ? formatMoney(toUnits(sharedAmount, cur), cur) : '') : amount ? money(amount) : '',
      }).trim()
      : t(income ? 'move.saveIncome' : 'move.saveExpense');

  function switchKind(next: MovementKind) {
    if (next === kind) return;
    setKind(next);
    setTakeOut(false);
    const keep = categories.find((c) => c.id === categoryId);
    if (!keep || next === 'saving' || !(keep.kind === 'both' || keep.kind === next)) setCategoryId(null);
    if (next === 'income' && methodRow?.type === 'credit') setMethodId(methods.find((m) => m.id === defaultMethodId && m.type !== 'credit')?.id ?? null);
  }

  function pickDate(iso: string) {
    setDate(iso);
  }

  function toggleAlready(on: boolean) {
    setAlready(on);
    if (!on) return;
    setRepeat(false);
    if (!amountText && settings.savingsOpening) setAmountText(String(settings.savingsOpening));
  }

  /** "Empiezo de cero": a 0 starting point, so the welcome question doesn't come back. */
  async function startFromZero() {
    setWelcomeDone(true);
    await localRepository.saveSettings({ ...settings, savingsOpening: 0, savingsOpeningSince: today, updatedAt: nowISO() });
  }

  async function saveShared(g: SharedGroup) {
    const category = saving
      ? { key: 'ahorro', name: '' }
      : (() => { const c = categories.find((x) => x.id === pickedCategory); return c ? sharedCategory(c) : { key: 'otros', name: '' }; })();
    const base = {
      concept: concept.trim() || defaultName, categoryKey: category.key, categoryName: category.name || undefined,
      amount: sharedAmount, paidBy: split.payer, mode: split.payer === null ? 'equal' as const : split.mode,
      splits: split.splits, kind: sharedKind,
    };
    // One of a repeating movement I created: this one, or from now on (migration 0039).
    const rule = editing?.recurringId ? g.recurring.find((r) => r.id === editing.recurringId && r.mine) : undefined;
    // Fixing the one it was born with, before any other was written, fixes
    // the rule too: otherwise the next ones keep the old name (GitHub came
    // back as "Gasto"/Otros).
    const alone = !!rule && !g.expenses.some((e) => e.recurringId === rule.id && e.id !== editing?.id);
    let fromNowOn = alone;
    if (rule && !alone) {
      const choice = await choose({
        tone: 'q10', title: t('shared.editRepeatTitle'), body: fill(t('shared.editRepeatBody'), { concept: base.concept }),
        confirmLabel: t('shared.editRepeatAll'), extraActions: [{ key: 'one', label: t('shared.editRepeatOne') }],
      });
      if (!choice) return;
      fromNowOn = choice === 'confirm';
    }
    const id = editing
      ? await run(async () => {
        const done = await editExpense({ ...base, expenseId: editing.id, date, currency: cur });
        if (rule && fromNowOn) await editRecurring({ ...base, recurringId: rule.id, currency: cur });
        return done;
      })
      : await run(() => addExpense({
        ...base, groupId: g.id,
        date: repeat ? dayThisMonth(today, day) : date,
        ...(cur !== g.currency ? { currency: cur } : {}),
        ...(repeat ? { repeat: 'monthly' as const } : {}),
      }));
    if (!id) return;
    // The bell off: no reminder for my part (the account already wrote it, run() waited for it).
    if (reminder === 'none') {
      await db.transactions.where('id').equals(shareTxId(id, g.meId)).modify({ reminder: 'none', updatedAt: nowISO() });
    }
    showToast(t(editing ? 'shared.expenseUpdated' : 'shared.movementSaved'));
    if (shared) shared.onSaved();
    else onClose();
  }

  /** One save at a time; if the write fails it says so and the sheet stays open. */
  async function handleSave() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSavingNow(true);
    try { await runSafe(save); } finally { savingRef.current = false; setSavingNow(false); }
  }

  async function save() {
    setTouched(true);
    if (group) {
      if (canSave) { haptic('medium'); await saveShared(group); }
      return;
    }
    if (!canSave || amount === null || original === null || fxRate === null) return;
    if (saving && takeOut && toAvailable) {
      const from = showPockets ? pocketEntries.find((e) => e.id === pocketId)?.name ?? t('pk.unassigned') : t('home.mySavings');
      if (await back({ amount, pocketId: showPockets ? pocketId : null, from, saved, total })) onClose();
      return;
    }
    // Sacar moves money out of Mis ahorros: asked first (DIALOGOS.md 1b).
    if (saving && takeOut && !asOpening) {
      const ok = await confirmAction({
        tone: 'q10',
        title: fill(t('cf.takeOutTitle'), { amount: money(amount) }),
        body: t('cf.takeOutBody'),
        rows: [{ label: t('cf.yourSavings'), value: `${money(saved)} → ${money(savedAfter)}`, tone: 'neg' }],
        confirmLabel: fill(t('move.takeOutAmount'), { amount: money(amount) }).trim(),
      });
      if (!ok) return;
    }
    haptic('medium');
    if (asOpening) {
      // Dated: it counts from that month on in Mis ahorros; never in the future.
      await localRepository.saveSettings({ ...settings, savingsOpening: amount, savingsOpeningSince: date < today ? date : today, updatedAt: nowISO() });
      onClose();
      return;
    }
    const foreign = cur !== mainCurrency ? { currency: cur, originalAmount: original, fxRate } : {};
    const name = concept.trim() || defaultName;
    const categoryOf = saving ? SAVINGS_CATEGORY_ID : categoryId;
    // "Es extra" files the income under Extra, made the first time it's used.
    if (categoryOf === EXTRA_INCOME_ID && !categories.some((c) => c.id === EXTRA_INCOME_ID && !c.isArchived)) {
      await localRepository.saveCategory({ id: EXTRA_INCOME_ID, name: t('move.extraName'), icon: 'growth', color: DEFAULT_CATEGORIES.find((c) => c.id === 'cat-viajes')?.color ?? '', kind: 'income', isArchived: false, sortOrder: 13, updatedAt: '' });
    }

    if (repeat) {
      const rule: RecurringRule = {
        id: crypto.randomUUID(), name, type: income ? 'income' : 'expense', amount, ...foreign,
        categoryId: categoryOf, paymentMethodId: method,
        ...(freq === 'monthly' ? { frequency: 'monthly' as const, dayOfMonth: day, startDate: today }
          : freq === 'custom' ? { frequency: 'custom' as const, interval: { every: everyN, unit }, dayOfMonth: Number(date.slice(8, 10)), startDate: date }
            : { frequency: freq || 'monthly', startDate: date }),
        isActive: true, updatedAt: '',
        ...(showPockets && pocketId ? { pocketId } : {}),
      };
      await localRepository.saveRecurringRule(rule);
      await materializeRecurringRules();
      onClose();
      return;
    }

    const now = nowISO();
    const cycle = isCredit ? calculateCreditCardCycle(date, methodRow?.cutoffDay, methodRow?.paymentDay) : null;
    // A past or today's date already happened; a future one stays pending.
    // A card purchase is owed until its statement is paid (TransactionForm).
    const paid = prefill?.markPaidNow ?? initialStatus(date <= today, isCredit) === 'paid';
    const tx: Transaction = {
      id: crypto.randomUUID(), type: income ? 'income' : 'expense', concept: name, amount, date,
      categoryId: categoryOf, paymentMethodId: method, ...foreign,
      ...(reminder != null ? { reminder } : {}),
      status: paid ? 'paid' : 'pending', quincenaKey: null,
      cycleCutoffDate: cycle?.cycleCutoff, cyclePaymentDate: cycle?.paymentDate,
      ...(saving && takeOut ? { savingsOut: true } : {}),
      ...(showPockets && pocketId ? { pocketId } : {}),
      createdAt: now, updatedAt: now,
    };
    if (isCredit && !income && installments > 1) {
      // Instalments are only tagged: a pocket paying months ahead isn't how a trip is paid.
      await createInstallmentPlan(trip ? { ...tx, tripId: trip.id } : tx, installments, methodRow, installmentValue(installmentText, mainCurrency) ?? undefined);
    } else {
      const stored = trip ? await putInTrip(tx, trip, payWith) : tx;
      await localRepository.saveTransaction(stored);
      void maybeScheduleReminder(stored, settings).catch((e: unknown) => console.error(e));
      // The pocket ran out with this one: what follows comes from Te queda.
      if (trip?.fund && payWith === 'pocket' && (stored.fundedAmount ?? 0) < tx.amount && tripLeft > 0) {
        showToast(fill(t('trips.ranOut'), { name: trip.name }));
      }
    }
    onClose();
  }

  /** "Contarle a la app" → "Ajustar": what was understood fills this sheet. */
  function fromText(text: string) {
    const { parsed, categoryId: cat, paymentMethodId: pm } = interpretText(text, today, {
      conceptIndex, categoryIds: categories.map((c) => c.id), methodRows: methods, defaultMethodId: defaultMethodId,
    });
    const said = parsed.currency && CURRENCIES.some((c) => c.code === parsed.currency) ? parsed.currency : null;
    if (parsed.amount != null) setAmountText(retyped(String(parsed.amount), (saving ? null : said) ?? cur));
    if (parsed.concept) setConcept(parsed.concept);
    if (parsed.date) setDate(parsed.date);
    // On Ahorro only the amount, the name and the date apply.
    if (saving) return;
    setKind(parsed.type === 'income' ? 'income' : 'expense');
    setCategoryId(cat === SAVINGS_CATEGORY_ID ? null : cat);
    setMethodId(pm);
    if (said) setCurrency(said);
  }

  useEffect(() => () => recRef.current?.stop(), []);

  function dictate() {
    setMicError('');
    if (listening) { recRef.current?.stop(); return; }
    setTranscribing(false);
    const rec = listen({
      locale: settings.locale,
      onText: (text, final) => {
        setHeard(text);
        if (final) fromText(text);
      },
      onError: (m) => { setMicError(m); setListening(false); },
      onEnd: () => { setListening(false); setTranscribing(false); },
      onTranscribing: () => setTranscribing(true),
    });
    if (!rec) { setMicError(t('move.noDictation')); return; }
    setHeard('');
    setListening(true);
    recRef.current = rec;
  }

  function toggleReminder() {
    // null = the general rule from Ajustes > Recordatorios; 'none' = no reminder.
    const next = reminder === 'none' ? null : 'none';
    setReminder(next);
    showToast(t(next === 'none' ? 'move.reminderOffToast' : 'move.reminderOnToast'));
  }

  // The phone's own keyboard: the sheet fits in what stays visible, with Guardar right above it.
  const box = useVisualViewport();
  // Its own settings can load before the app shell's: the added currencies first, or a quick JPY is dropped.
  registerExtraCurrencies(settings.extraCurrencies);
  const quick = quickCurrencyList(mainCurrency, settings.quickCurrencies);

  // The amount's own currency: symbol small and grey beside the figure.
  const sample = formatMoney(0, cur);
  const symbol = sample.replace(/[\d\s]/g, '');
  // With cents (a shared one, or a personal one in a foreign currency, FIN-3) it shows as typed: "20,5".
  // A main currency with cents too (audit 2026-12-09, FIN-4, Root's D2 b): "4,99" is never 499;
  // it's kept as typed and saved rounded, with a line that says so.
  const decimal = scaleOf(cur) > 1;
  const rounded = !group && cur === mainCurrency && original !== null && amount !== null && original !== amount;
  // Every currency groups its thousands, cents included (Root, 2026-12-11).
  const figure = !amountText ? '' : decimal ? shownTyped(amountText, cur) : formatMoney(Number(amountText), cur).replace(symbol, '').trim();
  const hasAmount = group ? sharedAmount > 0 : !!(amount && amount > 0);
  const amountColor = !hasAmount ? 'var(--text-faint)' : income ? 'var(--positive-text)' : 'var(--text)';
  const shownMain = group ? (sharedAmount && fxRate !== null ? convert(toUnits(sharedAmount, cur), fxRate) : null) : amount;
  const typeAmount = (raw: string) => setAmountText(decimal ? cleanTyped(unshownTyped(raw, figure, cur), cur) : raw.replace(/[^0-9]/g, '').slice(0, 12));
  const reminderOn = reminder !== 'none';

  async function requestClose() {
    const start = startRef.current;
    if (amountText !== start.amountText || concept !== start.concept) {
      const ok = await confirmAction({
        variant: 'center', tone: 'neg',
        title: t('cf.leaveTitle'),
        body: hasAmount
          ? fill(t(saving ? 'cf.leaveSaving' : income ? 'cf.leaveIncome' : 'cf.leaveExpense'), {
            amount: group ? formatMoney(toUnits(sharedAmount, cur), cur) : money(amount ?? 0),
          })
          : t('cf.leaveBody'),
        cancelLabel: t('cf.keepEditing'),
        confirmLabel: t('cf.leave'),
      });
      if (!ok) return;
    }
    onClose();
  }

  const repeatText = freq === 'weekly' ? t('rep.weekly') : freq === 'biweekly' ? t('rep.biweekly') : freq === 'yearly' ? t('rep.yearly')
    : freq === 'custom' ? (everyN === 1 ? t(unit === 'months' ? 'rep.everyMonth' : 'rep.everyWeek') : fill(t(unit === 'months' ? 'rep.everyMonths' : 'rep.everyWeeks'), { n: everyN || '…' }))
      : freq === 'monthly' ? fill(t('rep.monthlyDay'), { day: dayOk ? day : '…' }) : t('rep.none');

  return (
    <>
      <Sheet
        label={title}
        onClose={() => void requestClose()}
        zIndex={50}
        handle={null}
        padding="0"
        panelStyle={{ display: 'flex', flexDirection: 'column', overflowY: 'hidden' }}
      >
          {/* A page is as tall as what it shows: no empty body under a short list (Root, 2026-12-11). */}
          <div style={{ flex: '1 1 auto', overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', scrollbarWidth: 'none', padding: '10px 16px 0' }}>
          <div style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--handle)', margin: '0 auto 10px' }} />

          {page === '' ? (<>
          {/* Cancelar · title · bell + mic */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center' }}>
            <button type="button" onClick={() => void requestClose()} style={{ justifySelf: 'start', minHeight: 'var(--tap)', padding: 0, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', cursor: 'pointer' }}>
              {t('action.cancel')}
            </button>
            <span style={{ textAlign: 'center', minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 'var(--fs-17)', fontWeight: 600, color: 'var(--text)' }}>{title}</span>
              {group && <span data-testid="move-group" style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{group.name}</span>}
            </span>
            <span style={{ justifySelf: 'end', display: 'flex', gap: 6 }}>
              <button
                type="button"
                aria-label={t(listening ? 'move.stopDictating' : 'move.dictate')}
                aria-pressed={listening}
                onClick={dictate}
                className="hit" style={{
                  ...roundButton,
                  background: listening ? 'var(--danger)' : 'var(--surface-sunken)',
                  color: listening ? 'var(--on-accent)' : 'var(--q10-text)',
                }}
              >
                {listening ? <IconPlayerStopFilled size={14} aria-hidden /> : <IconMicrophone size={17} stroke={1.9} aria-hidden />}
              </button>
            </span>
          </div>

          {(listening || heard || micError) && (
            <div
              role="status"
              data-testid="move-heard"
              style={{
                marginTop: 10, padding: '10px 12px', borderRadius: 14, background: 'var(--paper)', fontSize: 'var(--fs-15)',
                color: micError ? 'var(--danger-text)' : heard ? 'var(--text)' : 'var(--text-muted)',
              }}
            >
              {micError || (heard ? `“${heard}”` : t(transcribing ? 'speech.transcribing' : 'move.listening'))}
              {micError && (
                // Plan B when the browser's mic fails (iPhone home-screen app):
                // the keyboard's own mic always works, and this reads it the same way.
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = typedText.trim();
                    if (!v) return;
                    fromText(v);
                    setHeard(v);
                    setMicError('');
                    setTypedText('');
                  }}
                >
                  <input
                    aria-label={t('move.typeIt')}
                    placeholder={t('move.typeIt')}
                    enterKeyHint="done"
                    value={typedText}
                    onChange={(e) => setTypedText(e.target.value)}
                    style={{
                      marginTop: 8, width: '100%', boxSizing: 'border-box', padding: '9px 10px', borderRadius: 10,
                      border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 'var(--fs-17)',
                    }}
                  />
                </form>
              )}
            </div>
          )}

          {/* Amount (54px) and concept */}
          <div style={{ textAlign: 'center', padding: '26px 0 8px' }}>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-start', gap: 4 }}>
              {(!saving || group) ? (
                // The currency in a capsule beside the figure, its text in indigo, so it reads as "tap to change" (Root picked 3B, 2026-12-11).
                <button type="button" data-testid="move-currency" className="hit figures" aria-label={fill(t('move.currencyIs'), { code: cur })} onClick={(e) => { e.preventDefault(); openPage('currency'); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, alignSelf: 'center', marginRight: 4, height: 30, padding: '0 10px', borderRadius: 999, border: 'none', background: 'var(--surface-sunken)', color: 'var(--q10-text)', fontSize: 'var(--fs-13)', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>{symbol} {cur}<IconChevronDown size={12} stroke={2.4} aria-hidden /></button>
              ) : (
                <span aria-hidden className="figures" style={{ fontSize: 'var(--fs-22)', fontWeight: 600, marginTop: 7, color: 'var(--text-faint)', letterSpacing: '-0.035em' }}>{symbol}</span>
              )}
              <span style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
                <span aria-hidden className="figures" style={{ display: 'block', visibility: 'hidden', whiteSpace: 'pre', fontSize: 54, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1, padding: '0 1px' }}>
                  {figure || '0'}
                </span>
                <input
                  value={figure}
                  onChange={(e) => typeAmount(e.target.value)}
                  placeholder="0"
                  inputMode={decimal ? 'decimal' : 'numeric'}
                  enterKeyHint="next"
                  autoFocus={!editing}
                  aria-label={t('form.amount')}
                  className="figures amount-field"
                  size={1}
                  style={{
                    position: 'absolute', inset: 0, width: '100%', minWidth: 0, border: 'none', background: 'none', outline: 'none',
                    textAlign: 'center', padding: 0, fontSize: 54, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1, color: amountColor,
                  }}
                />
              </span>
            </div>
            {cur !== mainCurrency
              ? <FxLine fx={fx} amount={shownMain} main={mainCurrency} compact />
              : rounded
                ? <p data-testid="amount-rounded" style={{ margin: '4px 0 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', textAlign: 'center' }}>{fill(t('form.savedAs'), { amount: formatMoney(amount!, mainCurrency) })}</p>
                : <div aria-hidden style={{ height: 16, marginTop: 4 }} />}
            <input
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder={t(saving ? 'form.savingPlaceholder' : 'form.conceptPlaceholder')}
              aria-label={t('form.concept')}
              enterKeyHint="done"
              style={{ width: '100%', margin: '4px 0 0', padding: '12px 0', border: 'none', outline: 'none', background: 'none', color: 'var(--text)', fontSize: 'var(--fs-17)', textAlign: 'center' }}
            />
          </div>

          {/* Gasto | Ingreso | Ahorro */}
          <Segmented
            label={t('move.type')}
            value={kind}
            onChange={switchKind}
            options={[
              { value: 'expense', label: t('desk.typeExpense') },
              { value: 'income', label: t('desk.typeIncome') },
              { value: 'saving', label: t('move.typeSaving') },
            ]}
          />

          {saving && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div role="group" aria-label={t('move.direction')} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {([false, true] as const).map((out) => {
                  const on = takeOut === out;
                  return (
                    <button
                      key={String(out)}
                      type="button"
                      aria-pressed={on}
                      onClick={() => { setTakeOut(out); if (out) { setRepeat(false); setAlready(false); } }}
                      style={{
                        height: 38, borderRadius: 14, cursor: 'pointer', fontWeight: 600, fontSize: 'var(--fs-15)',
                        border: `1.5px solid ${on ? 'var(--q10)' : 'var(--line)'}`,
                        background: on ? 'color-mix(in srgb, var(--q10) 14%, var(--surface))' : 'transparent',
                        color: on ? 'var(--q10-text)' : 'var(--text-muted)',
                      }}
                    >
                      {t(out ? 'move.takeOut' : 'move.setAside')}
                    </button>
                  );
                })}
              </div>
              {showWelcome && (
                <div data-testid="savings-welcome" style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 14, border: '1px dashed var(--q10)', background: 'color-mix(in srgb, var(--q10) 9%, var(--surface))', textAlign: 'center' }}>
                  <b style={{ fontSize: 'var(--fs-15)' }}>{t('move.welcomeAsk')}</b>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('move.welcomeSub')}</span>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button type="button" onClick={() => { setWelcomeDone(true); toggleAlready(true); }} style={welcomeButton}>{t('move.welcomeHad')}</button>
                    <button type="button" onClick={() => void startFromZero()} style={welcomeButton}>{t('move.welcomeZero')}</button>
                  </div>
                </div>
              )}
              {/* One line for "Tu ahorro" and one for what it does (Root, 2026-12-11: Ahorro was too tall). */}
              {!group && <div data-testid="savings-preview" style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8, flexWrap: 'wrap', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
                <span>{t('move.yourSavings')}</span>
                <span className="figures" style={{ color: 'var(--text-faint)' }}>{money(saved)}</span>
                <span aria-hidden style={{ color: 'var(--text-faint)' }}>→</span>
                <b className="figures" style={{ fontSize: 'var(--fs-15)', color: takeOut ? 'var(--danger-text)' : 'var(--positive-text)' }}>{money(Math.max(0, savedAfter))}</b>
              </div>}
              {!group && <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: tooMuch ? 'var(--danger-text)' : 'var(--text-faint)', textAlign: 'center' }}>
                {tooMuch
                  ? saved > 0 ? fill(t('move.notEnough'), { amount: money(saved) }) : t('move.nothingSaved')
                  : t(takeOut ? (toAvailable ? 'pk.noteBack' : 'move.takeOutNote') : asOpening ? 'move.alreadyNote' : 'move.savingNote')}
              </p>}
              {!group && !editing && takeOut && <DestinationList toAvailable={toAvailable} onChange={setToAvailable} />}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
            {/* An income has no category (Root, 2026-12-10): only "Es extra", a pill below. */}
            {!saving && (!income || group) && (
              <ChipRow<Category>
                items={cats}
                keyOf={(c) => c.id}
                selected={pickedCategory}
                onSelect={(c) => setCategoryId(c.id)}
                visible={income ? 2 : 3}
                moreLabel={t('action.seeMore')}
                ariaLabel={t('form.category')}
                renderChip={(c) => (
                  <><span style={{ display: 'flex', color: categoryColor(c) }}><CategoryIcon icon={c.icon} size={15} /></span>{c.name}</>
                )}
              />
            )}

            {tripHere && (
              <TripRows
                trip={tripHere}
                on={!tripOff}
                onToggle={() => setTripOff((v) => !v)}
                payWith={payWith}
                onPayWith={setPayWith}
                pocketName={tripPocket?.name ?? t('pk.unassigned')}
                left={tripLeft}
                amount={amount ?? 0}
              />
            )}

            {group && (
              <SplitSection
                group={group}
                split={split}
                kind={sharedKind}
                amount={sharedAmount}
                currency={cur}
                categoryName={saving ? t('move.typeSaving') : categories.find((c) => c.id === pickedCategory)?.name ?? t('shared.otherCategory')}
              />
            )}

            {/* The details as small pills (prototype 2026-12-10): each opens its own page in the sheet. */}
            <div role="group" aria-label={t('move.details')} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 6px', justifyContent: 'center' }}>
              {showPockets && (
                <button type="button" data-testid="move-pocket" onClick={() => openPage('pocket')} className="hit" style={pillStyle(pocketId !== null)}>
                  <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: pocketEntries.find((e) => e.id === pocketId)?.color ?? 'var(--text-faint)' }} />
                  {pocketEntries.find((e) => e.id === pocketId)?.name ?? t('pk.unassigned')}
                </button>
              )}
              {saving && !takeOut && !group && !editing && !showWelcome && (
                <button type="button" role="switch" aria-checked={already} aria-label={t('move.alreadyToggle')} title={t('move.alreadyHint')} onClick={() => toggleAlready(!already)} className="hit" style={pillStyle(already)}>
                  {already && <IconCheck size={14} stroke={2.4} aria-hidden />}{t('move.alreadyPill')}
                </button>
              )}
              {income && !group && (
                <button type="button" aria-pressed={pickedCategory === EXTRA_INCOME_ID} onClick={() => setCategoryId(pickedCategory === EXTRA_INCOME_ID ? null : EXTRA_INCOME_ID)} className="hit" style={pillStyle(pickedCategory === EXTRA_INCOME_ID)}>
                  {t('move.isExtra')}
                </button>
              )}
              {(!repeat || freq !== 'monthly') && (
                <button type="button" data-testid="move-date" onClick={() => openPage('date')} aria-label={fill(t('form.chooseDate'), { date: relativeDayLabel(date, today, t) })} className="hit" style={pillStyle(date !== today)}>
                  <IconCalendar size={14} stroke={2} aria-hidden />{fill(t(repeat ? 'rep.from' : asOpening ? 'move.alreadySince' : 'rep.on'), { date: relativeDayLabel(date, today, t) })}
                </button>
              )}
              {!saving && !group && (
                <button type="button" data-testid="move-method" onClick={() => openPage('method')} className="hit" style={pillStyle(methodId !== undefined && method !== defaultMethodId)}>
                  {methodRow?.name ?? t('form.paymentMethod')}
                </button>
              )}
              {isCredit && !income && !repeat && (
                <button type="button" onClick={() => openPage('cuotas')} className="hit" style={pillStyle(installments > 1)}>
                  {installments > 1 ? fill(t('move.nInstallments'), { n: installments }) : t('form.installments')}
                </button>
              )}
              {!shared && isSupabaseConfigured() && !asOpening && (
                <button
                  type="button"
                  onClick={() => (snapshot.groups.length ? openPage('split') : (onClose(), navigate('/compartidas?elegir=1')))}
                  className="hit" style={pillStyle(!!pickedGroup)}
                >
                  {group ? group.name : t('move.splitShort')}
                </button>
              )}
            </div>

            {/* The reminder, on one line, also for a repeating one (Root, 2026-12-10). */}
            {/* Nothing to remind for today or before, unless it repeats
                (audit 2026-12-11 FE-9 for Ahorro; 2026-12-14 FE-5 for all). */}
            {!asOpening && !(saving && takeOut) && !(!repeat && date <= today) && (
              <button
                type="button"
                aria-label={t('move.reminder')}
                aria-pressed={reminderOn}
                onClick={toggleReminder}
                style={{ alignSelf: 'center', display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 6px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 'var(--fs-13)', color: reminderOn ? 'var(--q10-text)' : 'var(--text-faint)', whiteSpace: 'nowrap' }}
              >
                {reminderOn ? <IconBell size={15} stroke={1.9} aria-hidden /> : <IconBellOff size={15} stroke={1.9} aria-hidden />}
                {t(reminderOn ? 'move.reminderLineOn' : 'move.reminderLineOff')}
              </button>
            )}
            {!repeat && date > today && (
              <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--q25-text)', textAlign: 'center' }}>{t('form.datePendingNote')}</p>
            )}
            {touched && repeat && !dayOk && <p style={errorText}>{t('move.dayInvalid')}</p>}
          </div>
          </>) : (
            <MovementSubPage
              title={t(PAGE_TITLE[page])}
              onBack={() => setPage('')}
              backLabel={t('nav.back')}
              doneLabel={t('set.done')}
            >
              {page === 'pocket' && (
                <PocketList entries={pocketEntries} value={pocketId} label={t(takeOut ? 'pk.outPocket' : 'pk.inPocket')} onChange={(id) => { setPocketId(id); setPage(''); }} />
              )}
              {page === 'currency' && <CurrencyList value={cur} quick={quick} main={mainCurrency} onChange={(c) => { setCurrency(c); setAmountText((a) => retyped(a, c)); setPage(''); }} />}
              {page === 'date' && (
                <>
                  <MiniCalendar value={date} today={today} onChange={(iso) => { pickDate(iso); setPage(''); }} />
                  {!repeat && date > today && <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-12)', color: 'var(--q25-text)', textAlign: 'center' }}>{t('form.datePendingNote')}</p>}
                </>
              )}
              {page === 'method' && (
                <>
                  <MethodList methods={methods} value={method} onChange={(id) => { setMethodId(id); setPage(''); }} />
                  {isCredit && !repeat && (
                    <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-12)', color: 'var(--q25-text)', textAlign: 'center' }}>
                      {fill(t(income ? 'card.refundCycle' : 'form.cardCycle'), { cutoff: methodRow?.cutoffDay ?? 15, payment: shortDay(calculateCreditCardCycle(date, methodRow?.cutoffDay, methodRow?.paymentDay).paymentDate) })}
                    </p>
                  )}
                </>
              )}
              {page === 'cuotas' && (
                <div style={{ display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <label htmlFor="mv-cuotas" style={{ flex: 1, fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('form.installments')}</label>
                    <input id="mv-cuotas" inputMode="numeric" value={installments} onChange={(e) => setInstallments(Math.max(1, Math.min(48, Number(e.target.value.replace(/\D/g, '')) || 1)))} style={smallInput} />
                  </div>
                  {installments > 1 && (
                    <input inputMode={scaleOf(mainCurrency) > 1 ? 'decimal' : 'numeric'} aria-label={cur !== mainCurrency ? t('form.installmentAmountIn').replace('{currency}', mainCurrency) : t('form.installmentAmount')} placeholder={cur !== mainCurrency ? t('form.installmentAmountIn').replace('{currency}', mainCurrency) : t('form.installmentAmount')} value={installmentShown(installmentText, mainCurrency)} onChange={(e) => setInstallmentText(installmentTyped(e.target.value, installmentShown(installmentText, mainCurrency), mainCurrency))} style={{ ...smallInput, width: '100%' }} />
                  )}
                </div>
              )}
              {page === 'split' && (
                <div role="radiogroup" aria-label={t('move.split')} style={listBox}>
                  {[{ id: null as string | null, name: t('move.noSplit') }, ...snapshot.groups.map((g) => ({ id: g.id as string | null, name: g.name }))].map((g) => {
                    const on = pickedGroup === g.id;
                    return (
                      <button key={g.id ?? 'none'} type="button" role="radio" aria-checked={on}
                        onClick={() => { setPickedGroup(g.id); const sg = snapshot.groups.find((x) => x.id === g.id); if (sg) { setCurrency(sg.currency); setAmountText((a) => retyped(a, sg.currency)); } setPage(''); }}
                        style={listRow}>
                        <span style={{ flex: 1 }}>{g.name}</span>{on && <Check />}
                      </button>
                    );
                  })}
                </div>
              )}
              {page === 'repeat' && (
                <>
                  <div role="radiogroup" aria-label={t('rep.title')} style={listBox}>
                    {(group ? (['', 'monthly'] as const) : (['', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom'] as const)).map((f) => {
                      const on = freq === f;
                      const label = f === '' ? t('rep.none') : f === 'weekly' ? t('rep.weekly') : f === 'biweekly' ? t('rep.biweekly') : f === 'monthly' ? t('rep.monthly') : f === 'yearly' ? t('rep.yearly') : t('rep.custom');
                      return (
                        <button key={f || 'none'} type="button" role="radio" aria-checked={on} onClick={() => { setFreq(f); if (f !== 'monthly' && f !== 'custom') setPage(''); }} style={listRow}>
                          <span style={{ flex: 1 }}>{label}</span>{on && <Check />}
                        </button>
                      );
                    })}
                  </div>
                  {freq === 'monthly' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface-sunken)', borderRadius: 14, padding: '4px 4px 4px 12px', marginTop: 12 }}>
                      <label htmlFor="mv-dia" style={{ flex: 1, fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('move.everyMonthDay')}</label>
                      <input id="mv-dia" value={repeatDay} onChange={(e) => { const v = parseInt(e.target.value.replace(/\D/g, '') || '0', 10); setRepeatDay(v ? String(Math.min(31, v)) : ''); }} inputMode="numeric" placeholder="1–31" maxLength={2} style={smallInput} />
                    </div>
                  )}
                  {freq === 'custom' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
                      <span style={{ fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('rep.every')}</span>
                      <input aria-label={t('rep.every')} value={every} onChange={(e) => setEvery(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" style={smallInput} />
                      <Segmented label={t('rep.custom')} value={unit} onChange={setUnit} options={[{ value: 'weeks', label: t('rep.weeks') }, { value: 'months', label: t('rep.months') }]} />
                    </div>
                  )}
                  {repeat && !dayOk && <p style={errorText}>{t('move.dayInvalid')}</p>}
                </>
              )}
            </MovementSubPage>
          )}

          </div>

          <div style={{ flex: 'none', padding: `10px 16px ${box?.keyboard ? '10px' : 'calc(var(--safe-bottom) + 20px)'}` }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'stretch' }}>
          {!(saving && takeOut) && !asOpening && !editing && (
            <button
              type="button"
              data-testid="move-repeat"
              aria-label={t('rep.title')}
              aria-pressed={repeat}
              onClick={() => openPage(page === 'repeat' ? '' : 'repeat')}
              style={{
                flex: 'none', width: 60, height: 52, borderRadius: 14, border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                background: repeat ? 'var(--q10-soft)' : 'var(--surface-sunken)', color: repeat ? 'var(--q10-text)' : 'var(--text-muted)', fontSize: 'var(--fs-12)', fontWeight: 600,
              }}
            >
              <IconRepeat size={18} stroke={2} aria-hidden />
              {t('rep.short')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!canSave}
            style={{
              flex: 1, height: 52, border: 'none', borderRadius: 999, fontWeight: 600, fontSize: 'var(--fs-17)',
              cursor: canSave ? 'pointer' : 'not-allowed',
              background: canSave ? 'var(--action)' : 'var(--surface-sunken)', color: canSave ? 'var(--on-action)' : 'var(--text-faint)',
            }}
          >
            {saveLabel}
          </button>
          </div>
          {repeat && <p data-testid="move-repeat-text" style={{ margin: '6px 0 0', fontSize: 'var(--fs-12)', color: 'var(--q10-text)', textAlign: 'center' }}>{repeatText}</p>}
          </div>
      </Sheet>
    </>
  );
}

/** The category an "Es extra" income takes; any other income goes without one. */
const EXTRA_INCOME_ID = 'cat-extra';

const PAGE_TITLE = {
  currency: 'move.pageCurrency', date: 'move.pageDate', method: 'form.paymentMethod', cuotas: 'form.installments', split: 'move.split', repeat: 'rep.title', pocket: 'pk.pocket',
} as const;

const pillStyle = (on: boolean): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 34, padding: '0 12px', borderRadius: 999, border: 'none', cursor: 'pointer',
  fontSize: 'var(--fs-13)', fontWeight: 600, whiteSpace: 'nowrap',
  background: on ? 'var(--q10-soft)' : 'var(--surface-sunken)', color: on ? 'var(--q10-text)' : 'var(--text-muted)',
});
const listBox: React.CSSProperties = { display: 'flex', flexDirection: 'column', background: 'var(--surface-sunken)', borderRadius: 14, padding: '0 14px' };
const listRow: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, minHeight: 50, border: 'none', borderBottom: '0.5px solid var(--line)', background: 'none',
  color: 'var(--text)', fontSize: 'var(--fs-15)', textAlign: 'left', cursor: 'pointer', padding: 0,
};
/** Which pocket, as a list with a check like the other pages (it was a row of chips). */
function PocketList({ entries, value, label, onChange }: { entries: PocketEntry[]; value: string | null; label: string; onChange: (id: string | null) => void }) {
  return (
    <div role="radiogroup" aria-label={label} style={listBox}>
      {entries.map((e) => (
        <button key={e.id ?? 'none'} type="button" role="radio" aria-checked={e.id === value} onClick={() => onChange(e.id)} style={listRow}>
          <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: e.color, flex: 'none' }} />
          <span style={{ flex: 1 }}>{e.name}</span>
          <span className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{formatMoney(e.balance)}</span>
          {e.id === value && <Check />}
        </button>
      ))}
    </div>
  );
}

function Check() {
  return <IconCheck size={18} stroke={2.4} aria-hidden style={{ color: 'var(--q10-text)', flex: 'none' }} />;
}

/** A detail of the movement as its own page inside the sheet: ‹ Atrás, the title, Listo. Same height, no jump. */
function MovementSubPage({ title, onBack, backLabel, doneLabel, children }: { title: string; onBack: () => void; backLabel: string; doneLabel: string; children: React.ReactNode }) {
  return (
    <div data-testid="move-subpage" style={{ animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', marginBottom: 14 }}>
        <button type="button" onClick={onBack} style={{ justifySelf: 'start', display: 'flex', alignItems: 'center', minHeight: 'var(--tap)', padding: 0, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', cursor: 'pointer' }}>
          <IconChevronLeft size={20} stroke={2.2} aria-hidden />{backLabel}
        </button>
        <span style={{ fontSize: 'var(--fs-17)', fontWeight: 600 }}>{title}</span>
        <button type="button" className="hit" onClick={onBack} style={{ justifySelf: 'end', minHeight: 'var(--tap)', padding: 0, border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', fontWeight: 600, cursor: 'pointer' }}>{doneLabel}</button>
      </div>
      {children}
    </div>
  );
}

const welcomeButton: React.CSSProperties = {
  minHeight: 40, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--surface)',
  color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer',
};

const roundButton: React.CSSProperties = {
  width: 34, height: 34, borderRadius: 999, border: 'none', cursor: 'pointer', display: 'grid', placeItems: 'center',
};
const smallInput: React.CSSProperties = {
  width: 64, height: 38, borderRadius: 10, border: '1px solid var(--line-strong)', background: 'var(--surface-sunken)',
  color: 'var(--text)', textAlign: 'center', fontSize: 'var(--fs-17)', fontWeight: 600, outline: 'none',
};
const errorText: React.CSSProperties = { margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--danger-text)', textAlign: 'center' };
