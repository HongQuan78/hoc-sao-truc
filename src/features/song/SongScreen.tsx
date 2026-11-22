import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { TopBar } from '../../ui';
import { NamingControls } from './NamingControls';
import { SheetCanvas } from './SheetCanvas';

/** Song (CAP-6): title, the "Tên nốt" control row and the sheet. Playback comes in later stories. */
export function SongScreen({ params }: { params: Record<string, string> }) {
  const t = useT();
  const id = params.id ?? '';
  const loaded = useLibraryStore((s) => s.loaded);
  const score = useLibraryStore((s) => s.scores.find((x) => x.id === id) ?? null);

  return (
    <>
      <TopBar href={hrefs.library()} label={t('nav.back')} variant="back" />
      <section className="song">
        {!loaded ? (
          <p className="type-body-md" role="status">
            {t('song.loading')}
          </p>
        ) : !score ? (
          <div className="stack song__missing">
            <h1 className="type-headline-lg">{t('song.notFound.title')}</h1>
            <p className="type-body-lg muted">{t('song.notFound.blurb')}</p>
            <a className="button button--primary" href={hrefs.library()}>
              {t('song.backToLibrary')}
            </a>
          </div>
        ) : (
          <>
            <h1 className="type-headline-lg">{score.title}</h1>
            <NamingControls />
            <SheetCanvas key={score.id} score={score} />
          </>
        )}
      </section>
    </>
  );
}
