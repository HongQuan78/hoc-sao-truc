import { useMemo, useState } from 'react';
import { navigate } from 'wouter/use-hash-location';
import { loadChart } from '../../app/content/fingering';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useActiveProfile, useProfileStore } from '../../app/stores/profile-store';
import { useStorageStore } from '../../app/stores/storage-store';
import type { AppError } from '../../core/errors';
import { ErrorNotice } from '../../app/error-boundary';
import { Button, StepProgress, TopBarSlot } from '../../ui';
import { ensureDefaultProfile } from './ensure-profile';
import { FluteStep } from './FluteStep';
import { MicStep } from './MicStep';
import { TestNoteStep } from './TestNoteStep';
import { WelcomeStep } from './WelcomeStep';

type Step = 0 | 1 | 2 | 3;

/**
 * First-run setup (CAP-1, EXPERIENCE.md Flow 0–1). A first visit (no flute
 * yet) opens on the Welcome (step 0); a re-run from Settings or the Tuner
 * starts at step 1. Steps: 1. tông, 2. the mic, 3. a test note (+ optional
 * A4 calibration). "Bỏ qua thiết lập" in the top bar (steps 1–3) and "Xem
 * bài nhạc trước" (Welcome) open the Library, creating the default Rê flute
 * first when none exists.
 */
export function SetupScreen() {
  const t = useT();
  const loaded = useProfileStore((s) => s.loaded);
  const hasProfiles = useProfileStore((s) => s.profiles.length > 0);
  const [step, setStep] = useState<Step | null>(null);
  const [withWelcome, setWithWelcome] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [skipError, setSkipError] = useState<AppError | null>(null);
  const profile = useActiveProfile();
  const chart = useMemo(() => (profile ? loadChart(profile.tong, profile.holes) : null), [profile]);

  // The first step is chosen once, when the stored profiles are known.
  if (step === null && loaded) {
    setStep(hasProfiles ? 1 : 0);
    setWithWelcome(!hasProfiles);
  }

  const go = (next: Step) => {
    setSkipError(null);
    setStep(next);
  };

  const skip = async () => {
    if (skipping) return;
    setSkipError(null);
    setSkipping(true);
    const r = await ensureDefaultProfile();
    setSkipping(false);
    // With a storage issue nothing can be saved and the first-run redirect is off: open the Library anyway.
    if (!r.ok && !useStorageStore.getState().issue) {
      setSkipError(r.error);
      return;
    }
    navigate(hrefs.library());
  };

  if (step === null) return <section className="setup" data-testid="setup" aria-busy="true" />;

  // Steps 2–3 need the saved flute; without it the screen falls back to step 1.
  const shown: Step = step >= 2 && (!profile || !chart) ? 1 : step;
  let body;
  if (shown === 0) {
    body = <WelcomeStep onStart={() => go(1)} onSkip={() => void skip()} skipping={skipping} error={skipError} />;
  } else if (shown === 1) {
    body = <FluteStep onNext={() => go(2)} onBack={withWelcome ? () => go(0) : undefined} />;
  } else if (!chart?.ok || !profile) {
    body = chart && !chart.ok ? <ErrorNotice error={chart.error} /> : null;
  } else if (shown === 2) {
    body = <MicStep onNext={() => go(3)} onBack={() => go(1)} />;
  } else {
    body = <TestNoteStep chart={chart.value} profile={profile} onBack={() => go(2)} />;
  }

  return (
    <section className="setup" data-testid="setup" data-step={shown}>
      {shown > 0 && (
        <TopBarSlot>
          <div className="setup-top-bar">
            <StepProgress
              label={t('setup.steps.label')}
              steps={[t('setup.steps.flute'), t('setup.steps.mic'), t('setup.steps.test')]}
              current={shown - 1}
              doneLabel={t('setup.steps.done')}
            />
            <Button variant="ghost" onClick={() => void skip()} disabled={skipping} data-testid="setup-skip">
              {skipping ? t('welcome.opening') : t('setup.skipAll')}
            </Button>
          </div>
        </TopBarSlot>
      )}
      {shown > 0 && skipError && <ErrorNotice error={skipError} />}
      {body}
    </section>
  );
}
