import { describe, expect, it } from 'vitest';
import { lastUseText } from './ShortcutKeysSection';
import type { TextKey } from '@/i18n/texts';
import { ES } from '@/i18n/texts.es';

const t = (k: TextKey) => ES[k];

describe('Claves de los Atajos: last use (audit 2026-12-14, SEC-3, D9)', () => {
  it('today, yesterday, N days, never', () => {
    expect(lastUseText(t, '2026-12-14T15:00:00', '2026-12-14')).toBe('Usada hoy');
    expect(lastUseText(t, '2026-12-13T09:00:00', '2026-12-14')).toBe('Usada ayer');
    expect(lastUseText(t, '2026-10-01T09:00:00', '2026-12-14')).toBe('Usada hace 74 días');
    expect(lastUseText(t, null, '2026-12-14')).toBe('Nunca se ha usado');
  });
});
