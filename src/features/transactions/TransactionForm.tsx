import { Sheet } from '@/components/ui/Sheet';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { ArrivedAloneMark } from './TransactionRow';
import { useT } from '@/i18n/language';
import { IconBell, IconCalendar, IconDots } from '@tabler/icons-react';
import { MiniCalendar, relativeDayLabel } from '@/components/ui/MiniCalendar';
import { MoreOptions } from '@/components/ui/MoreOptions';
import { CurrencyChips } from '@/components/ui/CurrencyChips';
import { MethodPicker } from '@/components/ui/MethodPicker';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { ReminderChips } from '@/components/ui/ReminderChips';
import { CURRENCIES, convert, formatRate, quickCurrencyList } from '@/lib/currencies';
import { useFxRate } from '@/lib/fxRates';
import { dateLabel, fill } from '@/lib/dateLabels';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDialogo } from '@/components/ui/useDialogo';
import { useLiveQuery } from 'dexie-react-hooks';
import { calculateCreditCardCycle } from '@/domain/credit-card/cycle';
import { calculatePeriod, normalizePayDays, payDaysOf } from '@/domain/period/period';
import { chargeDate } from '@/domain/period/chargeDate';
import { periodGroupLabel } from './groupByPeriod';
import { IconChevronRight } from '@tabler/icons-react';
import { keepScheduledPeriod } from '@/domain/period/resolve';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { expandInstallments } from '@/domain/credit-card/installments';
import { formatMoney, shownTyped, unshownTyped } from '@/domain/money/format';
import { cleanTyped, installmentShown, installmentTyped, installmentValue, parseTypedUnits, retyped, scaleOf, unitsTyped } from '@/domain/shared/money';
import type { Category, PaymentMethod, Transaction, TransactionType } from '@/domain/types';
import { carriedFrom } from '@/domain/types';
import { nowISO, todayISO } from '@/lib/todayISO';
import { shortDay } from '@/lib/formatShortDate';
import { db } from '@/data/db';
import { canDeleteHere, useActiveSharedGroups } from './sharedDeletable';
import { inferFromConcept, topRecents, normalize, type ConceptIndexEntry } from '@/domain/inference/conceptInference';
import { categoryColor } from '@/domain/seed/categoryColor';
import { haptic } from '@/lib/haptic';
import { Field, FieldGroup } from '@/components/ui/Field';
import { EMPTY } from '@/lib/empty';
import { IconX } from '@tabler/icons-react';
import { useBreakpoint } from '@/app/useBreakpoint';
import { Link } from 'react-router-dom';
import { Segmented } from '@/components/ui/Segmented';
import { useTrips } from '@/data/local/trips';

function shortDate(iso: string): string {
  return shortDay(iso);
}

/**
 * With the year, but only when needed. A 12-installment plan always
 * crosses into a new year, and without the year "first on Nov 2, last on
 * Oct 2" reads backwards — it looks like the last one falls before the
 * first.
 */
function shortDateConAno(iso: string, reference: string): string {
  const base = shortDate(iso);
  return iso.slice(0, 4) === reference.slice(0, 4) ? base : `${base} ${iso.slice(0, 4)}`;
}

export interface TransactionFormValue {
  type: TransactionType;
  concept: string;
  /** In `currency`: the original amount when it isn't the main currency. */
  amountText: string;
  date: string;
  categoryId: string | null;
  paymentMethodId: string | null;
  markPaidNow: boolean;
  currency: string;
  reminder: Transaction['reminder'];
}

/** Values the form can be opened with. Sent by the TabBar or a URL
 *  (`?nuevo=1&tipo=ingreso&monto=...`), which is how the iOS Shortcut gets in. */
export interface Prefill {
  type: TransactionType;
  concept?: string;
  amountText?: string;
  date?: string;
  markPaidNow?: boolean;
  categoryId?: string | null;
  paymentMethodId?: string | null;
  /** A currency the text named ("20 dólares"); the amount is in it. */
  currency?: string;
}

function initialValue(
  existing: Transaction | null,
  prefill: Prefill | undefined,
  defaultPaymentMethodId: string | null,
  mainCurrency: string,
): TransactionFormValue {
  if (existing) {
    const foreign = existing.currency && existing.currency !== mainCurrency && existing.originalAmount != null && existing.fxRate;
    return {
      type: existing.type,
      concept: existing.concept,
      amountText: foreign ? unitsTyped(existing.originalAmount!, existing.currency!) : String(existing.amount),
      date: existing.date,
      categoryId: existing.categoryId,
      paymentMethodId: existing.paymentMethodId,
      markPaidNow: existing.status === 'paid',
      currency: foreign ? existing.currency! : mainCurrency,
      reminder: existing.reminder ?? null,
    };
  }
  const date = prefill?.date ?? todayISO();
  const currency = prefill?.currency && CURRENCIES.some((c) => c.code === prefill.currency) ? prefill.currency : mainCurrency;
  return {
    currency,
    reminder: null,
    type: prefill?.type ?? 'expense',
    concept: prefill?.concept ?? '',
    amountText: prefill?.amountText ?? '',
    date,
    categoryId: prefill?.categoryId ?? null,
    paymentMethodId: prefill?.paymentMethodId ?? defaultPaymentMethodId,
    // A transaction dated today or earlier already happened: mark it done.
    // Everything used to come in as 'pending', which inflated "left to pay"
    // and left income out of what's received.
    markPaidNow: prefill?.markPaidNow ?? date <= todayISO(),
  };
}

/**
 * Redesigned form (Phase 3):
 *   - The large amount IS the input (a single field, not display + box).
 *   - Recent-concept chips (top 5): tap → autofill EVERYTHING.
 *   - As you type the concept, autonomous inference of category + method
 *     from history (200ms debounce).
 *   - Type and initial values come from `prefill` (or the existing one).
 */
