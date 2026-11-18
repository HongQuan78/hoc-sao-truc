import { useT } from '../../app/i18n';
import { Placeholder } from '../../ui';

export function LibraryScreen() {
  const t = useT();
  return <Placeholder title={t('library.title')} blurb={t('library.blurb')} />;
}
