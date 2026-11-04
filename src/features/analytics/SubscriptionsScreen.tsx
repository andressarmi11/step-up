import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { monthName } from '@/components/ui/MonthNav';
import { showToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { localRepository } from '@/data/local/localRepository';
import { materializeRecurringRules } from '@/data/local/materialize';
import { todayISO } from '@/lib/todayISO';
import { formatMoney } from '@/domain/money/format';
import { detectSubscriptions, ruleFromDetected, subscriptions } from '@/domain/recurring/subscriptions';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import type { Category, RecurringRule, Transaction } from '@/domain/types';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';

const IGNORED_KEY = 'stepup.subscriptions.ignored';
const EMPTY: never[] = [];

function readIgnored(): string[] {
  try { return JSON.parse(localStorage.getItem(IGNORED_KEY) ?? '[]') as string[]; } catch { return []; }
}
function writeIgnored(keys: string[]): void {
  try { localStorage.setItem(IGNORED_KEY, JSON.stringify(keys)); } catch { /* shows again */ }
}

/** What Análisis needs for its entry card: the monthly total and how many were found. */
export function useSubscriptions(ignored: string[] = readIgnored()) {
  const today = todayISO();
  const rules = useLiveQuery(() => db.recurringRules.toArray(), []) as RecurringRule[] | undefined;
  const txs = useLiveQuery(() => db.transactions.where('date').between(`${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, today, true, true).toArray(), [today]) as Transaction[] | undefined;
  const key = ignored.join('|');
  return useMemo(() => {
    if (!rules || !txs) return null;
    const list = subscriptions(rules, txs, today);
    return {
      list,
      monthly: list.reduce((s, x) => s + x.monthly, 0),
      found: detectSubscriptions(txs, rules, new Set(key ? key.split('|') : []), today),
    };
  }, [rules, txs, today, key]);
}

/** The row under the balance in Análisis that opens Suscripciones. */
export function SubscriptionsEntry() {
  const t = useT();
  const navigate = useNavigate();
  const s = useSubscriptions();
  if (!s || (s.list.length === 0 && s.found.length === 0)) return null;
  const sub = s.found.length > 0
    ? (s.found.length === 1 ? t('subs.foundOne') : fill(t('subs.foundN'), { n: s.found.length }))
    : fill(t('subs.entrySub'), { amount: formatMoney(s.monthly) });
  return (
    <button type="button" data-testid="subs-entry" onClick={() => navigate('/analisis/suscripciones')} style={entryStyle}>
      <span aria-hidden style={tileStyle}>↻</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>{t('subs.title')}</span>
        <span style={{ display: 'block', fontSize: 13, color: s.found.length ? 'var(--warning)' : 'var(--text-muted)', marginTop: 1 }}>{sub}</span>
      </span>
      <span aria-hidden style={{ color: 'var(--text-faint)', fontSize: 22 }}>›</span>
    </button>
  );
}

/**
 * "Suscripciones" (novedades-producto §6): the repeating fixed expenses with
 * what they cost a month and a year, their next charge and a recent price
 * rise; above them, charges that repeat but aren't a repeating yet.
 */
export function SubscriptionsScreen() {
  const t = useT();
  const navigate = useNavigate();
  const [ignored, setIgnored] = useState(readIgnored);
  const s = useSubscriptions(ignored);
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const catById = useMemo(() => new Map(categories.map((c: Category) => [c.id, c])), [categories]);
  const [busy, setBusy] = useState(false);

  const avatar = (categoryId: string | null) => {
    const c = categoryId ? catById.get(categoryId) : undefined;
    return <CategoryAvatar icon={c?.icon} color={c ? categoryColor(c) : UNCATEGORIZED_COLOR} size={40} />;
  };

  async function make() {
    if (!s || busy) return;
    setBusy(true);
    try {
      const rules = s.found.map((d) => ruleFromDetected(d, crypto.randomUUID()));
      for (const r of rules) await localRepository.saveRecurringRule(r);
      await materializeRecurringRules();
      showToast(t('subs.made'), () => { void Promise.all(rules.map((r) => localRepository.deleteRecurringRule(r.id))); });
    } finally {
      setBusy(false);
    }
  }

  function ignore() {
    if (!s) return;
    const before = ignored;
    const next = [...new Set([...ignored, ...s.found.map((d) => d.key)])];
    writeIgnored(next);
    setIgnored(next);
    showToast(t('subs.ignored'), () => { writeIgnored(before); setIgnored(before); });
  }

  const subtitle = (x: NonNullable<typeof s>['list'][number]) => {
    if (x.rise) return fill(t('subs.rose'), { amount: formatMoney(x.rise.by), month: monthName(Number(x.rise.since.slice(5, 7))) });
    return x.next ? fill(t('subs.next'), { date: dateLabel(x.next, t) }) : t('subs.noNext');
  };

  return (
    <div role="region" aria-label={t('subs.title')} style={{ position: 'fixed', inset: 0, zIndex: 45, background: 'var(--paper)', animation: 'slideInRight .38s var(--ease-spring-out)' }}>
      <div className="noscroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto', padding: 'calc(var(--safe-top) + 12px) 20px 120px' }}>
        <div style={{ maxWidth: 560, marginInline: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
            <button type="button" onClick={() => navigate('/analisis')} style={linkButton}>
              <span aria-hidden style={{ fontSize: 24, lineHeight: 1 }}>‹</span>{t('nav.analytics')}
            </button>
          </div>
          <h1 style={{ margin: '4px 0 16px', fontSize: 30, fontWeight: 700, letterSpacing: '-.025em' }}>{t('subs.title')}</h1>

          {s && (<>
            <div style={{ ...card, display: 'flex', justifyContent: 'space-between', padding: '16px 18px' }}>
              <div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('subs.perMonth')}</div>
                <div data-testid="subs-month" style={figure}>{formatMoney(s.monthly)}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('subs.perYear')}</div>
                <div data-testid="subs-year" style={{ ...figure, color: 'var(--danger-text)' }}>{formatMoney(s.monthly * 12)}</div>
              </div>
            </div>

            {s.found.length > 0 && (
              <section aria-label={t('subs.newBadge')} style={{ position: 'relative', marginTop: 22, padding: '18px 16px 16px', borderRadius: 20, border: '2px dashed var(--warning)', background: 'var(--warning-soft)' }}>
                <span style={{ position: 'absolute', top: -11, right: 14, padding: '2px 10px', borderRadius: 10, background: 'var(--warning)', color: 'var(--on-accent)', fontSize: 11, fontWeight: 700, letterSpacing: '.04em' }}>
                  {t('subs.newBadge').toUpperCase()}
                </span>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                  {s.found.length === 1 ? t('subs.foundOne') : fill(t('subs.foundN'), { n: s.found.length })}
                </h2>
                <p style={{ margin: '4px 0 6px', fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('subs.foundSub')}</p>
                {s.found.map((d) => (
                  <Row key={d.key} icon={avatar(d.categoryId)} name={d.name} sub={fill(t('subs.everyMonth'), { day: d.day })} amount={d.amount} />
                ))}
                <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                  <button type="button" disabled={busy} onClick={() => void make()} style={{ ...button, flex: 1, border: 'none', background: 'var(--q10)', color: 'var(--on-accent)' }}>{t('subs.make')}</button>
                  <button type="button" onClick={ignore} style={{ ...button, flex: 1, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)' }}>{t('subs.ignore')}</button>
                </div>
              </section>
            )}

            <h2 style={{ margin: '26px 4px 10px', fontSize: 18, fontWeight: 700 }}>{t('subs.yours')}</h2>
            {s.list.length === 0
              ? <p style={{ margin: '0 4px', fontSize: 14, color: 'var(--text-muted)' }}>{t('subs.empty')}</p>
              : (
                <div style={{ ...card, padding: '2px 16px' }}>
                  {s.list.map((x) => (
                    <Row key={x.rule.id} icon={avatar(x.rule.categoryId)} name={x.rule.name} sub={subtitle(x)} amount={x.rule.amount} warn={!!x.rise} />
                  ))}
                </div>
              )}
          </>)}
        </div>
      </div>
    </div>
  );
}

function Row({ icon, name, sub, amount, warn = false }: { icon: ReactNode; name: string; sub: string; amount: number; warn?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--line)' }}>
      {icon}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
        <div style={{ fontSize: 13, color: warn ? 'var(--danger-text)' : 'var(--text-muted)' }}>{sub}</div>
      </div>
      <div style={{ fontWeight: 700, fontSize: 16, fontFamily: 'var(--font-figures)', whiteSpace: 'nowrap' }}>{formatMoney(amount)}</div>
    </div>
  );
}

const card: CSSProperties = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20 };
const figure: CSSProperties = { fontSize: 24, fontWeight: 700, fontFamily: 'var(--font-figures)', letterSpacing: '-.02em', marginTop: 2 };
const button: CSSProperties = { height: 52, borderRadius: 16, fontWeight: 700, fontSize: 15, cursor: 'pointer' };
const linkButton: CSSProperties = {
  border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 16, fontWeight: 500, cursor: 'pointer', padding: 0,
  display: 'flex', alignItems: 'center', gap: 4,
};
const entryStyle: CSSProperties = {
  width: '100%', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 20,
  border: '1px solid var(--line)', background: 'var(--surface)', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
};
const tileStyle: CSSProperties = {
  width: 40, height: 40, borderRadius: 12, flex: 'none', display: 'grid', placeItems: 'center', fontSize: 20, fontWeight: 700,
  background: 'color-mix(in srgb, var(--cat-suscripciones) 16%, var(--surface))', color: 'var(--cat-suscripciones)',
};
