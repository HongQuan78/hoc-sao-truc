/**
 * Pure held-note evaluator (AD-6). Fed one PitchFrame at a time; resolves to
 * `correct | offpitch` once one note has been held for `heldMinMs` within
 * `rightNoteCents` of the target. The target is a MIDI number (Wait mode,
 * Thổi thử) or `'any'` (the setup test note, A4 calibration).
 *
 * For a numeric target, an off-target note held just as long (with the same
 * gap tolerance) becomes an *attempt*: `wrong`, or `octave` when it is the
 * target ±12k semitones (`octaveDir` = the sign, cents folded to the target's
 * octave). An attempt never resolves the note; Wait mode records the first one.
 */
import type { PitchFrame } from '../pitch';
import type { ScoringConfigSnapshot } from '../schemas';
import type { NoteEvaluation } from './config';

export type HeldTarget = number | 'any';

/**
 * Low-rate facts for the UI while the learner gets there:
 * - `silence`: nothing voiced (below the gate or unclear, but not air)
 * - `air`: loud but unclear — only breath noise (rms ≥ 1.5 × gate, clarity ≤ 0.7)
 * - `far`: a voiced sound outside the accepted range / tolerance
 * - `near`: on a candidate note, outside the in-tune zone (amber)
 * - `in`: on a candidate note, inside the in-tune zone
 * - `wrong` / `octave`: a different note than the numeric target
 */
export type HeldSignal = 'silence' | 'air' | 'far' | 'near' | 'in' | 'wrong' | 'octave';

export const AIR_RMS_FACTOR = 1.5;
export const AIR_MAX_CLARITY = 0.7;

/**
 * "Only air, no tone" (EXPERIENCE.md): an unvoiced frame that is loud
 * (rms ≥ 1.5 × gate) but unclear (clarity ≤ 0.7). The one definition, shared
 * by the held evaluator and the Tuner.
 */
export const isAir = (frame: Pick<PitchFrame, 'midi' | 'rms' | 'clarity'>, gateRms: number): boolean =>
  frame.midi === null && frame.rms >= AIR_RMS_FACTOR * gateRms && frame.clarity <= AIR_MAX_CLARITY;

export type HeldOptions = {
  target: HeldTarget;
  config: Pick<ScoringConfigSnapshot, 'rightNoteCents' | 'zones' | 'heldMinMs'>;
  /** The engine's current noise gate (for the "only air" signal). */
  gateRms: number;
  /** For `'any'`: only notes the flute can play count. */
  range?: { readonly low: number; readonly high: number } | null;
};

export type HeldResult = {
  evaluation: NoteEvaluation;
  /** The held note (integer MIDI). */
  note: number;
  /** Median fractional MIDI over the hold. */
  midi: number;
};

/** `lastT`: time of the last frame on the candidate note. */
type Candidate = { readonly note: number; readonly t0: number; readonly lastT: number; readonly midis: readonly number[] };
/** An off-target hold; `reported` once it has yielded its attempt (one attempt per hold). */
type AttemptCandidate = Candidate & { readonly reported: boolean };

/**
 * Gaps (unvoiced or off-note frames) up to this long keep the hold going, so
 * one dropped frame doesn't restart a beginner's note; longer gaps restart it.
 */
export const HOLD_GAP_MS = 150;

/** The candidate survives a gap up to HOLD_GAP_MS since its last on-note frame. */
const keep = <C extends Candidate>(c: C | null, t: number): C | null => (c && (t - c.lastT) * 1000 <= HOLD_GAP_MS ? c : null);

export type HeldState = {
  readonly firstT: number | null;
  /** Time of the last voiced or air frame. */
  readonly lastSoundT: number | null;
  readonly candidate: Candidate | null;
  /** The off-target hold in progress (numeric targets only). */
  readonly attempt: AttemptCandidate | null;
  readonly result: HeldResult | null;
};

export type HeldStep = {
  state: HeldState;
  signal: HeldSignal;
  /** Cents from the nearest semitone of the current voiced frame, else null. */
  cents: number | null;
  /** The current voiced note (integer MIDI), else null. */
  note: number | null;
  /** How long nothing has been heard (no voiced and no air frames). */
  silentMs: number;
  result: HeldResult | null;
  /**
   * A wrong / octave note held for `heldMinMs`, on the frame it qualifies
   * (once per hold), else null. `evaluation.cents` is folded to the target's
   * octave for `octave`, and is the distance from the target for `wrong`.
   */
  attempt: HeldResult | null;
};

