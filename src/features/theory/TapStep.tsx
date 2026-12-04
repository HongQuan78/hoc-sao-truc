import { useEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { createTapSession, type TapSession } from '../../app/practice/tap-session';
import { useSettingsStore } from '../../app/stores/settings-store';
import { lessonAudio, type PatternRun } from '../../app/theory/lesson-audio';
import type { TapEvaluation, TapSummary } from '../../core/scoring';
import type { TapStep as TapStepData } from '../../core/schemas';
import { FEEDBACK_STYLE, NoteBadge } from '../../ui';

export type TapStepProps = {
  step: TapStepData;
  completed: boolean;
  onComplete: () => void;
};

type Phase = 'idle' | 'countIn' | 'running' | 'done';

/** How often the step checks whether the last onset's window has passed (ms). */
const FINISH_POLL_MS = 100;
/** How long the pad glows on each beat (ms). */
const PULSE_MS = 140;

/**
 * Exercise: Gõ nhịp. A one-bar count-in, then the learner taps 2–4 bars on
 * the pad or with `Space`, with a visual pulse and a click. Each tap is
 * graded early / on time / late by `createTapSession` (AD-6, AD-14), with
 * `device.tapOffsetMs` applied through `align()`. Then a summary and a retry.
 */
export function TapStep({ step, completed, onComplete }: TapStepProps) {
  const t = useT();
  const [phase, setPhase] = useState<Phase>('idle');
  const [beat, setBeat] = useState<{ index: number; accent: boolean } | null>(null);
  const [marks, setMarks] = useState<TapEvaluation[]>([]);
  const [summary, setSummary] = useState<TapSummary | null>(null);
  const session = useRef<TapSession | null>(null);
  const run = useRef<PatternRun | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const stopRun = () => {
    run.current?.stop();
    run.current = null;
    if (poll.current !== null) clearInterval(poll.current);
    poll.current = null;
  };
  /** False once the step has unmounted: a pending start must not leave a run or a poll behind. */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopRun();
    };
  }, []);

  const start = async () => {
    stopRun();
    session.current = null; // taps during the await never go to the previous session
    setMarks([]);
    setSummary(null);
    setBeat(null);
    setPhase('countIn');
    let r: PatternRun;
    try {
      r = await lessonAudio.startPattern(step, (index, accent) => {
        if (!alive.current) return;
        setBeat({ index, accent });
        setTimeout(() => {
          if (alive.current) setBeat((b) => (b?.index === index ? null : b));
        }, PULSE_MS);
        if (index >= 0) setPhase((p) => (p === 'countIn' ? 'running' : p));
      });
    } catch {
      if (alive.current) setPhase('idle');
      return;
    }
    if (!alive.current) {
      r.stop();
      return;
    }
    run.current = r;
    const s = createTapSession({
      pattern: step,
      t0: r.t0,
      now: lessonAudio.now,
      tapOffsetMs: useSettingsStore.getState().settings.device.tapOffsetMs,
    });
    session.current = s;
    poll.current = setInterval(() => {
      if (!s.finished()) return;
      stopRun();
      setSummary(s.summary());
      setPhase('done');
      setBeat(null);
      onCompleteRef.current();
    }, FINISH_POLL_MS);
  };

  const tap = () => {
    const s = session.current;
    if (!s || (phase !== 'countIn' && phase !== 'running')) return;
    const e = s.tap();
    if (e) setMarks((m) => [...m, e]);
  };
  const tapRef = useRef(tap);
  tapRef.current = tap;

  // Space = tap, wherever focus is, while a run is going.
  const active = phase === 'countIn' || phase === 'running';
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      tapRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  const byOnset = new Map(marks.map((m) => [m.index, m]));
  const totalBeats = step.bars * step.beatsPerBar;

  return (
    <div className="stack" data-testid="tap-step" data-phase={phase}>
      {/* Decorative timeline: the marks list below is the announced result. */}
      <ol className="tap-line" aria-hidden="true">
        {step.onsets.map((b, i) => {
          const m = byOnset.get(i);
          const style = m ? FEEDBACK_STYLE[m.timing] : null;
          return (
            <li
              key={i}
              className="tap-line__dot"
              style={{ left: `${(b / totalBeats) * 100}%` }}
              data-timing={m?.timing ?? ''}
              data-tone={style?.tone ?? ''}
            />
          );
        })}
      </ol>
      <p className="type-title" aria-live="polite">
        {phase === 'countIn' ? t('lesson.tap.countIn') : phase === 'running' ? t('lesson.tap.go') : null}
      </p>
      <button
        type="button"
        className="rhythm-pad type-headline-md"
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.repeat) {
            e.preventDefault();
            tap();
          }
        }}
        disabled={!active}
        data-pulse={beat ? String(beat.index) : ''}
        data-accent={beat?.accent ? 'true' : 'false'}
        aria-keyshortcuts="Space"
        data-testid="rhythm-pad"
      >
        {t('lesson.tap.pad')}
      </button>
      <ul className="row tap-marks" aria-live="polite" data-testid="tap-marks">
        {marks.map((m, i) => (
          <li key={i}>
            <NoteBadge kind={m.timing} word={t(FEEDBACK_STYLE[m.timing].wordKey)} />
          </li>
        ))}
      </ul>
      {summary && (
        <p className="type-body-lg" role="status" data-testid="tap-summary">
          {t('lesson.tap.summary', { n: summary.onTime, m: summary.total })}
        </p>
      )}
      {!active && (
        <div className="row">
          <button type="button" className={completed || phase === 'done' ? 'button button--secondary' : 'button button--primary'} onClick={() => void start()} data-testid="tap-start">
            {phase === 'done' ? t('lesson.tap.retry') : t('lesson.tap.start')}
          </button>
        </div>
      )}
    </div>
  );
}
