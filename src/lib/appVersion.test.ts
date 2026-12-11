import { isNewer, newerPublished } from './appVersion';

describe('appVersion', () => {
  it('compares numbers, not text', () => {
    expect(isNewer('1.45.0', '1.4.1')).toBe(true);
    expect(isNewer('1.44.2', '1.45.0')).toBe(false);
    expect(isNewer('1.45.0', '1.45.0')).toBe(false);
    expect(isNewer('2.0.0', '1.99.9')).toBe(true);
  });

  it('returns the published version only when it is later', () => {
    expect(newerPublished({ version: '1.46.0' }, '1.45.0')).toBe('1.46.0');
    expect(newerPublished({ version: '1.45.0' }, '1.45.0')).toBeNull();
    expect(newerPublished({ version: '1.44.9' }, '1.45.0')).toBeNull();
  });

  it('ignores bad data', () => {
    expect(newerPublished(null, '1.45.0')).toBeNull();
    expect(newerPublished('1.46.0', '1.45.0')).toBeNull();
    expect(newerPublished({ version: 'nueva' }, '1.45.0')).toBeNull();
    expect(newerPublished({}, '1.45.0')).toBeNull();
  });
});
