import { describe, expect, it } from 'vitest';
import { isNewer, minorOf, newerPublished } from './appVersion';
import { whatsNewFor } from '@/features/update/UpdateNotice';

describe('app version', () => {
  it('compares numbers, not text', () => {
    expect(isNewer('1.31.0', '1.4.1')).toBe(true);
    expect(isNewer('1.4.1', '1.31.0')).toBe(false);
    expect(isNewer('1.31.0', '1.31.0')).toBe(false);
    expect(isNewer('2.0.0', '1.99.9')).toBe(true);
    expect(isNewer('1.31.1', '1.31.0')).toBe(true);
  });

  it('minor of a version', () => {
    expect(minorOf('1.31.2')).toBe('1.31');
  });

  it('only a later, well-formed published version counts; the APK link only over https', () => {
    expect(newerPublished({ version: '1.32.0' }, '1.31.0')).toEqual({ version: '1.32.0' });
    expect(newerPublished({ version: '1.32.0', apk: 'https://stepup-finance.com/descargas/step-up.apk' }, '1.31.0'))
      .toEqual({ version: '1.32.0', apk: 'https://stepup-finance.com/descargas/step-up.apk' });
    expect(newerPublished({ version: '1.32.0', apk: 'http://evil.example/x.apk' }, '1.31.0')).toEqual({ version: '1.32.0' });
    expect(newerPublished({ version: '1.31.0' }, '1.31.0')).toBeNull();
    expect(newerPublished({ version: 'x' }, '1.31.0')).toBeNull();
    expect(newerPublished(null, '1.31.0')).toBeNull();
  });

  it('"Qué cambió" once per MINOR, never on a first run', () => {
    expect(whatsNewFor(null, '1.31.0')).toBeNull();
    expect(whatsNewFor('1.31', '1.31.4')).toBeNull();
    expect(whatsNewFor('1.30', '1.31.0')).toHaveLength(2);
    expect(whatsNewFor('1.30', '1.99.0')).toBeNull(); // no lines written for that MINOR
  });
});
