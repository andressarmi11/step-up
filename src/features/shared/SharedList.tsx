/**
 * The list of shared accounts (prototype 1a "Lista"; on desktop, 6a's left
 * column): totals, invitations received, your accounts, and on the phone
 * the "Nueva cuenta compartida" CTA (drawn by the screen).
 */
import { formatMoney } from '@/domain/money/format';
import { myNets } from '@/domain/shared/simplify';
import { sharedMoney } from '@/domain/shared/money';
import { frozenSince, type SharedGroup, type SharedInvite } from '@/domain/shared/types';
import { answerInvite } from '@/data/supabase/shared';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { showToast } from '@/components/ui/Toast';
import { Avatar, card, memberColor, SectionLabel, peopleText, Tile, TYPE_LOOK } from './ui';
import { useSharedAction } from './useShared';
import { confirmAction } from '@/components/ui/ConfirmSheet';

export function balanceLook(n: number, t: ReturnType<typeof useT>): { text: string; color: string } {
  if (n > 0) return { text: t('shared.owed'), color: 'var(--positive-text)' };
  if (n < 0) return { text: t('shared.owe'), color: 'var(--danger-text)' };
  return { text: t('shared.settledUp'), color: 'var(--text-faint)' };
}

/**
 * What the account says about me, per currency (since 1.27.0 each expense
 * keeps its own): the label, and each amount in its own colour. With more
 * than one currency, or another than the account's, each carries its code
 * ("10 USD · 50.000 COP").
 */
export function netLook(group: SharedGroup, t: ReturnType<typeof useT>): {
  text: string; color: string; parts: Array<{ key: string; text: string; color: string }>;
} {
  // "Todo en una moneda": a single total (simplify.ts); else per currency.
  const nets = myNets(group);
  const many = nets.length > 1 || nets.some((n) => n.currency !== group.currency);
  const signs = new Set(nets.map((n) => Math.sign(n.amount)));
  const head = signs.size > 1
    ? { text: t('shared.mixedBalance'), color: 'var(--text)' }
    : balanceLook(nets[0]?.amount ?? 0, t);
  return {
    ...head,
    parts: nets.map((n) => ({
      key: n.currency,
      text: sharedMoney(Math.abs(n.amount), n.currency) + (many ? ` ${n.currency}` : ''),
      color: balanceLook(n.amount, t).color,
    })),
  };
}

/**
 * The same, in the user's main currency for the list of accounts (each
 * account keeps its own currencies inside). Null while a rate is missing.
 */
export function mainNetLook(
  group: SharedGroup, t: ReturnType<typeof useT>, toMain: (amount: number, currency: string) => number | null,
): ReturnType<typeof netLook> | null {
  let total = 0;
  for (const n of myNets(group)) {
    const v = toMain(n.amount, n.currency);
    if (v === null) return null;
    total += v;
  }
  const head = balanceLook(total, t);
  return { ...head, parts: total ? [{ key: 'main', text: formatMoney(Math.abs(total)), color: head.color }] : [] };
}

export function NetParts({ parts }: { parts: ReturnType<typeof netLook>['parts'] }) {
  return (
    <>
      {parts.map((p, i) => (
        <span key={p.key} style={{ color: p.color }}>{i ? ' · ' : ''}{p.text}</span>
      ))}
    </>
  );
}

export function groupSub(group: SharedGroup, t: ReturnType<typeof useT>): string {
  const live = group.members.filter((m) => m.status !== 'left');
  const pending = live.filter((m) => m.status === 'pending').length;
  return peopleText(t, live.length)
    + (pending ? ` · ${fill(t(pending === 1 ? 'shared.pendingCountOne' : 'shared.pendingCount'), { n: pending })}` : '');
}

export function Totals({ owed, owe, compact = false }: { owed: number; owe: number; compact?: boolean }) {
  const t = useT();
  const cell = (label: string, value: number, color: string) => (
    <div style={{ background: 'var(--surface)', padding: compact ? '12px 14px' : '14px 16px' }}>
      <div style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{label}</div>
      <div className="figures" style={{ fontSize: compact ? 'var(--fs-17)' : 'var(--fs-22)', fontWeight: 600, color, marginTop: 2 }}>{formatMoney(value)}</div>
    </div>
  );
  return (
    <div
      data-testid="shared-totals"
      style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, background: 'var(--line)', borderRadius: compact ? 14 : 20,
        overflow: 'hidden', border: 'none',
      }}
    >
      {cell(t('shared.owed'), owed, 'var(--positive-text)')}
      {cell(t('shared.owe'), owe, 'var(--danger-text)')}
    </div>
  );
}

