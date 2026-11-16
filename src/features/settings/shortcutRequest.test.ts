import { describe, expect, it } from 'vitest';
import { shortcutFields, shortcutRequest } from './shortcutRequest';

// Audit 2026-11-15 SEC-4: the hand-built Shortcut POSTs JSON; nothing in the URL.
describe('hand-built Shortcut request', () => {
  it('is a POST whose URL carries neither the key nor the text', () => {
    const r = shortcutRequest('https://x.supabase.co/functions/v1/ingest', 'sms', 'mf_abc');
    expect(r.method).toBe('POST');
    expect(r.url).not.toMatch(/token|texto|mf_abc/);
    expect(r.body).toEqual({ origen: 'sms', token: 'mf_abc', texto: '' });
  });
  it('lists the JSON fields to fill', () => {
    expect(shortcutFields('dictado', 'mf_abc')).toBe('origen = dictado\ntoken = mf_abc\ntexto = …');
  });
});
