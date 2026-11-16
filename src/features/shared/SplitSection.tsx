/**
 * What a shared movement adds to the + sheet (NewMovementSheet): who paid
 * or received it, the account itself included (its common fund: nobody's
 * finances, no debts), and how it's split. Everything else is the sheet's.
 */
import { useState } from 'react';
import { sharedMoney, scaleOf } from '@/domain/shared/money';
import { checkSplit, computeShares, initExact, initPct, type SplitCheck } from '@/domain/shared/split';
import { kindSign, type SharedExpense, type SharedGroup, type SharedKind, type SplitMode } from '@/domain/shared/types';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { nameIn } from './GroupParts';
import { Avatar, card, CheckCircle, Chip, memberColor, SectionLabel, Segmented, Stepper, SvgIcon, TYPE_LOOK } from './ui';

export interface SplitState {
  /** Member id, or null for the account itself. */
  payer: string | null;
  setPayer: (id: string | null) => void;
  mode: SplitMode;
  ids: string[];
  shares: Record<string, number>;
  pct: Record<string, number>;
  check: SplitCheck;
  /** Ready to save: the account paid it, or the split adds up. */
  valid: boolean;
  splits: Array<{ memberId: string; amount: number; pct?: number }>;
  changeMode: (m: SplitMode) => void;
  toggle: (id: string) => void;
  setPct: (p: Record<string, number>) => void;
  exact: Record<string, number>;
  setExact: (e: Record<string, number>) => void;
}

const NO_GROUP: SharedGroup = {
  id: '', name: '', type: 'otro', currency: 'COP', inviteCode: '', createdAt: '', meId: '',
  members: [], expenses: [], recurring: [], settlements: [],
};

function startIncl(group: SharedGroup, editing: SharedExpense | null): Record<string, boolean> {
  return Object.fromEntries(group.members.filter((m) => m.status !== 'left').map((m) => [
    m.id, editing?.paidBy ? editing.splits.some((x) => x.memberId === m.id) : m.status === 'active',
  ]));
}

/**
 * The split's state for `amount` (smallest units of `currency`), starting
 * from `editing` when there is one. `group` can arrive later (picked from
 * the + sheet's "Dividir"): everything starts over for it.
 */
export function useSplit({ group: picked, editing, amount, currency, concept }: {
  group: SharedGroup | null; editing: SharedExpense | null; amount: number; currency: string; concept: string;
}): SplitState {
  const group = picked ?? NO_GROUP;
  const allIds = group.members.filter((m) => m.status !== 'left').map((m) => m.id);
  const [payer, setPayer] = useState<string | null>(editing ? editing.paidBy : group.meId);
  const [mode, setMode] = useState<SplitMode>(editing?.paidBy ? editing.splitMode : 'equal');
  const [incl, setIncl] = useState<Record<string, boolean>>(() => startIncl(group, editing));
  const ids = allIds.filter((id) => incl[id]);
  const exactRound = scaleOf(currency) === 1 ? 1000 : scaleOf(currency);
  const [pct, setPct] = useState<Record<string, number>>(() => (editing?.paidBy && editing.splitMode === 'pct'
    ? Object.fromEntries(editing.splits.map((x) => [x.memberId, x.pct ?? 0]))
    : initPct(ids)));
  const [exact, setExact] = useState<Record<string, number>>(() => (editing?.paidBy
    ? Object.fromEntries(editing.splits.map((x) => [x.memberId, x.amount]))
    : {}));
  const [forGroup, setForGroup] = useState(group.id);
  if (forGroup !== group.id) {
    const fresh = startIncl(group, null);
    setForGroup(group.id);
    setPayer(group.meId);
    setMode('equal');
    setIncl(fresh);
    setPct(initPct(allIds.filter((id) => fresh[id])));
    setExact(initExact(amount, allIds.filter((id) => fresh[id]), exactRound));
  }
  // The exact amounts start even for every new total (an edit keeps its own).
  const [exactFor, setExactFor] = useState(editing?.amount ?? 0);
  if (exactFor !== amount) {
    setExactFor(amount);
    setExact(initExact(amount, ids, exactRound));
  }
  const shares = computeShares(mode, amount, ids, { payer: payer ?? group.meId, pct, exact });
  const check = checkSplit({ mode, amount, ids, concept, pct, exact });
  return {
    payer, setPayer, mode, ids, shares, pct, check, exact, setPct, setExact,
    valid: payer === null ? amount > 0 && concept.trim().length > 0 : check.valid,
    splits: payer === null ? [] : ids.map((m) => ({ memberId: m, amount: shares[m] ?? 0, ...(mode === 'pct' ? { pct: pct[m] ?? 0 } : {}) })),
    changeMode: (m) => {
      setMode(m);
      setPct(initPct(ids));
      setExact(initExact(amount, ids, exactRound));
    },
    toggle: (id) => {
      const next = { ...incl, [id]: !incl[id] };
      const nids = allIds.filter((x) => next[x]);
      setIncl(next);
      setPct(initPct(nids));
      setExact(initExact(amount, nids, exactRound));
    },
  };
}

