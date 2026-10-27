import { showToast } from '@/components/ui/Toast';
import { translate } from '@/i18n/language';

/**
 * Runs a write and, if it fails, says so with a toast instead of failing in
 * silence (audit C-10). Resolves to undefined on failure.
 */
export async function runSafe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (err) {
    console.error(err);
    showToast(translate('error.saveFailed'));
    return undefined;
  }
}
