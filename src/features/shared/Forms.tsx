/**
 * The four forms of a shared account (prototype 1a; 6a's centred dialogs):
 * new account, invite, new expense and settle. Each one is a FormShell: on
 * the phone a full screen with the CTA pinned at the bottom, on desktop a
 * centred dialog with Cancelar + CTA at the bottom right (Esc or a click
 * outside closes it).
 */
import { useMemo, useState, type ReactNode } from 'react';
import { IconCalendar } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatMoney } from '@/domain/money/format';
import { pairBalance } from '@/domain/shared/balance';
import { simplifiedPair } from '@/domain/shared/simplify';
import { cleanTyped, parseTyped, scaleOf, sharedMoney, toUnits } from '@/domain/shared/money';
import { checkSplit, computeShares, initExact, initPct } from '@/domain/shared/split';
import {
  GROUP_TYPES, SETTLE_METHODS, SHARED_FREQUENCIES, type SettleMethod, type SharedExpense, type SharedFrequency, type SharedGroup, type SharedGroupType,
  type SharedSnapshot, type SplitMode,
} from '@/domain/shared/types';
import type { Category } from '@/domain/types';
import { addExpense, createGroup, editExpense, settle } from '@/data/supabase/shared';
import { memberName } from '@/data/sync/shared';
import { db } from '@/data/db';
import { withDefaults } from '@/data/local/localRepository';
import { ChipRow } from '@/components/ui/ChipRow';
import { CurrencyChips } from '@/components/ui/CurrencyChips';
import { convert, quickCurrencyList } from '@/lib/currencies';
import { useFxRate } from '@/lib/fxRates';
import { FxLine } from '@/features/transactions/TransactionForm';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { dateLabel, fill } from '@/lib/dateLabels';
import { MiniCalendar, relativeDayLabel } from '@/components/ui/MiniCalendar';
import { todayISO } from '@/lib/todayISO';
import { showToast } from '@/components/ui/Toast';
import { useDialogo } from '@/components/ui/useDialogo';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import {
  Avatar, card, categoryLook, CheckCircle, Chip, ghostButton, inputStyle, memberColor, primaryButton, SectionLabel,
  Segmented, Stepper, SvgIcon, TextButton, TYPE_LOOK,
} from './ui';
import { copyInviteLink, nameIn } from './GroupParts';
import { displayLink, inviteLink, useSharedAction } from './useShared';
import { MyPayInfo, PayInfoLine } from './PayInfo';

type Layout = 'phone' | 'desktop';

export function FormShell({ layout, title, subtitle, width, cta, onClose, children }: {
  layout: Layout; title: string; subtitle?: string; width: number;
  cta: { label: string; onClick: () => void; enabled: boolean };
  onClose: () => void; children: ReactNode;
}) {
  const t = useT();
  const ref = useDialogo<HTMLDivElement>(onClose, layout === 'desktop');
  if (layout === 'phone') {
    return (
      <>
        <h1 style={{ margin: '4px 0 2px', fontSize: 26, fontWeight: 700, letterSpacing: '-0.025em' }}>{title}</h1>
        {subtitle && <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>{subtitle}</p>}
        {children}
        <div
          style={{
            position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 2, padding: '14px 20px calc(var(--safe-bottom) + 20px)',
            background: 'linear-gradient(transparent, var(--paper) 26%)',
          }}
        >
          <button
            type="button"
            onClick={cta.onClick}
            disabled={!cta.enabled}
            style={{ ...primaryButton(cta.enabled), width: '100%', maxWidth: 560, display: 'block', margin: '0 auto' }}
          >
            {cta.label}
          </button>
        </div>
      </>
    );
  }
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="dialog-wide"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.55)', display: 'grid', placeItems: 'center', padding: 24 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width, maxWidth: '100%', maxHeight: 'calc(100dvh - 48px)', overflowY: 'auto', boxSizing: 'border-box',
          background: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: 24, padding: '22px 24px',
          boxShadow: 'var(--shadow-3)', animation: 'dialogIn var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontWeight: 700, fontSize: 20 }}>{title}</span>
            {subtitle && <span style={{ display: 'block', fontSize: 13, color: 'var(--text-muted)' }}>{subtitle}</span>}
          </span>
          <button type="button" aria-label={t('shared.close')} onClick={onClose} style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: 'var(--surface-sunken)', color: 'var(--text-muted)', cursor: 'pointer' }}>✕</button>
        </div>
        {children}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onClose} style={ghostButton}>{t('shared.cancel')}</button>
          <button type="button" onClick={cta.onClick} disabled={!cta.enabled} style={{ ...primaryButton(cta.enabled), minHeight: 42, padding: '0 22px', fontSize: 14, borderRadius: 12 }}>
            {cta.label}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The phone puts these on the page; desktop on --paper inside the dialog's --surface. */
