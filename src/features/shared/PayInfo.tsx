/**
 * Where each member receives payments (migration 0028): saved once in the
 * user's settings, shown with a copy button to the members of the shared
 * accounts they belong to (Miembros and Saldar), and to nobody else.
 */
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { cleanPayInfo, PAY_ACCOUNT_TYPES, type PayAccountType, type PayInfo } from '@/domain/shared/types';
import { DEFAULT_SETTINGS, localRepository } from '@/data/local/localRepository';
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

export function useMyPayInfo(): PayInfo | null {
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  return settings.payInfo ?? null;
}

function numberLabel(type: PayAccountType, t: T): string {
  return t(type === 'key' ? 'shared.pay.key' : type === 'wallet' ? 'shared.pay.phone' : 'shared.pay.number');
}

export function copyText(text: string, t: T) {
  void navigator.clipboard?.writeText(text).then(() => showToast(t('shared.pay.copied')), () => {});
}

/** "Bancolombia · Ahorros" and the number with Copiar. */
export function PayInfoLine({ info, onDark = false }: { info: PayInfo; onDark?: boolean }) {
  const t = useT();
  return (
    <div data-testid="pay-info" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>
          {info.bank} · {t(`shared.pay.type.${info.accountType}` as TextKey)}
        </span>
        <span className="figures" style={{ display: 'block', fontSize: 15, fontWeight: 700, overflowWrap: 'anywhere', color: onDark ? 'inherit' : 'var(--text)' }}>
          {info.number}
        </span>
      </span>
      <TextButton onClick={() => copyText(info.number, t)}>{t('shared.pay.copy')}</TextButton>
    </div>
  );
}

/** The user's own details: shown with Editar, or the form to add them. */
export function MyPayInfo({ background = 'var(--surface)' }: { background?: string }) {
  const t = useT();
  const settings = useLiveQuery(() => localRepository.getSettings(), []);
  const info = settings?.payInfo ?? null;
  const [editing, setEditing] = useState(false);
  const [bank, setBank] = useState('');
  const [type, setType] = useState<PayAccountType>('savings');
  const [number, setNumber] = useState('');
  if (!settings) return null;

  const open = () => {
    setBank(info?.bank ?? '');
    setType(info?.accountType ?? 'savings');
    setNumber(info?.number ?? '');
    setEditing(true);
  };
  const next = cleanPayInfo({ bank, accountType: type, number });
  const save = async (value: PayInfo | null) => {
    await localRepository.saveSettings({ ...settings, payInfo: value });
    setEditing(false);
    showToast(t(value ? 'shared.pay.saved' : 'shared.pay.removed'));
  };

  if (!editing) {
    return info ? (
      <div style={{ marginTop: 6 }}>
        <PayInfoLine info={info} />
        <TextButton onClick={open}>{t('shared.pay.edit')}</TextButton>
      </div>
    ) : (
      <div style={{ marginTop: 6 }}>
        <TextButton onClick={open}>{t('shared.pay.add')}</TextButton>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('shared.pay.privacy')}</div>
      </div>
    );
  }
  const field = { ...inputStyle, background, marginTop: 6 };
  return (
    <div data-testid="pay-info-form" style={{ marginTop: 8, display: 'grid', gap: 8 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
        {t('shared.pay.bank')}
        <input
          value={bank}
          list="stepup-banks"
          onChange={(e) => setBank(e.target.value.slice(0, 40))}
          placeholder={t('shared.pay.bankPlaceholder')}
          autoComplete="off"
          style={field}
        />
        <datalist id="stepup-banks">{BANKS.map((b) => <option key={b} value={b} />)}</datalist>
      </label>
      <div role="radiogroup" aria-label={t('shared.pay.type')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {PAY_ACCOUNT_TYPES.map((k) => (
          <Chip key={k} on={type === k} onClick={() => setType(k)}>
            <span style={{ paddingLeft: 6 }}>{t(`shared.pay.type.${k}` as TextKey)}</span>
          </Chip>
        ))}
      </div>
      <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
        {numberLabel(type, t)}
        <input
          value={number}
          onChange={(e) => setNumber(e.target.value.slice(0, 60))}
          inputMode={type === 'key' ? 'text' : 'numeric'}
          autoComplete="off"
          style={field}
        />
      </label>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('shared.pay.privacy')}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button
          type="button"
          disabled={!next}
          onClick={() => next && void save(next)}
          style={{ ...primaryButton(!!next), minHeight: 40, padding: '0 18px', fontSize: 14, borderRadius: 12 }}
        >
          {t('shared.pay.save')}
        </button>
        <TextButton onClick={() => setEditing(false)}>{t('shared.cancel')}</TextButton>
        {info && <TextButton tone="danger" onClick={() => void save(null)}>{t('shared.pay.remove')}</TextButton>}
      </div>
    </div>
  );
}
