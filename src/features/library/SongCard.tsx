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
  /** Present for imported songs only: starter songs can't be deleted. */
  onDelete?: () => Promise<{ ok: boolean; error?: AppError }>;
  /** Best % correct and last practised date; absent when the song has no history. */
  practice?: PracticeSummary;
};

const DOTS = [1, 2, 3] as const;

/**
 * DESIGN.md → song-card: title, origin line, difficulty dots, best score; "Xoá"
 * with a one-step confirm. MIDI imports carry the "Thử nghiệm" chip and warning line.
 */
export function SongCard({ score, starter, onDelete, practice }: SongCardProps) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [pending, setPending] = useState(false);
  const midi = score.source === 'midi';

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
      <p className="type-caption muted">{t(starter ? starter.originKey : midi ? 'library.origin.midi' : 'library.origin.imported')}</p>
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
