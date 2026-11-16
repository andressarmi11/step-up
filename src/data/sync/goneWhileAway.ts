import { newest as newer } from './newest';

/**
 * A stale device just downloaded the whole account. A local movement the
 * cloud no longer has was deleted elsewhere — if it's older than this
 * device's last sync, which means the cloud had it once. Newer ones were
 * made here while offline and still have to go up.
 */
export function goneWhileAway(local: Array<{ id: string; updatedAt: string }>, remoteIds: Set<string>, lastCursor: string): string[] {
  return local.filter((t) => !remoteIds.has(t.id) && !newer(t.updatedAt, lastCursor)).map((t) => t.id);
}
