/**
 * What a hand-built Shortcut sends to ingest (audit 2026-11-15 SEC-4, Root's
 * D6 = a): a POST with JSON, so the key and the bank SMS never ride in the
 * URL, where they'd stay in edge logs and in the Shortcut's history. ingest
 * still takes the old GET, so a Shortcut already on an iPhone keeps working.
 */
export type ShortcutOrigin = 'sms' | 'dictado';

export function shortcutRequest(url: string, origen: ShortcutOrigin, token: string) {
  return {
    url,
    method: 'POST' as const,
    /** "Cuerpo de la solicitud: JSON", one field each; texto is the message or the dictation. */
    body: { origen, token, texto: '' },
  };
}

/** The fields as the app shows them, one per line: origen = sms. */
export function shortcutFields(origen: ShortcutOrigin, token: string): string {
  const { body } = shortcutRequest('', origen, token);
  return Object.entries(body).map(([k, v]) => `${k} = ${v || '…'}`).join('\n');
}
