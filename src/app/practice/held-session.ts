/**
 * Held-note session (AD-14): the one place where pitch frames meet a held
 * target. This is the setup variant (test note and A4 calibration); story 8's
 * Wait mode reuses the same evaluator. Frames stay outside React (AD-3): the
 * listener only hears about low-rate changes of the derived status.
 */
import type { PitchConfig, PitchFrame } from '../../core/pitch';
import {
  DEFAULT_SCORING_CONFIG,
  evaluateHeld,
  initialHeldState,
  type HeldResult,
  type HeldSignal,
  type HeldTarget,
  type ScoringConfig,
} from '../../core/scoring';

/** After this long with nothing heard, the UI shows the "can't hear anything" hint. */
export const SILENCE_HINT_MS = 8000;

export type HeldStatus = {
  signal: HeldSignal;
  /** The current voiced note (integer MIDI), or null. */
  note: number | null;
  /** True once nothing has been heard for SILENCE_HINT_MS. */
  silenceHint: boolean;
  result: HeldResult | null;
  /**
   * The latest wrong / octave hold on a numeric target (Thổi thử shows ↑8/↓8
   * or ✕ and lets the learner retry), else null. Kept until the next attempt.
   */
  attempt: HeldResult | null;
};

export type PitchSource = {
  readonly pitch: { subscribe(fn: (frame: PitchFrame) => void): () => void };
  readonly config: PitchConfig;
};

export type HeldSessionOptions = {
  target: HeldTarget;
  range?: { readonly low: number; readonly high: number } | null;
  config?: Partial<ScoringConfig>;
  onStatus: (status: HeldStatus) => void;
};

export type HeldSession = {
  /** Unsubscribes from the engine. Idempotent; also called automatically on a result. */
  stop(): void;
};

const sameStatus = (a: HeldStatus | null, b: HeldStatus) =>
  !!a && a.signal === b.signal && a.note === b.note && a.silenceHint === b.silenceHint && a.result === b.result && a.attempt === b.attempt;

export function createHeldSession(source: PitchSource, opts: HeldSessionOptions): HeldSession {
  const config: ScoringConfig = { ...DEFAULT_SCORING_CONFIG, ...opts.config };
  let state = initialHeldState();
  let last: HeldStatus | null = null;
  let attempt: HeldResult | null = null;
  let stopped = false;
  let unsubscribe: (() => void) | null = null;

  function stop(): void {
    if (stopped) return;
    stopped = true;
    unsubscribe?.();
    unsubscribe = null;
  }

  unsubscribe = source.pitch.subscribe((frame) => {
    if (stopped) return;
    const step = evaluateHeld(state, frame, {
      target: opts.target,
      config,
      gateRms: source.config.gateRms,
      range: opts.range ?? null,
    });
    state = step.state;
    if (step.attempt) attempt = step.attempt;
    const status: HeldStatus = {
      signal: step.signal,
      note: step.note,
      silenceHint: step.silentMs >= SILENCE_HINT_MS,
      result: step.result,
      attempt,
    };
    if (step.result) stop();
    if (sameStatus(last, status)) return;
    last = status;
    opts.onStatus(status);
  });

  if (stopped) unsubscribe();
  return { stop };
}
