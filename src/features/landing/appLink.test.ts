import { describe, expect, it } from 'vitest';
import { isAppLink } from './appLink';

describe('links that open the app on a computer (audit D-4)', () => {
  it('an invite and the auth emails', () => {
    expect(isAppLink('/u/ABC123', '', '/')).toBe(true);
    expect(isAppLink('/', '#access_token=x&type=recovery', '/')).toBe(true);
    expect(isAppLink('/', '?code=1234', '/')).toBe(true);
    expect(isAppLink('/', '#error_description=Email+link+is+invalid', '/')).toBe(true);
  });
  it('not any other route', () => {
    expect(isAppLink('/ajustes', '', '/')).toBe(false);
    expect(isAppLink('/', '?vista=calendario', '/')).toBe(false);
    expect(isAppLink('/legal/privacidad', '', '/')).toBe(false);
  });
});
