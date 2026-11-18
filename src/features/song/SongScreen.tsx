import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { Placeholder, TopBar } from '../../ui';

export function SongScreen({ params }: { params: Record<string, string> }) {
  const t = useT();
  return (
    <>
      <TopBar href={hrefs.library()} label={t('nav.back')} variant="back" />
      <Placeholder title={t('song.title')} blurb={t('song.blurb')}>
        <p className="type-numeric">{t('song.id', { id: params.id ?? '' })}</p>
      </Placeholder>
    </>
  );
}
