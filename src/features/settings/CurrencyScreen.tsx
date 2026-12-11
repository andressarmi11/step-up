import { IconCheck } from '@tabler/icons-react';
import { runSafe } from '@/lib/runSafe';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Screen } from '@/components/ui/Screen';
import { localRepository } from '@/data/local/localRepository';
import { currencyByCode, safeDisplayNames } from '@/domain/money/currencies';
import { symbolOf } from '@/domain/money/format';
import { CURRENCIES, DEFAULT_QUICK_CURRENCIES, flagOf, formatRate, registerExtraCurrencies } from '@/lib/currencies';
import { countryOf, fallbackRate, normalizeSearch, searchCountries, type Country } from '@/lib/currencyCatalog';
import { loadRates, type RateTable } from '@/lib/fxRates';
import { showToast } from '@/components/ui/Toast';
import { useLanguage } from '@/i18n/language';
import { fill } from '@/lib/dateLabels';
import { confirmAction } from '@/components/ui/ConfirmSheet';
import { SettingsGroup, groupTitle, noteStyle, rowStyle, useSettingsBack } from './ui';

const MAX_QUICK = 3;
/** Quick-chip taps run one after another, each on what the last one saved. */
let quickQueue: Promise<void> = Promise.resolve();

/** "800" / "0,25" / "0,00013": small rates keep enough digits to say something. */
function rateText(v: number): string {
  if (v >= 0.01) return formatRate(v);
  return v.toPrecision(2).replace('.', ',');
}

/**
 * Moneda (redesign §9e). "Principal": the currency every amount is stored
 * and added up in (a picker, not two text fields: typing 'cop' and 'es_CO'
 * by hand broke the formatting of the whole app without saying why).
 * "Monedas rápidas": up to 3 chips the new-transaction sheet shows before
 * "Más" (settings.quickCurrencies).
 *
 * "+ Agregar moneda" (MONEDAS-Y-METODOS.md §1): a country search over
 * lib/currencyCatalog.ts; what's added goes to settings.extraCurrencies.
 * Every row says "1 XXX = $ 800" in the main currency, from today's rates
 * (fxRates.ts, cached) or, without them, the catalog's rough fallback.
 */
