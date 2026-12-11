/**
 * Small helpers that SplitSection and Forms need without pulling GroupParts
 * (and the whole account screen) into the app's first chunk.
 */
import type { SharedGroup } from '@/domain/shared/types';
import { memberName } from '@/data/sync/shared';
import type { useT } from '@/i18n/language';
import { showToast } from '@/components/ui/Toast';
import { inviteLink } from './useShared';

type T = ReturnType<typeof useT>;

export function nameIn(group: SharedGroup, memberId: string, t: T): string {
  return memberId === group.meId ? t('shared.you') : memberName(group, memberId);
}

/** Pending people get the same link again: copied, to send it however you like. */
export function copyInviteLink(group: SharedGroup, t: T) {
  void navigator.clipboard?.writeText(inviteLink(group.inviteCode)).then(() => showToast(t('shared.copied')), () => {});
}