/** "Quién pagó" (or "Quién recibió"), "Cómo se divide" and what it does to my finances. */
export function SplitSection({ group, split, kind, amount, currency, categoryName }: {
  group: SharedGroup; split: SplitState; kind: SharedKind; amount: number; currency: string; categoryName: string;
}) {
  const t = useT();
  const members = group.members.filter((m) => m.status !== 'left');
  const money = (n: number) => sharedMoney(n, currency);
  const received = kindSign(kind) < 0;
  const { payer, mode, shares, pct, exact, check } = split;
  const exactStep = scaleOf(currency) === 1 ? 10_000 : scaleOf(currency);
  const mine = payer === null ? 0 : shares[group.meId] ?? 0;
  const others = payer === group.meId ? amount - mine : 0;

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
      case 'each': return split.ids.length ? fill(t('shared.status.each'), { amount: money(s.value) }) : '';
    }
  })();
  const statusColor = check.tone === 'ok' ? 'var(--positive-text)' : check.tone === 'warn' ? 'var(--q25-text)' : 'var(--text-muted)';

  const effect = !amount ? t('shared.effect.empty')
    : payer === null ? t('shared.effect.fund')
      : received
        ? (mine ? fill(t('shared.effect.mineIn'), { amount: money(mine) }) : t('shared.effect.none'))
          + (others > 0 ? fill(t('shared.effect.owe'), { amount: money(others) }) : '')
        : (mine ? fill(t('shared.effect.mine'), { amount: money(mine), category: categoryName }) : t('shared.effect.none'))
          + (others > 0 ? fill(t('shared.effect.lent'), { amount: money(others) }) : '');

  const who = t(received ? 'shared.whoReceived' : 'shared.whoPaid');
  // Folded by default, like the sheet's "COP · Hoy ▾": "Pagaste tú · Partes iguales ▾".
  const [open, setOpen] = useState(false);
  const payerName = payer === null ? t(received ? 'shared.sum.fundIn' : 'shared.sum.fund')
    : payer === group.meId ? t(received ? 'shared.sum.receivedYou' : 'shared.sum.paidYou')
      : fill(t(received ? 'shared.sum.receivedBy' : 'shared.sum.paidBy'), { name: nameIn(group, payer, t) });
  const line = payer === null ? payerName : `${payerName} · ${t(`shared.sum.${mode}`)}`;
  const problem = payer !== null && amount > 0 && check.tone === 'warn' && !open;
  if (!open) {
    return (
      <div data-testid="shared-split" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <button
          type="button"
          data-testid="split-summary"
          aria-expanded={false}
          onClick={() => setOpen(true)}
          style={{ border: 'none', background: 'none', padding: '2px 4px', cursor: 'pointer', fontWeight: 600, fontSize: 'var(--fs-13)', color: 'var(--q10-text)' }}
        >
          {line} ▾
        </button>
        {problem && <div role="status" style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: statusColor, marginTop: 4 }}>{statusText}</div>}
      </div>
    );
  }
  return (
    <div data-testid="shared-split">
      <button
        type="button"
        data-testid="split-summary"
        aria-expanded
        onClick={() => setOpen(false)}
        style={{ display: 'block', margin: '0 auto', border: 'none', background: 'none', padding: '2px 4px', cursor: 'pointer', fontWeight: 600, fontSize: 'var(--fs-13)', color: 'var(--q10-text)' }}
      >
        {line} ▴
      </button>
      <SectionLabel>{who}</SectionLabel>
      <div role="radiogroup" aria-label={who} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Chip on={payer === null} onClick={() => split.setPayer(null)}>
          <span style={{ width: 26, height: 26, borderRadius: 999, display: 'grid', placeItems: 'center', background: TYPE_LOOK[group.type].color, color: 'var(--on-accent)' }}>
            <SvgIcon d={TYPE_LOOK[group.type].icon} size={15} />
          </span>
          {t('shared.theAccount')}
        </Chip>
        {members.map((m) => (
          <Chip key={m.id} on={payer === m.id} onClick={() => split.setPayer(m.id)}>
            <Avatar name={m.displayName} color={memberColor(group, m.id)} size={26} />
            {nameIn(group, m.id, t)}
          </Chip>
        ))}
      </div>

      {payer !== null && (
        <>
          <SectionLabel>{t('shared.howSplit')}</SectionLabel>
          <Segmented
            label={t('shared.howSplit')}
            value={mode}
            onChange={split.changeMode}
            options={[['equal', t('shared.modeEqualTab')], ['pct', t('shared.modePctTab')], ['exact', t('shared.modeExactTab')]]}
          />
          <div style={{ ...card, background: 'var(--paper)', marginTop: 10 }}>
            {members.map((m, i) => {
              const on = split.ids.includes(m.id);
              const isP = mode === 'pct';
              const isE = mode === 'exact';
              const name = nameIn(group, m.id, t) + (m.status === 'pending' ? t('shared.pendingSuffix') : '');
              const sub = !on ? t('shared.notIncluded') : isP ? money(shares[m.id] ?? 0) : payer === m.id ? t(received ? 'shared.receivedShort' : 'shared.paidShort') : '';
              return (
                <div key={m.id} data-testid="split-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderTop: i ? '1px solid var(--line)' : 'none', opacity: on ? 1 : 0.5 }}>
                  <CheckCircle on={on} onClick={() => split.toggle(m.id)} label={fill(t('shared.include'), { name: nameIn(group, m.id, t) })} />
                  <Avatar name={m.displayName} color={memberColor(group, m.id)} size={30} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
                    <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{sub}</span>
                  </span>
                  {on && (isP || isE) ? (
                    <Stepper
                      value={isP ? `${pct[m.id] ?? 0} %` : money(exact[m.id] ?? 0)}
                      decLabel={`${t('shared.less')} · ${nameIn(group, m.id, t)}`}
                      incLabel={`${t('shared.more')} · ${nameIn(group, m.id, t)}`}
                      onDec={() => (isP
                        ? split.setPct({ ...pct, [m.id]: Math.max(0, (pct[m.id] ?? 0) - 5) })
                        : split.setExact({ ...exact, [m.id]: Math.max(0, (exact[m.id] ?? 0) - exactStep) }))}
                      onInc={() => (isP
                        ? split.setPct({ ...pct, [m.id]: Math.min(100, (pct[m.id] ?? 0) + 5) })
                        : split.setExact({ ...exact, [m.id]: (exact[m.id] ?? 0) + exactStep }))}
                    />
                  ) : on ? (
                    <span className="figures" style={{ fontSize: 'var(--fs-15)', fontWeight: 700 }}>{money(shares[m.id] ?? 0)}</span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div role="status" data-testid="split-status" style={{ fontSize: 'var(--fs-13)', fontWeight: 600, color: statusColor, margin: '10px 4px 0' }}>{statusText}</div>
        </>
      )}
      <div data-testid="shared-effect" style={{ marginTop: 12, padding: '11px 13px', borderRadius: 14, background: 'var(--paper)', fontSize: 'var(--fs-13)', color: 'var(--text)', lineHeight: 1.45 }}>{effect}</div>
    </div>
  );
}