function fieldBg(layout: Layout) {
  return layout === 'desktop' ? 'var(--paper)' : 'var(--surface)';
}

// ── Nueva cuenta ───────────────────────────────────────────────────────

export function NewGroupForm({ layout, snapshot, currency, myName, onClose, onCreated }: {
  layout: Layout; snapshot: SharedSnapshot; currency: string; myName: string;
  onClose: () => void; onCreated: (groupId: string) => void;
}) {
  const t = useT();
  const { busy, run } = useSharedAction();
  const [name, setName] = useState('');
  const [type, setType] = useState<SharedGroupType>('viaje');
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  // People you already share an account with: there's no user directory.
  const contacts = useMemo(() => {
    const seen = new Map<string, { userId: string; name: string; color: string }>();
    for (const g of snapshot.groups) {
      for (const m of g.members) {
        if (m.id === g.meId || !m.userId || m.status !== 'active' || seen.has(m.userId)) continue;
        seen.set(m.userId, { userId: m.userId, name: m.displayName, color: memberColor(g, m.id) });
      }
    }
    return [...seen.values()];
  }, [snapshot.groups]);

  const create = async () => {
    if (!name.trim() || busy) return;
    const id = await run(() => createGroup({
      name: name.trim(), type, currency, displayName: myName,
      contacts: Object.keys(picked).filter((k) => picked[k]),
    }));
    if (!id) return;
    showToast(t('shared.created'));
    onCreated(id);
  };

  const desk = layout === 'desktop';
  return (
    <FormShell
      layout={layout}
      title={t('shared.newAccount')}
      width={560}
      onClose={onClose}
      cta={{ label: t('shared.create'), onClick: () => void create(), enabled: !!name.trim() && !busy }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value.slice(0, 60))}
        placeholder={t('shared.namePlaceholder')}
        aria-label={t('shared.accountName')}
        style={{ ...inputStyle, marginTop: 16, background: fieldBg(layout) }}
      />
      <SectionLabel>{t('shared.type')}</SectionLabel>
      {desk ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {GROUP_TYPES.map((k) => (
            <Chip key={k} on={type === k} onClick={() => setType(k)}>
              <span style={{ width: 26, height: 26, display: 'grid', placeItems: 'center', color: TYPE_LOOK[k].color }}>
                <CategoryIcon icon={TYPE_LOOK[k].icon} size={16} stroke={2} />
              </span>
              {t(`shared.type.${k}` as TextKey)}
            </Chip>
          ))}
        </div>
      ) : (
        // The phone keeps them on one line (Índigo §0).
        <div style={{ margin: '0 -20px' }}>
          <ChipRow<SharedGroupType>
            items={GROUP_TYPES}
            keyOf={(k) => k}
            selected={type}
            onSelect={setType}
            ariaLabel={t('shared.type')}
            renderChip={(k) => (
              <><span style={{ display: 'flex', color: TYPE_LOOK[k].color }}><CategoryIcon icon={TYPE_LOOK[k].icon} size={15} stroke={2} /></span>{t(`shared.type.${k}` as TextKey)}</>
            )}
          />
        </div>
      )}
      <SectionLabel>{t('shared.addPeople')}</SectionLabel>
      {contacts.length === 0 ? (
        <p style={{ margin: '0 4px', fontSize: 13, color: 'var(--text-faint)' }}>{t('shared.noContacts')}</p>
      ) : (
        <div style={desk ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 } : card}>
          {contacts.map((c, i) => {
            const on = !!picked[c.userId];
            return (
              <button
                key={c.userId}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => setPicked({ ...picked, [c.userId]: !on })}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: desk ? 10 : 12, padding: desk ? '8px 10px' : '10px 14px', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
                  ...(desk ? { borderRadius: 12, border: '1px solid var(--line)', background: 'var(--paper)' } : { border: 'none', borderTop: i ? '1px solid var(--line)' : 'none', background: 'none' }),
                }}
              >
                <Avatar name={c.name} color={c.color} size={desk ? 28 : 34} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: desk ? 14 : 15, fontWeight: 500 }}>{c.name}</span>
                  {!desk && <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{t('shared.usesStepUp')}</span>}
                </span>
                <CheckCircle on={on} label={c.name} />
              </button>
            );
          })}
        </div>
      )}
      <p style={{ margin: '12px 4px 0', fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('shared.privacyNote')}</p>
    </FormShell>
  );
}

