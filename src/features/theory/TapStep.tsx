import { useEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { createTapSession, type TapSession } from '../../app/practice/tap-session';
import { useDeviceSettingsStore } from '../../app/stores/device-settings-store';
import { lessonAudio, type PatternRun } from '../../app/theory/lesson-audio';
import type { TapEvaluation, TapSummary } from '../../core/scoring';
import type { TapStep as TapStepData } from '../../core/schemas';
import { Button, FEEDBACK_STYLE, NoteBadge } from '../../ui';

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
  /** The last beat reached (kept between pulses, for the lane's current cell). */
  const [position, setPosition] = useState<number | null>(null);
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
    setPosition(null);
    setPhase('countIn');
    let r: PatternRun;
    try {
      r = await lessonAudio.startPattern(step, (index, accent) => {
        if (!alive.current) return;
        setBeat({ index, accent });
        setPosition(index);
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
      tapOffsetMs: useDeviceSettingsStore.getState().device.tapOffsetMs,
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
  const bpb = step.beatsPerBar;
  const onTime = marks.filter((m) => m.timing === 'ontime').length;
  /** The beat the metronome is on (count-in beats are negative), or null between runs. */
  const at = active ? position : null;
  const bars = Array.from({ length: step.bars }, (_, b) => step.onsets.map((onset, i) => ({ onset, i })).filter((x) => Math.floor(x.onset / bpb) === b));
  /** The one cell to tap now: the first untapped onset in the current beat. */
  const nowIndex = at === null ? -1 : step.onsets.findIndex((onset, i) => !byOnset.has(i) && Math.floor(onset) === at);
  const metroDot = beat ? ((beat.index % bpb) + bpb) % bpb : null;

  return (
    <div className="tap-step" data-testid="tap-step" data-phase={phase}>
      {/* Decorative lane: the visually hidden marks list below is the announced result. */}
      <div className="beat-lane" aria-hidden="true" data-testid="beat-lane">
        <div className="beat-lane__bar beat-lane__bar--count">
          <span className="beat-lane__head">{t('lesson.tap.countInBar')}</span>
          <div className="beat-lane__cells">
            {Array.from({ length: bpb }, (_, k) => (
              <span key={k} className="beat-lane__cell" data-kind="count" data-now={at === k - bpb ? 'true' : undefined}>
                <span className="beat-lane__chip">{k + 1}</span>
              </span>
            ))}
          </div>
        </div>
        {bars.map((cells, b) => (
          <div key={b} className="beat-lane__bar">
            <span className="beat-lane__head">{t('lesson.tap.bar', { n: b + 1 })}</span>
            <div className="beat-lane__cells">
              {cells.map(({ onset, i }) => {
                const m = byOnset.get(i);
                const now = i === nowIndex;
                return (
                  <span key={i} className="beat-lane__cell" data-kind="onset" data-timing={m?.timing} data-now={now ? 'true' : undefined} data-testid="beat-lane-cell">
                    {m ? (
                      <NoteBadge kind={m.timing} word={t(FEEDBACK_STYLE[m.timing].wordKey)} />
                    ) : (
                      <span className="beat-lane__chip">{now ? t('lesson.tap.go') : Math.floor(onset % bpb) + 1}</span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="tap-step__row">
        <div className="tap-step__metro" aria-hidden="true">
          <span className="tap-step__caption">{t('lesson.tap.metronome', { bpm: step.bpm })}</span>
          <span className="tap-step__dots">
            {Array.from({ length: bpb }, (_, k) => (
              <span key={k} data-on={metroDot === k ? 'true' : undefined} data-accent={k === 0 ? 'true' : undefined} />
            ))}
          </span>
          <span className="tap-step__phase" aria-live="polite">
            {phase === 'countIn' ? t('lesson.tap.countIn') : phase === 'running' ? t('lesson.tap.go') : null}
          </span>
        </div>
        <button
          type="button"
          className="rhythm-pad"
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
          <span className="rhythm-pad__label">{t('lesson.tap.pad')}</span>
          <span className="rhythm-pad__hint fine-pointer-only">{t('lesson.tap.padHint')}</span>
        </button>
        <div className="tap-step__tally" data-testid="tap-tally">
          <span className="tap-step__caption">{t(FEEDBACK_STYLE.ontime.wordKey)}</span>
          <b>{t('lesson.tap.tally', { n: onTime, m: step.onsets.length })}</b>
        </div>
      </div>

      <ul className="visually-hidden" aria-live="polite" data-testid="tap-marks">
        {marks.map((m, i) => (
          <li key={i}>
            <NoteBadge kind={m.timing} word={t(FEEDBACK_STYLE[m.timing].wordKey)} />
          </li>
        ))}
      </ul>
      {summary && (
        <p className="tap-step__summary" role="status" data-testid="tap-summary">
          {t('lesson.tap.summary', { n: summary.onTime, m: summary.total })}
        </p>
      )}
      {!active && (
        <div className="tap-step__actions">
          <Button variant={completed || phase === 'done' ? 'secondary' : 'primary'} onClick={() => void start()} data-testid="tap-start">
            {phase === 'done' ? t('lesson.tap.retry') : t('lesson.tap.start')}
          </Button>
        </div>
      )}
    </div>
  );
}
