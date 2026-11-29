/**
 * Theo nhịp run (CAP-9, AD-6, AD-14) as a pure reducer over the run's
 * expected notes and beat-annotated frames (`BeatFrame`). A note is graded by
 * `evaluateTimed` as soon as a frame passes its end, so the sheet colours it
 * when its window closes; the cursor is never moved from here.
 *
 * Only the frames the unresolved notes can still need are kept: from
 * start − onTimeMs of the next note, plus the one before (for the onset check).
 *
 * Rows have the `NoteResult` shape (with `onsetMs`), so a finished run is
 * saved unchanged.
 */
import type { ExpectedNote, NoteKey, NoteResult } from '../schemas';
import { evaluateTimed, type BeatFrame, type TimedOptions } from './timed';

/** `finished`: every note graded. `discarded`: pause, stop, seek, mode or song change (never saved). */
export type TempoRunStatus = 'running' | 'finished' | 'discarded';

export type TempoRun = {
  readonly runId: string;
  /** The run's notes in play order. */
  readonly notes: readonly ExpectedNote[];
  /** The first note not yet graded; `notes.length` once all are. */
  readonly next: number;
  readonly results: Readonly<Record<NoteKey, NoteResult>>;
  /** Frames the unresolved notes may still need, in time order. */
  readonly frames: readonly BeatFrame[];
  readonly status: TempoRunStatus;
};

const EPS = 1e-9;

export function startTempoRun(runId: string, notes: readonly ExpectedNote[]): TempoRun {
  return { runId, notes, next: 0, results: {}, frames: [], status: notes.length === 0 ? 'finished' : 'running' };
}

const endOf = (n: ExpectedNote): number => n.startBeat + n.durationBeat;

function rowOf(run: TempoRun, note: ExpectedNote, frames: readonly BeatFrame[], opts: TimedOptions): NoteResult {
  const { evaluation, measuredMidi } = evaluateTimed(note, frames, opts);
  return {
    sessionId: run.runId,
    noteKey: note.noteKey,
    measureIndex: note.measureIndex,
    expectedMidi: note.midi,
    measuredMidi,
    centsFromTarget: evaluation.cents ?? null,
    state: evaluation.state,
    onsetMs: evaluation.onsetMs ?? null,
  };
}

/** Grades notes from `run.next` while `until(note)` holds. */
function resolve(run: TempoRun, frames: readonly BeatFrame[], opts: TimedOptions, until: (n: ExpectedNote) => boolean): TempoRun {
  let next = run.next;
  let results = run.results;
  while (next < run.notes.length && until(run.notes[next])) {
    const note = run.notes[next];
    results = { ...results, [note.noteKey]: rowOf(run, note, frames, opts) };
    next++;
  }
  return next === run.next ? run : { ...run, next, results };
}

/** Drops frames no unresolved note can need. */
function prune(frames: readonly BeatFrame[], note: ExpectedNote | undefined, opts: TimedOptions): readonly BeatFrame[] {
  if (!note) return [];
  const last = frames.at(-1);
  if (!last) return frames;
  const from = note.startBeat - opts.config.onTimeMs(opts.tempoPct) / last.msPerBeat;
  let lo = 0;
  while (lo < frames.length && frames[lo].beat < from - EPS) lo++;
  const keep = Math.max(0, lo - 1);
  return keep === 0 ? frames : frames.slice(keep);
}

/** One frame: buffered, and every note whose end it has passed is graded. */
export function tempoFrame(run: TempoRun, frame: BeatFrame, opts: TimedOptions): TempoRun {
  if (run.status !== 'running') return run;
  const frames = [...run.frames, frame];
  const graded = resolve(run, frames, opts, (n) => frame.beat >= endOf(n) - EPS);
  const done = graded.next >= run.notes.length;
  return { ...graded, frames: prune(frames, run.notes[graded.next], opts), status: done ? 'finished' : 'running' };
}

/** The run is over (the drain ended, or a loop wrapped): the rest is graded on what was heard. */
export function finishTempoRun(run: TempoRun, opts: TimedOptions): TempoRun {
  if (run.status !== 'running') return run;
  const graded = resolve(run, run.frames, opts, () => true);
  return { ...graded, frames: [], status: 'finished' };
}

export const discardTempoRun = (run: TempoRun): TempoRun => (run.status === 'running' ? { ...run, frames: [], status: 'discarded' } : run);

/** The run's rows in play order (graded notes only). */
export const tempoRows = (run: TempoRun): NoteResult[] => run.notes.flatMap((n) => (run.results[n.noteKey] ? [run.results[n.noteKey]] : []));
