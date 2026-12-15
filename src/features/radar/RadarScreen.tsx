import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconRadar } from '@tabler/icons-react';
import { Chevron } from '@/components/ui/Chevron';
import { CategoryAvatar } from '@/components/ui/CategoryIcon';
import { showToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { DEFAULT_SETTINGS, localRepository } from '@/data/local/localRepository';
import { addDays, parseISO, toISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money/format';
import { categoryColor, UNCATEGORIZED_COLOR } from '@/domain/seed/categoryColor';
import type { Category, RecurringRule, Transaction } from '@/domain/types';
import { NowRow } from '@/features/dashboard/NowRow';
import { useT } from '@/i18n/language';
import { dateLabel, fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';
import { ANT_MAX_COP, radarFindings, type RadarFinding } from './radar';

/**
 * Radar de gastos (idea 5, 1.50.0): its screen over Análisis, the entry row
 * there and the aviso on Inicio. Everything on the phone, no server.
 */

const IGNORED_KEY = 'stepup.radar.ignored';
/** The day Inicio's aviso was last opened or put away: back 7 days later at the soonest. */
const SEEN_KEY = 'stepup.radar.seenOn';
const WEEK = 7;
const EMPTY: never[] = [];
export const RADAR_CHANGED = 'stepup:radar';

function readIgnored(): string[] {
  try { return JSON.parse(localStorage.getItem(IGNORED_KEY) ?? '[]') as string[]; } catch { return []; }
}
function writeIgnored(keys: string[]): void {
  try { localStorage.setItem(IGNORED_KEY, JSON.stringify(keys.slice(-200))); } catch { /* shows again */ }
  window.dispatchEvent(new Event(RADAR_CHANGED));
}
export function markRadarSeen(today: string): void {
  try { localStorage.setItem(SEEN_KEY, today); } catch { /* shows again */ }
  window.dispatchEvent(new Event(RADAR_CHANGED));
}
/** Whether Inicio may show the aviso today: never opened, or opened 7 days ago or more. */
export function radarDue(today: string): boolean {
  let seen: string | null = null;
  try { seen = localStorage.getItem(SEEN_KEY); } catch { /* due */ }
  return !seen || toISO(addDays(parseISO(seen), WEEK)) <= today;
}

/** The findings, minus the ones put away. 120 days: enough for a price rise and the copy before it. */
export function useRadar(ignored: string[] = readIgnored()): RadarFinding[] | null {
  const today = todayISO();
  const from = toISO(addDays(parseISO(today), -120));
  const rules = useLiveQuery(() => db.recurringRules.toArray(), []) as RecurringRule[] | undefined;
  const txs = useLiveQuery(() => db.transactions.where('date').between(from, today, true, true).toArray(), [from, today]) as Transaction[] | undefined;
  const currency = (useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS).currency;
  const key = ignored.join('|');
  return useMemo(() => {
    if (!rules || !txs) return null;
    return radarFindings(txs, rules, today, new Set(key ? key.split('|') : []), currency === 'COP' ? ANT_MAX_COP : Infinity);
  }, [rules, txs, today, key, currency]);
}

/** Every text starts uppercase (Root's rule), whatever was typed. */
const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

export function findingTitle(f: RadarFinding, t: ReturnType<typeof useT>): string {
  return cap(rawTitle(f, t));
}

function rawTitle(f: RadarFinding, t: ReturnType<typeof useT>): string {
  if (f.kind === 'ant') return fill(t('radar.ant'), { name: f.name, n: f.count });
  if (f.kind === 'rise') return fill(t('radar.rise'), { name: f.name, amount: formatMoney(f.by) });
  return fill(t('radar.twice'), { name: f.name, n: f.ids.length, date: dateLabel(f.date, t) });
}

function findingSub(f: RadarFinding, t: ReturnType<typeof useT>): string {
  if (f.kind === 'ant') return fill(t('radar.antSub'), { amount: formatMoney(f.amount) });
  if (f.kind === 'rise') return fill(t('radar.riseSub'), { date: dateLabel(f.since, t), now: formatMoney(f.amount) });
  return fill(t('radar.twiceSub'), { amount: formatMoney(f.amount) });
}

/** Inicio: the first finding, at most once a week (informe: no more than one aviso a week). */
export function HomeRadar() {
  const t = useT();
  const navigate = useNavigate();
  const today = todayISO();
  const found = useRadar();
  if (!found || found.length === 0 || !radarDue(today)) return null;
  return (
    <NowRow
      testId="home-radar"
      icon={<IconRadar size={20} stroke={1.8} aria-hidden />}
      text={findingTitle(found[0]!, t)}
      action={t('radar.open')}
      onClick={() => { markRadarSeen(today); navigate('/analisis/radar'); }}
    />
  );
}

/** The row in Análisis that opens the radar, only while it has something. */
export function RadarEntry() {
  const t = useT();
  const navigate = useNavigate();
  const found = useRadar();
  if (!found || found.length === 0) return null;
  return (
    <button type="button" data-testid="radar-entry" onClick={() => navigate('/analisis/radar')} style={entryStyle}>
      <span aria-hidden style={tileStyle}><IconRadar size={22} stroke={1.8} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 600, fontSize: 'var(--fs-17)' }}>{t('radar.title')}</span>
        <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', marginTop: 1 }}>
          {found.length === 1 ? t('radar.entryOne') : fill(t('radar.entryN'), { n: found.length })}
        </span>
      </span>
      <span aria-hidden style={{ color: 'var(--text-faint)', display: 'flex', flex: 'none' }}><Chevron dir="right" size={20} /></span>
    </button>
  );
}

export function RadarScreen() {
  const t = useT();
  const navigate = useNavigate();
  const [ignored, setIgnored] = useState(readIgnored);
  const found = useRadar(ignored);
  const categories = useLiveQuery(() => localRepository.listCategories(), []) ?? EMPTY;
  const catById = useMemo(() => new Map(categories.map((c: Category) => [c.id, c])), [categories]);
  // Opened from anywhere counts as seen: Inicio waits a week (audit 2026-12-15, P2-7).
  useEffect(() => { markRadarSeen(todayISO()); }, []);

  function seen(f: RadarFinding) {
    const before = ignored;
    const next = [...ignored, f.key];
    writeIgnored(next);
    setIgnored(next);
    showToast(t('radar.hidden'), () => { writeIgnored(before); setIgnored(before); });
  }

  return (
    <div role="region" aria-label={t('radar.title')} data-testid="radar-screen" style={{ position: 'fixed', inset: 0, zIndex: 45, background: 'var(--paper)', animation: 'slideInRight .38s var(--ease-spring-out)' }}>
      <div className="noscroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto', padding: 'calc(var(--safe-top) + 12px) 20px 120px' }}>
        <div style={{ maxWidth: 560, marginInline: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
            <button type="button" onClick={() => navigate('/analisis')} style={linkButton}>
              <Chevron dir="left" size={20} />{t('nav.analytics')}
            </button>
          </div>
          <h1 style={{ margin: '4px 0 6px', fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-.025em' }}>{t('radar.title')}</h1>
          <p style={{ margin: '0 0 18px', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('radar.lead')}</p>
          {found && found.length === 0 && <p style={{ margin: '0 4px', fontSize: 'var(--fs-15)', color: 'var(--text-muted)' }}>{t('radar.empty')}</p>}
          {found && found.length > 0 && (
            <div style={{ background: 'var(--surface)', borderRadius: 20, padding: '2px 16px' }}>
              {found.map((f, i) => {
                const c = f.categoryId ? catById.get(f.categoryId) : undefined;
                return (
                  <div key={f.key} data-testid="radar-row" style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 0', borderBottom: i < found.length - 1 ? '1px solid var(--line)' : 'none' }}>
                    <CategoryAvatar icon={c?.icon} color={c ? categoryColor(c) : UNCATEGORIZED_COLOR} size={40} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="figures" style={{ fontSize: 'var(--fs-17)', fontWeight: 500, color: f.kind === 'ant' ? 'var(--text)' : 'var(--danger-text)' }}>{findingTitle(f, t)}</div>
                      <div className="figures" style={{ fontSize: 'var(--fs-13)', color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.4 }}>{findingSub(f, t)}</div>
                      <button type="button" onClick={() => seen(f)} style={seenButton}>{t('radar.seen')}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const linkButton: CSSProperties = {
  border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', fontWeight: 500, cursor: 'pointer', padding: '0 8px 0 0', minHeight: 44,
  display: 'flex', alignItems: 'center', gap: 4,
};
const seenButton: CSSProperties = {
  marginTop: 8, minHeight: 44, padding: '0 16px', borderRadius: 999, border: '1px solid var(--line)', background: 'none',
  color: 'var(--text)', fontSize: 'var(--fs-13)', fontWeight: 600, cursor: 'pointer',
};
export const entryStyle: CSSProperties = {
  width: '100%', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 20,
  border: 'none', background: 'var(--surface)', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
};
export const tileStyle: CSSProperties = {
  width: 40, height: 40, borderRadius: 14, flex: 'none', display: 'grid', placeItems: 'center',
  background: 'var(--surface-sunken)', color: 'var(--text-muted)',
};
