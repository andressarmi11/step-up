/**
 * The pieces of one shared account (prototype 1a "Cuenta" and 6a's right
 * panel): its header and hero, the expenses (a list on the phone, a table on
 * desktop), the balances with "Saldar", and the members.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatMoney } from '@/domain/money/format';
import { scaleOf, sharedMoney } from '@/domain/shared/money';
import { fundBalances, myBalances, timeline } from '@/domain/shared/balance';
import { canLeaveGroup, missingRates, oneCurrency, passedDebts, simplifiedTransfers } from '@/domain/shared/simplify';
import { groupCurrencies } from '@/domain/shared/balance';
import { frozenSince, kindSign, type SharedExpense, type SharedGroup } from '@/domain/shared/types';
import { upcoming } from '@/domain/shared/effect';
import { todayISO } from '@/lib/todayISO';
import { deleteExpense, inviteContact, leaveGroup, regenerateInviteCode, removeMember, setFrozen, setSettleCurrency, setSettleDay, setSimplifyDebts, stopRecurring } from '@/data/supabase/shared';
import { db } from '@/data/db';
import { memberName } from '@/data/sync/shared';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { dateLabel, fill } from '@/lib/dateLabels';
import { showToast } from '@/components/ui/Toast';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { IconTrash } from '@tabler/icons-react';
import {
  Avatar, card, categoryLook, memberColor, SETTLE_ICON, SvgIcon, TextButton, Tile, TYPE_LOOK,
} from './ui';
import { groupSub, NetParts, netLook } from './SharedList';
import { inviteLink, useSharedAction, useSharedNav } from './useShared';
import { MyPayInfo, PayAccounts } from './PayInfo';

type T = ReturnType<typeof useT>;

export function nameIn(group: SharedGroup, memberId: string, t: T): string {
  return memberId === group.meId ? t('shared.you') : memberName(group, memberId);
}

export function GroupHeader({ group, size = 'phone', actions }: { group: SharedGroup; size?: 'phone' | 'desktop'; actions?: ReactNode }) {
  const t = useT();
  const look = TYPE_LOOK[group.type];
  const desk = size === 'desktop';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: desk ? 14 : 12, marginTop: desk ? 0 : 4 }}>
      <Tile icon={look.icon} color={look.color} size={desk ? 52 : 48} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <h1 style={{ margin: 0, fontSize: desk ? 'var(--fs-22)' : 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {group.name}
        </h1>
        <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{groupSub(group, t)}</span>
        <FrozenChip group={group} long />
      </span>
      {actions}
    </div>
  );
}

/** "Congelada desde el 11 dic" (migration 0069): the account is paused for everyone. */
export function FrozenChip({ group, long = false }: { group: SharedGroup; long?: boolean }) {
  const t = useT();
  const since = frozenSince(group);
  if (!since) return null;
  return (
    <span data-testid="shared-frozen" style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 4, padding: '3px 10px', borderRadius: 999,
      background: 'color-mix(in srgb, var(--q10) 12%, transparent)', color: 'var(--q10-text)', fontSize: 'var(--fs-12)', fontWeight: 600,
    }}>
      <span aria-hidden style={{ display: 'inline-flex', gap: 2 }}>
        <i style={{ width: 3, height: 10, borderRadius: 1, background: 'currentColor' }} />
        <i style={{ width: 3, height: 10, borderRadius: 1, background: 'currentColor' }} />
      </span>
      {long ? fill(t('shared.frozenSince'), { date: dateLabel(since, t) }) : t('shared.frozenShort')}
    </span>
  );
}

/**
 * Freeze or thaw the account (migration 0069): any active member, behind a
 * "¿Seguro?". Freezing names the repeats it will skip.
 */
