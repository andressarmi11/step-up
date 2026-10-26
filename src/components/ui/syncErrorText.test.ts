import { describe, expect, it } from 'vitest';
import { syncErrorText } from './syncErrorText';

describe('the sync pill never shows a raw database error (audit D-13)', () => {
  it('technical messages become the plain one', () => {
    for (const raw of [
      'insert or update on table "transactions" violates foreign key constraint "transactions_user_id_category_id_fkey"',
      'TypeError: Failed to fetch', 'JWT expired', 'PGRST301',
    ]) expect(syncErrorText(raw)).toBe('No se pudo sincronizar');
  });
  it('our own messages stay', () => {
    expect(syncErrorText('No hay una sesión activa')).toBe('No hay una sesión activa');
  });
});
