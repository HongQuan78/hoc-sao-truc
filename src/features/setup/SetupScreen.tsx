import { useMemo, useState } from 'react';
import { loadChart } from '../../app/content/fingering';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useActiveProfile } from '../../app/stores/profile-store';
import { ErrorNotice } from '../../app/error-boundary';
import { FluteStep } from './FluteStep';
import { MicStep } from './MicStep';
import { TestNoteStep } from './TestNoteStep';

type Step = 1 | 2 | 3;

/**
 * First-run setup (CAP-1, EXPERIENCE.md Flow 1), at most 3 steps:
 * 1. tông and holes, 2. the mic, 3. a test note (+ optional A4 calibration).
 * It can be skipped from step 2 on — the profile is already saved — and is
 * re-runnable from Settings.
 */
export function SetupScreen() {
  const t = useT();
  const [step, setStep] = useState<Step>(1);
  const profile = useActiveProfile();
  const chart = useMemo(() => (profile ? loadChart(profile.tong, profile.holes) : null), [profile]);

  let body;
  if (step === 1 || !profile || !chart) {
    body = <FluteStep onNext={() => setStep(2)} />;
  } else if (!chart.ok) {
    body = <ErrorNotice error={chart.error} />;
  } else if (step === 2) {
    body = <MicStep onNext={() => setStep(3)} />;
  } else {
    body = <TestNoteStep chart={chart.value} profile={profile} />;
  }
  const shownStep = !profile || !chart ? 1 : step;

  return (
    <section className="setup" data-testid="setup" data-step={shownStep}>
      <div className="row">
        <h1 className="type-headline-lg">{t('setup.title')}</h1>
        <span className="type-label muted">{t('setup.progress', { step: shownStep })}</span>
      </div>
      <div className="card">{body}</div>
      {shownStep >= 2 && (
        <p>
          <a href={hrefs.library()} className="button button--secondary" data-testid="setup-skip">
            {t('setup.skip')}
          </a>
        </p>
      )}
    </section>
  );
}