export function CurrencyScreen() {
  const { language, t } = useLanguage();
  const back = useSettingsBack();
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  const main = settings?.currency ?? 'COP';
  const [table, setTable] = useState<RateTable | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => {
    let alive = true;
    void loadRates(main).then((t) => { if (alive) setTable(t); });
    return () => { alive = false; };
  }, [main]);
  if (!settings) return null;
  registerExtraCurrencies(settings.extraCurrencies);

  const quick = settings.quickCurrencies?.length ? settings.quickCurrencies : DEFAULT_QUICK_CURRENCIES;
  const names = language === 'en' ? safeDisplayNames() : null;
  const nameOf = (code: string) => names?.of(code) ?? currencyByCode(code)?.label ?? countryOf(code)?.currencyName ?? code;
  /** "1 BRL = $ 800", in the main currency. */
  function equals(code: string): string {
    const v = code === main ? 1 : table?.perUnit[code] ?? fallbackRate(code, main);
    const value = v ? `${symbolOf(main)} ${rateText(v)}` : '—';
    return fill(t('set.currencyEquals'), { code, value });
  }
  const results = searchCountries(query);
  const hint = normalizeSearch(query).length < 2
    ? fill(t('set.currencySearchHint'), { main })
    : results.length === 0 ? t('set.currencyNoMatch') : fill(t('set.currencyValuesIn'), { main });

  async function addCurrency(c: Country) {
    if (CURRENCIES.some((x) => x.code === c.code)) {
      showToast(fill(t('set.currencyAlready'), { code: c.code }));
      return;
    }
    if (!(await runSafe(() => localRepository.saveSettings({ ...settings!, extraCurrencies: [...(settings!.extraCurrencies ?? []), c.code] }).then(() => true)))) return;
    setQuery('');
    setAdding(false);
    showToast(fill(t('set.currencyAddedToast'), { name: nameOf(c.code) }));
  }

  async function toggleQuick(code: string) {
    // Read now, not from the last render: two quick taps (one off, one on)
    // saw the old list and the second was refused as a fourth chip.
    const fresh = await localRepository.getSettings();
    const list = fresh.quickCurrencies?.length ? fresh.quickCurrencies : DEFAULT_QUICK_CURRENCIES;
    const on = list.includes(code);
    if (!on && list.length >= MAX_QUICK) return;
    // At least one: an empty list would silently fall back to the default three.
    if (on && list.length === 1) return;
    const next = on ? list.filter((c) => c !== code) : [...list, code];
    await localRepository.saveSettings({ ...fresh, quickCurrencies: next });
  }

  // Every amount is shown in it: asked first (DIALOGOS.md 2h).
  async function pickMain(c: { code: string }) {
    if (c.code === settings!.currency) return;
    if (!(await confirmAction({
      tone: 'q10',
      title: fill(t('cf.currencyTitle'), { code: c.code }),
      body: t('cf.currencyBody'),
      rows: [{ label: t('cf.currencyNow'), value: settings!.currency }, { label: t('cf.currencyNew'), value: c.code }],
      confirmLabel: fill(t('cf.currencyChange'), { code: c.code }),
    }))) return;
    // An added currency has no locale of its own: dates and dictation keep the current one.
    await localRepository.saveSettings({ ...settings!, currency: c.code, locale: currencyByCode(c.code)?.locale ?? settings!.locale });
  }

  return (
    <Screen title={t('settings.currency')} subtitle={t('set.currencyIntro')} back={back}>
      <SettingsGroup title={t('set.mainCurrency')} cardClassName="currency-main">
        {CURRENCIES.map((c) => {
          const active = settings.currency === c.code;
          return (
            <button
              key={c.code}
              type="button"
              aria-pressed={active}
              onClick={() => void pickMain(c)}
              style={{ ...rowStyle, minHeight: 54 }}
            >
              <span aria-hidden style={{ fontSize: 'var(--fs-22)', lineHeight: 1, flex: 'none' }}>{flagOf(c.code)}</span>
              <span style={{ flex: 1, padding: '8px 0' }}>
                <span style={{ display: 'block', fontSize: 'var(--fs-17)' }}>
                  {nameOf(c.code)}
                </span>
                <span className="figures" style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                  {c.code} · {equals(c.code)}
                </span>
              </span>
              <IconCheck aria-hidden size={20} stroke={2.6} style={{ color: 'var(--link)', opacity: active ? 1 : 0, flex: 'none' }} />
            </button>
          );
        })}
      </SettingsGroup>

      <button type="button" aria-expanded={adding} onClick={() => { setAdding(!adding); setQuery(''); }} style={addButtonStyle}>
        {adding ? t('set.addCurrencyCancel') : t('set.addCurrency')}
      </button>
      {adding && (
        <div style={searchBoxStyle}>
          <input
            autoFocus
            type="search"
            aria-label={t('set.currencySearch')}
            placeholder={t('set.currencySearch')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={searchInputStyle}
          />
          {results.map((c) => {
            const have = CURRENCIES.some((x) => x.code === c.code);
            const country = language === 'en' ? c.en : c.es;
            const other = language === 'en' ? c.es : c.en;
            return (
              <button key={`${c.code}-${c.en}`} type="button" onClick={() => void addCurrency(c)} style={resultStyle}>
                <span aria-hidden style={{ fontSize: 'var(--fs-22)', lineHeight: 1, flex: 'none' }}>{c.flag}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600 }}>
                    {country}{normalizeSearch(country) === normalizeSearch(other) ? '' : ` · ${other}`}
                  </span>
                  <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>
                    {nameOf(c.code)} · {c.code} · {c.symbol}
                  </span>
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, flex: 'none' }}>
                  <span className="figures" style={{ fontSize: 'var(--fs-13)', fontWeight: 600 }}>{equals(c.code)}</span>
                  <span style={{ fontSize: 'var(--fs-12)', fontWeight: 700, color: have ? 'var(--positive)' : 'var(--q10)' }}>
                    {have ? t('set.currencyAdded') : t('set.currencyAdd')}
                  </span>
                </span>
              </button>
            );
          })}
          <span role="status" style={{ fontSize: 'var(--fs-12)', color: 'var(--text-faint)', lineHeight: 1.45 }}>{hint}</span>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '24px 16px 7px' }}>
        <h2 style={groupTitle}>{t('set.quickCurrencies')}</h2>
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-faint)' }}>
          {fill(t('set.quickCount'), { n: quick.length, max: MAX_QUICK })}
        </span>
      </div>
      <div role="group" aria-label={t('set.quickCurrencies')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {CURRENCIES.map((c) => {
          const on = quick.includes(c.code);
          const full = !on && quick.length >= MAX_QUICK;
          return (
            <button
              key={c.code}
              type="button"
              aria-pressed={on}
              aria-disabled={full}
              onClick={() => { quickQueue = quickQueue.then(() => toggleQuick(c.code)).catch(() => {}); }}
              style={{
                height: 44, padding: '0 14px 0 10px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 6,
                border: `1px solid ${on ? 'var(--q10)' : 'var(--line-strong)'}`,
                background: on ? 'var(--q10-soft)' : 'var(--paper)',
                color: 'var(--text)',
                fontWeight: 700, fontSize: 'var(--fs-13)', cursor: full ? 'not-allowed' : 'pointer',
                opacity: full ? 0.45 : 1,
              }}
            >
              <span aria-hidden style={{ fontSize: 'var(--fs-17)', lineHeight: 1 }}>{flagOf(c.code)}</span>{c.code}
            </button>
          );
        })}
      </div>
      <p style={noteStyle}>{t('set.quickNote')}</p>
    </Screen>
  );
}

const addButtonStyle: React.CSSProperties = {
  marginTop: 10, width: '100%', height: 46, borderRadius: 14, border: '1px dashed var(--line-strong)',
  background: 'transparent', color: 'var(--link)', fontWeight: 600, fontSize: 'var(--fs-15)', cursor: 'pointer',
};
const searchBoxStyle: React.CSSProperties = {
  marginTop: 10, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 14, padding: 12,
  display: 'flex', flexDirection: 'column', gap: 8,
};
const searchInputStyle: React.CSSProperties = {
  boxSizing: 'border-box', height: 44, borderRadius: 14, border: '1px solid var(--line-strong)', background: 'var(--surface-sunken)',
  color: 'var(--text)', fontSize: 'var(--fs-17)', padding: '0 12px', outline: 'none', minWidth: 0, width: '100%',
};
const resultStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14, border: 'none',
  background: 'var(--surface)', cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
};