export function FreezeButton({ group, variant = 'phone' }: { group: SharedGroup; variant?: 'phone' | 'desktop' | 'cta' }) {
  const t = useT();
  const { busy, run } = useSharedAction();
  const frozen = frozenSince(group) !== null;
  const toggle = async () => {
    const today = todayISO();
    const skips = frozen ? [] : upcoming(group, today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3)
      .map((e) => `${e.concept} ${dateLabel(e.date, t)}`);
    if (!(await confirmAction({
      tone: 'q10', title: fill(t(frozen ? 'cf.thawTitle' : 'cf.freezeTitle'), { group: group.name }),
      body: [t(frozen ? 'shared.thawConfirm' : 'shared.freezeConfirm'), skips.length ? fill(t('shared.freezeSkips'), { list: skips.join(', ') }) : '']
        .filter(Boolean).join(' '),
      confirmLabel: t(frozen ? 'shared.thaw' : 'shared.freeze'),
    }))) return;
    void run(() => setFrozen(group.id, !frozen, today)).then((r) => {
      if (r !== null) showToast(fill(t(frozen ? 'shared.thawedDone' : 'shared.frozenDone'), { group: group.name }));
    });
  };
  const label = t(frozen ? 'shared.thaw' : 'shared.freeze');
  if (variant === 'cta') {
    return <button type="button" data-testid="shared-freeze" disabled={busy} onClick={() => void toggle()} style={{ width: '100%', minHeight: 50, borderRadius: 999, border: '1px solid var(--line-strong)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-17)', cursor: 'pointer' }}>{label}</button>;
  }
  if (variant === 'desktop') {
    return <button type="button" data-testid="shared-freeze" disabled={busy} onClick={() => void toggle()} style={{ minHeight: 36, padding: '0 12px', borderRadius: 10, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}>{label}</button>;
  }
  return (
    <>
      <button type="button" data-testid="shared-freeze" disabled={busy} onClick={() => void toggle()} style={{ marginTop: 10, width: '100%', minHeight: 46, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}>
        {label}
      </button>
      <p style={{ margin: '6px 4px 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.45 }}>{t(frozen ? 'shared.thawHint' : 'shared.freezeHint')}</p>
    </>
  );
}

export function Hero({ group, size = 'phone', onSettle }: {
  group: SharedGroup; size?: 'phone' | 'desktop';
  /** Esencial (phone): a "Saldar" button under the amount that opens Saldos. */
  onSettle?: () => void;
}) {
  const t = useT();
  const b = netLook(group, t);
  const settled = b.parts.length === 0;
  const desk = size === 'desktop';
  // Several currencies don't fit the big size side by side.
  const big = b.parts.length > 1 ? (desk ? 24 : 28) : (desk ? 34 : 40);
  return (
    <div data-testid="shared-hero" style={desk ? undefined : {
      // Esencial: the balance on its own white card.
      textAlign: 'center', padding: '18px 16px 16px', margin: '14px 0', background: 'var(--surface)', borderRadius: 20,
    }}>
      <div style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{settled ? t('shared.allSettled') : b.text}</div>
      <div className="figures" style={{ fontSize: big, fontWeight: 700, letterSpacing: '-0.035em', color: b.color, marginTop: desk ? 0 : 2 }}>
        {settled ? '✓' : <NetParts parts={b.parts} />}
      </div>
      <FundLine group={group} />
      {!desk && onSettle && !settled && (
        <button type="button" onClick={onSettle} style={{
          marginTop: 12, width: '100%', height: 44, borderRadius: 999, border: 'none', cursor: 'pointer',
          background: 'var(--surface-sunken)', color: 'var(--text)', fontSize: 'var(--fs-17)', fontWeight: 600,
        }}>{t('shared.settle')}</button>
      )}
    </div>
  );
}

/** "Fondo de la cuenta: $500.000 · $300.000 ahorrado": what the account itself paid and received (migration 0035). */
function FundLine({ group }: { group: SharedGroup }) {
  const t = useT();
  const funds = fundBalances(group);
  if (funds.length === 0) return null;
  return (
    <div data-testid="shared-fund" className="figures" style={{ marginTop: 8, fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
      {t('shared.fund')}:{' '}
      {funds.map((f, i) => (
        <span key={f.currency}>
          {i > 0 && ' · '}
          <b style={{ color: f.amount < 0 ? 'var(--danger-text)' : 'var(--text)' }}>{sharedMoney(f.amount, f.currency)}</b>
          {f.currency !== group.currency && ` ${f.currency}`}
          {f.saved !== 0 && ` (${fill(t('shared.fundSaved'), { amount: sharedMoney(f.saved, f.currency) })})`}
        </span>
      ))}
    </div>
  );
}

function modeWord(e: SharedExpense, t: T): string {
  return e.splitMode === 'equal' ? t('shared.modeEqual') : e.splitMode === 'pct' ? '%' : t('shared.modeExact');
}

function effectOf(group: SharedGroup, e: SharedExpense, t: T): { text: string; color: string } {
  // The account's own fund: nobody's share (migration 0035).
  if (e.paidBy === null) return { text: t('shared.fundOnly'), color: 'var(--text-faint)' };
  const mine = e.splits.find((s) => s.memberId === group.meId)?.amount ?? 0;
  if (kindSign(e.kind) < 0) {
    // An income: whoever received it owes the others their part.
    if (e.paidBy === group.meId) {
      const owe = e.amount - mine;
      return owe
        ? { text: fill(t('shared.youOweOthers'), { amount: sharedMoney(owe, e.currency) }), color: 'var(--danger-text)' }
        : { text: t('shared.justYou'), color: 'var(--positive-text)' };
    }
    return mine
      ? { text: fill(t('shared.yourPart'), { amount: sharedMoney(mine, e.currency) }), color: 'var(--positive-text)' }
      : { text: t('shared.notInvolved'), color: 'var(--text-faint)' };
  }
  if (e.paidBy === group.meId) {
    const lent = e.amount - mine;
    return { text: lent ? fill(t('shared.youLent'), { amount: sharedMoney(lent, e.currency) }) : t('shared.justYou'), color: 'var(--positive-text)' };
  }
  return mine
    ? { text: fill(t('shared.yourShare'), { amount: sharedMoney(mine, e.currency) }), color: 'var(--danger-text)' }
    : { text: t('shared.notInvolved'), color: 'var(--text-faint)' };
}

/** "Pagó Sofía", "Recibió Sofía", "De la cuenta". */
export function payerText(group: SharedGroup, e: SharedExpense, t: T): string {
  if (e.paidBy === null) return t('shared.fromAccount');
  return fill(t(kindSign(e.kind) < 0 ? 'shared.receivedBy' : 'shared.paidBy'), { name: nameIn(group, e.paidBy, t) });
}

/** The amount, with a + when it came in (an income, savings taken out). */
function signedMoney(e: SharedExpense): string {
  return `${kindSign(e.kind) < 0 ? '+ ' : ''}${sharedMoney(e.amount, e.currency)}`;
}

/** "$20 USD": the symbol alone doesn't tell dollars from pesos. */
function originalText(o: NonNullable<SharedExpense['original']>): string {
  return `${formatMoney(o.amount, o.currency)} ${o.currency}`;
}

/** "USD · Mensual": what the row adds after who paid, when it has it. */
function extras(group: SharedGroup, e: SharedExpense, t: T): string {
  const rule = e.recurringId ? group.recurring.find((r) => r.id === e.recurringId) : undefined;
  return [
    // In another currency than the account's: its code, "$20" alone could be pesos.
    e.original ? originalText(e.original) : e.currency !== group.currency ? e.currency : '',
    rule ? t(`shared.freq.${rule.frequency}`) : '',
  ].filter(Boolean).map((x) => ` · ${x}`).join('');
}

function SplitDetail({ group, e, desk }: { group: SharedGroup; e: SharedExpense; desk: boolean }) {
  const t = useT();
  const { busy, run } = useSharedAction();
  const nav = useSharedNav();
  const label = e.paidBy === null ? t('shared.splitFund') : e.splitMode === 'equal' ? t('shared.splitEqual') : e.splitMode === 'pct' ? t('shared.splitPct') : t('shared.splitExact');
  const rule = e.recurringId ? group.recurring.find((r) => r.id === e.recurringId) : undefined;
  // Someone in it left (after settling up): it stays as the account's history.
  const kept = [e.paidBy, ...e.splits.map((s) => s.memberId)]
    .some((id) => group.members.find((m) => m.id === id)?.status === 'left');
  const remove = async () => {
    if (!(await confirmAction({
      tone: 'neg', icon: <IconTrash size={22} stroke={1.8} />,
      title: t('cf.deleteTxTitle'),
      body: fill(t('shared.deleteConfirm'), { concept: e.concept }),
      rows: [{ label: e.concept, value: sharedMoney(e.amount, e.currency) }],
      confirmLabel: t('action.delete'),
    }))) return;
    // The last one of a repeating movement: nothing would show its rule any
    // more to stop it, and it would come back by itself next time.
    const last = rule && !group.expenses.some((x) => x.id !== e.id && x.recurringId === rule.id);
    void run(async () => {
      await deleteExpense(e.id);
      return last ? stopRecurring(rule.id) : true;
    }).then((r) => { if (r !== null) showToast(t('shared.expenseDeleted')); });
  };
  const stop = async () => {
    if (!rule || !(await confirmAction({
      tone: 'neg', title: fill(t('shared.stopRepeatConfirm'), { concept: e.concept }), confirmLabel: t('cf.stopRepeat'),
    }))) return;
    void run(() => stopRecurring(rule.id)).then((r) => { if (r !== null) showToast(t('shared.repeatStopped')); });
  };
  return (
    <div
      style={{
        margin: desk ? '0 16px 12px 64px' : '0 14px 12px', padding: '10px 12px', borderRadius: 14, background: 'var(--paper)',
        ...(desk ? { display: 'flex', flexWrap: 'wrap', gap: '8px 18px', alignItems: 'center' } : {}),
      }}
    >
      <div style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)', marginBottom: desk ? 0 : 6, width: desk ? '100%' : undefined }}>{label}</div>
      {e.splits.map((s) => (
        <div key={s.memberId} style={{ display: 'flex', alignItems: 'center', gap: desk ? 8 : 10, padding: desk ? 0 : '4px 0' }}>
          <Avatar name={memberName(group, s.memberId)} color={memberColor(group, s.memberId)} size={22} />
          <span style={{ flex: desk ? undefined : 1, fontSize: 'var(--fs-13)' }}>{nameIn(group, s.memberId, t)}</span>
          <span className="figures" style={{ fontSize: 'var(--fs-13)', fontWeight: 700 }}>
            {sharedMoney(s.amount, e.currency)}{e.splitMode === 'pct' && s.pct != null ? ` · ${s.pct}%` : ''}
          </span>
        </div>
      ))}
      {e.original && (
        <div className="figures" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: desk ? 0 : 4, width: desk ? '100%' : undefined }}>
          {fill(t('shared.convertedFrom'), { original: originalText(e.original), amount: sharedMoney(e.amount, e.currency) })}
        </div>
      )}
      {rule && (
        <div style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: desk ? 0 : 4, width: desk ? '100%' : undefined }}>
          {fill(t('shared.repeatsNext'), { frequency: t(`shared.freq.${rule.frequency}`), date: dateLabel(rule.nextDate, t) })}
        </div>
      )}
      <div style={desk ? { marginLeft: 'auto', display: 'flex', gap: 14 } : { marginTop: 4, display: 'flex', gap: 14 }}>
        {rule && <TextButton onClick={() => { if (!busy) void stop(); }}>{t('shared.stopRepeat')}</TextButton>}
        {/* Only whoever wrote it down edits it (migration 0032). */}
        {e.mine && !kept && <TextButton onClick={() => nav.go(`/compartidas/${group.id}/gasto/${e.id}`)}>{t('shared.editExpense')}</TextButton>}
        {kept
          ? <span data-testid="shared-expense-kept" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('shared.expenseKept')}</span>
          // Only whoever wrote it down deletes it too (migration 0039); before it was saved, anyone.
          : e.mine || !e.createdBy
            ? <TextButton tone="danger" onClick={() => { if (!busy) void remove(); }}>{t('shared.deleteExpense')}</TextButton>
            : <span data-testid="shared-expense-not-mine" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              {fill(t('shared.onlyCreatorDeletes'), { name: group.members.find((m) => m.userId === e.createdBy)?.displayName || t('shared.whoWroteIt') })}
            </span>}
      </div>
    </div>
  );
}

