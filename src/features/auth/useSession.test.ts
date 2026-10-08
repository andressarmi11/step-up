import { describe, expect, it } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import { sessionAfterLoad } from './useSession';

const saved = { access_token: 'old', refresh_token: 'r1', expires_at: 1 } as Session;
const fresh = { access_token: 'new', refresh_token: 'r2', expires_at: 2 } as Session;

describe('sessionAfterLoad', () => {
  it('uses the session supabase-js loaded', () => {
    expect(sessionAfterLoad(fresh, null, saved)).toBe(fresh);
  });

  it('keeps the saved session when renewing it failed for lack of network', () => {
    expect(sessionAfterLoad(null, { name: 'AuthRetryableFetchError' }, saved)).toBe(saved);
  });

  it('signs out when the server rejected the session', () => {
    expect(sessionAfterLoad(null, { name: 'AuthApiError' }, saved)).toBeNull();
  });

  it('signs out when nothing is saved', () => {
    expect(sessionAfterLoad(null, null, null)).toBeNull();
    expect(sessionAfterLoad(null, { name: 'AuthRetryableFetchError' }, null)).toBeNull();
  });
});
