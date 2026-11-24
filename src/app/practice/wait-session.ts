/**
 * Wait-mode session (CAP-8, AD-14), built on `createHeldSession`'s pattern:
 * frames reach it only through `source.pitch.subscribe` (AD-3) and are run
 * through the pure `waitFrame` driver against the transport's current note.
 * On correct / offpitch it calls `transport.advance()`; everything else the
 * UI needs is published, at low rate, to `usePracticeStore`.
 *
 * It follows the transport store: listening (`playing` in `wait` mode)
 * subscribes to frames, a pause keeps the run, and a stop, seek or mode
 * switch ends it (an unfinished run is discarded). Reaching loop B wraps to
 * A and starts a new run, which clears the colouring.
 *
 * Every *finished* run (song end, loop B) is saved through `saveRun` and its
 * Results published as `summary`. The Results sheet opens only when
 * listening ends: at the song end, or on a stop after at least one finished
 * loop pass (showing the last one). A loop keeps drilling uninterrupted.
 */
import type { PitchFrame } from '../../core/pitch';
import type { NoteKey } from '../../core/schemas';
import {
  discardRun,
  mostMissedBars,
  runMetrics,
  runRows,
  dismissChip as dismissRunChip,
  shownChips,
  startWaitTracker,
  waitFrame,
  type BarKey,
  type WaitRun,
  type WaitTracker,
} from '../../core/scoring';
import type { Transport, TransportState } from '../transport';
import type { PitchSource } from './held-session';
import type { SaveRun } from './save-run';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type ChipBar, type PracticeState, type RunSnapshot, type RunSummary } from './store';

export type WaitTransport = Pick<Transport, 'advance' | 'runNotes'>;

/** The transport store (zustand's `getState` / `subscribe`). */
export type TransportStoreLike = {
  getState(): TransportState;
  subscribe(fn: (state: TransportState, prev: TransportState) => void): () => void;
};

export type WaitSessionDeps = {
  source: PitchSource;
  transport: WaitTransport;
  transportStore: TransportStoreLike;
  /** `{ profile, ScoringConfig, transpose, tempoPct, abSection }` now (AD-14). */
  snapshot: () => RunSnapshot;
  newRunId: () => string;
  /** Stores a finished run; resolves with the verdict and any save error (never rejects). */
  saveRun: SaveRun;
};

export type WaitSession = {
  /** Hides a bar's chip for the rest of the run. */
  dismissChip(bar: BarKey): void;
  /** Esc / ✕ on the Results sheet: the colouring stays. */
  closeResults(): void;
  dispose(): void;
};

const set = (patch: Partial<PracticeState>) => usePracticeStore.setState(patch);

function chipsOf(run: WaitRun): ChipBar[] {
  return shownChips(run).map((bar) => {
    const note = run.notes.find((n) => `${n.measureIndex}:${n.passIndex}` === bar);
    return { bar, measureIndex: note?.measureIndex ?? 0, measureLabel: note?.measureLabel ?? '' };
  });
}

