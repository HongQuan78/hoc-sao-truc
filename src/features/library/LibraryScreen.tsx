import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useSignedIn } from '../../app/auth';
import { useDataMode } from '../../app/data';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { loadPracticeSummaries, type PracticeSummary } from '../../app/practice/history';
import { isRetiredStarter, splitLibrary, useLibraryStore, type StarterInfo } from '../../app/stores/library-store';
import type { AppError } from '../../core/errors';
import type { Score } from '../../core/schemas';
import { Button, ButtonLink, ChevronIcon, Notice, PersonIcon, PlusIcon, Skeleton, UploadIcon, useDelayedVisibility } from '../../ui';
import { FormatChips } from './import-frame';
import { SongCard, toastError } from './SongCard';

/** How long a just-imported card keeps its jade highlight (EXPERIENCE.md → Import dialog). */
export const HIGHLIGHT_MS = 2000;

/** Best score per song, loaded once the library is (CAP-10). */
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

const openImport = () => useLibraryStore.getState().openImport();

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The card (the `song-card` element) of a score id, if it is on screen. */
function cardOf(root: HTMLElement | null, id: string): HTMLElement | null {
  const marks = root?.querySelectorAll<HTMLElement>('[data-score-id]') ?? [];
  return [...marks].find((m) => m.dataset.scoreId === id)?.closest<HTMLElement>('[data-testid="song-card"]') ?? null;
}

function SectionHeader({ id, title, count }: { id: string; title: string; count?: number }) {
  return (
    <div className="library__section-head">
      <h2 id={id} className="library__section-title" tabIndex={-1}>
        {title}
      </h2>
      {count !== undefined && <span className="library__count">{count}</span>}
    </div>
  );
}

