import { describe, expect, it } from 'vitest';
import { AI_CONSENT_REVOKED, consentVersionFor } from './aiConsent';

// Audit 2026-11-15 LEG-6: turning "Respuestas con IA" off leaves a row too.
describe('AI consent rows', () => {
  it('on writes the yes; off after a yes writes the revocation; off again writes nothing', () => {
    expect(consentVersionFor(true, false)).toBe('ai.2');
    expect(consentVersionFor(false, true)).toBe('ai.2-revoked');
    expect(consentVersionFor(false, false)).toBeNull();
  });
  it('fits the column (1 to 20 characters, 0042)', () => {
    expect(AI_CONSENT_REVOKED.length).toBeLessThanOrEqual(20);
  });
});
