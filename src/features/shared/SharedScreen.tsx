/**
 * Cuentas compartidas (docs/COMPARTIDAS.md; prototypes 1a and 6a).
 *
 * One route, `/compartidas/*`, so the screen stays mounted while you move
 * inside it (and the cloud is read once when it opens):
 *   /compartidas                     the list (?elegir=1: pick one for a new expense)
 *   /compartidas/nueva               new account
 *   /compartidas/:gid                one account (?tab=saldos|historial|miembros)
 *   /compartidas/:gid/invitar        invite
 *   /compartidas/:gid/gasto          new expense
 *   /compartidas/:gid/gasto/:eid     edit an expense (only whoever wrote it down)
 *   /compartidas/:gid/saldar/:mid    settle with someone
 *
 * Phone and tablet: each step is a full screen over the app (it slides in
 * from the right and covers the tab bar, with its CTA at the bottom).
 * Desktop (≥1100px): the list on the left, the account on the right, and
 * the forms as centred dialogs.
 */
import { EmptyState } from '@/components/ui/EmptyState';
import { useEffect, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { frozenSince, type SharedExpense, type SharedGroup, type SharedSnapshot } from '@/domain/shared/types';
import { showToast } from '@/components/ui/Toast';
import { useBreakpoint } from '@/app/useBreakpoint';
import { useT } from '@/i18n/language';
import { useSession } from '@/features/auth/useSession';
import { GroupCard, Invites, Totals } from './SharedList';
import { Balances, Expenses, FreezeButton, GroupHeader, History, Hero, Members } from './GroupParts';
import { InviteForm, NewGroupForm, SettleForm } from './Forms';
import { NewMovementSheet } from '@/features/movement/NewMovementSheet';
import { ghostButton, primaryButton, SectionLabel, Segmented, SvgIcon, USERS_ICON } from './ui';
import { sharedEnabled, useRefreshOnOpen, useSharedNav, useSharedState, useSharedTotals, useToMain } from './useShared';

type Tab = 'gastos' | 'saldos' | 'historial' | 'miembros';
type View =
  | { kind: 'list'; pick: boolean }
  | { kind: 'new' }
  | { kind: 'group'; gid: string; tab: Tab }
  | { kind: 'invite'; gid: string }
  | { kind: 'expense'; gid: string; eid?: string }
  | { kind: 'settle'; gid: string; mid: string; currency?: string };

function parse(splat: string, search: URLSearchParams): View {
  const [a, b, c] = splat.split('/').filter(Boolean);
  if (!a) return { kind: 'list', pick: search.get('elegir') === '1' };
  if (a === 'nueva') return { kind: 'new' };
  if (b === 'invitar') return { kind: 'invite', gid: a };
  if (b === 'gasto') return { kind: 'expense', gid: a, eid: c };
  if (b === 'saldar' && c) return { kind: 'settle', gid: a, mid: c, currency: search.get('moneda') ?? undefined };
  const tab = search.get('tab');
  return { kind: 'group', gid: a, tab: tab === 'saldos' || tab === 'historial' || tab === 'miembros' ? tab : 'gastos' };
}

const BASE = '/compartidas';

/** The expense to edit: only one this user wrote down (the server checks it too). */
function editable(group: SharedGroup, eid: string | undefined): SharedExpense | undefined {
  return eid ? group.expenses.find((e) => e.id === eid && e.mine) : undefined;
}

/** The name the others see: the profile's, else the email's first part. */
function useMyName(): string {
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const { session } = useSession();
  return settings.displayName.trim() || session?.user.email?.split('@')[0] || '';
}

function useMainCurrency(): string {
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  return settings.currency;
}

export function SharedScreen() {
  const t = useT();
  const params = useParams();
  const [search] = useSearchParams();
  const view = parse(params['*'] ?? '', search);
  const desktop = useBreakpoint() === 'desktop';
  const enabled = sharedEnabled();
  const { snapshot, available, loaded } = useSharedState();
  const refreshing = useRefreshOnOpen();

  let notice: string | null = null;
  if (!enabled) notice = t('shared.needsAccount');
  else if (!available) notice = t('shared.unavailable');
  else if (!loaded && refreshing) notice = t('shared.loading');

  if (desktop) return <DesktopShared view={view} snapshot={snapshot} notice={notice} />;
  return <PhoneShared view={view} snapshot={snapshot} notice={notice} />;
}

// ── Phone and tablet ───────────────────────────────────────────────────

function Overlay({ onBack, backLabel, right, children, bottomSpace = false }: {
  onBack: () => void; backLabel: string; right?: ReactNode; children: ReactNode; bottomSpace?: boolean;
}) {
  const t = useT();
  return (
    <div
      data-testid="shared-overlay"
      style={{
        position: 'fixed', inset: 0, zIndex: 50, background: 'var(--paper)', overflowY: 'auto', overscrollBehavior: 'contain',
        animation: 'slideInRight var(--dur-med) var(--ease-spring-out)',
      }}
    >
      <div
        style={{
          maxWidth: 600, margin: '0 auto', boxSizing: 'border-box',
          padding: `calc(var(--safe-top) + 10px) 20px ${bottomSpace ? 'calc(var(--safe-bottom) + 110px)' : 'calc(var(--safe-bottom) + 32px)'}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <button
            type="button"
            onClick={onBack}
            aria-label={`${t('nav.back')} · ${backLabel}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 2, minHeight: 44, border: 'none', background: 'none', padding: 0, color: 'var(--q10-text)', fontSize: 'var(--fs-17)', fontWeight: 500, cursor: 'pointer' }}
          >
            <span aria-hidden="true" style={{ fontSize: 'var(--fs-22)', lineHeight: 1, marginTop: -2 }}>‹</span>
            {backLabel}
          </button>
          {right}
        </div>
        {children}
      </div>
    </div>
  );
}

/** No cloud or no session: the message, and a way out (F-21). */
function Notice({ text }: { text: string }) {
  const t = useT();
  const navigate = useNavigate();
  return (
    <>
      <p role="status" style={{ margin: '24px 4px 0', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.5 }}>{text}</p>
      <button
        type="button"
        onClick={() => navigate('/')}
        style={{ marginTop: 16, minHeight: 44, padding: '0 18px', borderRadius: 14, border: 'none', background: 'var(--action)', color: 'var(--on-action)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer' }}
      >
        {t('nav.home')}
      </button>
    </>
  );
}

function PhoneShared({ view, snapshot, notice }: { view: View; snapshot: SharedSnapshot; notice: string | null }) {
  const t = useT();
  const nav = useSharedNav();
  const myName = useMyName();
  const currency = useMainCurrency();
  const home = t('nav.home');

  if (notice) {
    return (
      <Overlay onBack={() => nav.back('/')} backLabel={home}>
        <h1 style={{ margin: '4px 0 0', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.025em' }}>{t('shared.title')}</h1>
        <Notice text={notice} />
      </Overlay>
    );
  }

  if (view.kind === 'list') {
    return (
      <Overlay onBack={() => nav.back('/')} backLabel={home} bottomSpace>
        <PhoneList pick={view.pick} snapshot={snapshot} myName={myName} />
      </Overlay>
    );
  }
  if (view.kind === 'new') {
    return (
      <Overlay onBack={() => nav.back(BASE)} backLabel={t('shared.nav')} bottomSpace>
        <NewGroupForm
          layout="phone"
          snapshot={snapshot}
          currency={currency}
          myName={myName}
          onClose={() => nav.back(BASE)}
          onCreated={(id) => nav.replace(`${BASE}/${id}/invitar`)}
        />
      </Overlay>
    );
  }

  const group = snapshot.groups.find((g) => g.id === view.gid);
  if (!group) {
    return (
      <Overlay onBack={() => nav.back(BASE)} backLabel={t('shared.nav')}>
        <Notice text={t('shared.notFound')} />
      </Overlay>
    );
  }
  const groupPath = `${BASE}/${group.id}`;

  if (view.kind === 'invite') {
    return (
      <Overlay onBack={() => nav.back(groupPath)} backLabel={group.name} bottomSpace>
        <InviteForm layout="phone" group={group} onClose={() => nav.back(groupPath)} onDone={() => nav.replace(`${groupPath}?tab=miembros`)} />
      </Overlay>
    );
  }
  // "Agregar" and editing open the + sheet over the account (Root, 2026-10-19).
  let sheet: ReactNode = null;
  if (view.kind === 'expense') {
    const editing = editable(group, view.eid);
    if (view.eid && !editing) {
      return (
        <Overlay onBack={() => nav.back(groupPath)} backLabel={group.name}>
          <Notice text={t('shared.notFound')} />
        </Overlay>
      );
    }
    sheet = (
      <NewMovementSheet key={view.eid ?? 'new'} shared={{ group, expense: editing, onSaved: () => nav.replace(groupPath) }} onClose={() => nav.back(groupPath)} />
    );
  }
  const tab = view.kind === 'group' ? view.tab : 'gastos';
  if (view.kind === 'settle') {
    return (
      <Overlay onBack={() => nav.back(`${groupPath}?tab=saldos`)} backLabel={group.name} bottomSpace>
        <SettleForm
          layout="phone"
          group={group}
          memberId={view.mid}
          currency={view.currency}
          myName={myName}
          onClose={() => nav.back(`${groupPath}?tab=saldos`)}
          onSaved={() => nav.replace(`${groupPath}?tab=saldos`)}
        />
      </Overlay>
    );
  }

  return (
    <Overlay
      onBack={() => nav.back(BASE)}
      backLabel={t('shared.nav')}
      bottomSpace={tab === 'gastos'}
      right={(
        <button type="button" onClick={() => nav.go(`${groupPath}/invitar`)} style={{ border: 'none', background: 'none', color: 'var(--q10-text)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer', minHeight: 44 }}>
          {t('shared.invite')}
        </button>
      )}
    >
      <GroupHeader group={group} />
      <Hero group={group} onSettle={tab === 'saldos' ? undefined : () => nav.replace(`${groupPath}?tab=saldos`)} />
      <Segmented<Tab>
        label={group.name}
        value={tab}
        onChange={(tab) => nav.replace(tab === 'gastos' ? groupPath : `${groupPath}?tab=${tab}`)}
        options={[['gastos', t('shared.tabExpenses')], ['saldos', t('shared.tabBalances')], ['historial', t('shared.tabHistory')], ['miembros', t('shared.tabMembers')]]}
      />
      {tab === 'gastos' && (
        <>
          <div style={{ marginTop: 14 }}><Expenses group={group} /></div>
          {frozenSince(group)
            ? <BottomBar><FreezeButton group={group} variant="cta" /></BottomBar>
            : <BottomCta label={t('shared.addExpense')} onClick={() => nav.go(`${groupPath}/gasto`)} />}
        </>
      )}
      {tab === 'saldos' && <Balances group={group} onSettle={(mid, cur) => nav.go(`${groupPath}/saldar/${mid}?moneda=${cur}`)} />}
      {tab === 'historial' && <History group={group} />}
      {tab === 'miembros' && (
        <Members group={group} myName={myName} onInvite={() => nav.go(`${groupPath}/invitar`)} onLeft={() => nav.replace(BASE)} />
      )}
      {sheet}
    </Overlay>
  );
}

function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 2, padding: '14px 20px calc(var(--safe-bottom) + 20px)', background: 'linear-gradient(transparent, var(--paper) 26%)' }}>
      <div style={{ maxWidth: 560, margin: '0 auto' }}>{children}</div>
    </div>
  );
}

