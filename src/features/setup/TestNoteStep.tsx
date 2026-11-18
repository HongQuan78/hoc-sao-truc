import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { engine } from '../../app/audio-engine';
import { renderToken, useT } from '../../app/i18n';
import { createHeldSession, type HeldStatus } from '../../app/practice/held-session';
import { hrefs } from '../../app/router';
import { useSettingsStore } from '../../app/stores/settings-store';
import { fingeringFor, fingeringNameOf, naming, rangeOf, registerOf } from '../../core/music';
import type { FingeringChart, InstrumentProfile } from '../../core/schemas';
import { FingeringDiagram, NoteBadge, FEEDBACK_STYLE } from '../../ui';
import { Calibration } from './Calibration';

/** Fingering for a note, with its name, register hint and the placeholder marker. */
export function NoteFingering({ midi, chart }: { midi: number; chart: FingeringChart }) {
  const t = useT();
  const entry = fingeringFor(midi, chart);
  if (!entry) return null;
  const name = renderToken(t, fingeringNameOf(entry));
  const register = registerOf(entry);
  return (
    <div className="stack" data-testid="setup-fingering">
      <FingeringDiagram holes={entry.holes} size={20} numbers label={t('fingering.aria', { name })} />
      <p className="type-body-md">{name}</p>
      {register && <p className="type-caption muted">{renderToken(t, register)}</p>}
      {chart.placeholder && <p className="type-caption muted">{t('fingering.placeholder')}</p>}
    </div>
  );
}

/** Live hint while the learner gets to a steady note (low-rate status only, AD-3). */
function Listening({ status }: { status: HeldStatus | null }) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const noteText =
    status?.note !== null && status?.note !== undefined ? renderToken(t, naming(status.note, namingSettings, null)) : null;
  let body: ReactNode = null;
  if (status?.signal === 'air') {
    body = <p className="type-body-lg">{t('setup.test.air')}</p>;
  } else if ((status?.signal === 'near' || status?.signal === 'in') && noteText) {
    const zone = status.signal;
    body = (
      <div className="row">
        <span className="type-headline-lg">{noteText}</span>
        <NoteBadge kind={zone} word={t(FEEDBACK_STYLE[zone].wordKey)} />
        <span className="type-body-md">{t(zone === 'in' ? 'setup.test.in' : 'setup.test.near')}</span>
      </div>
    );
  } else if (status?.signal === 'far') {
    body = <p className="type-body-lg">{t('setup.test.far')}</p>;
  } else if (status?.silenceHint) {
    body = <p className="type-body-lg">{t('setup.test.silence')}</p>;
  }
  return (
    <div className="setup__listen" role="status" aria-live="polite" data-testid="setup-listen" data-signal={status?.signal ?? 'none'}>
      {body}
    </div>
  );
}

/**
 * Step 3: the test note. Any in-range note held ≥ heldMinMs within 50c of a
 * semitone succeeds, judged by the pure held evaluator through
 * `createHeldSession` (AD-6, AD-14). A4 calibration is offered afterwards.
 */
export function TestNoteStep({ chart, profile }: { chart: FingeringChart; profile: InstrumentProfile }) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const engineState = useSyncExternalStore(engine.subscribeState, () => engine.state);
  const [status, setStatus] = useState<HeldStatus | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const result = status?.result ?? null;

  useEffect(() => {
    const session = createHeldSession(engine, { target: 'any', range: rangeOf(chart), onStatus: setStatus });
    return () => session.stop();
  }, [chart]);

  if (result) {
    const note = renderToken(t, naming(result.note, namingSettings, chart));
    return (
      <div className="stack">
        <div className="setup__success" data-testid="setup-success" data-state={result.evaluation.state}>
          <div className="setup__note">
            <span className="type-display-note">{note}</span>
            <NoteBadge kind="correct" word={t(FEEDBACK_STYLE.correct.wordKey)} />
          </div>
          <p className="type-body-lg">{t('setup.test.success', { note })}</p>
          <NoteFingering midi={result.note} chart={chart} />
        </div>
        {calibrating && <Calibration chart={chart} profile={profile} onClose={() => setCalibrating(false)} />}
        <div className="row">
          {/* One primary per surface: while calibrating, the calibration card owns it. */}
          <a
            className={calibrating ? 'button button--secondary' : 'button button--primary'}
            href={hrefs.library()}
            data-testid="setup-done"
          >
            {t('setup.done')}
          </a>
          {!calibrating && (
            <button type="button" className="button button--secondary" onClick={() => setCalibrating(true)}>
              {t('setup.calibrate.offer')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <h2 className="type-headline-md">{t('setup.test.prompt')}</h2>
      {engineState === 'needsGesture' ? (
        <div className="row">
          <p className="type-body-md">{t('setup.test.paused')}</p>
          <button type="button" className="button button--primary" onClick={() => void engine.resume()}>
            {t('setup.test.resume')}
          </button>
        </div>
      ) : (
        <Listening status={status} />
      )}
    </div>
  );
}
