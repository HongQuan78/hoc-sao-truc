/**
 * Wait-mode run (CAP-8, AD-6, AD-14) as a pure reducer over the run's
 * expected notes. The held evaluator decides what a hold *is*; this decides
 * what it *means* for the run:
 *
 * - the first attempt at each note is the recorded one (a note first played
 *   wrong keeps that row after it is finally played right);
 * - the cursor advances only on `correct` / `offpitch`;
 * - wrong / octave attempts show live on the current note until it resolves;
 * - per-bar first-attempt misses drive the "Thử chậm hơn?" chip.
 *
 * Rows have the `NoteResult` shape so story 9 can persist them unchanged.
 */
import type { PitchFrame } from '../pitch';
import type { ExpectedNote, NoteKey, NoteResult } from '../schemas';
import type { NoteEvaluation } from './config';
import { evaluateHeld, HOLD_GAP_MS, initialHeldState, type HeldOptions, type HeldResult, type HeldSignal, type HeldState } from './held';

/** One unrolled bar: `measureIndex:passIndex`. */
export type BarKey = string;

export const barKeyOf = (n: Pick<ExpectedNote, 'measureIndex' | 'passIndex'>): BarKey => `${n.measureIndex}:${n.passIndex}`;

/** `finished`: reached the song end or loop B. `discarded`: stopped or sought early (never saved). */
export type WaitRunStatus = 'running' | 'finished' | 'discarded';

export type WaitLive = { readonly noteKey: NoteKey; readonly evaluation: NoteEvaluation };

export type WaitRun = {
  readonly runId: string;
  /** The run's notes in play order (from its start to the song end or loop B). */
  readonly notes: readonly ExpectedNote[];
  /** The current note; `notes.length` once finished. */
  readonly index: number;
  /** First attempt per note. */
  readonly results: Readonly<Record<NoteKey, NoteResult>>;
  /** The latest wrong / octave attempt on the current note. */
  readonly live: WaitLive | null;
  readonly barNotes: Readonly<Record<BarKey, number>>;
  readonly barMisses: Readonly<Record<BarKey, number>>;
  /** A bar's chip is shown at most once per run; `dismissed` keeps it from coming back. */
  readonly chips: Readonly<Record<BarKey, 'shown' | 'dismissed'>>;
  readonly status: WaitRunStatus;
};

/** The chip rule: at least this many first-attempt misses in a bar… */
export const CHIP_MIN_MISSES = 2;
/** …making up at least this share of the bar's notes. */
export const CHIP_MIN_SHARE = 0.5;

export function startWaitRun(runId: string, notes: readonly ExpectedNote[]): WaitRun {
  const barNotes: Record<BarKey, number> = {};
  for (const n of notes) barNotes[barKeyOf(n)] = (barNotes[barKeyOf(n)] ?? 0) + 1;
  return {
    runId,
    notes,
    index: 0,
    results: {},
    live: null,
    barNotes,
    barMisses: {},
    chips: {},
    status: notes.length === 0 ? 'finished' : 'running',
  };
}

export const currentTarget = (run: WaitRun): ExpectedNote | null => (run.status === 'running' ? (run.notes[run.index] ?? null) : null);

function rowOf(run: WaitRun, note: ExpectedNote, held: HeldResult): NoteResult {
  return {
    sessionId: run.runId,
    noteKey: note.noteKey,
    measureIndex: note.measureIndex,
    expectedMidi: note.midi,
    measuredMidi: held.midi,
    centsFromTarget: held.evaluation.cents ?? null,
    state: held.evaluation.state,
    onsetMs: null,
  };
}

const isMiss = (e: NoteEvaluation) => e.state === 'wrong' || e.state === 'octave' || e.state === 'missed';

/** A wrong / octave hold on the current note: shown live; recorded if it is the note's first attempt. */
export function recordAttempt(run: WaitRun, held: HeldResult): WaitRun {
  const note = currentTarget(run);
  if (!note || !isMiss(held.evaluation)) return run;
  const live: WaitLive = { noteKey: note.noteKey, evaluation: held.evaluation };
  if (run.results[note.noteKey]) return { ...run, live };
  const bar = barKeyOf(note);
  const misses = (run.barMisses[bar] ?? 0) + 1;
  const total = run.barNotes[bar] ?? 0;
  const chipDue = !run.chips[bar] && misses >= CHIP_MIN_MISSES && misses >= CHIP_MIN_SHARE * total;
  return {
    ...run,
    live,
    results: { ...run.results, [note.noteKey]: rowOf(run, note, held) },
    barMisses: { ...run.barMisses, [bar]: misses },
    chips: chipDue ? { ...run.chips, [bar]: 'shown' } : run.chips,
  };
}

