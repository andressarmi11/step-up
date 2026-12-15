/**
 * Inbox: what the automations (iOS Shortcuts) send in and nobody has
 * confirmed yet.
 *
 * Lives only in the cloud, not in Dexie: there are few rows, they're
 * ephemeral, and without a connection there's nothing to pick up anyway.
 * Duplicating them locally would be inventing a sync problem that
 * doesn't exist.
 */
import { getSupabase } from './client';
import { translate } from '@/i18n/language';

export interface InboxEntry {
  id: string;
  text: string;
  origen: string;
  createdAt: string;
  /** Set by ingest when a rule with "Anotar sin preguntar" matched (0072); kept only on what was recorded that way. */
  ruleId?: string | null;
}

async function userId(): Promise<string> {
  const supabase = await getSupabase();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error(translate('supabase.noActiveSession'));
  return session.user.id;
}

export async function listPending(): Promise<InboxEntry[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('inbox')
    .select('id, texto, origen, created_at, rule_id')
    .eq('status', 'pending')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as Array<{ id: string; texto: string; origen: string; created_at: string; rule_id: string | null }>).map((r) => ({
    id: r.id, text: r.texto, origen: r.origen, createdAt: r.created_at, ruleId: r.rule_id,
  }));
}

export interface ReviewedEntry extends InboxEntry {
  status: 'done' | 'discarded';
}

/**
 * Buzón › Revisados (Esencial): what was recorded or discarded lately. The
 * cleanup cron deletes every entry after 15 days, so that's the window.
 */
export async function listReviewed(): Promise<ReviewedEntry[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('inbox')
    .select('id, texto, origen, status, created_at, rule_id')
    .in('status', ['done', 'discarded'])
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data as Array<{ id: string; texto: string; origen: string; status: 'done' | 'discarded'; created_at: string; rule_id: string | null }>).map((r) => ({
    id: r.id, text: r.texto, origen: r.origen, status: r.status, createdAt: r.created_at, ruleId: r.rule_id,
  }));
}

/**
 * Deshacer: the entry goes back to the inbox, as if nobody had touched it.
 * Without its rule mark: an entry that was recorded on its own and undone
 * waits for the person, it doesn't record itself again (mesa C2).
 */
export async function reopenEntry(id: string): Promise<void> {
  const supabase = await getSupabase();
  const { error } = await supabase.from('inbox').update({ status: 'pending', rule_id: null }).eq('id', id);
  if (error) throw error;
}

/** Drops the rule mark: the entry is reviewed by hand like any other. */
export async function clearRuleMark(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = await getSupabase();
  const { error } = await supabase.from('inbox').update({ rule_id: null }).in('id', ids);
  if (error) throw error;
}

/**
 * Anotar sin preguntar takes the entry only if it's still pending (mesa C3):
 * with two phones open, only one gets it and records it. false = someone
 * else already did.
 */
export async function claimEntry(id: string): Promise<boolean> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.from('inbox').update({ status: 'done' })
    .eq('id', id).eq('status', 'pending').select('id');
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * Importar el extracto (propuesta 10): each statement row as one pending entry,
 * origin 'extracto'. RLS lets a person insert only their own rows.
 */
export async function addEntries(texts: string[]): Promise<number> {
  const [supabase, uid] = await Promise.all([getSupabase(), userId()]);
  let added = 0;
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100).map((texto) => ({ user_id: uid, texto, origen: 'extracto' }));
    const { error } = await supabase.from('inbox').insert(batch);
    if (error) throw error;
    added += batch.length;
  }
  return added;
}

/** Resolved by hand: the rule mark goes, so Revisados doesn't call it "Anotado solo". */
export async function closeEntry(id: string, outcome: 'done' | 'discarded'): Promise<void> {
  const supabase = await getSupabase();
  const { error } = await supabase.from('inbox').update({ status: outcome, rule_id: null }).eq('id', id);
  if (error) throw error;
}

/**
 * "Compartir a Step up" (Android's share sheet, audit 1.3.0 proposal 4): the
 * text of a bank SMS lands in Por revisar like any other. The table checks
 * 1-2000 characters; anything longer is cut.
 */