/** Four card skeletons per section, at the real card size (EXPERIENCE.md → Loading). */
function LibrarySkeleton() {
  return (
    <div className="library-skeleton" aria-hidden="true" data-testid="library-skeleton">
      {[0, 1].map((section) => (
        <div key={section} className="library__section">
          <Skeleton width="140px" height="20px" />
          <div className="library__grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="song-card-skeleton">
                <div className="song-card-skeleton__art">
                  <Skeleton width="70%" height="30px" radius="var(--rounded-sm)" />
                </div>
                <div className="song-card-skeleton__body">
                  <Skeleton width="60%" height="16px" />
                  <Skeleton width="40%" height="13px" />
                  <Skeleton width="75%" height="13px" />
                  <Skeleton height="36px" radius="var(--rounded-md)" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** "Bài của bạn" with no imports: the dashed well with formats, "Nhập bài" and the MuseScore tip. */
function EmptyImports() {
  const t = useT();
  return (
    <div className="empty-state" data-testid="library-empty">
      <span className="empty-state__icon" aria-hidden="true">
        <UploadIcon />
      </span>
      <div className="empty-state__text">
        <h3 className="empty-state__title">{t('library.empty.title')}</h3>
        <p className="empty-state__body">{t('library.empty.body')}</p>
        <p className="empty-state__body fine-pointer-only">{t('library.empty.drop')}</p>
        <FormatChips t={t} />
      </div>
      <div className="empty-state__action">
        <Button variant="primary-lg" icon={<UploadIcon />} onClick={openImport}>
          {t('library.import')}
        </Button>
        <small className="empty-state__tip">{t('library.empty.tip')}</small>
      </div>
    </div>
  );
}

/** "Bài của bạn" for a guest with no songs: sign in to keep some. */
function GuestImports() {
  const t = useT();
  return (
    <div className="empty-state" data-testid="library-guest">
      <span className="empty-state__icon" aria-hidden="true">
        <PersonIcon />
      </span>
      <div className="empty-state__text">
        <h3 className="empty-state__title">{t('library.guest.title')}</h3>
      </div>
      <div className="empty-state__action">
        <ButtonLink variant="primary-lg" href={hrefs.signin()}>
          {t('auth.signIn')}
        </ButtonLink>
      </div>
    </div>
  );
}

type HiddenProps = {
  hidden: Score[];
  starters: Record<string, StarterInfo>;
  toggleRef: RefObject<HTMLButtonElement | null>;
  onUnhide: (id: string) => Promise<{ ok: boolean; error?: AppError }>;
};

/** "Hiện bài mẫu đã ẩn (n)" at the end of "Bài mẫu": a disclosure listing each hidden starter with "Hiện lại". */
function HiddenStarters({ hidden, starters, toggleRef, onUnhide }: HiddenProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const listId = useId();
  /** "Hiện lại" for one row: its button waits for the write; a failure goes to the same toast as the card actions. */
  const unhide = async (id: string) => {
    setPending((p) => new Set(p).add(id));
    const r = await onUnhide(id);
    setPending((p) => {
      const next = new Set(p);
      next.delete(id);
      return next;
    });
    if (!r.ok && r.error) toastError(t, r.error, () => onUnhide(id));
  };
  return (
    <div className="library-hidden" data-testid="hidden-starters">
      <button
        ref={toggleRef}
        type="button"
        className="library-hidden__toggle"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
      >
        {t(open ? 'library.collapseHidden' : 'library.showHidden', { n: hidden.length })}
        <ChevronIcon aria-hidden="true" />
      </button>
      {open && (
        <ul id={listId} className="library-hidden__list">
          {hidden.map((s) => (
            <li key={s.id} className="library-hidden__row" data-score-id={s.id}>
              <div className="library-hidden__text">
                <p className="library-hidden__title">{s.title}</p>
                {starters[s.id] && <p className="library-hidden__origin">{t(starters[s.id].originKey)}</p>}
              </div>
              <Button disabled={pending.has(s.id)} onClick={() => void unhide(s.id)}>{t('library.unhide')}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type FocusTarget = { kind: 'hidden' } | { kind: 'card'; id: string } | { kind: 'mine' };

/**
 * Library (CAP-3; key-library mock): the page title and lead, then "Bài mẫu"
 * (4-up cards, each hideable; hidden ones behind "Hiện bài mẫu đã ẩn (n)") and
 * "Bài của bạn" (imports newest first, retired starters included, with a
 * "Nhập bài khác" tile, or the empty-state well; a guest's well offers signing in). Card skeletons while the
 * library loads; the card just imported scrolls into view with a 2s highlight.
 * A signed-in device that started offline (data mode `unknown`, AD-8) shows
 * the starters and, in place of the learner's songs, a notice that they need the network.
 */
export function LibraryScreen() {
  const t = useT();
  const scores = useLibraryStore((s) => s.scores);
  const startersInfo = useLibraryStore((s) => s.starters);
  const prefs = useLibraryStore((s) => s.prefs);
  const loaded = useLibraryStore((s) => s.loaded);
  const lastImportedId = useLibraryStore((s) => s.lastImportedId);
  const showSkeleton = useDelayedVisibility(!loaded);
  const { starters, hidden, imports } = splitLibrary(scores, startersInfo, prefs);
  const practice = usePracticeSummaries(loaded);
  const offlineAccount = useDataMode() === 'unknown';
  const signedIn = useSignedIn();

  // A hidden or deleted card unmounts with the menu that was used: focus follows the song instead
  // (the hidden-starters toggle after a hide, the restored card after "Hiện lại", the section after a delete).
  const rootRef = useRef<HTMLElement>(null);
  const hiddenToggleRef = useRef<HTMLButtonElement>(null);
  const [focusTo, setFocusTo] = useState<{ target: FocusTarget; nonce: number } | null>(null);
  useEffect(() => {
    if (!focusTo) return;
    const { target } = focusTo;
    if (target.kind === 'hidden') hiddenToggleRef.current?.focus();
    else if (target.kind === 'mine') rootRef.current?.querySelector<HTMLElement>('#library-mine')?.focus();
    else cardOf(rootRef.current, target.id)?.querySelector<HTMLElement>('.ui-card__link')?.focus();
  }, [focusTo]);
  const moveFocus = (target: FocusTarget) => setFocusTo((f) => ({ target, nonce: (f?.nonce ?? 0) + 1 }));

  const setHidden = async (id: string, hide: boolean) => {
    const r = await useLibraryStore.getState().setHidden(id, hide);
    if (r.ok) moveFocus(hide ? { kind: 'hidden' } : { kind: 'card', id });
    return r;
  };
  const remove = async (id: string) => {
    const r = await useLibraryStore.getState().remove(id);
    if (r.ok) moveFocus({ kind: 'mine' });
    return r;
  };

  // The card saved last (story 27): take it from the store once it is listed, scroll to it, highlight it for 2s.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  useEffect(() => {
    if (!loaded || !lastImportedId || !scores.some((s) => s.id === lastImportedId)) return;
    setHighlightId(lastImportedId);
    useLibraryStore.getState().clearLastImported();
  }, [loaded, lastImportedId, scores]);
  useEffect(() => {
    if (!highlightId) return;
    cardOf(rootRef.current, highlightId)?.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    const timer = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightId]);

  return (
    <section className="library" ref={rootRef} aria-busy={!loaded || undefined}>
      <header className="library__head">
        <div className="library__heading">
          <h1 className="library__title">{t('library.title')}</h1>
          <p className="library__lead">{t('library.lead')}</p>
        </div>
        {!offlineAccount && (
          <p className="library__drop-hint fine-pointer-only" data-testid="library-drop-hint">
            <UploadIcon aria-hidden="true" />
            {t('library.dropHint')}
          </p>
        )}
      </header>

      {showSkeleton ? (
        <LibrarySkeleton />
      ) : (
        loaded && (
          <>
            <section className="library__section" aria-labelledby="library-starters">
              <SectionHeader id="library-starters" title={t('library.starters')} count={starters.length} />
              {starters.length > 0 && (
                <ul className="library__grid">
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
              )}
              {hidden.length > 0 && (
                <HiddenStarters
                  hidden={hidden}
                  starters={startersInfo}
                  toggleRef={hiddenToggleRef}
                  onUnhide={(id) => setHidden(id, false)}
                />
              )}
            </section>

            {offlineAccount ? (
              <section className="library__section" aria-labelledby="library-mine">
                <SectionHeader id="library-mine" title={t('library.mine')} />
                <Notice tone="warn" role="status" data-testid="library-offline-mine">
                  <p>{t('library.offlineMine')}</p>
                </Notice>
              </section>
            ) : (
              <section className="library__section" aria-labelledby="library-mine">
                <SectionHeader id="library-mine" title={t('library.mine')} count={imports.length} />
                {imports.length > 0 ? (
                  <ul className="library__grid">
                    {imports.map((s) => (
                      <SongCard
                        key={s.id}
                        score={s}
                        retired={isRetiredStarter(s, startersInfo)}
                        practice={practice[s.id]}
                        highlight={s.id === highlightId}
                        onDelete={() => remove(s.id)}
                      />
                    ))}
                    <li className="library__add-item">
                      <button type="button" className="library-add" onClick={openImport}>
                        <span className="library-add__icon" aria-hidden="true">
                          <PlusIcon />
                        </span>
                        <span className="library-add__title">{t('library.importAnother')}</span>
                        <span className="library-add__hint">{t('library.importAnotherHint')}</span>
                      </button>
                    </li>
                  </ul>
                ) : signedIn ? (
                  <EmptyImports />
                ) : (
                  <GuestImports />
                )}
              </section>
            )}
          </>
        )
      )}
    </section>
  );
}