// ── Invitar ────────────────────────────────────────────────────────────

export function InviteForm({ layout, group, onClose, onDone }: {
  layout: Layout; group: SharedGroup; onClose: () => void; onDone: () => void;
}) {
  const t = useT();
  const link = inviteLink(group.inviteCode);
  const pending = group.members.filter((m) => m.status === 'pending');
  const desk = layout === 'desktop';

  const copy = () => {
    void navigator.clipboard?.writeText(link).then(() => showToast(t('shared.copied')), () => showToast(link));
  };
  const whatsapp = () => {
    const text = encodeURIComponent(fill(t('shared.whatsappText'), { group: group.name, link }));
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener');
  };
  return (
    <FormShell
      layout={layout}
      title={t('shared.inviteFriends')}
      subtitle={group.name}
      width={520}
      onClose={onClose}
      cta={{ label: t('shared.done'), onClick: onDone, enabled: true }}
    >
      <SectionLabel>{t('shared.inviteLink')}</SectionLabel>
      {desk ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', minHeight: 44, padding: '0 14px', borderRadius: 12, background: 'var(--paper)', fontSize: 15, fontWeight: 600, minWidth: 0 }}>
            <span data-testid="invite-link" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayLink(link)}</span>
          </div>
          <button type="button" onClick={copy} style={{ ...ghostButton, minHeight: 44, color: 'var(--q10-text)', fontWeight: 700 }}>{t('shared.copy')}</button>
          <button type="button" onClick={whatsapp} style={{ minHeight: 44, padding: '0 16px', borderRadius: 12, border: 'none', background: 'var(--whatsapp)', color: 'var(--on-whatsapp)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>{t('shared.whatsappShort')}</button>
        </div>
      ) : (
        <div style={{ ...card, overflow: 'visible', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 46, padding: '0 14px', borderRadius: 12, background: 'var(--paper)', fontSize: 15, fontWeight: 600 }}>
            <span data-testid="invite-link" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayLink(link)}</span>
            <TextButton onClick={copy}>{t('shared.copy')}</TextButton>
          </div>
          <button type="button" onClick={whatsapp} style={{ minHeight: 44, borderRadius: 12, border: 'none', background: 'var(--whatsapp)', color: 'var(--on-whatsapp)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>{t('shared.whatsapp')}</button>
        </div>
      )}
      {/* People invited from "Agregar personas" who haven't answered yet. */}
      {pending.length > 0 && <SectionLabel>{t('shared.pending')}</SectionLabel>}
      {pending.length > 0 && <div style={{ ...card, background: desk ? 'var(--paper)' : 'var(--surface)', border: desk ? 'none' : card.border }}>
        {pending.map((m, i) => (
          <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
            <Avatar name={m.displayName} color={memberColor(group, m.id)} size={desk ? 30 : 34} />
            <span style={{ flex: 1, minWidth: 0, fontSize: desk ? 14 : 15, overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.displayName}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--q25-text)' }}>{t('shared.pendingOne')}</span>
            <TextButton onClick={() => copyInviteLink(group, t)}>{t('shared.copyLink')}</TextButton>
          </div>
        ))}
      </div>}
      <p style={{ margin: '12px 4px 0', fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('shared.whatTheySee')}</p>
    </FormShell>
  );
}

// ── Nuevo gasto ────────────────────────────────────────────────────────

/**
 * What a shared expense stores for one of the user's categories: the key of
 * the seeded one it is (a custom one counts as "otros"), and its name, so
 * each member files it under their category with that name if they have it.
 */
export function sharedCategory(c: Pick<Category, 'id' | 'name'>): { key: string; name: string } {
  const m = /^cat-([a-z_]{1,30})$/.exec(c.id);
  return { key: m ? m[1]! : 'otros', name: c.name.trim().slice(0, 40) };
}

/** What the amount field shows for a saved amount (smallest units): "80000", "20.5". */
function typedOf(amount: number, currency: string): string {
  const scale = scaleOf(currency);
  if (scale === 1) return String(amount);
  return amount % scale === 0 ? String(amount / scale) : (amount / scale).toFixed(2);
}

/**
 * New expense, or `expense` to edit one its creator wrote down (migration
 * 0032): the same form, filled in, without the repeat (the rule stays).
 */
export function ExpenseForm({ layout, group, expense, onClose, onSaved }: {
  layout: Layout; group: SharedGroup; expense?: SharedExpense; onClose: () => void; onSaved: () => void;
}) {
  const editing = expense ?? null;
  const t = useT();
  const { busy, run } = useSharedAction();
  const categories = useLiveQuery(
    () => db.categories.toArray().then((all) => all
      .filter((c) => !c.isArchived && c.kind !== 'income')
      .sort((a, b) => a.sortOrder - b.sortOrder)),
    [],
  );
  const settings = useLiveQuery(() => db.settings.get('singleton').then(withDefaults), []);
  const members = group.members.filter((m) => m.status !== 'left');
  const allIds = members.map((m) => m.id);
  const [amountText, setAmountText] = useState(() => (editing ? typedOf(editing.amount, editing.currency) : ''));
  const [concept, setConcept] = useState(editing?.concept ?? '');
  const [catPick, setCat] = useState<string | null>(null);
  const [currency, setCurrency] = useState(editing?.currency ?? group.currency);
  const [repeat, setRepeat] = useState<SharedFrequency | 'none'>('none');
  // The phone tucks the currencies behind "COP ▾" (Índigo §4).
  const [curOpen, setCurOpen] = useState(false);
  // The day it happened: today unless they pick another. Its share lands
  // in the pay period of that day, like any dated transaction.
  const [date, setDate] = useState(() => editing?.date ?? todayISO());
  const [dateOpen, setDateOpen] = useState(false);
  const [payer, setPayer] = useState(editing?.paidBy ?? group.meId);
  const [mode, setMode] = useState<SplitMode>(editing?.splitMode ?? 'equal');
  const [incl, setIncl] = useState<Record<string, boolean>>(() => Object.fromEntries(members.map((m) => [
    m.id, editing ? editing.splits.some((x) => x.memberId === m.id) : m.status === 'active',
  ])));
  const ids = allIds.filter((id) => incl[id]);
  // The expense stays in the currency it's typed in (20 USD split in two
  // is 10 USD each); only each member's own transactions convert it to
  // their main currency. The line under the amount shows what it comes to.
  // In the currency's smallest unit: cents for dollars (shared/money.ts).
  const amount = parseTyped(amountText, currency);
  const scale = scaleOf(currency);
  const exactRound = scale === 1 ? 1000 : scale;
  const main = settings?.currency ?? group.currency;
  const fx = useFxRate(currency, main);
  const rate = fx.status === 'same' ? 1 : fx.status === 'ready' ? fx.rate : null;
  const foreign = currency !== main;
  const [pct, setPct] = useState<Record<string, number>>(() => (editing?.splitMode === 'pct'
    ? Object.fromEntries(editing.splits.map((x) => [x.memberId, x.pct ?? 0]))
    : initPct(ids)));
  const [exact, setExact] = useState<Record<string, number>>(() => (editing
    ? Object.fromEntries(editing.splits.map((x) => [x.memberId, x.amount]))
    : {}));
  // The exact amounts start even for every new total, also when it changes
  // because the rate arrived or the currency did (an edit keeps its own).
  const [exactFor, setExactFor] = useState(editing?.amount ?? 0);
  if (exactFor !== amount) {
    setExactFor(amount);
    setExact(initExact(amount, ids, exactRound));
  }

  // An edit starts on the category it was saved with: by name, else by key.
  const savedName = editing?.categoryName?.trim().toLocaleLowerCase();
  const cat = categories?.find((c) => c.id === catPick)
    ?? (editing ? categories?.find((c) => !!savedName && c.name.trim().toLocaleLowerCase() === savedName)
      ?? categories?.find((c) => c.id === `cat-${editing.categoryKey}`) : undefined)
    ?? categories?.find((c) => c.id === 'cat-alimentacion') ?? categories?.[0] ?? null;
  const catName = cat?.name ?? categoryLook('otros').defaultName;
  const shares = computeShares(mode, amount, ids, { payer, pct, exact });
  const check = checkSplit({ mode, amount, ids, concept, pct, exact });
  const money = (n: number) => sharedMoney(n, currency);
  // The exact amounts move by 10.000 pesos, or by one dollar.
  const exactStep = scale === 1 ? 10_000 : scale;

  const onAmount = (raw: string) => {
    setAmountText(cleanTyped(raw, currency));
  };
  const pickCurrency = (c: string) => {
    setCurrency(c);
    setAmountText((text) => cleanTyped(text, c));
  };
  const toggle = (id: string) => {
    const next = { ...incl, [id]: !incl[id] };
    const nids = allIds.filter((x) => next[x]);
    setIncl(next);
    setPct(initPct(nids));
    setExact(initExact(amount, nids, exactRound));
  };
  const changeMode = (m: SplitMode) => {
    setMode(m);
    setPct(initPct(ids));
    setExact(initExact(amount, ids, exactRound));
  };

  const statusText = (() => {
    const s = check.status;
    switch (s.kind) {
      case 'noAmount': return t('shared.status.noAmount');
      case 'noPeople': return t('shared.status.noPeople');
      case 'noConcept': return t('shared.status.noConcept');
      case 'pctMissing': return fill(t('shared.status.pctMissing'), { n: s.value });
      case 'pctOver': return fill(t('shared.status.pctOver'), { n: s.value });
      case 'pctOk': return t('shared.status.pctOk');
      case 'exactMissing': return fill(t('shared.status.exactMissing'), { amount: money(s.value) });
      case 'exactOver': return fill(t('shared.status.exactOver'), { amount: money(s.value) });
      case 'exactOk': return t('shared.status.exactOk');
      case 'each': return ids.length ? fill(t('shared.status.each'), { amount: money(s.value) }) : '';
    }
  })();
  const statusColor = check.tone === 'ok' ? 'var(--positive-text)' : check.tone === 'warn' ? 'var(--q25-text)' : 'var(--text-muted)';
  const mine = shares[group.meId] ?? 0;
  const lent = payer === group.meId ? amount - mine : 0;
  const effect = !amount ? t('shared.effect.empty')
    : (mine ? fill(t('shared.effect.mine'), { amount: money(mine), category: catName }) : t('shared.effect.none'))
      + (lent > 0 ? fill(t('shared.effect.lent'), { amount: money(lent) }) : '')
      + (repeat !== 'none' ? ` ${t('shared.repeatNote')}` : '');

  const save = async () => {
    if (!check.valid || busy || !amount) return;
    const category = cat ? sharedCategory(cat) : { key: 'otros', name: '' };
    const splits = ids.map((m) => ({ memberId: m, amount: shares[m] ?? 0, ...(mode === 'pct' ? { pct: pct[m] ?? 0 } : {}) }));
    if (editing) {
      const done = await run(() => editExpense({
        expenseId: editing.id, concept: concept.trim(), categoryKey: category.key, categoryName: category.name || undefined,
        amount, paidBy: payer, mode, date, currency, splits,
      }));
      if (!done) return;
      showToast(t('shared.expenseUpdated'));
      onSaved();
      return;
    }
    const id = await run(() => addExpense({
      groupId: group.id, concept: concept.trim(), categoryKey: category.key, categoryName: category.name || undefined,
      amount, paidBy: payer, mode, date,
      splits,
      ...(currency !== group.currency ? { currency } : {}),
      ...(repeat !== 'none' ? { repeat } : {}),
    }));
    if (!id) return;
    showToast(mine ? t('shared.savedMine') : t('shared.savedNone'));
    onSaved();
  };

  const desk = layout === 'desktop';
  const bg = fieldBg(layout);
  const symbol = formatMoney(0, currency).replace(/[\d\s]/g, '') || '$';
  const quick = quickCurrencyList(group.currency, settings?.quickCurrencies);
  const amountField = (
    <div style={desk
      ? { display: 'flex', alignItems: 'center', gap: 6, borderBottom: '1px solid var(--line-strong)', paddingBottom: 4 }
      : { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, padding: '20px 0 6px' }}
    >
      <span style={{ fontSize: foreign ? 20 : 28, fontWeight: 700, color: 'var(--text-faint)' }}>{symbol}</span>
      <input
        value={scale === 1 ? (amount ? amount.toLocaleString('es-CO') : '') : amountText}
        onChange={(e) => onAmount(e.target.value)}
        placeholder="0"
        inputMode={scale === 1 ? 'numeric' : 'decimal'}
        aria-label={t('shared.amount')}
        className="figures"
        style={{
          width: desk ? undefined : 230, flex: desk ? 1 : undefined, minWidth: 0, border: 'none', background: 'none', outline: 'none', color: 'var(--text)',
          fontSize: desk ? 40 : 46, fontWeight: 700, letterSpacing: '-0.035em', fontFamily: 'inherit', textAlign: desk ? 'left' : 'center',
        }}
      />
    </div>
  );
  const left = (
    <>
      {amountField}
      {/* In another currency than mine: what it comes to in my main one, at the day's rate. */}
      {foreign && <FxLine fx={fx} amount={amount && rate !== null ? convert(toUnits(amount, currency), rate) : null} main={main} align={desk ? 'left' : 'center'} compact />}
      {desk || curOpen ? (
        <div style={{ marginTop: 10 }}>
          <CurrencyChips value={currency} quick={quick} onChange={pickCurrency} align={desk ? 'start' : 'center'} />
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={false}
          aria-label={fill(t('shared.changeCurrency'), { currency })}
          onClick={() => setCurOpen(true)}
          style={{ display: 'block', margin: '6px auto 4px', border: 'none', background: 'none', color: 'var(--text-faint)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}
        >
          {currency} ▾
        </button>
      )}
      <input
        value={concept}
        onChange={(e) => setConcept(e.target.value.slice(0, 80))}
        placeholder={t('shared.conceptPlaceholder')}
        aria-label={t('shared.concept')}
        style={{ ...inputStyle, marginTop: 2, background: bg, textAlign: desk ? 'left' : 'center' }}
      />
      <SectionLabel>{t('shared.date')}</SectionLabel>
      <button
        type="button"
        onClick={() => setDateOpen((o) => !o)}
        aria-expanded={dateOpen}
        aria-label={fill(t('form.chooseDate'), { date: dateLabel(date, t, 'long') })}
        data-testid="shared-date"
        style={{
          display: 'flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px', borderRadius: 12, cursor: 'pointer',
          fontSize: 14, fontWeight: 600, fontFamily: 'inherit', color: 'var(--text)',
          border: `1px solid ${dateOpen ? 'var(--q10)' : 'var(--line-strong)'}`, background: dateOpen ? 'var(--q10-soft)' : bg,
        }}
      >
        <IconCalendar size={15} stroke={2} aria-hidden />
        {relativeDayLabel(date, todayISO(), t)}
      </button>
      {dateOpen && (
        <div style={{ marginTop: 8 }}>
          <MiniCalendar value={date} today={todayISO()} onChange={(iso) => { setDate(iso); setDateOpen(false); }} />
        </div>
      )}
      <SectionLabel>{t('shared.category')}</SectionLabel>
      {/* All of the user's expense categories, their own ones too. */}
      {desk ? (
        <div role="radiogroup" aria-label={t('shared.category')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(categories ?? []).map((c) => (
            <Chip key={c.id} on={cat?.id === c.id} onClick={() => setCat(c.id)}>
              <span style={{ width: 26, height: 26, display: 'grid', placeItems: 'center', color: c.color }}><CategoryIcon icon={c.icon} size={16} stroke={2} /></span>
              {c.name}
            </Chip>
          ))}
        </div>
      ) : (
        // Same row as a normal movement: three and "Ver más" (Índigo §4).
        <div style={{ margin: '0 -20px' }}>
          <ChipRow<Category>
            items={categories ?? []}
            keyOf={(c) => c.id}
            selected={cat?.id ?? null}
            onSelect={(c) => setCat(c.id)}
            visible={3}
            moreLabel={t('action.seeMore')}
            ariaLabel={t('shared.category')}
            renderChip={(c) => (
              <><span style={{ display: 'flex', color: c.color }}><CategoryIcon icon={c.icon} size={15} stroke={2} /></span>{c.name}</>
            )}
          />
        </div>
      )}
      <SectionLabel>{t('shared.whoPaid')}</SectionLabel>
      <div role="radiogroup" aria-label={t('shared.whoPaid')} style={{ display: 'flex', flexWrap: 'wrap', gap: desk ? 6 : 8 }}>
        {members.map((m) => (
          <Chip key={m.id} on={payer === m.id} onClick={() => setPayer(m.id)}>
            <Avatar name={m.displayName} color={memberColor(group, m.id)} size={26} />
            {nameIn(group, m.id, t)}
          </Chip>
        ))}
      </div>
    </>
  );
  const right = (
    <>
      <SectionLabel first={desk}>{t('shared.howSplit')}</SectionLabel>
      <Segmented
        label={t('shared.howSplit')}
        value={mode}
        onChange={changeMode}
        options={[['equal', t('shared.modeEqualTab')], ['pct', t('shared.modePctTab')], ['exact', t('shared.modeExactTab')]]}
      />
      <div style={{ ...card, background: bg, border: desk ? 'none' : card.border, marginTop: 10 }}>
        {members.map((m, i) => {
          const on = !!incl[m.id];
          const isP = mode === 'pct';
          const isE = mode === 'exact';
          const name = nameIn(group, m.id, t) + (m.status === 'pending' ? t('shared.pendingSuffix') : '');
          const sub = !on ? t('shared.notIncluded') : isP ? money(shares[m.id] ?? 0) : payer === m.id ? t('shared.paidShort') : '';
          return (
            <div key={m.id} data-testid="split-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderTop: i ? '1px solid var(--line)' : 'none', opacity: on ? 1 : 0.5 }}>
              <CheckCircle on={on} onClick={() => toggle(m.id)} label={fill(t('shared.include'), { name: nameIn(group, m.id, t) })} />
              <Avatar name={m.displayName} color={memberColor(group, m.id)} size={30} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
                <span className="figures" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{sub}</span>
              </span>
              {on && (isP || isE) ? (
                <Stepper
                  value={isP ? `${pct[m.id] ?? 0} %` : money(exact[m.id] ?? 0)}
                  decLabel={`${t('shared.less')} · ${nameIn(group, m.id, t)}`}
                  incLabel={`${t('shared.more')} · ${nameIn(group, m.id, t)}`}
                  onDec={() => (isP
                    ? setPct({ ...pct, [m.id]: Math.max(0, (pct[m.id] ?? 0) - 5) })
                    : setExact({ ...exact, [m.id]: Math.max(0, (exact[m.id] ?? 0) - exactStep) }))}
                  onInc={() => (isP
                    ? setPct({ ...pct, [m.id]: Math.min(100, (pct[m.id] ?? 0) + 5) })
                    : setExact({ ...exact, [m.id]: (exact[m.id] ?? 0) + exactStep }))}
                />
              ) : on ? (
                <span className="figures" style={{ fontSize: 14, fontWeight: 700 }}>{money(shares[m.id] ?? 0)}</span>
              ) : null}
            </div>
          );
        })}
      </div>
      <div role="status" data-testid="split-status" style={{ fontSize: 13, fontWeight: 600, color: statusColor, margin: '10px 4px 0' }}>{statusText}</div>
      {editing ? null : desk ? (
        <>
          <SectionLabel>{t('shared.repeat')}</SectionLabel>
          <div role="radiogroup" aria-label={t('shared.repeat')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(['none', ...SHARED_FREQUENCIES] as const).map((f) => (
              <Chip key={f} on={repeat === f} onClick={() => setRepeat(f)}>
                <span style={{ paddingLeft: 6 }}>{t(f === 'none' ? 'shared.repeat.none' : `shared.freq.${f}`)}</span>
              </Chip>
            ))}
          </div>
        </>
      ) : (
        // A switch like the normal movement's; on, it's monthly unless they pick another.
        <>
          <button
            type="button"
            role="switch"
            aria-checked={repeat !== 'none'}
            onClick={() => setRepeat((r) => (r === 'none' ? 'monthly' : 'none'))}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, marginTop: 18, padding: 0, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit', textAlign: 'left' }}
          >
            <span style={{ flex: 1 }}>{t('shared.repeats')}</span>
            <span aria-hidden style={{ width: 42, height: 26, borderRadius: 13, background: repeat !== 'none' ? 'var(--q10)' : 'var(--handle)', position: 'relative', flex: 'none', transition: 'background var(--dur-fast)' }}>
              <span style={{ position: 'absolute', top: 3, left: repeat !== 'none' ? 19 : 3, width: 20, height: 20, borderRadius: 10, background: 'var(--knob)', transition: 'left var(--dur-fast)' }} />
            </span>
          </button>
          {repeat !== 'none' && (
            <div role="radiogroup" aria-label={t('shared.repeat')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {SHARED_FREQUENCIES.map((f) => (
                <Chip key={f} on={repeat === f} onClick={() => setRepeat(f)}>
                  <span style={{ paddingLeft: 6 }}>{t(`shared.freq.${f}`)}</span>
                </Chip>
              ))}
            </div>
          )}
        </>
      )}
      <div style={{ marginTop: 12, padding: '11px 13px', borderRadius: 12, background: bg, fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>{effect}</div>
    </>
  );

  return (
    <FormShell
      layout={layout}
      title={t(editing ? 'shared.editTitle' : desk ? 'shared.newExpense' : 'shared.addMovement')}
      subtitle={group.name}
      width={820}
      onClose={onClose}
      cta={{ label: t(editing ? 'shared.saveChanges' : 'shared.saveExpense'), onClick: () => void save(), enabled: check.valid && !!amount && !busy }}
    >
      {desk ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 26, marginTop: 16 }}>
          <div style={{ minWidth: 0 }}>{left}</div>
          <div style={{ minWidth: 0 }}>{right}</div>
        </div>
      ) : (
        <>{left}{right}</>
      )}
    </FormShell>
  );
}

// ── Saldar ─────────────────────────────────────────────────────────────

export function SettleForm({ layout, group, memberId, currency = group.currency, myName, onClose, onSaved }: {
  layout: Layout; group: SharedGroup; memberId: string; currency?: string; myName: string; onClose: () => void; onSaved: () => void;
}) {
  const t = useT();
  const { busy, run } = useSharedAction();
  // One currency at a time: each is its own debt.
  // Simplified, what the account proposes between us (simplify.ts); else what we owe each other.
  const balance = group.simplifyDebts
    ? simplifiedPair(group, group.meId, memberId, currency)
    : pairBalance(group, group.meId, memberId, currency);
  const pay = balance < 0;
  const full = Math.abs(balance);
  const [amount, setAmount] = useState(full);
  const [method, setMethod] = useState<SettleMethod>('transfer');
  const other = memberName(group, memberId);
  const payeeInfo = group.members.find((m) => m.id === memberId)?.payInfo ?? null;
  const from = pay ? group.meId : memberId;
  const to = pay ? memberId : group.meId;
  const money = (n: number) => sharedMoney(n, currency);
  // Big steps for pesos, small ones for dollars or euros (whose amounts are in cents).
  const scale = scaleOf(currency);
  const units = full / scale;
  const step = scale * (units >= 100_000 ? 10_000 : units >= 1_000 ? 100 : 1);
  const label = (id: string) => (id === group.meId ? t('shared.you') : memberName(group, id));
  const avatar = (id: string) => (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <Avatar name={id === group.meId ? myName || t('shared.you') : memberName(group, id)} color={memberColor(group, id)} size={layout === 'desktop' ? 48 : 52} />
      <span style={{ fontSize: 13, fontWeight: 600 }}>{label(id)}</span>
    </span>
  );

  const save = async () => {
    if (!amount || busy) return;
    const id = await run(() => settle({
      groupId: group.id, from, to, amount: Math.min(amount, full), method, date: todayISO(),
      ...(currency !== group.currency ? { currency } : {}),
    }));
    if (!id) return;
    showToast(pay ? fill(t('shared.paymentRecorded'), { name: other }) : t('shared.receivedRecorded'));
    onSaved();
  };

  return (
    <FormShell
      layout={layout}
      title={t('shared.settleTitle')}
      subtitle={group.name}
      width={460}
      onClose={onClose}
      cta={{ label: t('shared.recordPayment'), onClick: () => void save(), enabled: amount > 0 && full > 0 && !busy }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, padding: '24px 0 6px' }}>
        {avatar(from)}
        <svg width="34" height="20" viewBox="0 0 34 20" fill="none" stroke="var(--text-faint)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 10h28 M23 3l7 7l-7 7" />
        </svg>
        {avatar(to)}
      </div>
      <div style={{ textAlign: 'center', fontSize: 14, color: 'var(--text-muted)' }}>
        {pay ? fill(t('shared.youPay'), { name: other }) : fill(t('shared.paysYou'), { name: other })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Stepper
          value={money(amount)}
          minWidth={150}
          decLabel={t('shared.less')}
          incLabel={t('shared.more')}
          onDec={() => setAmount((a) => Math.max(0, a - step))}
          onInc={() => setAmount((a) => Math.min(full, a + step))}
        />
        <button type="button" onClick={() => setAmount(full)} style={{ minHeight: 34, padding: '0 14px', borderRadius: 17, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--text)', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
          {fill(t('shared.all'), { amount: money(full) })}
        </button>
      </div>
      <div className="figures" style={{ textAlign: 'center', fontSize: 12, color: 'var(--q25-text)', marginTop: 8, minHeight: 16 }}>
        {amount < full ? fill(t('shared.remaining'), { amount: money(full - amount) }) : ''}
      </div>
      {/* Where the money goes: the payee's details, with Copiar. */}
      <SectionLabel>{pay ? fill(t('shared.pay.sendTo'), { name: other }) : t('shared.pay.yours')}</SectionLabel>
      <div style={{ padding: '11px 13px', borderRadius: 12, background: fieldBg(layout) }}>
        {pay
          ? (payeeInfo ? <PayInfoLine info={payeeInfo} /> : (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{fill(t('shared.pay.missing'), { name: other })}</div>
          ))
          : <MyPayInfo background={layout === 'desktop' ? 'var(--surface)' : 'var(--paper)'} />}
      </div>
      <SectionLabel>{t('shared.method')}</SectionLabel>
      <div role="radiogroup" aria-label={t('shared.method')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {SETTLE_METHODS.map((m) => (
          <Chip key={m} on={method === m} onClick={() => setMethod(m)}>
            <span style={{ paddingLeft: 6 }}>{t(`shared.method.${m}` as TextKey)}</span>
          </Chip>
        ))}
      </div>
      <div style={{ marginTop: 16, padding: '11px 13px', borderRadius: 12, background: fieldBg(layout), fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>
        {pay ? t('shared.note.pay') : t('shared.note.receive')}
      </div>
    </FormShell>
  );
}

export { SvgIcon };
