import { useT } from '../../app/i18n';
import { Placeholder } from '../../ui';

export function SettingsScreen() {
  const t = useT();
  return <Placeholder title={t('settings.title')} blurb={t('settings.blurb')} />;
}
