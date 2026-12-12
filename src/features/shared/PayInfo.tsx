/**
 * Where each member receives payments (migrations 0028, 0036): up to five
 * accounts, national or international, saved in the user's settings and
 * shown with a copy button to the members of the shared accounts they
 * belong to (Miembros and Saldar), and to nobody else.
 */
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  cleanPayInfo, INTERNATIONAL_PAY_TYPES, MAX_PAY_ACCOUNTS, NATIONAL_PAY_TYPES, payScope,
  type PayAccountType, type PayInfo, type PayScope,
} from '@/domain/shared/types';
import type { Settings } from '@/domain/types';
import { localRepository } from '@/data/local/localRepository';
import { useT } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { showToast } from '@/components/ui/Toast';
import { Chip, inputStyle, primaryButton, TextButton } from './ui';

/** Banks and wallets people in Colombia use the most; any other can be typed. */
const BANKS = [
  'Bancolombia', 'Nequi', 'Davivienda', 'Daviplata', 'Banco de Bogotá', 'BBVA', 'Banco de Occidente', 'Banco Popular',
  'Banco AV Villas', 'Scotiabank Colpatria', 'Banco Caja Social', 'Itaú', 'Nu', 'Lulo Bank', 'Banco Falabella', 'RappiPay',
];

type T = ReturnType<typeof useT>;

/** Their accounts; before 0036 only payInfo existed. */
export function myPayAccounts(s: Settings): PayInfo[] {
  return s.payAccounts ?? (s.payInfo ? [s.payInfo] : []);
}

function numberLabel(type: PayAccountType, t: T): string {
  const key: TextKey = type === 'key' ? 'shared.pay.key'
    : type === 'wallet' ? 'shared.pay.phone'
    : type === 'intl' ? 'shared.pay.iban'
    : type === 'paypal' || type === 'wise' ? 'shared.pay.email'
    : 'shared.pay.number';
  return t(key);
}

export function copyText(text: string, t: T) {
  void navigator.clipboard?.writeText(text).then(() => showToast(t('shared.pay.copied')), () => {});
}

/** "Bancolombia · Ahorros" (or "Internacional · Wise") and the number with Copiar; the SWIFT too, when there is one. */
export function PayInfoLine({ info, onDark = false, onEdit }: { info: PayInfo; onDark?: boolean; onEdit?: () => void }) {
  const t = useT();
  const intl = payScope(info.accountType) === 'international';
  const caption = intl
    ? `${t('shared.pay.scope.international')} · ${info.bank}`
    : `${info.bank} · ${t(`shared.pay.type.${info.accountType}` as TextKey)}`;
  const value = { display: 'block', fontSize: 'var(--fs-15)', fontWeight: 600, overflowWrap: 'anywhere', color: onDark ? 'inherit' : 'var(--text)' } as const;
  return (
    <div data-testid="pay-info" style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{caption}</span>
          <span className="figures" style={value}>{info.number}</span>
        </span>
        <TextButton onClick={() => copyText(info.number, t)}>{t('shared.pay.copy')}</TextButton>
      </div>
      {info.swift && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 'var(--fs-12)', color: 'var(--text-muted)' }}>{t('shared.pay.swift')}</span>
            <span className="figures" style={value}>{info.swift}</span>
          </span>
          <TextButton onClick={() => copyText(info.swift!, t)}>{t('shared.pay.copy')}</TextButton>
        </div>
      )}
      {onEdit && <TextButton onClick={onEdit}>{t('shared.pay.edit')}</TextButton>}
    </div>
  );
}

/** Someone else's accounts, one under the other. */
export function PayAccounts({ accounts }: { accounts: PayInfo[] }) {
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {accounts.map((a) => <PayInfoLine key={`${a.accountType}-${a.number}`} info={a} />)}
    </div>
  );
}

