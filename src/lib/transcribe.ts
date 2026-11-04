/** Sends a recorded clip to the Worker's Whisper (worker/index.ts, /api/transcribe). */
const PATH = '/api/transcribe';
const TIMEOUT_MS = 25_000;

export type Transcript = { text: string } | { limit: 'user' | 'global' } | null;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Null on anything unexpected (offline, timeout, server error). */
export async function transcribe(blob: Blob, lang: 'es' | 'en', token: string): Promise<Transcript> {
  try {
    const r = await fetch(PATH, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ audio: await toBase64(blob), lang }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const b = ((await r.json().catch(() => null)) ?? {}) as { text?: unknown; limit?: unknown };
    if (r.status === 200 && typeof b.text === 'string') return { text: b.text.trim() };
    if (r.status === 429) return { limit: b.limit === 'user' ? 'user' : 'global' };
    return null;
  } catch {
    return null;
  }
}
