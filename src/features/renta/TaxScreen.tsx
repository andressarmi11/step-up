import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconReceiptTax } from '@tabler/icons-react';
import { Chevron } from '@/components/ui/Chevron';
import { db } from '@/data/db';
import { DEFAULT_SETTINGS, localRepository } from '@/data/local/localRepository';
import { formatMoney } from '@/domain/money/format';
import type { Transaction } from '@/domain/types';
import { entryStyle, tileStyle } from '@/features/radar/RadarScreen';
import { useT } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { todayISO } from '@/lib/todayISO';
import { LIMIT_UVT, NEAR, taxSummary, toPesos, type TaxLine, type TaxSummary } from './renta';

/**
 * Resumen para la renta (idea 7, 1.50.0): only for people who keep their
 * money in pesos (the DIAN limits are Colombian). Orientative, said twice.
 */
const DIAN_URL = 'https://www.dian.gov.co/';

/** Whole percent, rounded down in both places so the entry and the screen agree. */
const pctOf = (share: number) => Math.min(999, Math.floor(share * 100));

/** null while loading; 'other' when the money isn't in pesos (the limits are Colombian). */
function useTax(year: number): TaxSummary | 'other' | null {
  const today = todayISO();
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const methods = useLiveQuery(() => localRepository.listPaymentMethods(), []);
  // Cuotas of a purchase made this year fall up to 48 months later.
  const rows = useLiveQuery(() => db.transactions.where('date').between(`${year}-01-01`, `${year + 5}-01-31`, true, true).toArray(), [year]) as Transaction[] | undefined;
  return useMemo(() => {
    if (settings.currency !== 'COP') return 'other';
    if (!rows || !methods) return null;
    const credit = new Set(methods.filter((m) => m.type === 'credit').map((m) => m.id));
    return taxSummary(rows, credit, year, today);
  }, [rows, methods, settings.currency, year, today]);
}

/** The row in Análisis: this year's nearest limit, or the warning. */
export function TaxEntry() {
  const t = useT();
  const navigate = useNavigate();
  const year = Number(todayISO().slice(0, 4));
  const s = useTax(year);
  if (!s || s === 'other') return null;
  const top = Math.max(s.income.share, s.card.share, s.spend.share);
  const sub = s.over ? fill(t('tax.entryOver'), { year })
    : s.near ? fill(t('tax.entryNear'), { year })
      : fill(t('tax.entrySub'), { year, pct: pctOf(top) });
  return (
    <button type="button" data-testid="tax-entry" onClick={() => navigate('/analisis/renta')} style={entryStyle}>
      <span aria-hidden style={tileStyle}><IconReceiptTax size={22} stroke={1.8} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 600, fontSize: 'var(--fs-17)' }}>{t('tax.title')}</span>
        <span style={{ display: 'block', fontSize: 'var(--fs-13)', color: s.over ? 'var(--danger-text)' : s.near ? 'var(--warning-text)' : 'var(--text-muted)', marginTop: 1 }}>{sub}</span>
      </span>
      <span aria-hidden style={{ color: 'var(--text-faint)', display: 'flex', flex: 'none' }}><Chevron dir="right" size={20} /></span>
    </button>
  );
}

