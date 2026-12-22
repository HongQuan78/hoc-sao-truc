/**
 * "Lần luyện" (CAP-10): the song's sessions newest first, the content of the
 * panel's "Lần luyện" tab and, `compact`, of Results' third column, where
 * `currentRunId` marks the run just finished "Lần này" (story 30). Reloaded after each saved run (`historyVersion`);
 * a row skeleton while loading, never bare loading text. Past sessions never
 * re-colour the sheet.
 */
import { useEffect, useState } from 'react';
import { useSignedIn } from '../../app/auth';
import { useDataMode } from '../../app/data';
import { formatDateTime, useT, type TFunction } from '../../app/i18n';
import { usePracticeStore } from '../../app/practice';
import { loadSessions, sectionLabels } from '../../app/practice/history';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useTransportStore } from '../../app/transport';
import type { AbSection, PracticeSession } from '../../core/schemas';
import { Skeleton } from '../../ui';

type Loaded = { scoreId: string; sessions: PracticeSession[] };

/** Read as ", " between fields (screen readers, textContent); the flex gap keeps the visual layout. */
const Sep = ({ t }: { t: TFunction }) => <span className="visually-hidden">{t('song.history.sep')}</span>;

function sectionText(t: TFunction, section: AbSection | null, bars: Parameters<typeof sectionLabels>[1]): string {
  if (!section) return t('song.history.full');
  const { a, b } = sectionLabels(section, bars);
  return section.fromMeasure === section.toMeasure ? t('song.history.sectionOne', { a }) : t('song.history.section', { a, b });
}

export type PracticeHistoryProps = {
  scoreId: string;
  /** The session to mark "Lần này" (its id is the run id). */
  currentRunId?: string;
  /** `compact`: Results' history column. */
  variant?: 'panel' | 'compact';
  testId?: string;
};

export function PracticeHistory({ scoreId, currentRunId, variant = 'panel', testId = 'practice-history' }: PracticeHistoryProps) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const version = usePracticeStore((s) => s.historyVersion);
  const bars = useTransportStore((s) => s.bars);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // A guest's runs are not saved, so "play a run to save it" would be wrong; runs saved before accounts still show.
  const saving = useSignedIn();
  const inMemory = useDataMode() === 'unknown';

  useEffect(() => {
    let live = true;
    void loadSessions(scoreId).then((r) => {
      if (live) setLoaded({ scoreId, sessions: r.ok ? r.value : [] });
    });
    return () => {
      live = false;
    };
  }, [scoreId, version]);

  const sessions = loaded?.scoreId === scoreId ? loaded.sessions : null;

  return (
    <div className={variant === 'compact' ? 'history history--compact' : 'history'} data-testid={testId} aria-busy={sessions === null || undefined}>
      {sessions === null ? (
        <div className="history__skeleton" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height="40px" radius="var(--rounded-sm)" />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <p className="history__empty" data-testid="history-empty">
          {t(saving || inMemory ? 'song.history.empty' : 'song.history.emptyGuest')}
        </p>
      ) : (
        <ul className="history__list">
          {sessions.map((s) => (
            <li
              key={s.id}
              className={s.id === currentRunId ? 'history__item history__item--current' : 'history__item'}
              data-current={s.id === currentRunId || undefined}
              data-testid="history-item"
            >
              <span className="history__meta">{formatDateTime(s.at, lang)}</span>
              <Sep t={t} />
              <span>{t(`song.history.mode.${s.mode}`)}</span>
              <Sep t={t} />
              <span data-testid="history-section">{sectionText(t, s.abSection, bars)}</span>
              <Sep t={t} />
              <span className="history__pct">{t('song.history.pct', { pct: Math.round(s.pctCorrect) })}</span>
              <Sep t={t} />
              <span className="history__meta">{s.meanCents === null ? t('song.results.none') : t('song.history.cents', { cents: Math.round(s.meanCents) })}</span>
              {s.id === currentRunId && (
                <>
                  <Sep t={t} />
                  <span className="history__now" data-testid="history-current">
                    {t('song.history.current')}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
