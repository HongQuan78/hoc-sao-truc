import { useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { formatDate, useT } from '../../app/i18n';
import type { PracticeSummary } from '../../app/practice/history';
import { useSettingsStore } from '../../app/stores/settings-store';
import { hrefs } from '../../app/router';
import type { StarterInfo } from '../../app/stores/library-store';
import type { AppError } from '../../core/errors';
import type { Score } from '../../core/schemas';

export type SongCardProps = {
  score: Score;
  /** Present for starter songs: origin line and difficulty dots. */
  starter?: StarterInfo;
  /** Present for imported songs and retired starters only: current starter songs can't be deleted. */
  onDelete?: () => Promise<{ ok: boolean; error?: AppError }>;
  /** A visible starter: "Ẩn" hides it (no confirm). */
  onHide?: () => Promise<{ ok: boolean; error?: AppError }>;
  /** A hidden starter: "Hiện lại" shows it again. */
  onUnhide?: () => Promise<{ ok: boolean; error?: AppError }>;
  /** A stored starter whose slug no longer ships: "Bài mẫu cũ" origin line. */
  retired?: boolean;
  /** Best % correct and last practised date; absent when the song has no history. */
  practice?: PracticeSummary;
};

const DOTS = [1, 2, 3] as const;

/**
 * DESIGN.md → song-card: title, origin line, difficulty dots, best score; "Xoá"
 * with a one-step confirm. MIDI imports carry the "Thử nghiệm" chip and warning line.
 */
export function SongCard({ score, starter, onDelete, onHide, onUnhide, retired = false, practice }: SongCardProps) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [pending, setPending] = useState(false);
  const midi = score.source === 'midi';

  /** Runs a card action; a failure shows inline and leaves the card as it was. */
  const runAction = async (action: (() => Promise<{ ok: boolean; error?: AppError }>) | undefined) => {
    if (!action) return;
    setError(null);
    setPending(true);
    const r = await action();
    setPending(false);
    if (!r.ok && r.error) setError(r.error);
  };
  const remove = () => runAction(onDelete);
  const origin = starter ? starter.originKey : retired ? 'library.origin.retired' : midi ? 'library.origin.midi' : 'library.origin.imported';

  return (
    <li className="song-card" data-testid="song-card" data-score-id={score.id}>
      <a className="song-card__link type-title" href={hrefs.song(score.id)}>
        {score.title}
      </a>
      <p className="type-caption muted">{t(origin)}</p>
      {midi && (
        <>
          <span className="experimental-chip" data-testid="experimental-chip">
            {t('library.experimental')}
          </span>
          <p className="type-caption song-card__warning">{t('library.midiWarning')}</p>
        </>
      )}
      {starter && (
        <span className="difficulty" role="img" aria-label={t('library.difficulty', { n: starter.difficulty })}>
          {DOTS.map((n) => (
            <span key={n} className="difficulty__dot" data-on={n <= starter.difficulty} />
          ))}
        </span>
      )}
      {practice && (
        <p className="type-caption song-card__best" data-testid="song-card-best">
          {t('library.best', { pct: Math.round(practice.bestPct), date: formatDate(practice.lastAt, lang) })}
        </p>
      )}
      {(onHide || onUnhide) && (
        <div className="row">
          {onHide && (
            <button type="button" className="button button--secondary" disabled={pending} onClick={() => void runAction(onHide)}>
              {t('library.hide')}
            </button>
          )}
          {onUnhide && (
            <button type="button" className="button button--secondary" disabled={pending} onClick={() => void runAction(onUnhide)}>
              {t('library.unhide')}
            </button>
          )}
        </div>
      )}
      {onDelete && (
        <div className="row">
          {confirming ? (
            <>
              <span className="type-body-md">{t('library.deleteConfirm', { title: score.title })}</span>
              <button type="button" className="button button--secondary" disabled={pending} onClick={() => void remove()}>
                {t('library.delete')}
              </button>
              <button type="button" className="button button--secondary" disabled={pending} onClick={() => setConfirming(false)}>
                {t('library.cancel')}
              </button>
            </>
          ) : (
            <button type="button" className="button button--secondary" onClick={() => setConfirming(true)}>
              {t('library.delete')}
            </button>
          )}
        </div>
      )}
      {error && <ErrorNotice error={error} />}
    </li>
  );
}
