import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { engine } from '../../app/audio-engine';
import { ErrorNotice } from '../../app/error-boundary';
import { renderToken, useT } from '../../app/i18n';
import { MicDeniedHelp } from '../../app/mic';
import { createHeldSession, type HeldStatus } from '../../app/practice/held-session';
import type { AppError } from '../../core/errors';
import { octaveShift } from '../../core/lessons';
import { fingeringFor, fingeringNameOf, rangeOf } from '../../core/music';
import { clampCents, RIBBON_RANGE_CENTS, tuneZoneOf } from '../../core/pitch';
import type { FingeringChart, PlayStep as PlayStepData } from '../../core/schemas';
import { BreathRibbon, FEEDBACK_STYLE, feedbackStyleOf, FingeringDiagram, NoteBadge } from '../../ui';
import { ChoiceQuestion } from './ChoiceQuestion';
import { LessonStaff, useNoteName } from './LessonStaff';

export type PlayStepProps = {
  step: PlayStepData;
  chart: FingeringChart | null;
  completed: boolean;
  onComplete: () => void;
};

/** Why a play step is answered by choice instead (the lesson stays completable). */
type Mode = 'mic' | 'choose';

/** Mini breath ribbon: frames are written straight to the DOM through refs (AD-3). */
function useMiniRibbon(active: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) return;
    const unsubscribe = engine.pitch.subscribe((frame) => {
      const r = root.current;
      const m = marker.current;
      if (!r || !m) return;
      if (frame.midi === null) {
        r.dataset.idle = 'true';
        r.dataset.zone = '';
        return;
      }
      const cents = 100 * (frame.midi - Math.round(frame.midi));
      r.dataset.idle = 'false';
      r.dataset.zone = tuneZoneOf(cents);
      m.style.left = `${(((clampCents(cents) + RIBBON_RANGE_CENTS) / (2 * RIBBON_RANGE_CENTS)) * 100).toFixed(1)}%`;
    });
    return unsubscribe;
  }, [active]);
  return { root, marker };
}

/** The short note under the fingering: how far the flute sounds above the written staff. */
function shiftNoteKey(shift: number): string | null {
  if (shift === 12) return 'lesson.play.shift.one';
  if (shift === 24) return 'lesson.play.shift.two';
  if (shift > 24) return 'lesson.play.shift.many';
  return null;
}

/**
 * Exercise: Thổi thử. Every target of the step moves by the same octave
 * shift onto the active flute (`octaveShift`, so melodic order is kept) and
 * is judged by the held evaluator through
 * `createHeldSession` (AD-6, AD-14): right note within 50c held ≥ 300 ms,
 * octave errors reported as ↑8/↓8. "Bỏ qua" is always offered. No mic, a
 * skip, 8 s of silence or no single shift that fits turns it into Chọn đáp án.
 */
