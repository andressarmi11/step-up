// Pure pieces of send-reminders: the limits, the time window and the
// notification text. No Deno, no npm: imports, no network, so vitest can run
// them (policy.test.ts) and a change to a limit is a reviewed diff, not a
// value hidden in the middle of the handler.

/**
 * Hard caps, for cost safety. Edge Functions are billed per invocation and
 * by wall-clock time, and push services can hang: none of these may depend
 * on how much data there is.
 */
export const LIMITS = {
  /** Reminders read per run. Whatever is left waits for the next tick (10 min). */
  batchSize: 500,
  /**
   * Reminders of one user per run: whoever has more gets them in the next
   * runs, and nobody else waits behind them.
   */
  perUserPerRun: 20,
  /** Ids per claim/update/select: keeps every PostgREST URL short. */
  chunkSize: 100,
  /** Each push request is abandoned after this long. */
  pushTimeoutMs: 10_000,
  /** Pushes in flight at once. */
  pushConcurrency: 10,
  /**
   * After this long the run stops claiming new chunks (the ones already
   * claimed finish). Well under the platform's wall-clock limit: an
   * unclaimed reminder is simply picked up by the next run.
   */
  runBudgetMs: 60_000,
  /**
   * A reminder more than this late is not sent at all: "tu pago de ayer"
   * a day later is noise. Also covers missed runs (an outage, a cron hiccup)
   * without ever reaching further back.
   */
  maxLatenessMs: 24 * 60 * 60_000,
} as const;

/**
 * Which remind_at values are due in this run: (now − maxLateness, now].
 *
 * The window since the previous run is (previous run, now]; that's this one,
 * because every reminder sent is taken out of 'scheduled' first (see
 * claimableFilter), so whatever an earlier run handled can't match again —
 * and whatever it missed (batch cap, run budget, outage) is still caught,
 * up to maxLateness.
 */
export function dueWindow(now: Date, maxLatenessMs: number = LIMITS.maxLatenessMs): { from: string; to: string } {
  return { from: new Date(now.getTime() - maxLatenessMs).toISOString(), to: now.toISOString() };
}

/**
 * The only state a reminder may be sent from. The claim is a conditional
 * update ("set sent where status = scheduled"): two overlapping runs can
 * both read a reminder, but only one gets it back from the update, so it
 * is never sent twice. At most once, on purpose: if the run dies after the
 * claim, that reminder is lost rather than repeated.
 */
export const CLAIMABLE_STATUS = 'scheduled';

export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error(`chunk size must be a positive integer, got ${size}`);
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Runs fn over items with at most `limit` in flight; results keep the input order. */
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

/** True once the run has used its time budget. */
export function outOfTime(startedAt: number, now: number, budgetMs: number = LIMITS.runBudgetMs): boolean {
  return now - startedAt >= budgetMs;
}

/**
 * The push body, in the language of the device it goes to and in the
 * user's own currency (audit C11: it was always Spanish and pesos).
 *
 * Each reminder carries its own tag: iOS treats untagged notifications as
 * one, so a new one silently replaced an older one still in Notification
 * Center and never showed a banner (Atajos, which tag theirs, did arrive).
 */
export function reminderPayload(
  transaction: { concept: string; amount: number } | null,
  reminderId?: string,
  opts: { language?: string | null; currency?: string | null } = {},
): { title: string; body: string; tag?: string } {
  const en = opts.language === 'en';
  return {
    title: 'Step up',
    body: transaction
      ? `${en ? 'Reminder' : 'Recuerda'}: ${transaction.concept} — ${money(Number(transaction.amount), opts.currency ?? 'COP', en)}`
      : en ? 'You have a payment coming up.' : 'Tienes un pago próximo.',
    ...(reminderId ? { tag: `reminder-${reminderId}` } : {}),
  };
}

/** "$100.000" in pesos as before; "€25" or "US$12" for other currencies. */
function money(amount: number, currency: string, en: boolean): string {
  if (currency === 'COP' && !en) return `$${amount.toLocaleString('es-CO')}`;
  try {
    return new Intl.NumberFormat(en ? 'en-US' : 'es-CO', {
      style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0,
    }).format(amount).replace(/\s/g, '');
  } catch {
    return `$${amount.toLocaleString('es-CO')}`;
  }
}

/**
 * The two daily notices (migration 0063): {"digest": "inbox"} at 10 a. m.
 * and {"digest": "nudge"} at 8 p. m., Colombia; and the Monday summary
 * (migration 0072): {"digest": "weekly"} at 8 a. m. on Mondays. Each run sends once and
 * never retries: a missed summary is better than a repeated one.
 */
export type DigestKind = 'inbox' | 'nudge' | 'weekly';

export const DIGEST = {
  /** The summary stops when nothing new reached the Buzón in this many days. */
  freshDays: 3,
  /** People per run. */
  maxUsers: 2000,
  /** A phone that was off doesn't show this morning's notice tomorrow. */
  ttlSeconds: 3 * 60 * 60,
} as const;

export function digestKind(body: unknown): DigestKind | null {
  const kind = (body as { digest?: unknown } | null)?.digest;
  return kind === 'inbox' || kind === 'nudge' || kind === 'weekly' ? kind : null;
}

/** Midnight of today in Colombia (UTC-5, no daylight saving), as an ISO instant. */
export function bogotaDayStart(now: Date): string {
  const day = new Date(now.getTime() - 5 * 60 * 60_000).toISOString().slice(0, 10);
  return `${day}T05:00:00.000Z`;
}

/**
 * The Monday summary (migration 0072): this week's Monday in Colombia, and
 * the first day whose rows it needs (two weeks back, for "vs la anterior").
 */
export function bogotaWeek(now: Date): { monday: string; from: string; sunday: string } {
  const today = new Date(now.getTime() - 5 * 60 * 60_000);
  const back = (today.getUTCDay() + 6) % 7;
  const day = (offset: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset)).toISOString().slice(0, 10);
  return { monday: day(-back), from: day(-back - 14), sunday: day(-back + 6) };
}

export const WEEKLY = {
  /** People per database read of their rows: keeps each answer under PostgREST's 1000-row page. */
  usersPerRead: 20,
  /** Rows per page. */
  pageSize: 1000,
  /** Seen later that Monday is fine; on Tuesday it's stale. */
  ttlSeconds: 12 * 60 * 60,
} as const;