/** Expenses and payments, newest first. Phone: a list; desktop: the 6a table. */
export function Expenses({ group, size = 'phone' }: { group: SharedGroup; size?: 'phone' | 'desktop' }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const desk = size === 'desktop';
  const items = timeline(group);
  // A category picked by name (one of the user's own) shows with its icon.
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const lookOf = (e: SharedExpense) => {
    const wanted = e.categoryName?.trim().toLocaleLowerCase();
    const own = wanted ? categories?.find((c) => !c.isArchived && c.name.trim().toLocaleLowerCase() === wanted) : undefined;
    return own ? { icon: own.icon, color: own.color } : categoryLook(e.categoryKey);
  };
  const cols = '36px minmax(0,1fr) 80px 130px 160px';
  return (
    <div data-testid="shared-expenses" style={{ ...card, marginTop: desk ? 0 : 14 }}>
      {desk && (
        <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 12, padding: '12px 16px', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)', borderBottom: '1px solid var(--line)' }}>
          <span /><span>{t('shared.concept')}</span><span>{t('shared.date')}</span>
          <span style={{ textAlign: 'right' }}>{t('shared.total')}</span><span style={{ textAlign: 'right' }}>{t('shared.yourEffect')}</span>
        </div>
      )}
      {items.map((it, i) => {
        const divider = i ? '1px solid var(--line)' : 'none';
        if (it.kind === 'settlement') {
          const s = it.item;
          const concept = s.from === group.meId
            ? fill(t('shared.youPaid'), { name: memberName(group, s.to) })
            : s.to === group.meId
              ? fill(t('shared.paidYou'), { name: memberName(group, s.from) })
              : `${memberName(group, s.from)} → ${memberName(group, s.to)}`;
          const method = t(`shared.method.${s.method}`);
          const icon = (
            <span aria-hidden style={{ width: desk ? 36 : 38, height: desk ? 36 : 38, borderRadius: 14, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--positive-soft)', color: 'var(--positive-text)' }}>
              <SvgIcon d={SETTLE_ICON} size={19} />
            </span>
          );
          return desk ? (
            <div key={s.id} style={{ borderTop: divider, display: 'grid', gridTemplateColumns: cols, gap: 12, alignItems: 'center', padding: '10px 16px' }}>
              {icon}
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>{concept}</span>
                <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{method}</span>
              </span>
              <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{dateLabel(s.date, t)}</span>
              <span className="figures" style={{ textAlign: 'right', fontSize: 'var(--fs-15)', fontWeight: 700 }}>{sharedMoney(s.amount, s.currency)}</span>
              <span style={{ textAlign: 'right', fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--text-faint)' }}>{t('shared.payment')}</span>
            </div>
          ) : (
            <div key={s.id} style={{ borderTop: divider, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}>
              {icon}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>{concept}</span>
                <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 1 }}>{method} · {dateLabel(s.date, t)}</span>
              </span>
              <span style={{ textAlign: 'right', flex: 'none' }}>
                <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 700 }}>{sharedMoney(s.amount, s.currency)}</span>
                <span style={{ display: 'block', fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)' }}>{t('shared.payment')}</span>
              </span>
            </div>
          );
        }
        const e = it.item;
        const look = lookOf(e);
        const eff = effectOf(group, e, t);
        const isOpen = open === e.id;
        const toggle = () => setOpen(isOpen ? null : e.id);
        const payer = payerText(group, e, t);
        return (
          <div key={e.id} style={{ borderTop: divider }}>
            {desk ? (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={isOpen}
                className="row-hover"
                style={{ width: '100%', display: 'grid', gridTemplateColumns: cols, gap: 12, alignItems: 'center', padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)' }}
              >
                <Tile icon={look.icon} color={look.color} size={36} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.concept}</span>
                  <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{payer} · {modeWord(e, t)}{extras(group, e, t)}</span>
                </span>
                <span style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{dateLabel(e.date, t)}</span>
                <span className="figures" style={{ textAlign: 'right', fontSize: 'var(--fs-15)', fontWeight: 700 }}>{signedMoney(e)}</span>
                <span className="figures" style={{ textAlign: 'right', fontSize: 'var(--fs-13)', fontWeight: 600, color: eff.color }}>{eff.text}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={isOpen}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)' }}
              >
                <Tile icon={look.icon} color={look.color} size={38} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.concept}</span>
                  <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 1 }}>{payer} · {dateLabel(e.date, t)}{extras(group, e, t)}</span>
                </span>
                <span style={{ textAlign: 'right', flex: 'none' }}>
                  <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 700 }}>{signedMoney(e)}</span>
                  <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', fontWeight: 600, color: eff.color }}>{eff.text}</span>
                </span>
              </button>
            )}
            {isOpen && <SplitDetail group={group} e={e} desk={desk} />}
          </div>
        );
      })}
      {items.length === 0 && (
        <div style={{ padding: desk ? 26 : 22, textAlign: 'center', color: 'var(--text-faint)', fontSize: 'var(--fs-15)' }}>{t('shared.noExpenses')}</div>
      )}
    </div>
  );
}

