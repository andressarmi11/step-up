import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useLocation, useNavigate } from 'react-router-dom';
import { db } from '@/data/db';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { SharedError, type SharedErrorCode } from '@/data/supabase/shared';
import { EMPTY_SNAPSHOT, refreshShared } from '@/data/sync/shared';
import { requestSyncSoon } from '@/data/sync/useCloudSync';
import { groupCurrencies } from '@/domain/shared/balance';
import { sharedTotals } from '@/domain/shared/simplify';
import { toUnits } from '@/domain/shared/money';
import type { SharedGroup, SharedSnapshot } from '@/domain/shared/types';
import { localRepository, DEFAULT_SETTINGS } from '@/data/local/localRepository';
import { showToast } from '@/components/ui/Toast';
import { translate } from '@/i18n/language';
import type { TextKey } from '@/i18n/texts';
import { loadRates, type RateTable } from '@/lib/fxRates';

export interface SharedState {
  snapshot: SharedSnapshot;
  /** false = the server doesn't have the shared accounts yet (migration 0022). */
  available: boolean;
  /** Something has been read at least once (from the cache or the cloud). */
  loaded: boolean;
}

/** The cached snapshot, live. Shared accounts only exist with an account in the cloud. */
export function useSharedState(): SharedState {
  const row = useLiveQuery(() => db.shared.get('snapshot'), []);
  return useMemo(() => ({
    snapshot: row?.data ?? EMPTY_SNAPSHOT,
    available: row?.available ?? true,
    loaded: row !== undefined,
  }), [row]);
}

export function sharedEnabled(): boolean {
  return isSupabaseConfigured();
}

/** Reads the cloud once when a shared screen opens, so it's never stale there. */
export function useRefreshOnOpen(): boolean {
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let alive = true;
    void refreshShared().finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, []);
  return busy;
}

/** The user's main currency rates, to add accounts in other currencies up on Inicio. */
function useRates(main: string, needed: boolean): RateTable | null {
  const [table, setTable] = useState<RateTable | null>(null);
  useEffect(() => {
    if (!needed) return;
    let alive = true;
    void loadRates(main).then((t) => { if (alive) setTable(t); }).catch(() => {});
    return () => { alive = false; };
  }, [main, needed]);
  return table;
}

/**
 * A shared amount (smallest units, shared/money.ts) in whole units of the
 * user's main currency; null while the rate isn't known yet.
 */
export function useToMain(groups: SharedGroup[]): (amount: number, currency: string) => number | null {
  const settings = useLiveQuery(() => localRepository.getSettings(), []) ?? DEFAULT_SETTINGS;
  const main = settings.currency;
  const rates = useRates(main, groups.some((g) => groupCurrencies(g).some((c) => c !== main)));
  return useCallback((amount: number, currency: string) => {
    const units = toUnits(amount, currency);
    if (currency === main) return Math.round(units);
    const rate = rates?.perUnit[currency];
    return rate ? Math.round(units * rate) : null;
  }, [main, rates]);
}

/** "Te deben" / "Debes" across every account, in the main currency. */
export function useSharedTotals(groups: SharedGroup[]): { owed: number; owe: number } {
  const toMain = useToMain(groups);
  return useMemo(() => sharedTotals(groups, (amount, currency) => toMain(amount, currency) ?? 0), [groups, toMain]);
}

export function errorText(code: SharedErrorCode): string {
  return translate(`shared.err.${code}` as TextKey);
}

/**
 * Runs a write against the cloud, then reads the accounts again (so the
 * screen and this user's transactions update) and asks for a sync (so
 * those transactions go up). Errors become a toast; returns null then.
 */
export function useSharedAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    try {
      const result = await fn();
      await refreshShared();
      requestSyncSoon();
      return result;
    } catch (e) {
      const code = e instanceof SharedError ? e.code : 'unknown';
      showToast(errorText(code));
      // Someone else froze it meanwhile (migration 0069): show it as it is now.
      if (code === 'frozen') void refreshShared();
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, run };
}

/**
 * Moving between the shared screens. Forward pushes a history entry marked
 * as ours; "back" pops it when it's ours (so the browser's back button and
 * ours agree), or replaces the URL with the parent when the screen was
 * opened directly (a link, a reload).
 */
export function useSharedNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const go = useCallback((to: string) => navigate(to, { state: { sharedBack: true } }), [navigate]);
  const back = useCallback((parent: string) => {
    const state = location.state as { sharedBack?: boolean } | null;
    if (state?.sharedBack) navigate(-1);
    else navigate(parent, { replace: true });
  }, [navigate, location.state]);
  return { go, back, replace: (to: string) => navigate(to, { replace: true }) };
}

/** The invite link, on the app's own domain (stepup-finance.com, or wherever it's served). */
export function inviteLink(code: string): string {
  const base = typeof window === 'undefined' ? '/' : `${window.location.origin}${import.meta.env.BASE_URL}`;
  return `${base.replace(/\/?$/, '/')}u/${code}`;
}

export function displayLink(link: string): string {
  return link.replace(/^https?:\/\//, '');
}