export function TransactionForm({
  existing, prefill, categories, paymentMethods, defaultPaymentMethodId,
  mainCurrency = 'COP', quickCurrencies,
  onSave, onDelete, onDuplicate, onCancel, onRecurring, onMove,
}: {
  existing: Transaction | null;
  prefill?: Prefill;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  defaultPaymentMethodId: string | null;
  /** Settings.currency: `amount` is always stored in it. */
  mainCurrency?: string;
  quickCurrencies?: string[];
  onSave: (tx: Transaction, installmentPlan?: { installments: number; installmentAmount?: number }) => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onCancel: () => void;
  /** Desktop: "Recurrente" in the type switch hands over to the recurring form. */
  onRecurring?: () => void;
  /** "Sale la plata" (2026-12-08): opens "¿Cuándo sale la plata?" for this movement. */
  /** The edited row when the form has unsaved changes, to save before moving. */
  onMove?: (edited: Transaction | null) => void;
}) {
  const t = useT();
  // Desktop (§9g 2d): the same form, laid out as a centred 780px dialog with
  // the month always visible on the right. Same fields, same validation.
  const wide = useBreakpoint() === 'desktop';
  const [value, setValue] = useState<TransactionFormValue>(() =>
    initialValue(existing, prefill, defaultPaymentMethodId, mainCurrency),
  );
  // The settings can load after the form opened (a fresh page on ?nuevo=1):
  // a new movement still in the old default follows the real main currency,
  // or a dollar account got a peso amount (audit 2026-12-09, FIN-4).
  const mainRef = useRef(mainCurrency);
  useEffect(() => {
    const was = mainRef.current;
    mainRef.current = mainCurrency;
    if (!existing && was !== mainCurrency) setValue((v) => (v.currency === was ? { ...v, currency: mainCurrency } : v));
  }, [existing, mainCurrency]);
  const [touched, setTouched] = useState(false);
  // "Saldo a favor" is worked out from the period before (domain/period/carry.ts).
  // Typing another amount makes it the person's own (Root, 2026-12-10): the
  // recount leaves it alone until they ask for it back.
  const carry = !!existing && carriedFrom(existing) !== null;
  // "Volver a calcularlo" on a typed Saldo a favor: saved as automatic again.
  const [carryAuto, setCarryAuto] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  // Editing on the phone (design review 2026-11-10): the reminder and the currency fold
  // into two chips, and Duplicar / Eliminar wait behind ⋯.
  const [fold, setFold] = useState<'reminder' | 'currency' | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [inferredKey, setInferredKey] = useState<string | null>(null);
  const debounceRef = useRef<number | null>(null);

  const conceptIndex = useLiveQuery(() => db.conceptIndex.toArray(), []) ?? EMPTY;
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const recents = useMemo(() => topRecents(conceptIndex, 5), [conceptIndex]);

  // What was typed is in `value.currency`; what gets stored is always the
  // integer in the main currency, so no calculation in the domain changes.
  const originalAmount = parseTypedUnits(value.amountText, value.currency);
  const isForeign = value.currency !== mainCurrency;
  // The rate is fetched, never typed (lib/fxRates). Editing a transaction
  // keeps the rate it was saved with, as long as its currency doesn't change.
  const fx = useFxRate(
    value.currency, mainCurrency,
    existing?.currency === value.currency ? existing.fxRate : undefined,
    value.date,
  );
  const fxRate = fx.status === 'same' ? 1 : fx.status === 'ready' ? fx.rate : null;
  const amount = originalAmount !== null && fxRate !== null ? convert(originalAmount, fxRate) : null;
  // After "Volver a calcularlo" only a new figure makes it typed again.
  const carryChanged = amount !== null && amount !== existing?.amount;
  const carryTyped = carry && (carryAuto ? carryChanged : !!existing?.carryManual || carryChanged);
  const selectedMethod = paymentMethods.find((m) => m.id === value.paymentMethodId);
  const isCredit = selectedMethod?.type === 'credit';
  const isIncome = value.type === 'income';
  // Editing: moving a movement to another method asks first (DIALOGOS.md, blue: it changes something).
  const pickMethod = async (id: string | null) => {
    if (existing && id !== value.paymentMethodId && id !== existing.paymentMethodId) {
      const name = (mid: string | null) => paymentMethods.find((m) => m.id === mid)?.name ?? t('form.noMethod');
      const ok = await confirmAction({
        tone: 'q10',
        title: t('form.changeMethodTitle'),
        body: t('form.changeMethodBody'),
        rows: [{ label: t('form.changeMethodFrom'), value: name(value.paymentMethodId) }, { label: t('form.changeMethodTo'), value: name(id) }],
        confirmLabel: t('form.changeMethodOk'),
      });
      if (!ok) return;
    }
    setValue((v) => ({ ...v, paymentMethodId: id }));
  };

  // Every method, cards too: an income on a card is a refund (propuesta 5) that lowers its statement.
  const availableMethods = paymentMethods;

  /**
   * A card purchase is NOT paid the day you make it: you owe it until you
   * pay the statement. The markPaidNow default ("dated today or earlier,
   * already happened") holds for cash and debit, but with a card it made
   * every purchase born 'paid' — so the available limit never moved and
   * porPagar.ts's "on card" group stayed forever empty.
   *
   * Only applies on create: if you're editing something you already
   * marked paid, your call wins.
   */
  // Installment plan. 1 = no plan, which is the normal case.
  const [installments, setCuotas] = useState(existing?.installmentCount ?? 1);
  const [installmentAmountText, setValorCuotaTexto] = useState('');
  // A trip only tags (VIAJES.md, rule 6); out of it, nothing pays it anymore.
  const trips = useTrips();
  const [tripId, setTripId] = useState<string | null>(existing?.tripId ?? null);

  const previousCredit = useRef<boolean | null>(null);
  useEffect(() => {
    if (!existing && isCredit && previousCredit.current !== true) {
      setValue((v) => ({ ...v, markPaidNow: false }));
    }
    if (!isCredit) setCuotas(1);
    previousCredit.current = isCredit;
  }, [isCredit, existing]);

  const paymentPreview = useMemo(() => {
    if (!isCredit || !value.date) return null;
    const cycle = calculateCreditCardCycle(value.date, selectedMethod?.cutoffDay, selectedMethod?.paymentDay);
    return cycle.paymentDate;
  }, [isCredit, value.date, selectedMethod]);

  /** How it would end up split, to show before saving. */
  const installmentPreview = useMemo(() => {
    if (!isCredit || installments <= 1 || !value.date || amount === null || amount <= 0) return null;
    return expandInstallments(
      value.date, amount, installments, selectedMethod?.cutoffDay, selectedMethod?.paymentDay,
      installmentValue(installmentAmountText, mainCurrency) ?? undefined,
    );
  }, [isCredit, installments, value.date, amount, selectedMethod, installmentAmountText, mainCurrency]);

  // Smart-fill: as you type the concept, infer category + method (200ms debounce).
  // Only if the user hasn't manually edited the chips (i.e. it's still on a previous match).
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      const key = normalize(value.concept);
      if (!key || key === inferredKey) return;
      const result = inferFromConcept(
        value.concept,
        conceptIndex,
        {
          categoryId: value.categoryId,
          paymentMethodId: value.paymentMethodId,
        },
      );
      if (result.confidence !== 'fallback' && result.source) {
        // Only autofill if the current slots are empty or from the previous match.
        setValue((v) => ({
          ...v,
          categoryId: v.categoryId ?? result.categoryId,
          paymentMethodId: v.paymentMethodId ?? result.paymentMethodId,
        }));
        setInferredKey(key);
      }
    }, 200);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [value.concept, conceptIndex]);

  function applyRecent(entry: ConceptIndexEntry) {
    haptic('light');
    setValue((v) => ({
      ...v,
      concept: entry.displayName,
      categoryId: entry.categoryId,
      paymentMethodId: entry.paymentMethodId,
    }));
    setInferredKey(entry.id);
  }

  const canSave = value.concept.trim().length > 0 && amount !== null && amount > 0 && !!value.date;

  /** Desktop's Gasto | Ingreso switch: keeps what still fits the new type. */
  function switchType(next: TransactionType) {
    setValue((v) => {
      if (v.type === next) return v;
      const cat = categories.find((c) => c.id === v.categoryId);
      const keepCategory = cat && (cat.kind === 'both' || cat.kind === next);
      const method = paymentMethods.find((m) => m.id === v.paymentMethodId);
      const keepMethod = !(next === 'income' && method?.type === 'credit');
      const fallback = paymentMethods.find((m) => m.id === defaultPaymentMethodId && m.type !== 'credit')?.id ?? null;
      return {
        ...v,
        type: next,
        categoryId: keepCategory ? v.categoryId : null,
        paymentMethodId: keepMethod ? v.paymentMethodId : fallback,
      };
    });
  }

  function pickCurrency(code: string) {
    setValue((v) => (code === v.currency ? v : { ...v, currency: code, amountText: retyped(v.amountText, code) }));
  }

  function handleSubmit() {
    setTouched(true);
    const tx = buildTx();
    if (!tx) return;
    haptic('medium');
    // Editing a single installment does NOT re-split the plan: that's
    // what you do when you pay one. An installment plan is only built on create.
    const isNewInstallmentPlan = !existing && isCredit && !isIncome && installments > 1;
    onSave(tx, isNewInstallmentPlan ? { installments, installmentAmount: installmentValue(installmentAmountText, mainCurrency) ?? undefined } : undefined);
  }

  /**
   * "Sale la plata" with changes not saved yet (audit 2026-12-09, FE-1): the
   * edited row goes along, to be saved before the move; null when nothing
   * changed or it can't be saved.
   */
  function handleMove() {
    const tx = buildTx();
    const changed = tx && existing && (['type', 'concept', 'amount', 'date', 'categoryId', 'paymentMethodId', 'status', 'currency', 'originalAmount', 'reminder', 'tripId'] as const)
      .some((k) => JSON.stringify(tx[k] ?? null) !== JSON.stringify(existing[k] ?? null));
    onMove?.(changed ? tx : null);
  }

  function buildTx(): Transaction | null {
    if (!canSave || amount === null) return null;

    const now = nowISO();
    const cycle = isCredit ? calculateCreditCardCycle(value.date, selectedMethod?.cutoffDay, selectedMethod?.paymentDay) : null;

    const edited: Transaction = {
      id: existing?.id ?? crypto.randomUUID(),
      type: value.type,
      concept: value.concept.trim(),
      amount,
      date: value.date,
      categoryId: value.categoryId,
      paymentMethodId: value.paymentMethodId,
      ...(isForeign && originalAmount !== null && fxRate !== null
        ? { currency: value.currency, originalAmount, fxRate }
        : {}),
      ...(value.reminder != null ? { reminder: value.reminder } : {}),
      ...(existing?.time ? { time: existing.time } : {}),
      status: value.markPaidNow ? 'paid' : (existing?.status === 'scheduled' ? 'scheduled' : 'pending'),
      notes: existing?.notes,
      quincenaKey: existing?.quincenaKey ?? null,
      // A new date or another method is a new day for the money: the old
      // move would keep ruling it (audit 2026-12-09, FIN-7).
      payOn: existing && existing.date === value.date && existing.paymentMethodId === value.paymentMethodId ? existing.payOn ?? null : null,
      cycleCutoffDate: cycle?.cycleCutoff,
      cyclePaymentDate: cycle?.paymentDate,
      recurringRuleId: existing?.recurringRuleId,
      periodKey: existing?.periodKey,
      // What the form doesn't show still belongs to the row: an installment
      // stays in its plan, and what arrived on its own keeps its origin.
      installmentGroupId: existing?.installmentGroupId,
      installmentNumber: existing?.installmentNumber,
      installmentCount: existing?.installmentCount,
      purchaseDate: existing?.purchaseDate,
      source: existing?.source,
      sourceLabel: existing?.sourceLabel,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      // A Saldo a favor typed by hand stays as typed (Root, 2026-12-10).
      ...(carryTyped ? { carryManual: true } : {}),
      // From a shared account (COMPARTIDAS.md): the account decides what,
      // how much and when; here only the category, method, paid and reminder.
      ...(existing?.sharedKind ? sharedLocked(existing) : {}),
      ...(existing?.pocketId !== undefined ? { pocketId: existing.pocketId } : {}),
      ...(tripId || existing?.tripId ? { tripId } : {}),
      ...(existing?.fundedAmount != null
        ? tripId && tripId === existing.tripId && value.type === 'expense' ? { fundedAmount: existing.fundedAmount } : { fundedAmount: null, pocketId: null }
        : {}),
    };
    return keepScheduledPeriod(existing, edited, payDaysOf(settings));
  }

  const headerLabel = existing
    ? t(isIncome ? 'form.editIncome' : 'form.editExpense')
    : t(isIncome ? 'form.newIncome' : 'form.newExpense');

  // The amount's own currency: symbol small and grey beside the figure.
  const sample = formatMoney(0, value.currency);
  const symbol = sample.replace(/[\d\s]/g, '');
  const symbolAfter = sample.trimEnd().endsWith(symbol);
  // A currency with cents is typed and shown as is: "12,99" (FIN-3). The main
  // one too (audit 2026-12-09, FIN-4, Root's D2 b): saved rounded, and it says so.
  const decimal = scaleOf(value.currency) > 1;
  const rounded = !isForeign && originalAmount !== null && amount !== null && originalAmount !== amount;
  const figure = !value.amountText ? '' : decimal ? shownTyped(value.amountText, value.currency) : formatMoney(Number(value.amountText), value.currency).replace(symbol, '').trim();
  const quick = quickCurrencyList(mainCurrency, quickCurrencies);

  const dialogRef = useDialogo(onCancel);

  // The pieces, shared by the phone sheet and the desktop dialog.
  const amountInput = (
    <input
      value={figure}
      onChange={(e) => setValue((v) => ({ ...v, amountText: decimal ? cleanTyped(unshownTyped(e.target.value, figure, v.currency), v.currency) : e.target.value.replace(/[^0-9]/g, '').slice(0, 12) }))}
      placeholder="0"
      // The device's own number keyboard (Root, 2026-10-19: no built-in keypad).
      inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint="next"
      autoFocus={!existing}
      aria-label={t('form.amount')}
      className="figures"
      // size=1: without it the input asks for ~20 characters of width and
      // the sizing grid around it (phone) can't shrink to the figure.
      size={1}
      style={{
        width: '100%', flex: wide ? 1 : undefined, ...(wide ? {} : { position: 'absolute' as const, inset: 0 }),
        minWidth: 0, border: 'none', background: 'none', outline: 'none',
        textAlign: wide ? 'left' : 'center', padding: 0,
        fontSize: wide ? 44 : 48, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: wide ? 1.1 : 1,
        color: !(amount && amount > 0) ? 'var(--text-faint)' : isIncome ? 'var(--positive-text)' : 'var(--text)',
      }}
    />
  );
  const symbolMark = (
    <span aria-hidden className="figures" style={{ fontSize: wide ? 'var(--fs-34)' : 'var(--fs-22)', fontWeight: 600, color: 'var(--text-faint)', marginTop: wide ? 0 : 7, lineHeight: 'normal', letterSpacing: '-0.035em' }}>{symbol}</span>
  );
  const amountField = (
    <label style={{ display: 'flex', alignItems: wide ? 'baseline' : 'flex-start', justifyContent: wide ? 'flex-start' : 'center', gap: wide ? 6 : 4, margin: wide ? 0 : '26px 0 0' }}>
      {!symbolAfter && symbolMark}
      {wide ? amountInput : (
        // As wide as the figure: a hidden copy of the text sizes the cell,
        // so the symbol sits right beside the number (a width in `ch` left
        // a gap, the digits being narrower than a `0`).
        <span style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
          <span
            aria-hidden
            className="figures"
            style={{ display: 'block', visibility: 'hidden', whiteSpace: 'pre', fontSize: 48, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1, padding: '0 1px' }}
          >
            {figure || '0'}
          </span>
          {amountInput}
        </span>
      )}
      {symbolAfter && symbolMark}
    </label>
  );


  // Equivalence in the main currency, at today's rate.
  const amountHint = carry ? (
    <p data-testid="carry-hint" style={{ margin: wide ? '6px 0 0' : '4px 0 0', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', textAlign: wide ? 'left' : 'center' }}>
      {t(carryTyped ? 'form.carryTyped' : 'form.carryAutomatic')}
      {carryTyped && existing?.carryManual && (
        <>
          {' '}
          <button
            type="button"
            onClick={() => { setCarryAuto(true); setValue((v) => ({ ...v, amountText: String(existing.amount) })); }}
            style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--accent)', fontWeight: 600, cursor: 'pointer', minHeight: 44 }}
          >
            {t('form.carryBackToAuto')}
          </button>
        </>
      )}
    </p>
  ) : isForeign ? (
    <FxLine fx={fx} amount={amount} main={mainCurrency} align={wide ? 'left' : 'center'} compact={!wide} />
  ) : rounded ? (
    <p data-testid="amount-rounded" style={{ margin: wide ? '6px 0 0' : '4px 0 0', fontSize: 'var(--text-sm)', color: 'var(--text-muted)', textAlign: wide ? 'left' : 'center' }}>
      {fill(t('form.savedAs'), { amount: formatMoney(amount!, mainCurrency) })}
    </p>
  ) : (
    // Keeps the line's height, so picking another currency doesn't push
    // the rest down.
    <div aria-hidden style={{ height: 16, marginTop: wide ? 6 : 4 }} />
  );
  const amountError = touched && (amount === null || amount <= 0) && <p style={errorText}>{t('transactions.enterValidAmount')}</p>;

  const conceptField = (
    <input
      id="tx-concepto"
      value={value.concept}
      onChange={(e) => setValue((v) => ({ ...v, concept: e.target.value }))}
      placeholder={t('form.conceptPlaceholder')}
      aria-label={t('form.concept')}
      style={wide ? {
        width: '100%', height: 44, padding: '0 12px', margin: '8px 0 0',
        borderRadius: 14, border: '1px solid var(--line-strong)', outline: 'none',
        background: 'var(--paper)', color: 'var(--text)', fontSize: 'var(--fs-15)', textAlign: 'left',
      } : {
        // Prototype 1a: just text, centred under the amount.
        width: '100%', margin: '4px 0 8px', padding: '6px 0', border: 'none', outline: 'none',
        background: 'none', color: 'var(--text)', fontSize: 'var(--fs-17)', textAlign: 'center',
      }}
    />
  );
  const conceptError = touched && !value.concept.trim() && <p style={errorText}>{t('transactions.writeWhatItIs')}</p>;

  // Recent-concept chips — only when NOT editing and there's history
  const recentChips = !existing && recents.length > 0 && (
    <FieldGroup label={t('form.useRecent')} id="tx-recientes" style={{ display: 'flex', gap: 8, overflowX: 'auto', overflowY: 'hidden', touchAction: 'pan-x', paddingBottom: 4, marginBottom: 12 }}>
      {recents.map((r) => {
        const cat = r.categoryId ? categories.find((c) => c.id === r.categoryId) : null;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => applyRecent(r)}
            style={{
              flex: 'none', display: 'flex', alignItems: 'center', gap: 6,
              minHeight: 34, padding: '0 12px', borderRadius: 999,
              border: '1px solid var(--line-strong)',
              background: 'transparent', color: 'var(--text)',
              fontSize: 'var(--text-sm)', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
            }}
          >
            {cat && <CategoryIcon icon={cat.icon} size={15} />}
            <span>{r.displayName}</span>
          </button>
        );
      })}
    </FieldGroup>
  );

  // Category chips: the active one wears its colour. On desktop they wrap.
  const categoryButtons = (
    <>
      {categories.filter((c) => c.kind === 'both' || c.kind === value.type).map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => setValue((v) => ({ ...v, categoryId: c.id }))}
          aria-pressed={value.categoryId === c.id}
          style={{
            flex: 'none', display: 'flex', alignItems: 'center', gap: 6,
            height: wide ? 34 : 36, padding: '0 12px 0 8px', borderRadius: 20,
            border: `1px solid ${value.categoryId === c.id ? categoryColor(c) : 'var(--line)'}`,
            background: value.categoryId === c.id ? `color-mix(in srgb, ${categoryColor(c)} 18%, var(--surface))` : 'var(--paper)',
            color: 'var(--text)',
            fontSize: 'var(--fs-13)', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
            transition: 'all var(--dur-fast) var(--ease-spring-out)',
          }}
        >
          <span style={{ display: 'flex', color: categoryColor(c) }}><CategoryIcon icon={c.icon} size={16} /></span>{c.name}
        </button>
      ))}
    </>
  );
  const categoryChips = wide ? (
    <>
      <DeskLabel id="tx-categoria">{t('form.category')}</DeskLabel>
      <div role="group" aria-labelledby="tx-categoria" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {categoryButtons}
      </div>
    </>
  ) : (
    <div
      role="group"
      aria-label={t('form.category')}
      className="noscroll"
      style={{ display: 'flex', gap: 6, overflowX: 'auto', overflowY: 'hidden', touchAction: 'pan-x', scrollbarWidth: 'none', margin: '0 -16px 12px', padding: '0 16px' }}
    >
      {categoryButtons}
    </div>
  );

  const cardCycleLine = isCredit && paymentPreview && installments === 1 && (
        <p style={{ margin: '0 0 10px', fontSize: wide ? 'var(--text-sm)' : 'var(--fs-12)', color: 'var(--q25-text)', fontWeight: wide ? 600 : 400, textAlign: wide ? 'left' : 'center' }}>
          {fill(t('form.cardCycle'), { cutoff: selectedMethod?.cutoffDay ?? 15, payment: shortDate(paymentPreview) })}
        </p>
  );


  const pickDate = (iso: string) => setValue((v) => ({ ...v, date: iso, markPaidNow: iso <= todayISO() }));
  const datePendingNote = value.date > todayISO() && !value.markPaidNow && (
    <p style={{ margin: '0 0 10px', fontSize: wide ? 'var(--text-sm)' : 'var(--fs-12)', color: 'var(--text-muted)', fontWeight: wide ? 600 : 400, textAlign: wide ? 'left' : 'center' }}>
      {t('form.datePendingNote')}
    </p>
  );

  // This transaction's reminder.
  const reminderField = <ReminderChips value={value.reminder} onChange={(reminder) => setValue((v) => ({ ...v, reminder }))} />;

  // Advanced: hidden, not removed. Open on its own when editing something
  // that already uses it.
  const moreOptions = (
    <MoreOptions startOpen={Boolean(existing && value.markPaidNow !== (existing.status === 'paid'))}>
      {/* Installment plan. Only on CREATE: editing a single installment
          does not re-split the purchase. */}
      {isCredit && !isIncome && !existing && (
        <>
          <Field label={t('form.installments')} htmlFor="tx-cuotas">
            <input
              id="tx-cuotas" type="number" inputMode="numeric" min={1} max={48}
              value={installments}
              onChange={(e) => setCuotas(Math.max(1, Math.min(48, Number(e.target.value) || 1)))}
              style={inputStyle}
            />
          </Field>

          {installments > 1 && (
            <>
              <Field label={isForeign ? t('form.installmentAmountIn').replace('{currency}', mainCurrency) : t('form.installmentAmount')} htmlFor="tx-valor-cuota">
                <input
                  id="tx-valor-cuota"
                  inputMode={scaleOf(mainCurrency) > 1 ? 'decimal' : 'numeric'}
                  value={installmentShown(installmentAmountText, mainCurrency)}
                  onChange={(e) => setValorCuotaTexto(installmentTyped(e.target.value, installmentShown(installmentAmountText, mainCurrency), mainCurrency))}
                  placeholder={installmentPreview ? formatMoney(installmentPreview[0]!.amount) : '$ 0'}
                  style={inputStyle}
                />
              </Field>
              <p style={{ margin: '-8px 0 14px', fontSize: 'var(--text-sm)', color: 'var(--text-faint)' }}>
                {installmentPreview
                  ? t('transactions.installmentRange')
                      .replace('{first}', shortDate(installmentPreview[0]!.cyclePaymentDate))
                      .replace('{last}', shortDateConAno(installmentPreview[installmentPreview.length - 1]!.cyclePaymentDate, installmentPreview[0]!.cyclePaymentDate))
                  : t('transactions.installmentInterestHint')}
              </p>
            </>
          )}
        </>
      )}

      {value.type === 'expense' && !existing?.sharedKind && (trips.length > 0 || tripId) && (
        <>
          <Field label={t('trips.trip')} htmlFor="tx-trip">
            <select id="tx-trip" value={tripId ?? ''} onChange={(e) => setTripId(e.target.value || null)} style={inputStyle}>
              <option value="">{t('trips.none')}</option>
              {trips.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          {tripId !== (existing?.tripId ?? null) && (
            <p style={{ margin: '-8px 0 14px', fontSize: 'var(--text-sm)', color: 'var(--text-faint)' }}>{t('trips.tagOnly')}</p>
          )}
        </>
      )}

      <button
        type="button"
        onClick={() => setValue((v) => ({ ...v, markPaidNow: !v.markPaidNow }))}
        aria-pressed={value.markPaidNow}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          minHeight: 'var(--tap)', padding: '0 4px', margin: '0 0 6px', background: 'none',
          border: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: 'var(--text-base)',
        }}
      >
        <span>{isIncome ? t('form.alreadyReceived') : isCredit ? t('form.statementAlreadyPaid') : t('form.alreadyPaid')}</span>
        <span
          aria-hidden
          style={{
            width: 44, height: 26, borderRadius: 999, background: value.markPaidNow ? 'var(--positive)' : 'var(--surface-sunken)',
            border: '1px solid var(--line)', position: 'relative', transition: 'background var(--dur-fast)',
          }}
        >
          <span style={{
            position: 'absolute', top: 2, left: value.markPaidNow ? 21 : 2, width: 20, height: 20,
            borderRadius: 10, background: 'var(--knob)', boxShadow: '0 1px 3px rgb(0 0 0/.3)', transition: 'left var(--dur-fast) var(--ease-spring-out)',
          }} />
        </span>
      </button>
    </MoreOptions>
  );

  const sharedGroupName = useLiveQuery(async () => {
    if (!existing?.sharedGroupId) return null;
    const row = await db.shared.get('snapshot');
    return row?.data.groups.find((g) => g.id === existing.sharedGroupId)?.name ?? '';
  }, [existing?.sharedGroupId]);
  const activeShared = useActiveSharedGroups();
  // Left that account: the row is only the user's now, deleted here.
  const ownShared = !!existing?.sharedKind && canDeleteHere(existing, activeShared);
  const sharedLine = existing?.sharedKind && (
    <p data-testid="tx-shared-note" style={{ margin: '14px 0 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
      {ownShared ? t('shared.fromLeftAccount') : (
        <>
          {fill(t('shared.fromShared'), { group: sharedGroupName ?? '' })}{' '}
          <Link to={`/compartidas/${existing.sharedGroupId}`} onClick={onCancel} style={{ color: 'var(--q10-text)', fontWeight: 600 }}>
            {t('shared.openAccount')}
          </Link>
        </>
      )}
    </p>
  );

  // What arrived on its own says where from (BANDEJA.md): "Origen: SMS Bancolombia".
  const sourceLine = existing?.source && (
    <p style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '14px 0 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
      <ArrivedAloneMark />
      {fill(t('inbox.origin'), { source: [t(`inbox.src.${existing.source}`), existing.sourceLabel].filter(Boolean).join(' ') })}
    </p>
  );

  // "Sale la plata" (Root, 2026-12-08): when the money leaves, and the door to move it.
  // Already paid: the money left, so it shows the day without the door
  // (audit 2026-12-09, D4 a). Income "entra" (FE-2).
  const paidStill = !!existing && existing.status === 'paid' && !existing.sharedGroupId && !existing.sharedKind;
  const moneyRow = existing && (onMove || paidStill) && (() => {
    const day = chargeDate(existing);
    const period = calculatePeriod(day, payDaysOf(settings));
    const income = existing.type === 'income';
    const label = existing.status === 'paid'
      ? t(income ? 'move.moneyEntered' : 'move.moneyLeft')
      : t(income ? 'move.moneyEnters' : 'move.moneyLeaves');
    const Tag = onMove ? 'button' : 'div';
    return (
      <Tag
        {...(onMove ? { type: 'button' as const, onClick: handleMove } : {})}
        data-testid="money-leaves"
        style={{
          // Texto grande in 360 px: the value drops under the label instead of breaking it (FE-7).
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 10, rowGap: 2, width: '100%', minHeight: 48, marginTop: 14,
          padding: '8px 14px', borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--surface)', color: 'var(--text)',
          fontFamily: 'inherit', fontSize: 'var(--fs-15)', textAlign: 'left', boxSizing: 'border-box', cursor: onMove ? 'pointer' : 'default',
        }}
      >
        <span style={{ textAlign: 'left' }}>{label}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto', color: onMove ? 'var(--q10-text)' : 'var(--text-muted)', fontWeight: 600 }}>
          {shortDay(day)} · {periodGroupLabel(normalizePayDays(payDaysOf(settings)), period.index, period.key)}
          {onMove && <IconChevronRight size={16} stroke={2} aria-hidden />}
        </span>
      </Tag>
    );
  })();

  const originLine = <>{moneyRow}{sourceLine}{sharedLine}</>;

  // A shared account's rows are deleted (or copied) from the account, not
  // here; once the user left it, they can delete theirs (never copy it).
  const editActions = existing && (!existing.sharedKind || ownShared) && (
    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
      {onDuplicate && !existing.sharedKind && (
        <button type="button" onClick={onDuplicate} style={secondaryButtonStyle}>{t('action.duplicate')}</button>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} style={{ ...secondaryButtonStyle, color: 'var(--danger-text)' }}>
          {t('action.delete')}
        </button>
      )}
    </div>
  );

  const saveButtonStyle: React.CSSProperties = {
    border: 'none', fontWeight: 600, cursor: canSave ? 'pointer' : 'not-allowed',
    background: canSave ? 'var(--action)' : 'var(--surface-sunken)',
    color: canSave ? 'var(--on-action)' : 'var(--text-faint)',
    transition: 'background var(--dur-fast) var(--ease-spring-out)',
  };

  if (wide) {
    return (
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={existing ? t('form.dialogEdit') : t('form.dialogAdd')}
        className="dialog-wide"
        style={{
          position: 'fixed', inset: 0, background: 'color-mix(in srgb, black 55%, transparent)',
          display: 'grid', placeItems: 'center', padding: 24, zIndex: 50,
          animation: 'fadeIn var(--dur-fast) var(--ease-spring-out)',
        }}
        onClick={onCancel}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%', maxWidth: 780, maxHeight: 'calc(100dvh - 48px)', overflowY: 'auto',
            background: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: 20,
            padding: '24px 26px', boxShadow: 'var(--shadow-3)',
            animation: 'dialogIn var(--dur-med) var(--ease-spring-out)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <h2 style={{ flex: 1, margin: 0, fontSize: 'var(--fs-22)', fontWeight: 600, color: isIncome ? 'var(--positive-text)' : 'var(--text)' }}>
              {headerLabel}
            </h2>
            {!existing && (
              <div style={{ width: onRecurring ? 360 : 240 }}>
                <Segmented
                  size="s"
                  label={t('desk.formType')}
                  value={value.type}
                  onChange={(next) => {
                    if (next === 'recurring') onRecurring?.();
                    else switchType(next);
                  }}
                  options={[
                    { value: 'expense', label: t('desk.typeExpense') },
                    { value: 'income', label: t('desk.typeIncome') },
                    ...(onRecurring ? [{ value: 'recurring' as const, label: t('desk.typeRecurring') }] : []),
                  ] as Array<{ value: TransactionType | 'recurring'; label: string }>}
                />
              </div>
            )}
            <button
              type="button"
              onClick={onCancel}
              aria-label={t('action.close')}
              style={{
                width: 34, height: 34, borderRadius: 999, border: 'none', flex: 'none', cursor: 'pointer',
                background: 'var(--surface-sunken)', color: 'var(--text-muted)', display: 'grid', placeItems: 'center',
              }}
            >
              <IconX size={17} stroke={2} aria-hidden />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 290px', gap: 28, marginTop: 18 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ borderBottom: '1px solid var(--line-strong)', paddingBottom: 6 }}>{amountField}</div>
              {amountHint}
              {amountError}
              {conceptField}
              {conceptError}
              {recentChips}
              {/* Each block under a small label (prototype 2a). */}
              <DeskLabel>{t('form.currency')}</DeskLabel>
              <CurrencyChips value={value.currency} quick={quick} onChange={pickCurrency} align="start" />
              {categoryChips}
              <DeskLabel>{t('form.paymentMethod')}</DeskLabel>
              <div style={{ width: 360, maxWidth: '100%' }}>
                <MethodPicker
                  inset
                  methods={availableMethods}
                  value={value.paymentMethodId}
                  onChange={(id) => void pickMethod(id)}
                />
              </div>
              {cardCycleLine}
              <DeskLabel>{t('form.reminder')}</DeskLabel>
              <ReminderChips value={value.reminder} onChange={(reminder) => setValue((v) => ({ ...v, reminder }))} wrap />
              <div style={{ marginTop: 12 }}>{moreOptions}</div>
              {originLine}
              {editActions}
            </div>
            <div>
              <p style={{ margin: '0 0 8px', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)' }}>
                {fill(t('desk.dateOf'), { date: relativeDayLabel(value.date, todayISO(), t) })}
              </p>
              <MiniCalendar value={value.date} today={todayISO()} onChange={pickDate} />
              {datePendingNote}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
            <button
              type="button"
              onClick={onCancel}
              style={{
                height: 42, padding: '0 18px', borderRadius: 14, border: '1px solid var(--line-strong)',
                background: 'none', color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer',
              }}
            >
              {t('action.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!canSave}
              style={{ ...saveButtonStyle, height: 42, padding: '0 22px', borderRadius: 14, fontSize: 'var(--fs-15)' }}
            >
              {t('action.save')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Sheet
      label={existing ? t('form.dialogEdit') : t('form.dialogAdd')}
      onClose={onCancel}
      zIndex={50}
      handleGap={8}
      padding="10px 18px calc(var(--safe-bottom) + 20px)"
    >

        {/* 1. Cancelar · title · Guardar */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center' }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              justifySelf: 'start', minHeight: 'var(--tap)', padding: 0, border: 'none', background: 'none',
              color: 'var(--q10-text)', fontSize: 'var(--fs-17)', cursor: 'pointer',
            }}
          >
            {t('action.cancel')}
          </button>
          <span style={{ fontSize: 'var(--fs-17)', fontWeight: 600, color: 'var(--text)' }}>
            {headerLabel}
          </span>
          {editActions ? (
            <button
              type="button"
              aria-label={t('inbox.more')}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="hit"
              style={{
                justifySelf: 'end', width: 34, height: 34, borderRadius: 999, border: 'none', cursor: 'pointer',
                background: 'var(--surface-sunken)', color: 'var(--text)', display: 'grid', placeItems: 'center',
              }}
            >
              <IconDots size={18} stroke={2} aria-hidden />
            </button>
          ) : <span />}
        </div>
        {menuOpen && editActions}

        {/* 2. The big amount IS the field, its currency's symbol small and
            grey beside it; under it the equivalence and the concept. */}
        <div style={{ textAlign: 'center', paddingBottom: 8 }}>
          {amountField}
          {amountHint}
          {conceptField}
        </div>
        {amountError}
        {conceptError}
        {recentChips}

        <div style={{ marginTop: 6 }}>
          {/* 3. Currency (a chip further down when editing), 4. category. */}
          {!existing && <CurrencyChips value={value.currency} quick={quick} onChange={pickCurrency} />}
          {categoryChips}

          {/* 5. Method and date on one row. The date is a chip ("Hoy",
              "Ayer", "3 Oct") that opens a month grid in the sheet. A past
              date means it already happened (paid/received); a future one
              stays pending. The pay period still comes from the date. */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', marginBottom: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <MethodPicker
                inset
                methods={availableMethods}
                value={value.paymentMethodId}
                onChange={(id) => void pickMethod(id)}
              />
            </div>
            <button
              type="button"
              onClick={() => setDateOpen((o) => !o)}
              aria-expanded={dateOpen}
              aria-label={fill(t('form.chooseDate'), { date: dateLabel(value.date, t, 'long') })}
              style={{
                flex: 'none', display: 'flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 12px',
                borderRadius: 14, cursor: 'pointer', fontSize: 'var(--fs-13)', fontWeight: 600, alignSelf: 'flex-start',
                border: `1px solid ${dateOpen ? 'var(--q10)' : 'transparent'}`,
                background: dateOpen ? 'var(--q10-soft)' : 'var(--paper)', color: 'var(--text)',
              }}
            >
              <IconCalendar size={15} stroke={2} aria-hidden />
              {relativeDayLabel(value.date, todayISO(), t)}
            </button>
          </div>
          {cardCycleLine}
          {dateOpen && <MiniCalendar value={value.date} today={todayISO()} onChange={pickDate} />}
          {datePendingNote}
        </div>

        {/* 6. This transaction's reminder; editing, it and the currency are two chips. */}
        {existing ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
              <button type="button" aria-expanded={fold === 'reminder'} onClick={() => setFold(fold === 'reminder' ? null : 'reminder')} style={foldChip(fold === 'reminder')}>
                <IconBell size={15} stroke={2} aria-hidden style={{ color: 'var(--text-faint)' }} />
                {t('form.reminder')}
                <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
                  · {t(value.reminder == null ? 'reminder.general' : value.reminder === 'none' ? 'reminder.none' : 'reminder.own')}
                </span>
              </button>
              <button type="button" aria-expanded={fold === 'currency'} aria-label={`${t('form.currency')}: ${value.currency}`} onClick={() => setFold(fold === 'currency' ? null : 'currency')} style={foldChip(fold === 'currency')}>
                <span aria-hidden>{CURRENCIES.find((c) => c.code === value.currency)?.flag}</span>{value.currency}
              </button>
            </div>
            {fold === 'reminder' && <div style={{ marginTop: 10 }}>{reminderField}</div>}
            {fold === 'currency' && <div style={{ marginTop: 10 }}><CurrencyChips value={value.currency} quick={quick} onChange={pickCurrency} align="start" /></div>}
          </>
        ) : <div style={{ marginTop: 18 }}>{reminderField}</div>}

        {/* 8. Advanced options, folded. */}
        <div style={{ marginTop: 12 }}>{moreOptions}</div>

        {originLine}

        {/* Guardar always at the bottom, under the thumb, creating or editing. */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSave}
          style={{ ...saveButtonStyle, width: '100%', height: 50, borderRadius: 14, fontSize: 'var(--fs-17)', marginTop: 14 }}
        >
          {t('action.save')}
        </button>
    </Sheet>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', minHeight: 'var(--tap)', padding: '0 12px', marginBottom: 14,
  borderRadius: 'var(--radius-s)', border: '1px solid var(--line-strong)',
  background: 'var(--surface)', color: 'var(--text)', fontSize: 'var(--fs-17)',
};
const errorText: React.CSSProperties = { margin: '-10px 0 10px', fontSize: 'var(--text-xs)', color: 'var(--danger-text)' };

function foldChip(open: boolean): React.CSSProperties {
  return {
    height: 32, padding: '0 11px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer',
    border: `1px solid ${open ? 'var(--q10)' : 'var(--line-strong)'}`, background: open ? 'var(--q10-soft)' : 'var(--surface)',
    fontWeight: 600, fontSize: 'var(--fs-13)', color: 'var(--text)', whiteSpace: 'nowrap',
  };
}

const secondaryButtonStyle: React.CSSProperties = {
  flex: 1, minHeight: 44, borderRadius: 'var(--radius-s)', border: '1px solid var(--line-strong)',
  background: 'var(--surface)', color: 'var(--text)', fontWeight: 600, cursor: 'pointer',
  fontSize: 'var(--text-base)',
};

/** A block's small label in the desktop form (prototype 2a: "Moneda", "Categoría"…). */
function DeskLabel({ children, id }: { children: React.ReactNode; id?: string }) {
  return <div id={id} style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)', margin: '16px 0 8px' }}>{children}</div>;
}

/** "≈ $ 80.000 COP · tasa de hoy 4.016" — read-only: the rate is fetched. */
export function FxLine({ fx, amount, main, align = 'center', compact = false }: {
  fx: ReturnType<typeof useFxRate>; amount: number | null; main: string; align?: 'center' | 'left';
  /** Under the phone sheet's amount: 12px, one fixed-height line. */
  compact?: boolean;
}) {
  const t = useT();
  let text: string;
  if (fx.status === 'loading') text = t('form.fxLoading');
  else if (fx.status === 'unavailable') text = t('form.fxUnavailable');
  else if (fx.status === 'ready') {
    const approx = amount !== null ? `${fill(t('form.fxApprox'), { amount: formatMoney(amount, main), main })} · ` : '';
    const rate = formatRate(fx.rate);
    text = approx + (!fx.fetchedOn
      ? fill(t('form.fxSavedRate'), { rate })
      : fx.stale
        ? fill(t('form.fxRateOn'), { rate, date: dateLabel(fx.fetchedOn, t, 'short') })
        : fill(t('form.fxTodayRate'), { rate }));
  } else text = '';
  return (
    <p
      role="status"
      className="figures"
      style={{
        margin: compact ? '4px 0 0' : '0 0 10px', textAlign: align, fontSize: compact ? 'var(--fs-12)' : 'var(--text-sm)',
        minHeight: compact ? 16 : undefined,
        color: fx.status === 'unavailable' ? 'var(--danger-text)' : 'var(--text-muted)',
      }}
    >
      {text}
    </p>
  );
}

/** What a shared account's row keeps from the account, whatever the form says. */
function sharedLocked(t: Transaction): Partial<Transaction> {
  return {
    type: t.type, concept: t.concept, amount: t.amount, date: t.date,
    currency: t.currency, originalAmount: t.originalAmount, fxRate: t.fxRate,
    sharedKind: t.sharedKind, sharedGroupId: t.sharedGroupId,
    sharedExpenseId: t.sharedExpenseId, sharedSettlementId: t.sharedSettlementId,
  };
}
