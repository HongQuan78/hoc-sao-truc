import { useT } from '../../app/i18n';
import { Placeholder } from '../../ui';

export function TheoryScreen() {
  const t = useT();
  return <Placeholder title={t('theory.title')} blurb={t('theory.blurb')} />;
}