export function Balances({ group, onSettle, size = 'phone' }: {
  group: SharedGroup; onSettle: (memberId: string, currency: string) => void; size?: 'phone' | 'desktop';
}) {
  const t = useT();
  const desk = size === 'desktop';
  const simplified = group.simplifyDebts === true;
  // A row per person and currency: each currency is settled on its own.
  // Simplified, the fewest payments for the whole account (simplify.ts):
  // mine with "Saldar", the others' too, so everyone sees the same plan.
  const rows: Array<{ memberId: string; currency: string; amount: number; between?: [string, string] }> = simplified
    ? simplifiedTransfers(group).map((x) => (
      x.to === group.meId ? { memberId: x.from, currency: x.currency, amount: x.amount }
        : x.from === group.meId ? { memberId: x.to, currency: x.currency, amount: -x.amount }
          : { memberId: x.from, currency: x.currency, amount: x.amount, between: [x.from, x.to] }))
    : myBalances(group);
  // A currency that reached the account after "Todo en una moneda" was
  // turned on gets its rate (today's) the first time someone looks.
  const one = oneCurrency(group);
  const missing = missingRates(group).join(',');
  const asked = useRef('');
  useEffect(() => {
    if (!one || !missing || asked.current === missing) return;
    asked.current = missing;
    void setSettleCurrency(group.id, one).catch(() => {});
  }, [group.id, one, missing]);
  const many = new Set(rows.map((b) => b.currency)).size > 1;
  const list = rows.map((b, i) => {
    const code = many || b.currency !== group.currency ? ` ${b.currency}` : '';
    const amount = sharedMoney(Math.abs(b.amount), b.currency) + code;
    const pair = b.between ? { from: memberName(group, b.between[0]), to: memberName(group, b.between[1]) } : null;
    const text = pair ? fill(t('shared.othersPay'), { ...pair, amount })
      : b.amount > 0 ? fill(t('shared.owesYou'), { amount })
        : b.amount < 0 ? fill(t('shared.youOwe'), { amount })
          : t('shared.settledUp');
    const color = pair ? 'var(--text-muted)' : b.amount > 0 ? 'var(--positive-text)' : b.amount < 0 ? 'var(--danger-text)' : 'var(--text-faint)';
    const name = pair ? `${pair.from} → ${pair.to}` : memberName(group, b.memberId);
    return (
      <div key={`${b.between?.join('>') ?? b.memberId}:${b.currency}`} data-testid="shared-balance-row" style={{ display: 'flex', alignItems: 'center', gap: desk ? 10 : 12, padding: desk ? '8px 0' : '12px 14px', borderTop: !desk && i ? '1px solid var(--line)' : 'none' }}>
        <Avatar name={memberName(group, b.memberId)} color={memberColor(group, b.memberId)} size={desk ? 32 : 36} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>{name}</span>
          <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-13)', fontWeight: 600, color }}>{text}</span>
        </span>
        {!pair && b.amount !== 0 && (
          <button
            type="button"
            onClick={() => onSettle(b.memberId, b.currency)}
            aria-label={`${t('shared.settle')} · ${name}`}
            style={{ minHeight: desk ? 32 : 34, padding: '0 14px', borderRadius: 20, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}
          >
            {t('shared.settle')}
          </button>
        )}
      </div>
    );
  });
  const empty = simplified && rows.length === 0
    ? <div style={{ padding: desk ? '8px 0' : '14px', fontSize: 'var(--fs-15)', color: 'var(--text-faint)' }}>{t('shared.allSettled')}</div>
    : null;
  const note = <p style={{ margin: desk ? '8px 0 0' : '10px 4px 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('shared.paymentsNote')}</p>;
  if (desk) {
    return (
      <div style={{ ...card, overflow: 'visible', padding: 18 }}>
        <Hero group={group} size="desktop" />
        <div style={{ height: 1, background: 'var(--line)', margin: '14px 0 4px' }} />
        <SimplifySwitch group={group} desk />
        <SettleDaySwitch group={group} />
        {list}
        {empty}
        {note}
      </div>
    );
  }
  return (
    <>
      <div style={{ ...card, marginTop: 14, padding: '12px 14px' }}><SimplifySwitch group={group} /><SettleDaySwitch group={group} /></div>
      <div style={{ ...card, marginTop: 10 }}>{list}{empty}</div>
      {note}
    </>
  );
}

/**
 * Historial (COMPARTIDAS.md): which debts simplifying passed on to whom and
 * why, and every debt payment, newest first. Amounts in the account's
 * currencies, as inside the account everywhere.
 */
export function History({ group, size = 'phone' }: { group: SharedGroup; size?: 'phone' | 'desktop' }) {
  const t = useT();
  const desk = size === 'desktop';
  const me = group.meId;
  const many = groupCurrencies(group).length > 1 || oneCurrency(group) !== null;
  const money = (amount: number, currency: string) =>
    sharedMoney(amount, currency) + (many || currency !== group.currency ? ` ${currency}` : '');
  const name = (id: string) => memberName(group, id);
  const passed = passedDebts(group).map((p) => {
    const key = p.via === me ? 'shared.passedVia' : p.from === me ? 'shared.passedFromMe' : p.to === me ? 'shared.passedToMe' : 'shared.passedOthers';
    return { id: `${p.from}>${p.via}>${p.to}:${p.currency}`, from: p.from, to: p.to, text: fill(t(key), { from: name(p.from), via: name(p.via), to: name(p.to), amount: money(p.amount, p.currency) }) };
  });
  const payments = [...group.settlements].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const row = (i: number) => ({ display: 'flex', alignItems: 'center', gap: 12, padding: desk ? '8px 0' : '12px 14px', borderTop: !desk && i ? '1px solid var(--line)' : 'none' });
  const faint = { padding: desk ? '6px 0' : '12px 14px', fontSize: 'var(--fs-15)', color: 'var(--text-faint)', lineHeight: 1.45 };
  const label = (text: string) => <div style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)', margin: desk ? '0 0 4px' : '18px 4px 8px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{text}</div>;
  const passedList = (
    <div data-testid="shared-history-passed" style={desk ? undefined : card}>
      {passed.map((p, i) => (
        <div key={p.id} style={row(i)}>
          <Avatar name={name(p.from)} color={memberColor(group, p.from)} size={desk ? 32 : 36} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>{name(p.from)} → {name(p.to)}</span>
            <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{p.text}</span>
          </span>
        </div>
      ))}
      {passed.length === 0 && <div style={faint}>{t(group.simplifyDebts ? 'shared.historyPassedNone' : 'shared.historyPassedOff')}</div>}
    </div>
  );
  const paymentList = (
    <div data-testid="shared-history-payments" style={desk ? undefined : card}>
      {payments.map((s, i) => {
        const text = s.from === me ? fill(t('shared.youPaid'), { name: name(s.to) })
          : s.to === me ? fill(t('shared.paidYou'), { name: name(s.from) })
            : `${name(s.from)} → ${name(s.to)}`;
        return (
          <div key={s.id} style={row(i)}>
            <span aria-hidden style={{ width: desk ? 32 : 36, height: desk ? 32 : 36, borderRadius: 14, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--positive-soft)', color: 'var(--positive-text)' }}>
              <SvgIcon d={SETTLE_ICON} size={17} />
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>{text}</span>
              <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t(`shared.method.${s.method}`)} · {dateLabel(s.date, t)}</span>
            </span>
            <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 700, flex: 'none' }}>{money(s.amount, s.currency)}</span>
          </div>
        );
      })}
      {payments.length === 0 && <div style={faint}>{t('shared.historyPaymentsNone')}</div>}
    </div>
  );
  // Each freeze (migration 0069) and what fell on its days, which never counts.
  const freezes = group.freezes ?? [];
  const dormant = group.dormant ?? [];
  const who = (id: string | null, mine: TextKey, theirs: TextKey) => (id === me ? t(mine) : id ? fill(t(theirs), { name: name(id) }) : '');
  const freezeList = (
    <div data-testid="shared-history-freezes" style={desk ? undefined : card}>
      {freezes.map((f, i) => (
        <div key={f.id} style={row(i)}>
          <span style={{ flex: 1, minWidth: 0, borderLeft: '2px solid var(--q10)', paddingLeft: 10 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>
              {f.to ? fill(t('shared.freezeRange'), { from: dateLabel(f.from, t), to: dateLabel(f.to, t) }) : fill(t('shared.frozenSince'), { date: dateLabel(f.from, t) })}
            </span>
            <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
              {[who(f.frozenBy, 'shared.freezeByYou', 'shared.freezeBy'), who(f.thawedBy, 'shared.thawByYou', 'shared.thawBy')].filter(Boolean).join(' · ')}
            </span>
          </span>
        </div>
      ))}
      {dormant.map((e, i) => (
        <div key={e.id} style={{ ...row(freezes.length + i), opacity: 0.55 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>{e.concept}</span>
            <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{dateLabel(e.date, t)} · {t('shared.dormantNote')}</span>
          </span>
          <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 700, flex: 'none' }}>{money(e.amount, e.currency)}</span>
        </div>
      ))}
    </div>
  );
  const showFreezes = freezes.length > 0 || dormant.length > 0;
  if (desk) {
    return (
      <div data-testid="shared-history" style={{ ...card, overflow: 'visible', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>{label(t('shared.historyPassed'))}{passedList}</div>
        <div>{label(t('shared.historyPayments'))}{paymentList}</div>
        {showFreezes && <div>{label(t('shared.historyFreezes'))}{freezeList}</div>}
      </div>
    );
  }
  return (
    <div data-testid="shared-history">
      {label(t('shared.historyPassed'))}
      {passedList}
      {label(t('shared.historyPayments'))}
      {paymentList}
      {showFreezes && label(t('shared.historyFreezes'))}
      {showFreezes && freezeList}
    </div>
  );
}

/** "Simplificar deudas": one switch for the whole account, the same for everyone in it (migration 0032). */
function SimplifySwitch({ group, desk = false }: { group: SharedGroup; desk?: boolean }) {
  const t = useT();
  const { busy, run } = useSharedAction();
  const on = group.simplifyDebts === true;
  // A payment that only holds with the debts simplified: off would leave crossed debts (migration 0039).
  const locked = on && group.settlements.some((s) => s.simplified);
  const toggle = () => {
    if (busy || locked) return;
    void run(() => setSimplifyDebts(group.id, !on)).then((r) => {
      if (r !== null) showToast(t(on ? 'shared.simplifiedOff' : 'shared.simplifiedOn'));
    });
  };
  return (
    <div style={{ padding: desk ? '6px 0 8px' : 0 }}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={busy || locked}
        onClick={toggle}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 32, padding: 0, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: 'var(--fs-15)', fontWeight: 600, fontFamily: 'inherit', textAlign: 'left' }}
      >
        <span style={{ flex: 1 }}>{t('shared.simplify')}</span>
        <span aria-hidden style={{ width: 42, height: 26, borderRadius: 999, background: on ? 'var(--q10)' : 'var(--handle)', position: 'relative', flex: 'none', transition: 'background var(--dur-fast)' }}>
          <span style={{ position: 'absolute', top: 3, left: on ? 19 : 3, width: 20, height: 20, borderRadius: 10, background: 'var(--knob)', transition: 'left var(--dur-fast)' }} />
        </span>
      </button>
      <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {t(locked ? 'shared.simplifyLocked' : on ? 'shared.simplifyOnHint' : 'shared.simplifyOffHint')}
      </p>
      {on && <OneCurrencySwitch group={group} desk={desk} />}
    </div>
  );
}

/**
 * "Se saldan" (migration 0055, council 2026-11-10, option A): the day of
 * the month the account settles up, for everyone in it. What's owed with
 * it falls on that day in each member's finances; "Cuando sea" (null),
 * on each one's next pay day.
 */
function SettleDaySwitch({ group }: { group: SharedGroup }) {
  const t = useT();
  const { busy, run } = useSharedAction();
  const day = group.settleDay ?? null;
  const pick = (next: number | null) => {
    if (busy || next === day) return;
    void run(() => setSettleDay(group.id, next)).then((r) => {
      if (r !== null) showToast(next ? fill(t('shared.settleDaySet'), { day: String(next) }) : t('shared.settleDayCleared'));
    });
  };
  return (
    <div data-testid="shared-settle-day" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, fontSize: 'var(--fs-15)', fontWeight: 600 }}>
        <span style={{ flex: 1 }}>{t('shared.settleDay')}</span>
        <select
          className="app-select"
          value={day ?? ''}
          disabled={busy}
          onChange={(e) => pick(e.target.value ? Number(e.target.value) : null)}
          style={{ flex: 'none', width: 'auto', minHeight: 44 }}
        >
          <option value="">{t('shared.settleDayAny')}</option>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>{fill(t('shared.settleDayN'), { day: String(d) })}</option>
          ))}
        </select>
      </label>
      <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {day ? fill(t('shared.settleDayHint'), { day: String(day) }) : t('shared.settleDayAnyHint')}
      </p>
    </div>
  );
}

