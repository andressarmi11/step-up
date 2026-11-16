/**
 * The server's clock as of its latest answer (its `Date` header, which
 * Supabase exposes to the browser). The sync moves its cursor by it, never
 * by this device's clock, which can be off by minutes or hours (audit BE-4).
 */
let last: number | null = null;

export function noteServerDate(header: string | null): void {
  const at = header ? Date.parse(header) : NaN;
  if (!Number.isNaN(at)) last = at;
}

/** Milliseconds, or null before any answer (or when the header never comes). */
export function lastServerDate(): number | null {
  return last;
}

/** fetch that notes each answer's Date. */
export const clockedFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  noteServerDate(res.headers.get('date'));
  return res;
};
