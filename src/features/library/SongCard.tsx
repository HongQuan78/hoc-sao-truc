import { useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import type { StarterInfo } from '../../app/stores/library-store';
import type { AppError } from '../../core/errors';
import type { Score } from '../../core/schemas';

export type SongCardProps = {
  score: Score;
  /** Present for starter songs: origin line and difficulty dots. */
  starter?: StarterInfo;
  /** Present for imported songs only: starter songs can't be deleted. */
  onDelete?: () => Promise<{ ok: boolean; error?: AppError }>;
};

const DOTS = [1, 2, 3] as const;

/** DESIGN.md → song-card: title, origin line, difficulty dots; "Xoá" with a one-step confirm. */
export function SongCard({ score, starter, onDelete }: SongCardProps) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [pending, setPending] = useState(false);

  const remove = async () => {
    if (!onDelete) return;
    setError(null);
    setPending(true);
    const r = await onDelete();
    setPending(false);
    if (!r.ok && r.error) setError(r.error);
  };

  return (
    <li className="song-card" data-testid="song-card" data-score-id={score.id}>
      <a className="song-card__link type-title" href={hrefs.song(score.id)}>
        {score.title}
      </a>
      <p className="type-caption muted">{t(starter ? starter.originKey : 'library.origin.imported')}</p>
      {starter && (
        <span className="difficulty" role="img" aria-label={t('library.difficulty', { n: starter.difficulty })}>
          {DOTS.map((n) => (
            <span key={n} className="difficulty__dot" data-on={n <= starter.difficulty} />
          ))}
        </span>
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