export function TaxScreen() {
  const t = useT();
  const navigate = useNavigate();
  const thisYear = Number(todayISO().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const tax = useTax(year);
  const s = tax === 'other' ? null : tax;
  const lines: { key: 'tax.income' | 'tax.card' | 'tax.spend'; l: TaxLine }[] = s
    ? [{ key: 'tax.income', l: s.income }, { key: 'tax.card', l: s.card }, { key: 'tax.spend', l: s.spend }]
    : [];

  return (
    <div role="region" aria-label={t('tax.title')} data-testid="tax-screen" style={{ position: 'fixed', inset: 0, zIndex: 45, background: 'var(--paper)', animation: 'slideInRight .38s var(--ease-spring-out)' }}>
      <div className="noscroll" style={{ position: 'absolute', inset: 0, overflowY: 'auto', padding: 'calc(var(--safe-top) + 12px) 20px 120px' }}>
        <div style={{ maxWidth: 560, marginInline: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
            <button type="button" onClick={() => navigate('/analisis')} style={linkButton}>
              <Chevron dir="left" size={20} />{t('nav.analytics')}
            </button>
          </div>
          <h1 style={{ margin: '4px 0 12px', fontSize: 'var(--fs-34)', fontWeight: 600, letterSpacing: '-.025em' }}>{t('tax.title')}</h1>

          <div role="radiogroup" aria-label={t('tax.year')} style={{ display: 'flex', background: 'var(--surface-sunken)', borderRadius: 10, padding: 3, marginBottom: 12 }}>
            {[thisYear - 1, thisYear].map((y) => (
              <button
                key={y} type="button" role="radio" aria-checked={year === y} onClick={() => setYear(y)}
                style={{ flex: 1, minHeight: 44, border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 'var(--fs-15)', color: 'var(--text)', background: year === y ? 'var(--paper)' : 'transparent', fontWeight: year === y ? 600 : 400 }}
              >
                {y}
              </button>
            ))}
          </div>

          {tax === 'other' && <p style={{ margin: '0 4px', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('tax.onlyCop')}</p>}
          {s && (<>
            <p style={{ margin: '0 4px 14px', fontSize: 'var(--fs-15)', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              {fill(t('tax.lead'), { year, next: year + 1 })}
            </p>
            <div style={{ background: 'var(--surface)', borderRadius: 20, padding: '4px 16px' }}>
              {lines.map(({ key, l }) => {
                const pct = pctOf(l.share);
                // Neutral below 80 %: far from the limit isn't "good", only far.
                const tone = l.share >= 1 ? 'var(--danger)' : l.share >= NEAR ? 'var(--warning)' : 'var(--text-muted)';
                return (
                  <div key={key} data-testid="tax-line" style={{ padding: '14px 0', borderBottom: '1px solid var(--line)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 'var(--fs-15)', fontWeight: 600 }}>{t(key)}</span>
                      <span className="figures" style={{ fontSize: 'var(--fs-17)', fontWeight: 600 }}>{formatMoney(l.amount)}</span>
                    </div>
                    <span aria-hidden style={{ display: 'block', height: 6, borderRadius: 3, background: 'var(--surface-sunken)', marginTop: 8, overflow: 'hidden' }}>
                      <span style={{ display: 'block', width: `${Math.min(100, pct)}%`, height: '100%', background: tone }} />
                    </span>
                    <div className="figures" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 5, fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>
                      <span>{fill(t('tax.of'), { limit: formatMoney(l.limit) })} · {fill(t('tax.pct'), { pct })}</span>
                      {l.share >= NEAR && <span style={{ color: l.share >= 1 ? 'var(--danger-text)' : 'var(--warning-text)', fontWeight: 600 }}>{t(l.share >= 1 ? 'tax.over' : 'tax.near')}</span>}
                    </div>
                    {key === 'tax.income' && <div style={{ marginTop: 4, fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('tax.gross')}</div>}
                  </div>
                );
              })}
              <p style={{ margin: 0, padding: '12px 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)' }}>{t('tax.anyOne')}</p>
            </div>

            <h2 style={{ margin: '22px 4px 8px', fontSize: 'var(--fs-17)', fontWeight: 600 }}>{t('tax.others')}</h2>
            <div style={{ background: 'var(--surface)', borderRadius: 20, padding: '2px 16px' }}>
              <Other label={t('tax.wealth')} value={formatMoney(s.wealthLimit)} />
              <Other label={t('tax.deposits')} value={formatMoney(toPesos(LIMIT_UVT, s.uvt))} last />
            </div>

            <p className="figures" style={{ margin: '14px 4px 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
              {fill(t('tax.uvt'), { year: s.uvtYear, uvt: formatMoney(s.uvt), limit: formatMoney(toPesos(LIMIT_UVT, s.uvt)) })}
              {s.uvtYear !== s.year && <> {fill(t('tax.uvtOld'), { year: s.year, uvtYear: s.uvtYear })}</>}
              {' '}{fill(t('tax.uvtWealth'), { limit: formatMoney(s.wealthLimit) })}
            </p>
            <p data-testid="tax-disclaimer" style={{ margin: '12px 4px 0', fontSize: 'var(--fs-13)', color: 'var(--text-muted)', lineHeight: 1.45 }}>{t('tax.disclaimer')}</p>
            <a href={DIAN_URL} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, margin: '4px 4px 0', color: 'var(--q10-text)', fontSize: 'var(--fs-15)', fontWeight: 600 }}>
              {t('tax.dian')}
            </a>
          </>)}
        </div>
      </div>
    </div>
  );
}

function Other({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '13px 0', borderBottom: last ? 'none' : '1px solid var(--line)', fontSize: 'var(--fs-15)' }}>
      <span style={{ flex: '1 1 160px' }}>{label}</span>
      <span className="figures" style={{ fontWeight: 600 }}>{value}</span>
    </div>
  );
}

const linkButton: CSSProperties = {
  border: 'none', background: 'none', color: 'var(--q10-text)', fontSize: 'var(--fs-17)', fontWeight: 500, cursor: 'pointer', padding: '0 8px 0 0', minHeight: 44,
  display: 'flex', alignItems: 'center', gap: 4,
};
