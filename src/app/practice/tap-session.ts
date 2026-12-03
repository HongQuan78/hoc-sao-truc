/**
 * Tap session (AD-14) for the Gõ nhịp exercise: the one place where taps
 * meet expected onsets. Each tap is stamped with the transport clock, moved
 * back by `device.tapOffsetMs` through `core/timing.align()`, and graded by
 * the pure `evaluateTap` (AD-6) with the `onTimeMs` window at the step's tempo.
 */
import {
  DEFAULT_SCORING_CONFIG,
  evaluateTap,
  STRAY_WINDOWS,
  summariseTaps,
  tapTempoPct,
  type ScoringConfig,
  type TapEvaluation,
  type TapSummary,
} from '../../core/scoring';
import { align, secondsPerBeat } from '../../core/timing';

export type TapPattern = { bpm: number; beatsPerBar: number; bars: number; onsets: readonly number[] };

/** Count-in start → the downbeat of the first tapped bar (one full bar later), in seconds. */
export const countInSeconds = (p: Pick<TapPattern, 'bpm' | 'beatsPerBar'>): number => p.beatsPerBar * secondsPerBeat(p.bpm, 100);

/** Expected onset times (clock seconds) when the first tapped bar starts at `t0`. */
export const onsetTimes = (p: Pick<TapPattern, 'bpm' | 'onsets'>, t0: number): number[] =>
  p.onsets.map((b) => t0 + b * secondsPerBeat(p.bpm, 100));

/** The on-time window (ms) for a pattern: `onTimeMs` at its tempo relative to the 100% reference. */
export const tapWindowMs = (bpm: number, config: Pick<ScoringConfig, 'onTimeMs'> = DEFAULT_SCORING_CONFIG): number =>
  config.onTimeMs(tapTempoPct(bpm));

export type TapSessionOptions = {
  pattern: TapPattern;
  /** Clock time (s) of the first tapped bar's downbeat (after the count-in). */
  t0: number;
  /** The transport clock (s). */
  now: () => number;
  /** `device.tapOffsetMs` (AD-7). */
  tapOffsetMs: number;
  config?: Pick<ScoringConfig, 'onTimeMs'>;
};

export type TapSession = {
  /** Records a tap now (or at clock time `at`); null for a stray tap. */
  tap(at?: number): TapEvaluation | null;
  readonly evaluations: readonly TapEvaluation[];
  /** True once no tap can still count for the last onset (on the aligned clock, like taps). */
  finished(): boolean;
  /** Clock time (s) after which no tap can still count. */
  readonly endS: number;
  summary(): TapSummary;
  readonly windowMs: number;
};

export function createTapSession(opts: TapSessionOptions): TapSession {
  const windowMs = tapWindowMs(opts.pattern.bpm, opts.config);
  const onsets = onsetTimes(opts.pattern, opts.t0);
  const taken = onsets.map(() => false);
  const evaluations: TapEvaluation[] = [];
  // A late tap on the last onset still counts up to STRAY_WINDOWS windows away (evaluateTap).
  const endS = (onsets.at(-1) ?? opts.t0) + (STRAY_WINDOWS * windowMs) / 1000;

  return {
    tap(at) {
      const t = align(at ?? opts.now(), opts.tapOffsetMs);
      const e = evaluateTap(t, onsets, taken, windowMs);
      if (!e) return null;
      taken[e.index] = true;
      evaluations.push(e);
      return e;
    },
    evaluations,
    finished: () => align(opts.now(), opts.tapOffsetMs) > endS,
    endS,
    summary: () => summariseTaps(evaluations, onsets.length),
    windowMs,
  };
}
