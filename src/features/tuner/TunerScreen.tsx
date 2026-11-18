import { useT } from '../../app/i18n';
import { Placeholder } from '../../ui';

export function TunerScreen() {
  const t = useT();
  return <Placeholder title={t('tuner.title')} blurb={t('tuner.blurb')} />;
}