/**
 * "Todo en una moneda" (migration 0033), under Simplificar deudas: what
 * everyone owes in other currencies is converted at today's rate, fixed
 * from then on, and the fewest payments are worked out in that currency.
 */
function OneCurrencySwitch({ group }: { group: SharedGroup; desk: boolean }) {
  const t = useT();
  const { busy, run } = useSharedAction();
  const one = oneCurrency(group);
  const on = one !== null;
  const choices = groupCurrencies(group);
  // Payments made in the single currency: changing or turning it off would leave crossed debts (migration 0039).
  const locked = on && group.settlements.some((s) => s.simplified && s.currency === one);
  const pick = (currency: string | null) => {
    if (busy || locked) return;
    void run(() => setSettleCurrency(group.id, currency)).then((r) => {
      if (r !== null) showToast(currency ? fill(t('shared.oneCurrencyOn'), { currency }) : t('shared.oneCurrencyOff'));
    });
  };
  const rates = on
    ? choices.filter((c) => c !== one && group.settleRates?.[c])
      // The way round that reads well: "1 USD = 3.183 COP", never "1 COP = 0 USD".
      .map((c) => {
        const r = group.settleRates![c]!;
        return r >= 1
          ? `1 ${c} = ${sharedMoney(Math.round(r * scaleOf(one)), one)} ${one}`
          : `1 ${one} = ${sharedMoney(Math.round(scaleOf(c) / r), c)} ${c}`;
      })
    : [];
  return (
    <div data-testid="shared-one-currency" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={busy || locked}
        onClick={() => pick(on ? null : group.currency)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 32, padding: 0, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: 'var(--fs-15)', fontWeight: 600, fontFamily: 'inherit', textAlign: 'left' }}
      >
        <span style={{ flex: 1 }}>{t('shared.oneCurrency')}</span>
        <span aria-hidden style={{ width: 42, height: 26, borderRadius: 999, background: on ? 'var(--q10)' : 'var(--handle)', position: 'relative', flex: 'none', transition: 'background var(--dur-fast)' }}>
          <span style={{ position: 'absolute', top: 3, left: on ? 19 : 3, width: 20, height: 20, borderRadius: 10, background: 'var(--knob)', transition: 'left var(--dur-fast)' }} />
        </span>
      </button>
      {on && choices.length > 1 && (
        <div role="group" aria-label={t('shared.oneCurrencyPick')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {choices.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === one}
              disabled={busy || locked}
              onClick={() => { if (c !== one) pick(c); }}
              style={{ minHeight: 32, padding: '0 14px', borderRadius: 999, border: `1px solid ${c === one ? 'var(--q10)' : 'var(--line-strong)'}`, background: c === one ? 'color-mix(in srgb, var(--q10) 16%, transparent)' : 'none', color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer', fontFamily: 'inherit' }}
            >
              {c}
            </button>
          ))}
        </div>
      )}
      <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {on
          ? [locked ? fill(t('shared.oneCurrencyLocked'), { currency: one! }) : '', fill(t('shared.oneCurrencyOnHint'), { currency: one! }), rates.length
            ? fill(t('shared.oneCurrencyRates'), { rates: rates.join(' · '), date: group.settleSince ? dateLabel(group.settleSince, t) : '' })
            : ''].filter(Boolean).join(' ')
          : t('shared.oneCurrencyOffHint')}
      </p>
    </div>
  );
}

