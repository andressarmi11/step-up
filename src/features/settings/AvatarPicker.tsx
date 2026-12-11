import { IconCheck } from '@tabler/icons-react';
import { Segmented } from '@/components/ui/Segmented';
import { useT } from '@/i18n/language';
import { AVATAR_COLORS, AVATAR_SYMBOLS, saveAvatarStyle, useAvatarStyle } from '@/lib/avatarStyle';
import { AVATAR_ICON } from './SettingsScreen';

/** Perfil, Apple style (prototype 2026-12-10): initials or a symbol, and its colour. No photos. */
export function AvatarPicker() {
  const t = useT();
  const look = useAvatarStyle();
  const dot = (on: boolean): React.CSSProperties => ({
    width: 44, height: 44, borderRadius: 999, padding: 0, cursor: 'pointer', display: 'grid', placeItems: 'center',
    border: on ? '2px solid var(--text)' : '2px solid transparent',
  });
  return (
    <div data-testid="avatar-picker" style={{ display: 'grid', gap: 14, padding: 14, borderRadius: 14, background: 'var(--surface)' }}>
      <Segmented
        label={t('profile.avatarKind')}
        value={look.mode}
        onChange={(mode) => saveAvatarStyle({ ...look, mode })}
        options={[{ value: 'initials', label: t('profile.initials') }, { value: 'symbol', label: t('profile.symbol') }]}
      />
      {look.mode === 'symbol' && (
        <div role="radiogroup" aria-label={t('profile.symbol')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
          {AVATAR_SYMBOLS.map((s) => {
            const Icon = AVATAR_ICON[s];
            const on = look.symbol === s;
            return (
              <button key={s} type="button" role="radio" aria-checked={on} aria-label={t(`profile.sym.${s}`)} onClick={() => saveAvatarStyle({ ...look, symbol: s })}
                style={{ ...dot(on), background: 'var(--surface-sunken)', color: 'var(--text)' }}>
                <Icon size={20} stroke={1.9} aria-hidden />
              </button>
            );
          })}
        </div>
      )}
      <div role="radiogroup" aria-label={t('profile.color')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {AVATAR_COLORS.map((c, i) => {
          const on = look.color === i;
          return (
            <button key={c} type="button" role="radio" aria-checked={on} aria-label={`${t('profile.color')} ${i + 1}`} onClick={() => saveAvatarStyle({ ...look, color: i })}
              style={{ ...dot(on), background: 'none' }}>
              <span aria-hidden style={{ width: 32, height: 32, borderRadius: 999, background: c, display: 'grid', placeItems: 'center', color: i === 0 ? 'var(--on-action)' : 'var(--on-accent)' }}>
                {on && <IconCheck size={16} stroke={2.6} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
