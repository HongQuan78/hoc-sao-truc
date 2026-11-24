import { useEffect, useState } from 'react';
import { useT } from '../../app/i18n';
import { loadPracticeSummaries, type PracticeSummary } from '../../app/practice/history';
import { splitLibrary, useLibraryStore } from '../../app/stores/library-store';
import { SongCard } from './SongCard';

/** Best score and last practised date per song, loaded once the library is (CAP-10). */
function usePracticeSummaries(loaded: boolean): Record<string, PracticeSummary> {
  const [summaries, setSummaries] = useState<Record<string, PracticeSummary>>({});
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    void loadPracticeSummaries().then((r) => {
      if (live && r.ok) setSummaries(r.value);
    });
    return () => {
      live = false;
    };
  }, [loaded]);
  return summaries;
}

/** Library (CAP-3): starter songs first, then the learner's imports newest first; each card shows its best score. */
export function LibraryScreen() {
  const t = useT();
  const scores = useLibraryStore((s) => s.scores);
  const startersInfo = useLibraryStore((s) => s.starters);
  const loaded = useLibraryStore((s) => s.loaded);
  const { starters, imports } = splitLibrary(scores, startersInfo);
  const practice = usePracticeSummaries(loaded);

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
                <SongCard key={s.id} score={s} starter={startersInfo[s.id]} practice={practice[s.id]} />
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
                  <SongCard key={s.id} score={s} practice={practice[s.id]} onDelete={() => useLibraryStore.getState().remove(s.id)} />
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
