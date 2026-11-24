/**
 * "Lần luyện" (CAP-10): the song's sessions newest first, in a collapsible
 * section under the sheet at every width. Reloaded after each saved run
 * (`historyVersion`). Past sessions never re-colour the sheet.
 */
import { useEffect, useState } from 'react';
import { formatDateTime, useT, type TFunction } from '../../app/i18n';
import { usePracticeStore } from '../../app/practice';
import { loadSessions, sectionLabels } from '../../app/practice/history';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useTransportStore } from '../../app/transport';
import type { AbSection, PracticeSession } from '../../core/schemas';

type Loaded = { scoreId: string; sessions: PracticeSession[] };

/** Read as ", " between fields (screen readers, textContent); the flex gap keeps the visual layout. */
const Sep = ({ t }: { t: TFunction }) => <span className="visually-hidden">{t('song.history.sep')}</span>;

function sectionText(t: TFunction, section: AbSection | null, bars: Parameters<typeof sectionLabels>[1]): string {
  if (!section) return t('song.history.full');
  const { a, b } = sectionLabels(section, bars);
  return section.fromMeasure === section.toMeasure ? t('song.history.sectionOne', { a }) : t('song.history.section', { a, b });
}

export function PracticeHistory({ scoreId }: { scoreId: string }) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const version = usePracticeStore((s) => s.historyVersion);
  const bars = useTransportStore((s) => s.bars);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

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
    <details className="history" data-testid="practice-history">
      <summary className="history__summary type-title">{t('song.history.title')}</summary>
      {sessions === null ? (
        <p className="type-body-md muted">{t('song.history.loading')}</p>
      ) : sessions.length === 0 ? (
        <p className="type-body-md muted" data-testid="history-empty">
          {t('song.history.empty')}
        </p>
      ) : (
        <ul className="history__list">
          {sessions.map((s) => (
            <li key={s.id} className="history__item" data-testid="history-item">
              <span className="type-body-md">{formatDateTime(s.at, lang)}</span>
              <Sep t={t} />
              <span className="type-body-md muted">{t(`song.history.mode.${s.mode}`)}</span>
              <Sep t={t} />
              <span className="type-body-md" data-testid="history-section">
                {sectionText(t, s.abSection, bars)}
              </span>
              <Sep t={t} />
              <span className="type-body-md">{t('song.history.pct', { pct: Math.round(s.pctCorrect) })}</span>
              <Sep t={t} />
              <span className="type-body-md muted">{s.meanCents === null ? t('song.results.none') : t('song.history.cents', { cents: Math.round(s.meanCents) })}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
