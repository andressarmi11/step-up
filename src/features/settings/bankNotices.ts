import { useEffect } from 'react';
import { getSupabase } from '@/data/supabase/client';
import { deleteToken, forgetToken, savedToken } from '@/data/supabase/inbox';
import { useSession } from '@/features/auth/useSession';
import { BANK_NOTICES_ON, BankNotifications, type BankNoticesStatus } from '@/lib/bankNotifications';

/** Its own ingest key, so regenerating a Shortcut's doesn't stop it. */
export const BANK_TOKEN_LABEL = 'Android · Avisos del banco';

/** The disclosure accepted before the first switch-on (audit 1.4.0 H-1), as a row in public.consents. */
export const BANK_NOTICES_CONSENT = 'bank-notices.1';

/** The bank's word must not match everyday notifications (audit 1.4.0 G-1, D-3). */
export const MIN_BANK_WORD = 4;
const COMMON_WORDS = new Set([
  'banco', 'bancos', 'pago', 'pagos', 'compra', 'compras', 'cuenta', 'tarjeta', 'saldo', 'dinero', 'plata',
  'transferencia', 'mensaje', 'notificacion', 'aviso', 'hola', 'gracias', 'pesos', 'cop',
]);

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function bankWordProblem(word: string): 'short' | 'common' | null {
  const w = fold(word);
  if (w.length < MIN_BANK_WORD) return 'short';
  if (COMMON_WORDS.has(w)) return 'common';
  return null;
}

/** The native setup belongs to this account only if this device made its key for it. */
export function bankNoticesAreMine(uid: string): boolean {
  return savedToken(uid, BANK_TOKEN_LABEL) !== null;
}

/**
 * Stops the service and forgets its key on the phone (audit 1.4.0 D-1, E-2).
 * `dropServerKey` also deletes it on the server, which needs the session:
 * call it before signing out. Never throws: signing out must not fail here.
 */
export async function stopBankNotices(opts: { uid?: string; dropServerKey: boolean; keepWord?: boolean }): Promise<void> {
  if (!BANK_NOTICES_ON) return;
  try {
    await BankNotifications.configure({ enabled: false, token: '', url: '', ...(opts.keepWord ? {} : { word: '' }) });
  } catch { /* plugin missing: nothing is running */ }
  if (opts.dropServerKey) {
    try { await deleteToken(BANK_TOKEN_LABEL); } catch { /* offline: the key dies with the account or on the next switch-on */ }
  }
  if (opts.uid) forgetToken(opts.uid, BANK_TOKEN_LABEL);
}

/**
 * The native status, reset first when another account of this phone left
 * it on (audit 1.4.0 D-1): its key would send this person's SMS to that
 * inbox. Throws when the plugin is missing.
 */
export async function ownBankNoticesStatus(uid: string): Promise<BankNoticesStatus> {
  const s = await BankNotifications.status();
  if (!s.enabled || bankNoticesAreMine(uid)) return s;
  await stopBankNotices({ dropServerKey: false });
  return { ...s, enabled: false, word: '' };
}

/** On every sign-in, not only when Ajustes opens (AppLayout). */
export function useBankNoticesGuard(): void {
  const { session } = useSession();
  const uid = session?.user.id;
  useEffect(() => {
    if (BANK_NOTICES_ON && uid) void ownBankNoticesStatus(uid).catch(() => { /* plugin missing */ });
  }, [uid]);
}

const acceptedKey = (uid: string) => `stepup.bankNoticesConsent:${uid}`;

export function bankDisclosureAccepted(uid: string): boolean {
  try { return localStorage.getItem(acceptedKey(uid)) === BANK_NOTICES_CONSENT; } catch { return false; }
}

/** Proof of the "Acepto" (Ley 1581, Play's prominent disclosure). */
export async function recordBankDisclosure(uid: string): Promise<void> {
  const supabase = await getSupabase();
  const { error } = await supabase.from('consents').insert({
    user_id: uid,
    version: BANK_NOTICES_CONSENT,
    adult: true,
    platform: 'android',
    app_version: import.meta.env.VITE_APP_VERSION as string,
  });
  if (error) throw error;
  try { localStorage.setItem(acceptedKey(uid), BANK_NOTICES_CONSENT); } catch { /* asks again next time */ }
}
