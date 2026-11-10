import { Screen } from '@/components/ui/Screen';
import { setAssistantCloud, setAssistantEnabled, useAssistantCloud, useAssistantEnabled } from '@/features/savings/assistant/useAssistant';
import { useSession } from '@/features/auth/useSession';
import { useT } from '@/i18n/language';
import { ControlRow, SettingsGroup, Switch, useSettingsBack } from './ui';

/**
 * Ajustes › Step up AI (design review 2026-11-10): the two switches that
 * lived at the bottom of Tus datos, in a row of their own under Preferencias.
 * Which models answer and their caps don't change here.
 */
export function AssistantSettingsScreen() {
  const t = useT();
  const back = useSettingsBack();
  const aiOn = useAssistantEnabled();
  const aiCloud = useAssistantCloud();
  const { session } = useSession();
  return (
    <Screen title={t('ai.privacyTitle')} back={back}>
      <SettingsGroup note={t('ai.privacyNote')}>
        <ControlRow label={t('ai.enabled')}>
          <Switch on={aiOn !== false} onChange={(on) => void setAssistantEnabled(on)} label={t('ai.enabled')} disabled={aiOn === undefined} />
        </ControlRow>
        {aiOn !== false && session && (
          <ControlRow label={t('ai.cloudSwitch')}>
            <Switch on={aiCloud === true} onChange={(on) => void setAssistantCloud(on, session.user.id)} label={t('ai.cloudSwitch')} />
          </ControlRow>
        )}
      </SettingsGroup>
    </Screen>
  );
}