/** A correct / offpitch hold: records it unless the note already has a first attempt, then advances. */
export function resolveNote(run: WaitRun, held: HeldResult): WaitRun {
  const note = currentTarget(run);
  if (!note || isMiss(held.evaluation)) return run;
  const results = run.results[note.noteKey] ? run.results : { ...run.results, [note.noteKey]: rowOf(run, note, held) };
  const index = run.index + 1;
  return { ...run, results, live: null, index, status: index >= run.notes.length ? 'finished' : 'running' };
}

export function dismissChip(run: WaitRun, bar: BarKey): WaitRun {
  return run.chips[bar] === 'shown' ? { ...run, chips: { ...run.chips, [bar]: 'dismissed' } } : run;
}

/** Stop or seek before the end: the run is kept on screen but never saved. */
export const discardRun = (run: WaitRun): WaitRun => (run.status === 'running' ? { ...run, status: 'discarded', live: null } : run);

/** Bars whose chip is showing. */
export const shownChips = (run: WaitRun): BarKey[] => Object.keys(run.chips).filter((b) => run.chips[b] === 'shown');

/** The run's rows in play order (only notes that were attempted). */
export const runRows = (run: WaitRun): NoteResult[] => run.notes.flatMap((n) => (run.results[n.noteKey] ? [run.results[n.noteKey]] : []));

// ---- re-attack guard ---------------------------------------------------------

/**
 * After a note resolves, the tone that resolved it must end before the next
 * target is evaluated: a silent gap of at least HOLD_GAP_MS, or the pitch
 * leaving the note. So one long tone never clears two same-pitch notes, and
 * the tail of the previous note never counts as a wrong attempt on the next.
 */
export type ReattackGuard = { readonly note: number; readonly lastOnT: number };

export const guardAfter = (resolvedNote: number, t: number): ReattackGuard => ({ note: resolvedNote, lastOnT: t });

/** Null once the frame re-attacks (feed that frame to the evaluator); else the guard, still holding. */
export function passGuard(guard: ReattackGuard, frame: Pick<PitchFrame, 't' | 'midi'>): ReattackGuard | null {
  const gapped = (frame.t - guard.lastOnT) * 1000 >= HOLD_GAP_MS;
  if (frame.midi === null) return gapped ? null : guard;
  if (Math.round(frame.midi) !== guard.note) return null;
  return gapped ? null : { note: guard.note, lastOnT: frame.t };
}

// ---- frame driver --------------------------------------------------------------

/** Everything a Wait run needs between frames: the run, the hold on the current note, the re-attack guard. */
export type WaitTracker = { readonly run: WaitRun; readonly held: HeldState; readonly guard: ReattackGuard | null };

export type WaitFrameOptions = { config: HeldOptions['config']; gateRms: number };

export type WaitFrameStep = {
  tracker: WaitTracker;
  /** The evaluator's signal for this frame; null while the re-attack guard holds or the run is over. */
  signal: HeldSignal | null;
  /** The current note resolved on this frame (the transport should advance). */
  advanced: boolean;
};

/** `guard` carries a guard across runs (a loop wrapping from B to A). */
export const startWaitTracker = (runId: string, notes: readonly ExpectedNote[], guard: ReattackGuard | null = null): WaitTracker => ({
  run: startWaitRun(runId, notes),
  held: initialHeldState(),
  guard,
});

/** One frame through the guard, the held evaluator and the run reducer. */
export function waitFrame(tracker: WaitTracker, frame: PitchFrame, opts: WaitFrameOptions): WaitFrameStep {
  const note = currentTarget(tracker.run);
  if (!note) return { tracker, signal: null, advanced: false };
  if (tracker.guard) {
    const guard = passGuard(tracker.guard, frame);
    if (guard) return { tracker: guard === tracker.guard ? tracker : { ...tracker, guard }, signal: null, advanced: false };
  }
  const step = evaluateHeld(tracker.held, frame, { target: note.midi, config: opts.config, gateRms: opts.gateRms });
  let run = tracker.run;
  if (step.attempt) run = recordAttempt(run, step.attempt);
  if (step.result) {
    run = resolveNote(run, step.result);
    return { tracker: { run, held: initialHeldState(), guard: guardAfter(step.result.note, frame.t) }, signal: step.signal, advanced: true };
  }
  return { tracker: { run, held: step.state, guard: null }, signal: step.signal, advanced: false };
}