function BottomCta({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <BottomBar>
      <button type="button" onClick={onClick} style={{ ...primaryButton(true), width: '100%', display: 'block' }}>{label}</button>
    </BottomBar>
  );
}

function PhoneList({ pick, snapshot, myName }: { pick: boolean; snapshot: SharedSnapshot; myName: string }) {
  const t = useT();
  const nav = useSharedNav();
  const { owed, owe } = useSharedTotals(snapshot.groups);
  const toMain = useToMain(snapshot.groups);
  const open = (g: SharedGroup) => (pick && frozenSince(g) ? showToast(t('shared.err.frozen')) : pick ? nav.replace(`${BASE}/${g.id}/gasto`) : nav.go(`${BASE}/${g.id}`));
  const empty = snapshot.groups.length === 0;
  return (
    <>
      <h1 style={{ margin: '4px 0 4px', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.025em' }}>{t('shared.title')}</h1>
      {(pick || !empty) && <p style={{ margin: '0 0 18px', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.45 }}>{pick ? t('shared.pickBanner') : t('shared.intro')}</p>}
      {!pick && !empty && <Totals owed={owed} owe={owe} />}
      {!pick && <Invites invites={snapshot.invites} myName={myName} />}
      {!empty && <SectionLabel>{t('shared.yourAccounts')}</SectionLabel>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {snapshot.groups.map((g) => <GroupCard key={g.id} group={g} toMain={toMain} onOpen={() => open(g)} />)}
      </div>
      {/* Empty: the same box as Viajes and Recurrentes, with its button inside (design review 2026-11-10). */}
      {empty ? (
        <div style={{ marginTop: 14 }}>
          <EmptyState
            title={t('shared.noAccounts')}
            body={pick ? t('shared.pickAccount') : t('shared.intro')}
            action={{ label: t('shared.newAccount'), onClick: () => nav.go(`${BASE}/nueva`) }}
          />
        </div>
      ) : (
        <BottomCta label={t('shared.newAccount')} onClick={() => nav.go(`${BASE}/nueva`)} />
      )}
    </>
  );
}

// ── Desktop (6a) ───────────────────────────────────────────────────────

function DesktopShared({ view, snapshot, notice }: { view: View; snapshot: SharedSnapshot; notice: string | null }) {
  const t = useT();
  const nav = useSharedNav();
  const myName = useMyName();
  const currency = useMainCurrency();
  const { owed, owe } = useSharedTotals(snapshot.groups);
  const toMain = useToMain(snapshot.groups);
  const gid = 'gid' in view ? view.gid : null;
  const pick = view.kind === 'list' && view.pick;
  const group = gid ? snapshot.groups.find((g) => g.id === gid) : undefined;

  // The list alone leaves the right side empty: open the first account.
  const first = snapshot.groups[0]?.id;
  useEffect(() => {
    if (!notice && view.kind === 'list' && !view.pick && first) nav.replace(`${BASE}/${first}`);
  }, [notice, view, first, nav]);

  if (notice) {
    return (
      <div className="screen screen-wide">
        <h1 style={{ margin: '8px 0 0', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.025em' }}>{t('shared.title')}</h1>
        <Notice text={notice} />
      </div>
    );
  }

  const groupPath = group ? `${BASE}/${group.id}` : BASE;
  const open = (g: SharedGroup) => (pick && frozenSince(g) ? showToast(t('shared.err.frozen')) : pick ? nav.replace(`${BASE}/${g.id}/gasto`) : nav.replace(`${BASE}/${g.id}`));
  const closeTo = (to: string) => () => nav.back(to);

  return (
    <div className="screen screen-wide" data-testid="shared-desktop">
      <div style={{ display: 'grid', gridTemplateColumns: '340px minmax(0, 1fr)', gap: 28, alignItems: 'start' }}>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <h1 style={{ margin: '0 0 2px', fontSize: 'var(--fs-34)', fontWeight: 700, letterSpacing: '-0.025em' }}>{t('shared.title')}</h1>
          {pick && <p role="status" style={{ margin: 0, fontSize: 'var(--fs-15)', color: 'var(--q10-text)', fontWeight: 600 }}>{t('shared.pickBanner')}</p>}
          {snapshot.groups.length > 0 && <Totals owed={owed} owe={owe} compact />}
          <Invites invites={snapshot.invites} myName={myName} compact />
          <div style={{ fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-faint)', margin: '8px 4px 0', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{t('shared.accounts')}</div>
          {snapshot.groups.map((g) => (
            <GroupCard key={g.id} group={g} compact selected={g.id === group?.id} toMain={toMain} onOpen={() => open(g)} />
          ))}
          {snapshot.groups.length === 0 && <p style={{ margin: '0 4px', fontSize: 'var(--fs-15)', color: 'var(--text-faint)' }}>{t('shared.noAccounts')}</p>}
          <button type="button" onClick={() => nav.go(`${BASE}/nueva`)} style={{ ...ghostButton, minHeight: 44, borderStyle: 'dashed', color: 'var(--q10-text)', fontWeight: 700 }}>
            + {t('shared.newAccountShort')}
          </button>
        </aside>
        <section style={{ minWidth: 0 }}>
          {group ? (
            <>
              <GroupHeader
                group={group}
                size="desktop"
                actions={(
                  <span style={{ display: 'flex', gap: 10, flex: 'none' }}>
                    <button type="button" onClick={() => nav.go(`${groupPath}/invitar`)} style={ghostButton}>{t('shared.invite')}</button>
                    {!frozenSince(group) && (
                      <button type="button" onClick={() => nav.go(`${groupPath}/gasto`)} style={{ ...primaryButton(true), minHeight: 42, padding: '0 18px', fontSize: 'var(--fs-15)', borderRadius: 14 }}>
                        {t('shared.addExpensePlus')}
                      </button>
                    )}
                  </span>
                )}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 20, marginTop: 20, alignItems: 'start' }}>
                <Expenses group={group} size="desktop" />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
                  <Balances group={group} size="desktop" onSettle={(mid, cur) => nav.go(`${groupPath}/saldar/${mid}?moneda=${cur}`)} />
                  <History group={group} size="desktop" />
                  <Members group={group} size="desktop" myName={myName} onInvite={() => nav.go(`${groupPath}/invitar`)} onLeft={() => nav.replace(BASE)} />
                </div>
              </div>
            </>
          ) : gid ? (
            <Notice text={t('shared.notFound')} />
          ) : (
            <EmptyPanel pick={pick} onCreate={() => nav.go(`${BASE}/nueva`)} />
          )}
        </section>
      </div>

      {view.kind === 'new' && (
        <NewGroupForm
          layout="desktop"
          snapshot={snapshot}
          currency={currency}
          myName={myName}
          onClose={closeTo(BASE)}
          onCreated={(id) => nav.replace(`${BASE}/${id}/invitar`)}
        />
      )}
      {group && view.kind === 'invite' && (
        <InviteForm layout="desktop" group={group} onClose={closeTo(groupPath)} onDone={() => nav.replace(groupPath)} />
      )}
      {group && view.kind === 'expense' && (!view.eid || editable(group, view.eid)) && (
        <NewMovementSheet key={view.eid ?? 'new'} shared={{ group, expense: editable(group, view.eid), onSaved: () => nav.replace(groupPath) }} onClose={closeTo(groupPath)} />
      )}
      {group && view.kind === 'settle' && (
        <SettleForm layout="desktop" group={group} memberId={view.mid} currency={view.currency} myName={myName} onClose={closeTo(groupPath)} onSaved={() => nav.replace(groupPath)} />
      )}
    </div>
  );
}

function EmptyPanel({ pick, onCreate }: { pick: boolean; onCreate: () => void }) {
  const t = useT();
  return (
    <div style={{ display: 'grid', placeItems: 'center', textAlign: 'center', padding: '72px 24px', border: '1px dashed var(--line-strong)', borderRadius: 20 }}>
      <span style={{ width: 64, height: 64, borderRadius: 20, display: 'grid', placeItems: 'center', background: 'var(--q10-soft)', color: 'var(--q10-text)' }}>
        <SvgIcon d={USERS_ICON} size={30} />
      </span>
      <p style={{ margin: '16px 0 18px', maxWidth: 380, fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        {pick ? t('shared.pickAccount') : t('shared.intro')}
      </p>
      <button type="button" onClick={onCreate} style={{ ...primaryButton(true), minHeight: 46, padding: '0 22px', fontSize: 'var(--fs-15)', borderRadius: 14 }}>{t('shared.newAccount')}</button>
    </div>
  );
}
