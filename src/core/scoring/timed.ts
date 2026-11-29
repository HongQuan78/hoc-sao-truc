/**
 * Pure timed-note evaluator (CAP-9, AD-6; pitch-and-scoring.md → Per-note
 * scoring). Theo nhịp grades each note over its window [start, end) in beats,
 * on frames the app layer has already aligned (`core/timing.align`) and
 * mapped to beats, so no clock or latency offset ever reaches the core.
 *
 * - A frame counts for a note when it is within `rightNoteCents` of it.
 * - Coverage is the hop time (in beats) of a note's frames inside the window.
 * - Required hold = max(durationRatio × dur, min(heldMinMs, 0.9 × dur)).
 * - Target coverage reaching it → `correct` / `offpitch` by the median cents;
 *   else octave-of-target coverage → `octave` (cents folded, `octaveDir` set);
 *   else one other note's coverage → `wrong`; else `missed`.
 * - Onset: the first frame of the winning pitch at or after
 *   start − onTimeMs (and before the end) whose previous frame was silent or
 *   another note. A pitch carried over from before has no onset (null), so a
 *   legato repeat is graded without one, while the tail of an earlier
 *   same-pitch note inside the tolerance never hides a re-attack.
 *   `onsetMs` is signed (+ = late).
 */
import type { ExpectedNote } from '../schemas';
import type { NoteEvaluation, ScoringConfig } from './config';

/** A pitch frame on the beat axis: `beat` = the aligned beat, `msPerBeat` at that moment. */
export type BeatFrame = {
  readonly t: number;
  readonly beat: number;
  readonly msPerBeat: number;
  readonly midi: number | null;
};

export type TimedNote = Pick<ExpectedNote, 'startBeat' | 'durationBeat' | 'midi'>;

export type TimedConfig = Pick<ScoringConfig, 'rightNoteCents' | 'zones' | 'heldMinMs' | 'durationRatio' | 'onTimeMs'>;

export type TimedOptions = { config: TimedConfig; tempoPct: number };

export type TimedResult = {
  evaluation: NoteEvaluation;
  /** Median fractional MIDI of the winning pitch; null when missed. */
  measuredMidi: number | null;
};

/** A frame never covers more than this (a gap in the stream is not a held note). */
export const MAX_FRAME_SPAN_MS = 50;

const EPS = 1e-9;

const round1 = (x: number): number => Math.round(10 * x) / 10;

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** The note a frame is on (within `rightNoteCents`), else null. */
export function frameNote(midi: number | null, rightNoteCents: number): number | null {
  if (midi === null) return null;
  const n = Math.round(midi);
  return Math.abs(100 * (midi - n)) <= rightNoteCents + EPS ? n : null;
}

/** The beat span [from, to) a frame stands for: up to the next frame, capped. */
function spanOf(frames: readonly BeatFrame[], i: number): number {
  const f = frames[i];
  const cap = MAX_FRAME_SPAN_MS / f.msPerBeat;
  const next = frames[i + 1];
  if (next) return Math.max(0, Math.min(next.beat - f.beat, cap));
  const prev = frames[i - 1];
  return prev ? Math.max(0, Math.min(f.beat - prev.beat, cap)) : 0;
}

/** Required hold in beats for a note of `dur` beats at `msPerBeat`. */
export function requiredHoldBeats(dur: number, msPerBeat: number, config: Pick<TimedConfig, 'heldMinMs' | 'durationRatio'>): number {
  return Math.max(config.durationRatio * dur, Math.min(config.heldMinMs / msPerBeat, 0.9 * dur));
}

type Group = { coverage: number; midis: number[] };

/**
 * Grades one note over `frames` (in time order, including at least the frames
 * from start − onTimeMs on and, when known, the one before them).
 */
export function evaluateTimed(note: TimedNote, frames: readonly BeatFrame[], opts: TimedOptions): TimedResult {
  const { config } = opts;
  const start = note.startBeat;
  const end = note.startBeat + note.durationBeat;
  const groups = new Map<number, Group>();
  let refMsPerBeat: number | null = null;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (refMsPerBeat === null && f.beat >= start - EPS) refMsPerBeat = f.msPerBeat;
    const n = frameNote(f.midi, config.rightNoteCents);
    if (n === null) continue;
    const from = Math.max(f.beat, start);
    const to = Math.min(f.beat + spanOf(frames, i), end);
    if (to <= from + EPS && !(f.beat >= start - EPS && f.beat < end - EPS)) continue;
    const g = groups.get(n) ?? { coverage: 0, midis: [] };
    g.coverage += Math.max(0, to - from);
    g.midis.push(f.midi as number);
    groups.set(n, g);
  }
  const msPerBeat = refMsPerBeat ?? frames.at(-1)?.msPerBeat ?? null;
  if (msPerBeat === null) return { evaluation: { state: 'missed' }, measuredMidi: null };
  const need = requiredHoldBeats(note.durationBeat, msPerBeat, config) - EPS;

  const onsetFor = (winner: number): number | undefined => {
    const tol = config.onTimeMs(opts.tempoPct) / msPerBeat;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (f.beat < start - tol - EPS) continue;
      if (f.beat >= end - EPS) return undefined;
      if (frameNote(f.midi, config.rightNoteCents) !== winner) continue;
      // The pitch must start here: a frame continuing the same pitch (the
      // previous note's tail, or a legato carry-over) is not an onset.
      const prev = frames[i - 1];
      if (prev && frameNote(prev.midi, config.rightNoteCents) === winner) continue;
      return round1((f.beat - start) * f.msPerBeat);
    }
    return undefined;
  };
  const withOnset = (evaluation: NoteEvaluation, winner: number): NoteEvaluation => {
    const onsetMs = onsetFor(winner);
    return onsetMs === undefined ? evaluation : { ...evaluation, onsetMs };
  };

  const target = groups.get(note.midi);
  if (target && target.coverage >= need) {
    const measured = median(target.midis);
    const cents = round1(100 * (measured - note.midi));
    const state = Math.abs(cents) <= config.zones.in ? 'correct' : 'offpitch';
    return { evaluation: withOnset({ state, cents }, note.midi), measuredMidi: measured };
  }

  let octaveCoverage = 0;
  let octaveBest: [number, Group] | null = null;
  let otherBest: [number, Group] | null = null;
  for (const [n, g] of groups) {
    if (n === note.midi) continue;
    if ((n - note.midi) % 12 === 0) {
      octaveCoverage += g.coverage;
      if (!octaveBest || g.coverage > octaveBest[1].coverage) octaveBest = [n, g];
    } else if (!otherBest || g.coverage > otherBest[1].coverage) otherBest = [n, g];
  }
  if (octaveBest && octaveCoverage >= need) {
    const [n, g] = octaveBest;
    const measured = median(g.midis);
    const evaluation: NoteEvaluation = { state: 'octave', octaveDir: n > note.midi ? 1 : -1, cents: round1(100 * (measured - n)) };
    return { evaluation: withOnset(evaluation, n), measuredMidi: measured };
  }
  if (otherBest && otherBest[1].coverage >= need) {
    const [n, g] = otherBest;
    const measured = median(g.midis);
    return { evaluation: withOnset({ state: 'wrong', cents: round1(100 * (measured - note.midi)) }, n), measuredMidi: measured };
  }
  return { evaluation: { state: 'missed' }, measuredMidi: null };
}