/** The user's own accounts: each with Editar, plus one more to add. */
export function MyPayInfo({ background = 'var(--surface)' }: { background?: string }) {
  const t = useT();
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  /** Which one is open: its index, 'new', or none. */
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [scope, setScope] = useState<PayScope>('national');
  const [bank, setBank] = useState('');
  const [type, setType] = useState<PayAccountType>('savings');
  const [number, setNumber] = useState('');
  const [swift, setSwift] = useState('');
  if (!settings) return null;
  const list = myPayAccounts(settings);

  const open = (i: number | 'new') => {
    const info = i === 'new' ? null : list[i] ?? null;
    // A second one is most likely the other kind.
    const firstScope: PayScope = info ? payScope(info.accountType)
      : list.some((a) => payScope(a.accountType) === 'national') ? 'international' : 'national';
    setScope(firstScope);
    setBank(info?.bank ?? '');
    setType(info?.accountType ?? (firstScope === 'national' ? 'savings' : 'intl'));
    setNumber(info?.number ?? '');
    setSwift(info?.swift ?? '');
    setEditing(i);
  };
  const pickScope = (s: PayScope) => {
    setScope(s);
    setType(s === 'national' ? 'savings' : 'intl');
  };
  const next = cleanPayInfo({ bank, accountType: type, number, swift });
  const save = async (accounts: PayInfo[], removed = false) => {
    await localRepository.saveSettings({
      ...settings,
      payAccounts: accounts,
      // Older versions only read this one: the first national account.
      payInfo: accounts.find((a) => payScope(a.accountType) === 'national') ?? null,
    });
    setEditing(null);
    showToast(t(removed ? 'shared.pay.removed' : 'shared.pay.saved'));
  };
  const commit = () => {
    if (!next) return;
    const accounts = editing === 'new' ? [...list, next] : list.map((a, i) => (i === editing ? next : a));
    void save(accounts.slice(0, MAX_PAY_ACCOUNTS));
  };

  if (editing === null) {
    return (
      <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
        {list.map((a, i) => <PayInfoLine key={`${a.accountType}-${a.number}`} info={a} onEdit={() => open(i)} />)}
        {list.length < MAX_PAY_ACCOUNTS && (
          <div>
            <TextButton onClick={() => open('new')}>{t(list.length ? 'shared.pay.addAnother' : 'shared.pay.add')}</TextButton>
            {!list.length && <div style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('shared.pay.privacy')}</div>}
          </div>
        )}
      </div>
    );
  }
  const field = { ...inputStyle, background, marginTop: 6 };
  const types = scope === 'national' ? NATIONAL_PAY_TYPES : INTERNATIONAL_PAY_TYPES;
  const label = { fontSize: 'var(--fs-12)', fontWeight: 600, color: 'var(--text-muted)' } as const;
  return (
    <div data-testid="pay-info-form" style={{ marginTop: 8, display: 'grid', gap: 8 }}>
      <div role="radiogroup" aria-label={t('shared.pay.scope')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {(['national', 'international'] as const).map((s) => (
          <Chip key={s} on={scope === s} onClick={() => pickScope(s)}>
            <span style={{ paddingLeft: 6 }}>{t(`shared.pay.scope.${s}`)}</span>
          </Chip>
        ))}
      </div>
      <div role="radiogroup" aria-label={t('shared.pay.type')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {types.map((k) => (
          <Chip key={k} on={type === k} onClick={() => setType(k)}>
            <span style={{ paddingLeft: 6 }}>{t(`shared.pay.type.${k}` as TextKey)}</span>
          </Chip>
        ))}
      </div>
      {type !== 'paypal' && type !== 'wise' && (
        <label style={label}>
          {t('shared.pay.bank')}
          <input
            value={bank}
            list={scope === 'national' ? 'stepup-banks' : undefined}
            onChange={(e) => setBank(e.target.value.slice(0, 40))}
            placeholder={t(scope === 'national' ? 'shared.pay.bankPlaceholder' : 'shared.pay.intlBankPlaceholder')}
            autoComplete="off"
            style={field}
          />
          <datalist id="stepup-banks">{BANKS.map((b) => <option key={b} value={b} />)}</datalist>
        </label>
      )}
      <label style={label}>
        {numberLabel(type, t)}
        <input
          value={number}
          onChange={(e) => setNumber(e.target.value.slice(0, 60))}
          inputMode={type === 'savings' || type === 'checking' || type === 'wallet' ? 'numeric' : type === 'paypal' || type === 'wise' ? 'email' : 'text'}
          autoComplete="off"
          style={field}
        />
      </label>
      {type === 'intl' && (
        <label style={label}>
          {t('shared.pay.swift')}
          <input
            value={swift}
            onChange={(e) => setSwift(e.target.value.toUpperCase().slice(0, 11))}
            autoCapitalize="characters"
            autoComplete="off"
            style={field}
          />
        </label>
      )}
      <div style={{ fontSize: 'var(--fs-12)', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('shared.pay.privacy')}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button
          type="button"
          disabled={!next}
          onClick={commit}
          style={{ ...primaryButton(!!next), minHeight: 40, padding: '0 18px', fontSize: 'var(--fs-15)', borderRadius: 14 }}
        >
          {t('shared.pay.save')}
        </button>
        <TextButton onClick={() => setEditing(null)}>{t('shared.cancel')}</TextButton>
        {editing !== 'new' && (
          <TextButton tone="danger" onClick={() => void save(list.filter((_, i) => i !== editing), true)}>{t('shared.pay.remove')}</TextButton>
        )}
      </div>
    </div>
  );
}