export function PlayStep({ step, chart, completed, onComplete }: PlayStepProps) {
  const t = useT();
  const name = useNoteName();
  const engineState = useSyncExternalStore(engine.subscribeState, () => engine.state);
  const shift = useMemo(() => octaveShift(step.targets, chart), [step.targets, chart]);
  const canPlay = shift !== null;
  const [mode, setMode] = useState<Mode>(() => (canPlay && engine.state !== 'error' && !completed ? 'mic' : 'choose'));
  const [index, setIndex] = useState(completed ? step.targets.length : 0);
  const [status, setStatus] = useState<HeldStatus | null>(null);
  const [startError, setStartError] = useState<AppError | null>(null);
  const done = index >= step.targets.length;
  const written = step.targets[Math.min(index, step.targets.length - 1)];
  const target = shift === null ? null : written + shift;
  const range = useMemo(() => (chart ? rangeOf(chart) : null), [chart]);
  const listening = mode === 'mic' && !done && engineState === 'running' && target !== null;
  const ribbon = useMiniRibbon(listening);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const indexRef = useRef(index);
  const advance = () => {
    const next = indexRef.current + 1;
    indexRef.current = next;
    setStatus(null);
    setIndex(next);
    if (next >= step.targets.length) onCompleteRef.current();
  };
  const advanceRef = useRef(advance);
  advanceRef.current = advance;

  // A mic that fails (denied / unsupported / error) turns the step into a choose step.
  useEffect(() => {
    if (mode === 'mic' && engineState === 'error') setMode('choose');
  }, [mode, engineState]);

  useEffect(() => {
    if (!listening || target === null) return;
    const session = createHeldSession(engine, {
      target,
      range,
      onStatus: (s) => {
        setStatus(s);
        if (s.result) advanceRef.current();
        else if (s.silenceHint) setMode('choose');
      },
    });
    return () => session.stop();
  }, [listening, target, range, index]);

  const startMic = () => {
    const pending = engine.state === 'needsGesture' ? engine.resume() : engine.start();
    setStartError(null);
    void pending.then((r) => {
      if (!r.ok) {
        setStartError(r.error);
        setMode('choose');
      }
    });
  };

  const tones = step.targets.map((_, i) => (i < index ? ('correct' as const) : undefined));
  // In choose mode the staff never shows names: the question is which note it is.
  const staffFor = (showNames: boolean) => (
    <LessonStaff notes={step.targets} showNames={showNames} shift={shift} spelling={step.spelling} current={done ? undefined : index} tones={tones} />
  );

  if (mode === 'choose') {
    const options = step.fallbackChoices.map((m) => name(m, step.spelling));
    return (
      <div className="stack" data-testid="play-step" data-mode="choose">
        <p className="type-body-md muted" data-testid="mic-note">
          {t('lesson.play.micNote')}
        </p>
        {startError && <ErrorNotice error={startError} />}
        {startError?.code === 'mic.denied' && <MicDeniedHelp />}
        {staffFor(false)}
        {step.targets.length > 1 && !done && <p className="type-label muted">{t('lesson.play.progress', { n: index + 1, m: step.targets.length })}</p>}
        {done ? (
          <div className="row" role="status">
            <NoteBadge kind="correct" word={t(FEEDBACK_STYLE.correct.wordKey)} />
            <span className="type-body-lg">{t('lesson.answer.correct')}</span>
          </div>
        ) : (
          <>
            <p className="type-title">{t('lesson.play.fallbackPrompt')}</p>
            <ChoiceQuestion
              key={index}
              options={options}
              answer={step.fallbackChoices.indexOf(written)}
              why={t('lesson.play.fallbackWhy', { note: name(written, step.spelling) })}
              onCorrect={() => advanceRef.current()}
            />
          </>
        )}
      </div>
    );
  }

  const entry = chart && target !== null ? fingeringFor(target, chart) : null;
  const showFingering = (step.showFingering ?? true) && entry !== null && !done;
  const attempt = status?.attempt?.evaluation ?? null;

  let micCard: ReactNode = null;
  if (engineState === 'needsGesture') {
    micCard = (
      <div className="card" data-testid="lesson-mic-paused">
        <p className="type-body-lg">{t('lesson.play.micPaused')}</p>
        <div className="row">
          <button type="button" className="button button--primary" onClick={startMic}>
            {t('lesson.play.micResume')}
          </button>
        </div>
      </div>
    );
  } else if (engineState !== 'running') {
    const starting = engineState === 'starting';
    micCard = (
      <div className="card" data-testid="lesson-mic-invite">
        <p className="type-body-lg">{t('lesson.play.micPrompt')}</p>
        <div className="row">
          <button type="button" className="button button--primary" onClick={startMic} disabled={starting} data-testid="lesson-mic-start">
            {starting ? t('lesson.play.micStarting') : t('lesson.play.micStart')}
          </button>
        </div>
      </div>
    );
  }

  let feedback: ReactNode = null;
  if (done) {
    feedback = (
      <div className="row">
        <NoteBadge kind="correct" word={t(FEEDBACK_STYLE.correct.wordKey)} />
        <span className="type-body-lg">{t('lesson.answer.correct')}</span>
      </div>
    );
  } else if (attempt?.state === 'octave') {
    const style = feedbackStyleOf('octave', attempt.octaveDir);
    feedback = (
      <div className="row">
        <NoteBadge kind="octave" glyph={style.glyph} word={t(style.wordKey)} />
        <span className="type-body-lg">{t(attempt.octaveDir === -1 ? 'lesson.play.octaveDown' : 'lesson.play.octaveUp')}</span>
      </div>
    );
  } else if (attempt?.state === 'wrong' && status?.attempt) {
    feedback = (
      <div className="row">
        <NoteBadge kind="wrong" word={t(FEEDBACK_STYLE.wrong.wordKey)} />
        <span className="type-body-lg">{t('lesson.play.wrong', { heard: name(status.attempt.note, step.spelling) })}</span>
      </div>
    );
  } else if (status?.signal === 'air') {
    feedback = <p className="type-body-lg">{t('lesson.play.air')}</p>;
  } else if (listening) {
    feedback = <p className="type-body-md muted">{t('lesson.play.listening')}</p>;
  }

  return (
    <div className="stack" data-testid="play-step" data-mode="mic">
      {staffFor(step.showNames ?? true)}
      {step.targets.length > 1 && !done && <p className="type-label muted">{t('lesson.play.progress', { n: index + 1, m: step.targets.length })}</p>}
      {(step.showNames ?? true) && !done && <p className="type-title">{t('lesson.play.target', { note: name(written, step.spelling) })}</p>}
      {showFingering && entry && (
        <div className="stack" data-testid="lesson-fingering" data-midi={target ?? ''}>
          <FingeringDiagram holes={entry.holes} size={20} numbers label={t('fingering.aria', { name: renderToken(t, fingeringNameOf(entry)) })} />
          {chart?.placeholder && <p className="type-caption muted">{t('fingering.placeholder')}</p>}
        </div>
      )}
      {shift !== null && shiftNoteKey(shift) && (
        <p className="type-caption muted" data-testid="lesson-shift-note" data-shift={shift}>
          {t(shiftNoteKey(shift)!, { n: shift / 12 })}
        </p>
      )}
      {micCard}
      {listening && <BreathRibbon rootRef={ribbon.root} markerRef={ribbon.marker} />}
      <div role="status" aria-live="polite" data-testid="play-feedback" data-state={done ? 'correct' : (attempt?.state ?? status?.signal ?? '')}>
        {feedback}
      </div>
      {!done && (
        <div className="row">
          <button type="button" className="button button--secondary" onClick={() => setMode('choose')} data-testid="lesson-skip">
            {t('lesson.play.skip')}
          </button>
        </div>
      )}
    </div>
  );
}
