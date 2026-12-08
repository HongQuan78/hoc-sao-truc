import { useMemo } from 'react';
import { loadChart } from '../../app/content/fingering';
import { renderToken, useT } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { fingeringFor, naming } from '../../core/music';
import { ErrorNotice } from '../../app/error-boundary';
import {
  ArrowRightIcon,
  Button,
  FEEDBACK_STYLE,
  FingeringDiagram,
  LibraryIcon,
  MicIcon,
  MiniStaff,
  NoteBadge,
  ShieldIcon,
} from '../../ui';
import { DEFAULT_TONG, SETUP_HOLES } from './ensure-profile';

/**
 * The first notes of Trống cơm (content/songs/trong-com.json, bars 1–3) as
 * written MIDI. Copied rather than imported: Welcome stays light and features
 * may not import content.
 */
const PREVIEW_NOTES = [81, 83, 81, 78, 81, 86, 83, 81] as const;
/** La, the note the preview's fingering and "just played" sample show. */
const PREVIEW_LA = 81;

const FEATURES = [
  { id: 'score', icon: <LibraryIcon /> },
  { id: 'listen', icon: <MicIcon /> },
  { id: 'private', icon: <ShieldIcon /> },
] as const;

/**
 * Step 0 of #/setup, shown on a first visit only: what Gió Trúc is, "Bắt đầu"
 * into the 3 setup steps, or "Xem bài nhạc trước" straight to the Library
 * (the screen creates the default Rê flute first). The preview card on the
 * right is decorative, with one text alternative.
 */
export function WelcomeStep({
  onStart,
  onSkip,
  skipping,
  error,
}: {
  onStart: () => void;
  onSkip: () => void;
  skipping: boolean;
  error: AppError | null;
}) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const chart = useMemo(() => loadChart(DEFAULT_TONG, SETUP_HOLES), []);
  const name = (midi: number) => renderToken(t, naming(midi, namingSettings, null));
  const la = name(PREVIEW_LA);
  const laEntry = chart.ok ? fingeringFor(PREVIEW_LA, chart.value) : null;

  return (
    <div className="welcome grid-12" data-testid="welcome">
      <section className="welcome__intro">
        <span className="welcome__overline">
          <span className="welcome__overline-dot" aria-hidden="true" />
          {t('welcome.overline')}
        </span>
        <h1 className="welcome__title type-display">{t('welcome.title')}</h1>
        <p className="setup-lead">{t('welcome.lead')}</p>
        <ul className="welcome__features">
          {FEATURES.map((f) => (
            <li key={f.id} className="welcome__feature">
              <span className="welcome__feature-icon" aria-hidden="true">
                {f.icon}
              </span>
              <div>
                <p className="welcome__feature-title">{t(`welcome.feature.${f.id}.title`)}</p>
                <p className="welcome__feature-body">{t(`welcome.feature.${f.id}.body`)}</p>
              </div>
            </li>
          ))}
        </ul>
        {error && <ErrorNotice error={error} />}
        <div className="welcome__cta">
          <Button variant="primary-lg" onClick={onStart} disabled={skipping} data-testid="welcome-start">
            {t('welcome.start')}
            <ArrowRightIcon />
          </Button>
          <Button variant="secondary" onClick={onSkip} disabled={skipping} data-testid="welcome-skip">
            {skipping ? t('welcome.opening') : t('welcome.skip')}
          </Button>
        </div>
        <p className="welcome__meta">
          <span>{t('welcome.meta')}</span>
          <span>{t('welcome.metaSteps')}</span>
        </p>
        <p className="setup-caption">{t('welcome.noFlute')}</p>
      </section>

      <aside className="welcome__preview">
        <p className="visually-hidden">{t('welcome.preview.alt')}</p>
        <div className="welcome__preview-art" aria-hidden="true">
          <div className="welcome__sheet">
            <p className="welcome__sheet-title">{t('welcome.preview.title')}</p>
            <MiniStaff notes={PREVIEW_NOTES.map((midi) => ({ midi, name: name(midi) }))} label={t('welcome.preview.title')} />
          </div>
          {laEntry && (
            <div className="welcome__sheet welcome__sheet--fingering">
              <p className="setup-caption">{t('welcome.preview.fingering', { note: la })}</p>
              <FingeringDiagram holes={laEntry.holes} size={20} numbers label={t('welcome.preview.fingering', { note: la })} />
            </div>
          )}
          <div className="welcome__played">
            <div className="welcome__played-head">
              <span className="setup-caption">{t('welcome.preview.played')}</span>
              <NoteBadge kind="correct" word={t(FEEDBACK_STYLE.correct.wordKey)} />
            </div>
            <p className="welcome__played-note">{la}</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
