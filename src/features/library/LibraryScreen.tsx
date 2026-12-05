import { useEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { loadPracticeSummaries, type PracticeSummary } from '../../app/practice/history';
import { isRetiredStarter, splitLibrary, useLibraryStore } from '../../app/stores/library-store';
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

/**
 * Library (CAP-3): starter songs first (each can be hidden; hidden ones sit in a
 * "Bài mẫu đã ẩn" disclosure), then the learner's songs newest first, retired
 * starters included; each card shows its best score.
 */
export function LibraryScreen() {
  const t = useT();
  const scores = useLibraryStore((s) => s.scores);
  const startersInfo = useLibraryStore((s) => s.starters);
  const prefs = useLibraryStore((s) => s.prefs);
  const loaded = useLibraryStore((s) => s.loaded);
  const { starters, hidden, imports } = splitLibrary(scores, startersInfo, prefs);
  const practice = usePracticeSummaries(loaded);

  // The pressed "Ẩn" / "Hiện lại" button unmounts with its card: focus follows the song instead
  // (the disclosure after a hide, the restored card's title after a show-again).
  const rootRef = useRef<HTMLElement>(null);
  const hiddenSummaryRef = useRef<HTMLElement>(null);
  const [focusTo, setFocusTo] = useState<{ cardId: string | null; nonce: number } | null>(null);
  useEffect(() => {
    if (!focusTo) return;
    if (focusTo.cardId === null) return void hiddenSummaryRef.current?.focus();
    const cards = rootRef.current?.querySelectorAll<HTMLElement>('[data-score-id]') ?? [];
    const card = [...cards].find((c) => c.dataset.scoreId === focusTo.cardId);
    card?.querySelector<HTMLElement>('.song-card__link')?.focus();
  }, [focusTo]);
  const setHidden = async (id: string, hide: boolean) => {
    const r = await useLibraryStore.getState().setHidden(id, hide);
    if (r.ok) setFocusTo((f) => ({ cardId: hide ? null : id, nonce: (f?.nonce ?? 0) + 1 }));
    return r;
  };

  return (
    <section className="library" ref={rootRef}>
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
                <SongCard
                  key={s.id}
                  score={s}
                  starter={startersInfo[s.id]}
                  practice={practice[s.id]}
                  onHide={() => setHidden(s.id, true)}
                />
              ))}
            </ul>
            {hidden.length > 0 && (
              <details className="library__hidden" data-testid="hidden-starters">
                <summary ref={hiddenSummaryRef} className="library__hidden-summary type-title">{t('library.hiddenStarters', { n: hidden.length })}</summary>
                <ul className="song-list">
                  {hidden.map((s) => (
                    <SongCard
                      key={s.id}
                      score={s}
                      starter={startersInfo[s.id]}
                      practice={practice[s.id]}
                      onUnhide={() => setHidden(s.id, false)}
                    />
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section className="library__section" aria-labelledby="library-mine">
            <h2 id="library-mine" className="type-headline-md">
              {t('library.mine')}
            </h2>
            {imports.length > 0 ? (
              <ul className="song-list">
                {imports.map((s) => (
                  <SongCard
                    key={s.id}
                    score={s}
                    retired={isRetiredStarter(s, startersInfo)}
                    practice={practice[s.id]}
                    onDelete={() => useLibraryStore.getState().remove(s.id)}
                  />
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
