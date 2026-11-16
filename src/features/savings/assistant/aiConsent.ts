/** The row of public.consents for "Acepto" (Ley 1581: the summary goes to Cloudflare Workers AI and, for complex questions, Anthropic). */
export const AI_CONSENT = 'ai.2';

/** Switching the answers off after saying yes: its own row, so the server keeps proof (audit LEG-6). */
export const AI_CONSENT_REVOKED = `${AI_CONSENT}-revoked`;

/** The consents row a switch change writes: the yes, the revocation of a yes, or none. */
export function consentVersionFor(on: boolean, wasOn: boolean): string | null {
  if (on) return AI_CONSENT;
  return wasOn ? AI_CONSENT_REVOKED : null;
}
