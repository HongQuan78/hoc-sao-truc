import { useT } from '../../app/i18n';
import { Placeholder } from '../../ui';

export function SetupScreen() {
  const t = useT();
  return <Placeholder title={t('setup.title')} blurb={t('setup.blurb')} />;
}