export function Invites({ invites, myName, compact = false }: { invites: SharedInvite[]; myName: string; compact?: boolean }) {
  const t = useT();
  const { busy, run } = useSharedAction();
  if (invites.length === 0) return null;
  return (
    <>
      {!compact && <SectionLabel>{t('shared.invitations')}</SectionLabel>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {invites.map((iv) => (
          <div
            key={iv.memberId}
            style={{
              ...card, padding: compact ? 12 : 14, display: 'flex', flexDirection: 'column', gap: compact ? 10 : 12,
              borderRadius: compact ? 14 : 20, borderColor: 'color-mix(in srgb, var(--q25) 40%, var(--line))',
            }}
          >
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Avatar name={iv.inviterName || iv.groupName} color="var(--q25)" size={compact ? 32 : 38} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>
                  {iv.inviterName
                    ? fill(t('shared.invitedYou'), { name: iv.inviterName, group: iv.groupName })
                    : fill(t('shared.invitedYouNoName'), { group: iv.groupName })}
                </span>
                <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginTop: 2 }}>
                  {fill(t('shared.inviteSub'), { people: peopleText(t, iv.memberCount) })}
                </span>
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void (async () => {
                  // Joining later needs a new invite: asked first.
                  if (!(await confirmAction({
                    tone: 'neg', title: fill(t('cf.declineInviteTitle'), { group: iv.groupName }),
                    body: t('cf.declineInviteBody'), confirmLabel: t('shared.decline'),
                  }))) return;
                  if (await run(() => answerInvite(iv.memberId, false, myName))) showToast(t('shared.declined'));
                })()}
                style={{ minHeight: 40, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'none', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer', color: 'var(--text)' }}
              >
                {t('shared.decline')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => answerInvite(iv.memberId, true, myName)).then((r) => { if (r) showToast(fill(t('shared.joined'), { group: iv.groupName })); })}
                style={{ minHeight: 40, borderRadius: 14, border: 'none', background: 'var(--action)', color: 'var(--on-action)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}
              >
                {t('shared.join')}
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function GroupCard({ group, selected = false, compact = false, toMain, onOpen }: {
  group: SharedGroup; selected?: boolean; compact?: boolean;
  /** Shows the balance in the user's main currency. */
  toMain?: (amount: number, currency: string) => number | null;
  onOpen: () => void;
}) {
  const t = useT();
  const b = (toMain && mainNetLook(group, t, toMain)) || netLook(group, t);
  const look = TYPE_LOOK[group.type];
  const live = group.members.filter((m) => m.status !== 'left');
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? 'true' : undefined}
      className="row-hover"
      style={{
        width: '100%', padding: compact ? 12 : 14, display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer',
        textAlign: 'left', color: 'var(--text)', borderRadius: compact ? 14 : 20,
        border: `1px solid ${selected ? 'var(--q10)' : 'var(--line)'}`,
        background: selected ? 'var(--q10-soft)' : 'var(--surface)',
      }}
    >
      <Tile icon={look.icon} color={look.color} size={compact ? 40 : 44} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: compact ? 'var(--fs-15)' : 'var(--fs-17)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {group.name}
          {frozenSince(group) && (
            <span data-testid="shared-frozen-chip" style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 999, verticalAlign: 'middle', background: 'color-mix(in srgb, var(--q10) 12%, transparent)', color: 'var(--q10-text)', fontSize: 'var(--fs-12)', fontWeight: 600 }}>
              {t('shared.frozenShort')}
            </span>
          )}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: compact ? 2 : 5 }}>
          {!compact && (
            <span style={{ display: 'flex' }}>
              {live.slice(0, 4).map((m) => (
                <span key={m.id} style={{ marginRight: -6 }}>
                  <Avatar name={m.displayName} color={memberColor(group, m.id)} size={22} ring="var(--surface)" />
                </span>
              ))}
            </span>
          )}
          <span style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', marginLeft: compact ? 0 : 8 }}>{groupSub(group, t)}</span>
        </span>
      </span>
      <span style={{ textAlign: 'right', flex: 'none' }}>
        <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: b.color, fontWeight: 600 }}>{b.text}</span>
        <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600, color: b.color }}>
          <NetParts parts={b.parts} />
        </span>
      </span>
    </button>
  );
}
