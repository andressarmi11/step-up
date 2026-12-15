import { useEffect, useMemo, useState } from 'react';
import { IconCheck, IconSearch } from '@tabler/icons-react';
import type { PaymentMethod } from '@/domain/types';
import { useLanguage } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { formatMoney } from '@/domain/money/format';
import { CURRENCIES } from '@/lib/currencies';
import { countryOf, normalizeSearch } from '@/lib/currencyCatalog';
import { loadRates, type RateTable } from '@/lib/fxRates';
import { CARD_COLORS, defaultCardColor } from '@/features/payment-methods/cardLooks';
import { fill } from '@/lib/dateLabels';

const TYPE_LABEL = { debit: 'methods.debit', credit: 'methods.credit', cash: 'methods.cash', transfer: 'methods.transfer' } as const;

/**
 * Método de pago as a grouped list (Root picked 1A, 2026-12-11): Cuentas,
 * Tarjetas, Otros, each row with a small card in the wallet's own finish,
 * the name, its type and a check. One tap picks and goes back.
 */
export function MethodList({ methods, value, onChange }: { methods: PaymentMethod[]; value: string | null; onChange: (id: string) => void }) {
  const { t } = useLanguage();
  let credit = 0;
  const looks = new Map(methods.map((m) => [m.id, CARD_COLORS[m.type === 'cash' ? 'green' : m.color ?? defaultCardColor(m.type, m.type === 'credit' ? credit++ : 0)]]));
  const groups: Array<[TextKey, PaymentMethod[]]> = [
    ['move.methodAccounts', methods.filter((m) => m.type === 'debit' || m.type === 'transfer')],
    ['move.methodCards', methods.filter((m) => m.type === 'credit')],
    ['move.methodOther', methods.filter((m) => m.type === 'cash')],
  ];
  return (
    <div role="radiogroup" aria-label={t('form.paymentMethod')} data-testid="method-list">
      {groups.filter(([, list]) => list.length).map(([label, list], i) => (
        <div key={label}>
          <p style={{ ...groupLabel, marginTop: i ? 16 : 0 }}>{t(label)}</p>
          <div style={listBox}>
            {list.map((m) => {
              const [bg] = looks.get(m.id)!;
              // "Débito" needs no "Débito" under it: the type shows only when the name doesn't say it.
              return (
                <button key={m.id} type="button" role="radio" aria-checked={m.id === value} onClick={() => onChange(m.id)} style={row}>
                  <span aria-hidden style={{ flex: 'none', width: 32, height: 22, borderRadius: 4, background: bg, boxShadow: 'inset 0 0 0 0.5px rgba(255,255,255,.2)' }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
                    {m.type !== 'cash' && m.name !== t(TYPE_LABEL[m.type]) && <span style={sub}>{t(TYPE_LABEL[m.type])}</span>}
                  </span>
                  {m.id === value && <Check />}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Moneda as a list (Root picked 2A, 2026-12-11): a search box, the ones the
 * person uses with today's rate, then all the others. No chips, no "Ver más".
 */
export function CurrencyList({ value, quick, main, onChange }: { value: string; quick: string[]; main: string; onChange: (code: string) => void }) {
  const { t, language } = useLanguage();
  const [query, setQuery] = useState('');
  const [rates, setRates] = useState<RateTable | null>(null);
  useEffect(() => {
    let alive = true;
    void loadRates(main).then((r) => { if (alive) setRates(r); });
    return () => { alive = false; };
  }, [main]);
  const names = useMemo(() => {
    try { return new Intl.DisplayNames([language === 'en' ? 'en' : 'es'], { type: 'currency' }); } catch { return null; }
  }, [language]);
  const nameOf = (code: string) => {
    const n = names?.of(code) ?? countryOf(code)?.currencyName ?? code;
    return n.charAt(0).toUpperCase() + n.slice(1);
  };
  const q = normalizeSearch(query);
  const match = (code: string) => !q || normalizeSearch(`${code} ${nameOf(code)} ${countryOf(code)?.es ?? ''} ${countryOf(code)?.en ?? ''}`).includes(q);
  const yours = quick.filter(match);
  const rest = CURRENCIES.map((c) => c.code).filter((c) => !quick.includes(c) && match(c));

  const item = (code: string) => {
    const symbol = formatMoney(0, code).replace(/[\d\s.,]/g, '') || code;
    const rate = rates?.perUnit[code];
    const detail = code === main ? `${code} · ${t('move.curMain')}` : rate ? `${code} · ${fill('1 {code} = {value}', { code, value: formatMoney(rate, main) })}` : code;
    return (
      <button key={code} type="button" role="radio" aria-checked={code === value} onClick={() => onChange(code)} style={row}>
        <span aria-hidden className="figures" style={{ flex: 'none', width: 32, height: 32, borderRadius: 999, display: 'grid', placeItems: 'center', background: 'var(--surface)', color: 'var(--text-muted)', fontSize: symbol.length > 2 ? 'var(--fs-12)' : 'var(--fs-13)', fontWeight: 600 }}>{symbol}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block' }}>{nameOf(code)}</span>
          <span className="figures" style={sub}>{detail}</span>
        </span>
        {code === value && <Check />}
      </button>
    );
  };

  return (
    <div role="radiogroup" aria-label={t('form.currency')} data-testid="currency-list">
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, height: 44, padding: '0 10px', borderRadius: 10, background: 'var(--surface-sunken)', color: 'var(--text-faint)', marginBottom: 14 }}>
        <IconSearch size={16} stroke={1.8} aria-hidden />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('move.curSearch')} aria-label={t('move.curSearch')}
          style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'none', color: 'var(--text)', fontSize: 'var(--fs-17)' }} />
      </label>
      {yours.length > 0 && <><p style={groupLabel}>{t('move.curYours')}</p><div style={listBox}>{yours.map(item)}</div></>}
      {rest.length > 0 && <><p style={{ ...groupLabel, marginTop: yours.length ? 16 : 0 }}>{t('move.curAll')}</p><div style={listBox}>{rest.map(item)}</div></>}
      {!yours.length && !rest.length && <p style={{ ...groupLabel, textAlign: 'center' }}>{t('move.curNone')}</p>}
    </div>
  );
}

/**
 * Sacar · ¿A dónde va? (1.54.0, Root's option A, 2026-12-15): back to the
 * available (the default) or only out of Mis ahorros, as Sacar did before.
 */
export function DestinationList({ toAvailable, onChange }: { toAvailable: boolean; onChange: (toAvailable: boolean) => void }) {
  const { t } = useLanguage();
  const options: Array<[boolean, TextKey, TextKey]> = [[true, 'pk.destAvailable', 'pk.destAvailableSub'], [false, 'pk.destSavings', 'pk.destSavingsSub']];
  return (
    <div data-testid="destination-list">
      <p style={groupLabel}>{t('pk.destWhere')}</p>
      <div role="radiogroup" aria-label={t('pk.destWhere')} style={listBox}>
        {options.map(([value, label, hint]) => (
          <button key={label} type="button" role="radio" aria-checked={toAvailable === value} onClick={() => onChange(value)} style={row}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block' }}>{t(label)}</span>
              <span style={sub}>{t(hint)}</span>
            </span>
            {toAvailable === value && <Check />}
          </button>
        ))}
      </div>
    </div>
  );
}

function Check() {
  return <IconCheck size={18} stroke={2.4} aria-hidden style={{ color: 'var(--q10-text)', flex: 'none' }} />;
}

const groupLabel: React.CSSProperties = { margin: '0 4px 6px', fontSize: 'var(--fs-13)', color: 'var(--text-faint)' };
const listBox: React.CSSProperties = { display: 'flex', flexDirection: 'column', background: 'var(--surface-sunken)', borderRadius: 14, padding: '0 14px' };
const row: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, border: 'none', borderBottom: '0.5px solid var(--line)', background: 'none',
  color: 'var(--text)', fontSize: 'var(--fs-15)', textAlign: 'left', cursor: 'pointer', padding: '6px 0',
};
const sub: React.CSSProperties = { display: 'block', fontSize: 'var(--fs-13)', color: 'var(--text-faint)' };
