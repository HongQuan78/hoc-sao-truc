import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../app/i18n';
import type { PracticeSummary } from '../../app/practice/history';
import { hrefs } from '../../app/router';
import { useLibraryStore, type StarterInfo } from '../../app/stores/library-store';
import { reportSaveFailed, toast } from '../../app/toast';
import type { AppError } from '../../core/errors';
import type { Score } from '../../core/schemas';
import { buttonClass, ButtonLink, Card, Dialog, Menu, MiniStaff, PlayIcon, type MenuItem, type MiniStaffNote } from '../../ui';

type Action = () => Promise<{ ok: boolean; error?: AppError }>;

export type SongCardProps = {
  score: Score;
  /** Present for starter songs: origin line and difficulty tag. */
  starter?: StarterInfo;
  /** Imported songs and retired starters only (current starter songs can't be deleted): ⋯ → "Xoá" → confirm. */
  onDelete?: Action;
  /** A visible starter: ⋯ → "Ẩn" (no confirm). */
  onHide?: Action;
  /** A stored starter whose slug no longer ships: "Bài mẫu cũ" origin line. */
  retired?: boolean;
  /** Best % correct; absent when the song has no history. */
  practice?: PracticeSummary;
  /** The just-imported card: a 2s jade highlight. */
  highlight?: boolean;
};

/** The difficulty tag always carries its word (DESIGN.md → difficulty-tag). */
const LEVEL_KEY: Record<1 | 2 | 3, string> = { 1: 'library.level.easy', 2: 'library.level.medium', 3: 'library.level.hard' };

/** Notes drawn in the art well (story 28 replaces the MiniStaff with the shared engraving). */
const OPENING_NOTES = 8;

/** The first notes of a stored score at its transpose, loaded lazily (null until then: an empty well). */
function useOpening(score: Score): MiniStaffNote[] | null {
  const [notes, setNotes] = useState<MiniStaffNote[] | null>(null);
  useEffect(() => {
    let live = true;
    const spelling = score.keyFifths < 0 ? 'flat' : 'sharp';
    void useLibraryStore
      .getState()
      .expectedNotes(score.id)
      .then((r) => {
        if (live && r.ok) setNotes(r.value.slice(0, OPENING_NOTES).map((n) => ({ midi: n.midi, spelling })));
      });
    return () => {
      live = false;
    };
  }, [score.id, score.transpose, score.keyFifths]);
  return notes;
}

/**
 * A failed card action as one toast: a failed write is the sticky save-failed
 * toast whose "Thử lại" runs the action again; anything else says what
 * happened, then what to do.
 */
export function toastError(t: ReturnType<typeof useT>, error: AppError, retry: Action) {
  if (error.code === 'storage.write') reportSaveFailed(retry);
  else toast.show({ tone: 'error', message: t(`error.${error.code}.title`), detail: t(`error.${error.code}.next`) });
}

/**
 * DESIGN.md → song-card (key-library mock): the whole card is one stretched
 * link to the song; an art well with the opening notes; title, origin and a
 * meta row (time, ♩, difficulty word, "Tốt nhất N%"); a full-width "Luyện
 * bài" and the ⋯ menu ("Ẩn" for starters, "Xoá" with a confirm for imports),
 * both above the link layer. MIDI imports carry "Thử nghiệm" and the warning.
 */
export function SongCard({ score, starter, onDelete, onHide, retired = false, practice, highlight = false }: SongCardProps) {
  const t = useT();
  const opening = useOpening(score);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const midi = score.source === 'midi';
  const origin = starter ? starter.originKey : retired ? 'library.origin.retired' : midi ? 'library.origin.midi' : 'library.origin.imported';

  /** Runs a card action; a failure goes to a toast and leaves the card as it was. */
  const run = async (action: Action | undefined) => {
    if (!action) return;
    setPending(true);
    const r = await action();
    setPending(false);
    if (!r.ok && r.error) toastError(t, r.error, action);
  };

  const items: MenuItem[] = [];
  if (onHide) items.push({ id: 'hide', label: t('library.hide'), disabled: pending, onSelect: () => void run(onHide) });
  if (onDelete) items.push({ id: 'delete', label: t('library.delete'), tone: 'destructive', disabled: pending, onSelect: () => setConfirming(true) });

  const remove = async () => {
    setPending(true);
    const r = await onDelete!();
    setPending(false);
    setConfirming(false);
    if (!r.ok && r.error) toastError(t, r.error, onDelete!);
  };

  return (
    <Card as="li" href={hrefs.song(score.id)} linkLabel={score.title} className={highlight ? 'song-card song-card--highlight' : 'song-card'} testId="song-card">
      <div className="song-card__art">
        {opening && opening.length > 0 && <MiniStaff notes={opening} label={t('library.previewLabel', { title: score.title })} />}
      </div>
      <div className="song-card__body" data-score-id={score.id}>
        <p className="song-card__title">{score.title}</p>
        <p className="song-card__origin">{t(origin)}</p>
        <div className="song-card__meta">
          <span>{t('import.timeValue', { beats: score.timeSignature.beats, beatType: score.timeSignature.beatType })}</span>
          <span>{t('library.tempo', { bpm: Math.round(score.originalTempoBpm) })}</span>
          {starter && (
            <span className="difficulty-tag" data-level={starter.difficulty}>
              {t(LEVEL_KEY[starter.difficulty])}
            </span>
          )}
          {midi && (
            <span className="experimental-chip" data-testid="experimental-chip">
              {t('library.experimental')}
            </span>
          )}
          {practice && (
            <span className="song-card__best" data-testid="song-card-best">
              {t('library.best', { pct: Math.round(practice.bestPct) })}
            </span>
          )}
        </div>
        {midi && <p className="song-card__warning">{t('library.midiWarning')}</p>}
        <div className="song-card__actions">
          <ButtonLink href={hrefs.song(score.id)} className="song-card__practice" icon={<PlayIcon />}>
            {t('library.practice')}
          </ButtonLink>
          {items.length > 0 && <Menu label={t('library.more')} items={items} testId="song-card-menu" />}
        </div>
      </div>
      {confirming &&
        createPortal(
          <Dialog
            title={t('library.deleteConfirm', { title: score.title })}
            closeLabel={t('import.close')}
            onClose={() => {
              if (!pending) setConfirming(false);
            }}
            initialFocusRef={cancelRef}
            testId="delete-dialog"
            footer={
              <>
                <button ref={cancelRef} type="button" className={buttonClass('ghost')} disabled={pending} onClick={() => setConfirming(false)}>
                  {t('library.cancel')}
                </button>
                <button type="button" className={buttonClass('destructive')} disabled={pending} onClick={() => void remove()}>
                  {t('library.delete')}
                </button>
              </>
            }
          >
            <p className="dialog__text">{t('library.deleteWarning')}</p>
          </Dialog>,
          document.body,
        )}
    </Card>
  );
}
