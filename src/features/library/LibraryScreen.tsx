import { useT } from '../../app/i18n';
import { splitLibrary, useLibraryStore } from '../../app/stores/library-store';
import { SongCard } from './SongCard';

/** Library (CAP-3): starter songs first, then the learner's imports newest first. */
export function LibraryScreen() {
  const t = useT();
  const scores = useLibraryStore((s) => s.scores);
  const startersInfo = useLibraryStore((s) => s.starters);
  const loaded = useLibraryStore((s) => s.loaded);
  const { starters, imports } = splitLibrary(scores, startersInfo);

  return (
    <section className="library">
      <div className="row library__header">
        <h1 className="type-headline-lg">{t('library.title')}</h1>
        <button type="button" className="button button--primary" onClick={() => useLibraryStore.getState().openImport()}>
          {t('library.import')}
        </button>
      </div>

      {!loaded ? (
        <p className="type-body-md">{t('library.loading')}</p>
      ) : (
        <>
          <section className="library__section" aria-labelledby="library-starters">
            <h2 id="library-starters" className="type-headline-md">
              {t('library.starters')}
            </h2>
            <ul className="song-list">
              {starters.map((s) => (
                <SongCard key={s.id} score={s} starter={startersInfo[s.id]} />
              ))}
            </ul>
          </section>

          <section className="library__section" aria-labelledby="library-mine">
            <h2 id="library-mine" className="type-headline-md">
              {t('library.mine')}
            </h2>
            {imports.length > 0 ? (
              <ul className="song-list">
                {imports.map((s) => (
                  <SongCard key={s.id} score={s} onDelete={() => useLibraryStore.getState().remove(s.id)} />
                ))}
              </ul>
            ) : (
              <p className="type-body-lg library__empty">{t('library.empty')}</p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
