import { translate } from '@/i18n/language';

/**
 * What the sync pill says on a failure. Our own messages (already in the
 * user's language) go as they are; a raw Postgres, PostgREST or network one
 * ("violates foreign key constraint…", "Failed to fetch") becomes the plain
 * "No se pudo sincronizar" (audit D-13). The detail stays in the console.
 */
const TECHNICAL = /constraint|violates|duplicate key|relation|column|syntax|PGRST|JWT|fetch|network|load failed|timeout|status code|\b[45]\d\d\b|^[A-Z]?\w+Error\b/i;

export function syncErrorText(error: string): string {
  if (!error || TECHNICAL.test(error)) {
    if (error) console.warn('Sync failed:', error);
    return translate('sync.couldNotSync');
  }
  return error;
}