export const initialHeldState = (): HeldState => ({ firstT: null, lastSoundT: null, candidate: null, attempt: null, result: null });

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const round1 = (x: number): number => Math.round(10 * x) / 10;

type Base = { firstT: number; lastSoundT: number; result: null };

export function evaluateHeld(state: HeldState, frame: PitchFrame, opts: HeldOptions): HeldStep {
  const firstT = state.firstT ?? frame.t;
  if (state.result) {
    return { state, signal: 'in', cents: null, note: state.result.note, silentMs: 0, result: state.result, attempt: null };
  }

  if (frame.midi === null) {
    const air = isAir(frame, opts.gateRms);
    const lastSoundT = air ? frame.t : state.lastSoundT;
    return {
      state: { firstT, lastSoundT, candidate: keep(state.candidate, frame.t), attempt: keep(state.attempt, frame.t), result: null },
      signal: air ? 'air' : 'silence',
      cents: null,
      note: null,
      silentMs: Math.max(0, (frame.t - (lastSoundT ?? firstT)) * 1000),
      result: null,
      attempt: null,
    };
  }

  const midi = frame.midi;
  const note = Math.round(midi);
  const cents = 100 * (midi - note);
  const base: Base = { firstT, lastSoundT: frame.t, result: null };
  const attempt = keep(state.attempt, frame.t);
  const miss = (signal: HeldSignal): HeldStep => ({
    state: { ...base, candidate: keep(state.candidate, frame.t), attempt },
    signal,
    cents,
    note,
    silentMs: 0,
    result: null,
    attempt: null,
  });

  if (opts.target === 'any') {
    if (opts.range && (note < opts.range.low || note > opts.range.high)) return miss('far');
  } else if (note !== opts.target) {
    return offTarget(state, frame.t, midi, note, cents, opts.target, opts.config.heldMinMs, base);
  }
  if (Math.abs(cents) > opts.config.rightNoteCents) return miss('far');

  const prev = keep(state.candidate, frame.t);
  // Another note within the gap tolerance is a wobble: keep holding the candidate.
  if (prev && prev.note !== note) return miss(Math.abs(cents) <= opts.config.zones.in ? 'in' : 'near');
  const candidate: Candidate = prev
    ? { ...prev, lastT: frame.t, midis: [...prev.midis, midi] }
    : { note, t0: frame.t, lastT: frame.t, midis: [midi] };
  const signal: HeldSignal = Math.abs(cents) <= opts.config.zones.in ? 'in' : 'near';

  if ((frame.t - candidate.t0) * 1000 < opts.config.heldMinMs) {
    return { state: { ...base, candidate, attempt }, signal, cents, note, silentMs: 0, result: null, attempt: null };
  }

  const heldMidi = median(candidate.midis);
  const heldCents = Math.round(1000 * (heldMidi - note)) / 10;
  const result: HeldResult = {
    evaluation: { state: Math.abs(heldCents) <= opts.config.zones.in ? 'correct' : 'offpitch', cents: heldCents },
    note,
    midi: heldMidi,
  };
  return { state: { ...base, candidate, attempt, result }, signal, cents, note, silentMs: 0, result, attempt: null };
}

/** A voiced frame on another note than the numeric target: grows the attempt hold. */
function offTarget(
  state: HeldState,
  t: number,
  midi: number,
  note: number,
  cents: number,
  target: number,
  heldMinMs: number,
  base: Base,
): HeldStep {
  const octave = (note - target) % 12 === 0;
  const candidate = keep(state.candidate, t);
  const prev = keep(state.attempt, t);
  const step = (attempt: AttemptCandidate | null, found: HeldResult | null): HeldStep => ({
    state: { ...base, candidate, attempt },
    signal: octave ? 'octave' : 'wrong',
    cents,
    note,
    silentMs: 0,
    result: null,
    attempt: found,
  });
  // Another off-target note within the gap tolerance is a wobble of the same hold.
  if (prev && prev.note !== note) return step(prev, null);
  const attempt: AttemptCandidate = prev
    ? { ...prev, lastT: t, midis: [...prev.midis, midi] }
    : { note, t0: t, lastT: t, midis: [midi], reported: false };
  if (attempt.reported || (t - attempt.t0) * 1000 < heldMinMs) return step(attempt, null);

  const heldMidi = median(attempt.midis);
  const evaluation: NoteEvaluation = octave
    ? { state: 'octave', octaveDir: note > target ? 1 : -1, cents: round1(100 * (heldMidi - note)) }
    : { state: 'wrong', cents: round1(100 * (heldMidi - target)) };
  return step({ ...attempt, reported: true }, { evaluation, note, midi: heldMidi });
}