/** Pending people get the same link again: copied, to send it however you like. */
export function copyInviteLink(group: SharedGroup, t: T) {
  void navigator.clipboard?.writeText(inviteLink(group.inviteCode)).then(() => showToast(t('shared.copied')), () => {});
}


export function Members({ group, onInvite, onLeft, myName, size = 'phone' }: {
  group: SharedGroup; onInvite: () => void; onLeft: () => void; myName: string; size?: 'phone' | 'desktop';
}) {
  const t = useT();
  const desk = size === 'desktop';
  const { busy, run } = useSharedAction();
  // Repeating movements I pay or take part in: leaving stops or re-splits them (migration 0039).
  const repeats = group.recurring.some((r) => !r.template || r.template.paidBy === group.meId
    || r.template.splits.some((x) => x.memberId === group.meId));
  const leave = async () => {
    // Simplified, my net at zero is enough (migration 0032); else every pair at zero.
    if (!canLeaveGroup(group)) {
      showToast(t('shared.settleFirst'));
      return;
    }
    if (!(await confirmAction({
      tone: 'neg', title: fill(t('cf.leaveGroupTitle'), { group: group.name }),
      body: [fill(t('shared.leaveConfirm'), { group: group.name }), repeats ? t('shared.leaveRepeats') : ''].filter(Boolean).join(' '),
      rows: [{ label: t('cf.pendingBalance'), value: t('cf.youAreSettled'), tone: 'pos' }],
      confirmLabel: t('shared.leaveShort'),
    }))) return;
    void run(() => leaveGroup(group.id)).then((r) => {
      if (r === null) return;
      showToast(fill(t('shared.left'), { group: group.name }));
      onLeft();
    });
  };
  // Take someone out: same settled-up rule as leaving (migration 0058).
  const remove = async (m: SharedGroup['members'][number]) => {
    if (!canLeaveGroup({ ...group, meId: m.id })) {
      showToast(fill(t('shared.removeSettleFirst'), { name: m.displayName }));
      return;
    }
    if (!(await confirmAction({
      tone: 'neg', title: fill(t('shared.removeTitle'), { name: m.displayName }),
      body: fill(t('shared.removeConfirm'), { name: m.displayName, group: group.name }),
      confirmLabel: t('shared.remove'),
    }))) return;
    void run(() => removeMember(group.id, m.id)).then((r) => {
      if (r !== null) showToast(fill(t('shared.removed'), { name: m.displayName }));
    });
  };
  // Who left or was taken out comes back only invited (the link no longer lets them in).
  const reinvite = (m: SharedGroup['members'][number]) => {
    if (!m.userId) return;
    void run(() => inviteContact(group.id, m.userId!)).then((r) => {
      if (r !== null) showToast(fill(t('shared.reinvited'), { name: m.displayName }));
    });
  };
  const newLink = async () => {
    if (!(await confirmAction({
      tone: 'q10', title: t('shared.newLinkTitle'), body: t('shared.newLinkConfirm'), confirmLabel: t('shared.newLink'),
    }))) return;
    void run(() => regenerateInviteCode(group.id)).then((code) => {
      if (code === null) return;
      void navigator.clipboard?.writeText(inviteLink(code)).then(() => showToast(t('shared.newLinkDone')), () => showToast(t('shared.newLinkDone')));
    });
  };
  const members = [...group.members].sort((a, b) => Number(a.status === 'pending') - Number(b.status === 'pending'));
  const rows = members.map((m, i) => {
    const me = m.id === group.meId;
    const sub = m.status === 'pending' ? t('shared.invitePending') : m.status === 'left' ? t('shared.leftAccount') : m.role === 'admin' ? t('shared.admin') : t('shared.member');
    // Where to pay them: your own with Editar, the others' with Copiar.
    const pay = me ? <MyPayInfo background={desk ? 'var(--paper)' : 'var(--surface)'} />
      : m.status === 'active' && m.payAccounts.length ? <div style={{ marginTop: 6 }}><PayAccounts accounts={m.payAccounts} /></div> : null;
    return (
      <div key={m.id} style={{ padding: desk ? '7px 0' : '11px 14px', borderTop: !desk && i ? '1px solid var(--line)' : 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: desk ? 10 : 12 }}>
          <Avatar name={me ? myName || m.displayName : m.displayName} color={memberColor(group, m.id)} size={desk ? 30 : 36} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {me ? fill(t('shared.youNamed'), { name: myName || m.displayName }) : m.displayName}
            </span>
            <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: m.status === 'pending' ? 'var(--q25-text)' : 'var(--text-muted)' }}>{sub}</span>
          </span>
          {m.status === 'pending' && <TextButton onClick={() => copyInviteLink(group, t)}>{t('shared.copyLink')}</TextButton>}
          {!me && m.status !== 'left' && !busy && <TextButton tone="danger" onClick={() => void remove(m)}>{t('shared.removeShort')}</TextButton>}
          {!me && m.status === 'left' && m.userId && !busy && <TextButton onClick={() => reinvite(m)}>{t('shared.reinvite')}</TextButton>}
        </div>
        {pay && <div style={{ paddingLeft: desk ? 40 : 48 }}>{pay}</div>}
      </div>
    );
  });
  if (desk) {
    return (
      <div style={{ ...card, overflow: 'visible', padding: '8px 18px 14px' }}>
        <div style={{ fontSize: 'var(--fs-15)', fontWeight: 700, padding: '10px 0 4px' }}>{t('shared.tabMembers')}</div>
        {rows}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="button" onClick={onInvite} style={{ flex: 1, minHeight: 36, borderRadius: 10, border: '1px dashed var(--q10)', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}>
            {t('shared.inviteFriends')}
          </button>
          <button type="button" disabled={busy} onClick={() => void newLink()} style={{ minHeight: 36, padding: '0 12px', borderRadius: 10, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}>
            {t('shared.newLink')}
          </button>
          <FreezeButton group={group} variant="desktop" />
          <button type="button" disabled={busy} onClick={() => void leave()} style={{ minHeight: 36, padding: '0 12px', borderRadius: 10, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--danger-text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}>
            {t('shared.leaveShort')}
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <div style={{ ...card, marginTop: 14 }}>{rows}</div>
      <button type="button" onClick={onInvite} style={{ marginTop: 12, width: '100%', minHeight: 46, borderRadius: 14, border: '1px dashed var(--q10)', background: 'color-mix(in srgb, var(--q10) 8%, transparent)', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}>
        {t('shared.inviteFriends')}
      </button>
      <button type="button" disabled={busy} onClick={() => void newLink()} style={{ marginTop: 10, width: '100%', minHeight: 46, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}>
        {t('shared.newLink')}
      </button>
      <p style={{ margin: '6px 4px 0', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.45 }}>{t('shared.newLinkHint')}</p>
      <FreezeButton group={group} />
      <button type="button" disabled={busy} onClick={() => void leave()} style={{ marginTop: 10, width: '100%', minHeight: 46, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--danger-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}>
        {t('shared.leave')}
      </button>
    </>
  );
}
