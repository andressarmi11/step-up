import { describe, expect, it } from 'vitest';
import { errorReport, scrub } from './reportError';

describe('error reports carry nothing personal (audit OPS-5)', () => {
  it('strips emails, ids, amounts and quoted text', () => {
    expect(scrub('root@example.com broke 6f1c2a8e-1b2c-4d3e-9f00-123456789abc'))
      .toBe('[email] broke [id]');
    expect(scrub('Bad amount 35.000 for "Almuerzo con Ana"')).toBe('Bad amount # for "…"');
    expect(scrub("Cannot read properties of undefined (reading 'id')")).toBe("Cannot read properties of undefined (reading 'id')");
  });

  it('only the allowed fields, short, with the invite code hidden', () => {
    const e = new TypeError('Failed for "Mercado" 120,000');
    const r = errorReport('render', e, '/u/AbC123xyz', '1.31.1');
    expect(Object.keys(r).sort()).toEqual(['kind', 'message', 'platform', 'route', 'stack', 'version']);
    expect(r.message).toBe('TypeError: Failed for "…" #');
    expect(r.route).toBe('/u/[code]');
    expect(r.platform).toBe('web');
    expect(r.stack!.split('\n').length).toBeLessThanOrEqual(5);
  });

  it('a rejection with no Error still reports something', () => {
    expect(errorReport('rejection', undefined, '/', '1.31.1').message).toBe('Error: Non-error rejection');
  });
});