export function createWaitSession(deps: WaitSessionDeps): WaitSession {
  const { source, transport, transportStore } = deps;
  let tracker: WaitTracker | null = null;
  let snapshot: RunSnapshot | null = null;
  let unsubscribe: (() => void) | null = null;
  /** A loop pass finished since listening started: a stop opens its Results. */
  let pendingResults = false;

  /** Publishes what changed in the run (results, live attempt, chips, status). */
  function publish(run: WaitRun, prev: WaitRun | null, extra: Partial<PracticeState> = {}): void {
    const patch: Partial<PracticeState> = { ...extra };
    if (!prev || run.results !== prev.results) patch.results = run.results;
    if (!prev || run.live !== prev.live) patch.live = run.live;
    if (!prev || run.chips !== prev.chips) patch.chips = chipsOf(run);
    if (!prev || run.status !== prev.status) patch.status = run.status;
    if (Object.keys(patch).length > 0) set(patch);
  }

  function newRun(guard: WaitTracker['guard'] = null): void {
    snapshot = deps.snapshot();
    tracker = startWaitTracker(deps.newRunId(), transport.runNotes(), guard);
    // One write: the new runId never shows with the previous run's status or rows.
    publish(tracker.run, null, {
      runId: tracker.run.runId,
      snapshot,
      noteKeys: tracker.run.notes.map((n): NoteKey => n.noteKey),
      micError: null,
    });
  }

  /** Publishes a finished run's Results and saves it; `open` shows the sheet now (song end). */
  function finishRun(run: WaitRun, open: boolean): void {
    const snap = snapshot;
    const scoreId = transportStore.getState().scoreId;
    if (!snap) return;
    const rows = runRows(run);
    const metrics = runMetrics(run.notes.length, rows);
    const summary: RunSummary = {
      runId: run.runId,
      metrics,
      bars: mostMissedBars(run.notes, rows),
      abSection: snap.abSection,
      verdict: null,
      saveError: null,
    };
    pendingResults = !open;
    set(open ? { summary, sheetOpen: true } : { summary });
    if (!scoreId) return;
    void deps.saveRun({ runId: run.runId, scoreId, notes: run.notes, rows, snapshot: snap, metrics }).then((outcome) => {
      const state = usePracticeStore.getState();
      // Ignore a save that lands after the song or mode changed (the store was cleared).
      if (transportStore.getState().scoreId !== scoreId) return;
      const patch: Partial<PracticeState> = {};
      if (outcome.saved) patch.historyVersion = state.historyVersion + 1;
      if (state.summary?.runId === run.runId) patch.summary = { ...state.summary, verdict: outcome.verdict, saveError: outcome.error };
      if (Object.keys(patch).length > 0) set(patch);
    });
  }

  function onFrame(frame: PitchFrame): void {
    if (!tracker || !snapshot) return;
    const prev = tracker.run;
    const step = waitFrame(tracker, frame, { config: snapshot.scoring, gateRms: source.config.gateRms });
    tracker = step.tracker;
    if (!step.advanced) {
      publish(tracker.run, prev);
      return;
    }
    const outcome = transport.advance();
    const finished = tracker.run.status === 'finished';
    if (outcome === 'wrapped' || outcome === 'ended') {
      // The transport is at B or the song end: this run is over (finished, or cut short by a loop change).
      const done = finished ? tracker.run : discardRun(tracker.run);
      publish(done, prev);
      if (finished) finishRun(done, outcome === 'ended');
      if (outcome === 'wrapped') newRun(tracker.guard);
      else {
        tracker = { ...tracker, run: done };
        stopListening();
      }
      return;
    }
    if (finished) {
      // The loop changed under the run: keep listening from here with a new run.
      publish(tracker.run, prev);
      finishRun(tracker.run, false);
      newRun(tracker.guard);
      return;
    }
    publish(tracker.run, prev);
  }

  function startListening(): void {
    if (!tracker || tracker.run.status !== 'running') {
      pendingResults = false;
      newRun();
    }
    if (unsubscribe) return;
    unsubscribe = source.pitch.subscribe(onFrame);
  }

  function stopListening(): void {
    unsubscribe?.();
    unsubscribe = null;
  }

  /** Stop / seek: an unfinished run is discarded (its colouring stays until the next run). */
  function endRun(): void {
    stopListening();
    if (tracker && tracker.run.status === 'running') {
      const prev = tracker.run;
      tracker = { ...tracker, run: discardRun(tracker.run) };
      publish(tracker.run, prev);
    }
    // A stop after a finished loop pass: listening is over, show the last pass.
    if (pendingResults) {
      pendingResults = false;
      if (usePracticeStore.getState().summary) set({ sheetOpen: true });
    }
  }

  /** Mode or song change: everything goes, colouring included. */
  function clear(): void {
    stopListening();
    tracker = null;
    snapshot = null;
    pendingResults = false;
    usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  }

  function follow(s: TransportState, prev: TransportState | null): void {
    if (prev && (s.mode !== prev.mode || s.scoreId !== prev.scoreId)) clear();
    if (s.mode !== 'wait') return;
    if (s.playing) startListening();
    else if (s.paused) stopListening();
    else endRun();
  }

  const off = transportStore.subscribe((s, prev) => {
    if (s.mode === prev.mode && s.scoreId === prev.scoreId && s.playing === prev.playing && s.paused === prev.paused) return;
    follow(s, prev);
  });
  follow(transportStore.getState(), null);

  return {
    dismissChip(bar) {
      if (!tracker) return;
      const prev = tracker.run;
      tracker = { ...tracker, run: dismissRunChip(tracker.run, bar) };
      publish(tracker.run, prev);
    },
    closeResults() {
      if (usePracticeStore.getState().sheetOpen) set({ sheetOpen: false });
    },
    dispose() {
      off();
      clear();
    },
  };
}
