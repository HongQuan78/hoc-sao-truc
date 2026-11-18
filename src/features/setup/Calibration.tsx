import { useEffect, useState } from 'react';
import { engine } from '../../app/audio-engine';
import { formatHz, renderToken, useT } from '../../app/i18n';
import { createHeldSession, type HeldStatus } from '../../app/practice/held-session';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { isAcceptableA4, lowestMidiOf, naming, suggestA4 } from '../../core/music';
import type { FingeringChart, InstrumentProfile } from '../../core/schemas';
import { ErrorNotice } from '../../app/error-boundary';

/** Calibration holds the lowest note for 2 s (CAP-1). */
export const CALIBRATION_HOLD_MS = 2000;

type Phase =
  | { kind: 'listening' }
  | { kind: 'suggest'; hz: number }
  | { kind: 'outOfRange' }
  | { kind: 'saved'; hz: number };

/**
 * Optional A4 calibration (step 3). The suggestion is
 * a4 · 2^((measured − lowest)/12) rounded to 0.5 Hz, accepted only within
 * 438–445 Hz; nothing is written until the learner confirms.
 */
export function Calibration({
  chart,
  profile,
  onClose,
}: {
  chart: FingeringChart;
  profile: InstrumentProfile;
  onClose: () => void;
}) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: 'listening' });
  const [status, setStatus] = useState<HeldStatus | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const lowest = lowestMidiOf(chart);

  useEffect(() => {
    setPhase({ kind: 'listening' });
    setStatus(null);
    // Frames carry midi computed with the engine's current A4 (AD-3), so the suggestion scales from it.
    const a4 = engine.config.a4Hz;
    const session = createHeldSession(engine, {
      // Only the lowest note counts: another note gets a live "that's not the lowest note" hint.
      target: lowest,
      config: { heldMinMs: CALIBRATION_HOLD_MS },
      onStatus: (s) => {
        setStatus(s);
        if (!s.result) return;
        const hz = suggestA4(a4, s.result.midi, lowest);
        setPhase(isAcceptableA4(hz) ? { kind: 'suggest', hz } : { kind: 'outOfRange' });
      },
    });
    return () => session.stop();
  }, [attempt, lowest]);

  const retry = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  const save = async (hz: number) => {
    setError(null);
    const r = await useProfileStore.getState().setA4(profile.id, hz);
    if (r.ok) setPhase({ kind: 'saved', hz: r.value.a4Hz });
    else setError(r.error);
  };

  const lowestName = renderToken(t, naming(lowest, namingSettings, null));

  return (
    <div className="card" data-testid="setup-calibration" data-phase={phase.kind}>
      {phase.kind === 'listening' && (
        <>
          <p className="type-body-lg">{t('setup.calibrate.prompt', { note: lowestName })}</p>
          <p className="type-body-md muted" role="status" aria-live="polite">
            {status?.signal === 'wrong' || status?.signal === 'octave'
              ? t('setup.calibrate.notLowest')
              : status?.signal === 'air'
                ? t('setup.test.air')
                : status?.silenceHint
                  ? t('setup.test.silence')
                  : null}
          </p>
          <div className="row">
            <button type="button" className="button button--secondary" onClick={onClose}>
              {t('setup.calibrate.cancel')}
            </button>
          </div>
        </>
      )}
      {phase.kind === 'suggest' && (
        <>
          <p className="type-body-lg">{t('setup.calibrate.suggest', { hz: formatHz(phase.hz, lang) })}</p>
          {error && <ErrorNotice error={error} />}
          <div className="row">
            <button type="button" className="button button--primary" onClick={() => void save(phase.hz)}>
              {t('setup.calibrate.save')}
            </button>
            <button type="button" className="button button--secondary" onClick={retry}>
              {t('setup.calibrate.retry')}
            </button>
            <button type="button" className="button button--secondary" onClick={onClose}>
              {t('setup.calibrate.cancel')}
            </button>
          </div>
        </>
      )}
      {phase.kind === 'outOfRange' && (
        <>
          <p className="type-body-lg" role="alert">
            {t('setup.calibrate.outOfRange')}
          </p>
          <div className="row">
            <button type="button" className="button button--primary" onClick={retry}>
              {t('setup.calibrate.retry')}
            </button>
            <button type="button" className="button button--secondary" onClick={onClose}>
              {t('setup.calibrate.cancel')}
            </button>
          </div>
        </>
      )}
      {phase.kind === 'saved' && (
        <p className="type-body-lg" role="status">
          {t('setup.calibrate.saved', { hz: formatHz(phase.hz, lang) })}
        </p>
      )}
    </div>
  );
}
