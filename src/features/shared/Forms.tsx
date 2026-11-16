/**
 * The forms of a shared account (prototype 1a; 6a's centred dialogs):
 * new account, invite and settle. A movement is added with the + sheet
 * (NewMovementSheet, with its SplitSection). Each one is a FormShell: on
 * the phone a full screen with the CTA pinned at the bottom, on desktop a
 * centred dialog with Cancelar + CTA at the bottom right (Esc or a click
 * outside closes it).
 */
import { useMemo, useState, type ReactNode } from 'react';
import { pairBalance } from '@/domain/shared/balance';
import { simplifiedPair } from '@/domain/shared/simplify';
import { scaleOf, sharedMoney } from '@/domain/shared/money';
import {
  GROUP_TYPES, SETTLE_METHODS, type SettleMethod, type SharedGroup, type SharedGroupType, type SharedSnapshot,
} from '@/domain/shared/types';
import type { Category } from '@/domain/types';
import { createGroup, settle } from '@/data/supabase/shared';
import { memberName } from '@/data/sync/shared';
import { ChipRow } from '@/components/ui/ChipRow';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';
import { showToast } from '@/components/ui/Toast';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { useDialogo } from '@/components/ui/useDialogo';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import {
  Avatar, card, CheckCircle, Chip, ghostButton, inputStyle, memberColor, primaryButton, SectionLabel,
  Stepper, SvgIcon, TextButton, TYPE_LOOK,
} from './ui';
import { copyInviteLink } from './GroupParts';
import { displayLink, inviteLink, useSharedAction } from './useShared';
import { MyPayInfo, PayAccounts } from './PayInfo';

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
        <h1 style={{ margin: '4px 0 2px', fontSize: 'var(--fs-22)', fontWeight: 700, letterSpacing: '-0.025em' }}>{title}</h1>
        {subtitle && <p style={{ margin: 0, fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{subtitle}</p>}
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
          background: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: 20, padding: '22px 24px',
          boxShadow: 'var(--shadow-3)', animation: 'dialogIn var(--dur-med) var(--ease-spring-out)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontWeight: 700, fontSize: 'var(--fs-22)' }}>{title}</span>
            {subtitle && <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{subtitle}</span>}
          </span>
          <button type="button" aria-label={t('shared.close')} onClick={onClose} style={{ width: 34, height: 34, borderRadius: 999, border: 'none', background: 'var(--surface-sunken)', color: 'var(--text-muted)', cursor: 'pointer' }}>✕</button>
        </div>
        {children}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={onClose} style={ghostButton}>{t('shared.cancel')}</button>
          <button type="button" onClick={cta.onClick} disabled={!cta.enabled} style={{ ...primaryButton(cta.enabled), minHeight: 42, padding: '0 22px', fontSize: 'var(--fs-15)', borderRadius: 14 }}>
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
        <p style={{ margin: '0 4px', fontSize: 'var(--fs-13)', color: 'var(--text-faint)' }}>{t('shared.noContacts')}</p>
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
                  ...(desk ? { borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)' } : { border: 'none', borderTop: i ? '1px solid var(--line)' : 'none', background: 'none' }),
                }}
              >
                <Avatar name={c.name} color={c.color} size={desk ? 28 : 34} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 500 }}>{c.name}</span>
                  {!desk && <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('shared.usesStepUp')}</span>}
                </span>
                <CheckCircle on={on} label={c.name} />
              </button>
            );
          })}
        </div>
      )}
      <p style={{ margin: '12px 4px 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('shared.privacyNote')}</p>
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
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', minHeight: 44, padding: '0 14px', borderRadius: 14, background: 'var(--paper)', fontSize: 'var(--fs-15)', fontWeight: 600, minWidth: 0 }}>
            <span data-testid="invite-link" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayLink(link)}</span>
          </div>
          <button type="button" onClick={copy} style={{ ...ghostButton, minHeight: 44, color: 'var(--q10-text)', fontWeight: 700 }}>{t('shared.copy')}</button>
          <button type="button" onClick={whatsapp} style={{ minHeight: 44, padding: '0 16px', borderRadius: 14, border: 'none', background: 'var(--whatsapp)', color: 'var(--on-whatsapp)', fontWeight: 700, fontSize: 'var(--fs-15)', cursor: 'pointer' }}>{t('shared.whatsappShort')}</button>
        </div>
      ) : (
        <div style={{ ...card, overflow: 'visible', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 46, padding: '0 14px', borderRadius: 14, background: 'var(--paper)', fontSize: 'var(--fs-15)', fontWeight: 600 }}>
            <span data-testid="invite-link" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayLink(link)}</span>
            <TextButton onClick={copy}>{t('shared.copy')}</TextButton>
          </div>
          <button type="button" onClick={whatsapp} style={{ minHeight: 44, borderRadius: 14, border: 'none', background: 'var(--whatsapp)', color: 'var(--on-whatsapp)', fontWeight: 700, fontSize: 'var(--fs-15)', cursor: 'pointer' }}>{t('shared.whatsapp')}</button>
        </div>
      )}
      {/* People invited from "Agregar personas" who haven't answered yet. */}
      {pending.length > 0 && <SectionLabel>{t('shared.pending')}</SectionLabel>}
      {pending.length > 0 && <div style={{ ...card, background: desk ? 'var(--paper)' : 'var(--surface)', border: desk ? 'none' : card.border }}>
        {pending.map((m, i) => (
          <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
            <Avatar name={m.displayName} color={memberColor(group, m.id)} size={desk ? 30 : 34} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-15)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.displayName}</span>
            <span style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--q25-text)' }}>{t('shared.pendingOne')}</span>
            <TextButton onClick={() => copyInviteLink(group, t)}>{t('shared.copyLink')}</TextButton>
          </div>
        ))}
      </div>}
      <p style={{ margin: '12px 4px 0', fontSize: 'var(--fs-12)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('shared.whatTheySee')}</p>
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
  const payee = group.members.find((m) => m.id === memberId)?.payAccounts ?? [];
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
      <span style={{ fontSize: 'var(--fs-13)', fontWeight: 600 }}>{label(id)}</span>
    </span>
  );

  const save = async () => {
    if (!amount || busy) return;
    const paid = Math.min(amount, full);
    // Records money moving between two people: asked first (DIALOGOS.md 2b).
    if (!(await confirmAction({
      tone: 'q10',
      title: fill(t(pay ? 'cf.settlePayTitle' : 'cf.settleReceiveTitle'), { name: other, amount: money(paid) }),
      body: group.name,
      rows: [
        { label: pay ? fill(t('cf.youOwe'), { name: other }) : fill(t('cf.owesYou'), { name: other }), value: money(full) },
        { label: t('cf.settleNow'), value: money(paid), tone: pay ? 'neg' : 'pos' },
        { label: t('cf.remainingBalance'), value: money(full - paid) },
      ],
      confirmLabel: t('shared.recordPayment'),
    }))) return;
    const id = await run(() => settle({
      groupId: group.id, from, to, amount: paid, method, date: todayISO(),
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
      <div style={{ textAlign: 'center', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>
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
        <button type="button" onClick={() => setAmount(full)} style={{ minHeight: 34, padding: '0 14px', borderRadius: 999, border: '1px solid var(--line-strong)', background: 'none', color: 'var(--text)', fontWeight: 600, fontSize: 'var(--fs-13)', cursor: 'pointer' }}>
          {fill(t('shared.all'), { amount: money(full) })}
        </button>
      </div>
      <div className="figures" style={{ textAlign: 'center', fontSize: 'var(--fs-12)', color: 'var(--q25-text)', marginTop: 8, minHeight: 16 }}>
        {amount < full ? fill(t('shared.remaining'), { amount: money(full - amount) }) : ''}
      </div>
      {/* Where the money goes: the payee's details, with Copiar. */}
      <SectionLabel>{pay ? fill(t('shared.pay.sendTo'), { name: other }) : t('shared.pay.yours')}</SectionLabel>
      <div style={{ padding: '11px 13px', borderRadius: 14, background: fieldBg(layout) }}>
        {pay
          ? (payee.length ? <PayAccounts accounts={payee} /> : (
            <div style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{fill(t('shared.pay.missing'), { name: other })}</div>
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
      <div style={{ marginTop: 16, padding: '11px 13px', borderRadius: 14, background: fieldBg(layout), fontSize: 'var(--fs-13)', color: 'var(--text)', lineHeight: 1.45 }}>
        {pay ? t('shared.note.pay') : t('shared.note.receive')}
      </div>
    </FormShell>
  );
}

export { SvgIcon };