export async function addEntry(text: string): Promise<string> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from('inbox')
    .insert({ user_id: await userId(), texto: text.slice(0, 2000), origen: 'sms' })
    .select('id')
    .single();
  if (error) throw error;
  return (data as { id: string }).id;
}

/* ─────────────── Token for Shortcuts ─────────────── */

async function hashHex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Creates a new token and returns the plaintext ONCE: only the hash stays
 * in the database. If the user loses it, they generate another one;
 * there's no way to recover it, and that's on purpose.
 */
export async function createToken(label?: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = `mf_${Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')}`;

  const [supabase, uid] = await Promise.all([getSupabase(), userId()]);
  // Without a label, one per account: generating another replaces every
  // previous one, so an old leaked token stops working. With a label (one
  // per installed Shortcut), it only replaces that Shortcut's key, so
  // installing the dictation one doesn't break the SMS one.
  const old = supabase.from('ingest_tokens').delete().eq('user_id', uid);
  await (label ? old.eq('label', label) : old);
  const { error } = await supabase
    .from('ingest_tokens')
    .insert(label ? { user_id: uid, token_hash: await hashHex(token), label } : { user_id: uid, token_hash: await hashHex(token) });
  if (error) throw error;
  rememberToken(uid, label, token);
  return token;
}

/**
 * The server only keeps the key's hash, so it can't show it again. The
 * device that generated it keeps a copy, so "Copiar" still works later:
 * per account and per Shortcut. Without a label, generating replaced every
 * key, so the per-Shortcut copies go too.
 */
const SAVED_KEYS = 'stepup.ingestKeys';

function readSaved(): Record<string, Record<string, string>> {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEYS) ?? '{}') as Record<string, Record<string, string>>;
  } catch {
    return {};
  }
}

function rememberToken(uid: string, label: string | undefined, token: string): void {
  const all = readSaved();
  all[uid] = label ? { ...all[uid], [label]: token } : { '': token };
  try {
    localStorage.setItem(SAVED_KEYS, JSON.stringify(all));
  } catch {
    // Private mode or storage full: the key just can't be copied again later.
  }
}

/** The last key this device generated for that account and Shortcut, if any. */
export function savedToken(uid: string, label?: string): string | null {
  return readSaved()[uid]?.[label ?? ''] ?? null;
}

/** Deletes one Shortcut's key from the server and this device (audit 1.4.0 E-2). */
export async function deleteToken(label: string): Promise<void> {
  const [supabase, uid] = await Promise.all([getSupabase(), userId()]);
  const { error } = await supabase.from('ingest_tokens').delete().eq('user_id', uid).eq('label', label);
  if (error) throw error;
  forgetToken(uid, label);
}

/** Drops this device's copy of a key. */
export function forgetToken(uid: string, label: string): void {
  const all = readSaved();
  if (!all[uid]?.[label]) return;
  delete all[uid][label];
  try { localStorage.setItem(SAVED_KEYS, JSON.stringify(all)); } catch { /* nothing to drop */ }
}

/** A Shortcut's key as Ajustes lists it: never the key itself (only its hash is kept). */
export interface TokenInfo {
  label: string;
  lastUsedAt: string | null;
  createdAt: string;
}

/** This account's keys and when each was last used (audit 2026-12-14, SEC-3; Root's D9). */
export async function listTokens(): Promise<TokenInfo[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.from('ingest_tokens').select('label, last_used_at, created_at').order('created_at');
  if (error) throw error;
  return ((data ?? []) as Array<{ label: string; last_used_at: string | null; created_at: string }>)
    .map((r) => ({ label: r.label, lastUsedAt: r.last_used_at, createdAt: r.created_at }));
}

export async function hasToken(): Promise<boolean> {
  const supabase = await getSupabase();
  const { count, error } = await supabase
    .from('ingest_tokens')
    .select('id', { count: 'exact', head: true });
  if (error) return false;
  return (count ?? 0) > 0;
}

/** The URL of the function the Shortcut is going to call. */
export function ingestUrl(): string {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base}/functions/v1/ingest` : '';
}
