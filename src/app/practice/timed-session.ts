/**
 * Theo nhịp session (CAP-9, AD-14), modelled on the Wait session. It follows
 * the clocked transport in \`tempo\` mode: while playing it subscribes to pitch
 * frames (AD-3), aligns each one by the run's mic offset (\`core/timing.align\`,
 * the only place latency is compensated) and maps it to the beat axis with
 * \`transport.beatAt\`. The pure \`TempoRun\` reducer grades each note when its
 * window closes; results go to \`usePracticeStore\` at low rate, and the
 * cursor is never moved from here.
 *
 * Runs (AD-14):
 * - a run is one pass from play (or loop A) to the song end or loop B;
 * - a backward beat jump is a loop wrap: the pass finishes (saved, sheet
 *   closed) and the next pass starts with \`passNotes()\`;
 * - pause, stop, seek, a mode or a song change discard the run; a tempo
 *   change keeps it;
 * - after the song ends (\`ended\`) the session drains: frames keep coming
 *   until one passes the last note's end, or micOffsetMs + 250 ms, then what
 *   is left is graded and Results open.
 */
import { align } from '../../core/timing';
import type { PitchFrame } from '../../core/pitch';
import type { DeviceSettings, NoteKey } from '../../core/schemas';
import {
  discardTempoRun,
  finishTempoRun,
  runMetrics,
  startTempoRun,
  tempoFrame,
  tempoRows,
  type BeatFrame,
  type TempoRun,
  type TimedOptions,
} from '../../core/scoring';
import type { EngineTiming } from '../audio-engine';
import type { Transport, TransportState } from '../transport';
import type { PitchSource } from './held-session';
import { markLatencyHintShown, publishResults, type HintFlag, type TransportStoreLike } from './publish-results';
import type { SaveRun } from './save-run';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type PracticeState, type RunSnapshot } from './store';

/** After the song ends, wait at most micOffsetMs + this for the last frames. */
export const DRAIN_EXTRA_MS = 250;

const EPS = 1e-6;

export type TimedTransport = Pick<Transport, 'runNotes' | 'passNotes' | 'beatAt'>;

export type Timers = {
  set(fn: () => void, ms: number): unknown;
  clear(id: unknown): void;
};

export type TimedSessionDeps = {
  source: PitchSource;
  transport: TimedTransport;
  transportStore: TransportStoreLike;
  /** The run snapshot now, offsets included (AD-14). */
  snapshot: () => RunSnapshot;
  newRunId: () => string;
  saveRun: SaveRun;
  timers: Timers;
  /** The once-per-device "audio looks late" suggestion flag (story 17). */
  latencyHint?: HintFlag;
};

export type TimedSession = { dispose(): void };

/**
 * The run's mic offset: the calibrated \`device.micOffsetMs\`, else the
 * engine's outputLatency + baseLatency (0 where missing).
 */
export function micOffsetOf(device: Pick<DeviceSettings, 'micOffsetMs'>, timing: Pick<EngineTiming, 'outputLatencyS' | 'baseLatencyS'> | null): number {
  if (device.micOffsetMs !== null) return device.micOffsetMs;
  if (!timing) return 0;
  const s = (Number.isFinite(timing.outputLatencyS) ? timing.outputLatencyS : 0) + (Number.isFinite(timing.baseLatencyS) ? timing.baseLatencyS : 0);
  return Math.round(1000 * s * 10) / 10;
}

const set = (patch: Partial<PracticeState>) => usePracticeStore.setState(patch);

export function createTimedSession(deps: TimedSessionDeps): TimedSession {
  const { source, transport, transportStore, timers } = deps;
  let run: TempoRun | null = null;
  let snapshot: RunSnapshot | null = null;
  let unsubscribe: (() => void) | null = null;
  /** The last frame's beat in this pass (a smaller one means a loop wrap). */
  let lastBeat: number | null = null;
  /** A pass finished while playing: a stop opens its Results. */
  let pendingResults = false;
  /** The song ended; grading the last frames. */
  let draining = false;
  let drainTimer: unknown = null;

  // One tempo per run: the onset window and the on-time verdict both use the snapshot's.
  const opts = (): TimedOptions => ({ config: snapshot!.scoring, tempoPct: snapshot!.tempoPct });

  function publish(next: TempoRun, prev: TempoRun | null, extra: Partial<PracticeState> = {}): void {
    const patch: Partial<PracticeState> = { ...extra };
    if (!prev || next.results !== prev.results) patch.results = next.results;
    if (!prev || next.status !== prev.status) patch.status = next.status;
    if (Object.keys(patch).length > 0) set(patch);
  }

  /** `keepOffsets`: a loop pass keeps the previous pass's offsets, so the aligned beat never jumps. */
  function newRun(notes: TempoRun['notes'], keepOffsets: RunSnapshot['offsets'] | null = null): void {
    const next = deps.snapshot();
    snapshot = keepOffsets ? { ...next, offsets: keepOffsets } : next;
    run = startTempoRun(deps.newRunId(), notes);
    lastBeat = null;
    publish(run, null, { runId: run.runId, snapshot, noteKeys: run.notes.map((n): NoteKey => n.noteKey), live: null, chips: [] });
  }

  function finishRun(done: TempoRun, open: boolean): void {
    if (!snapshot) return;
    const rows = tempoRows(done);
    pendingResults = !open;
    const metrics = runMetrics(done.notes.length, rows, snapshot.tempoPct);
    publishResults(deps, { runId: done.runId, notes: done.notes, rows, metrics, snapshot }, open);
  }

  function stopListening(): void {
    unsubscribe?.();
    unsubscribe = null;
  }

  function clearDrain(): void {
    if (drainTimer !== null) timers.clear(drainTimer);
    drainTimer = null;
    draining = false;
  }

  /** Ends the drain: what is left is graded on what was heard. */
  function finishDrain(open: boolean): void {
    if (!draining) return;
    clearDrain();
    stopListening();
    if (!run || run.status !== 'running') return;
    const prev = run;
    run = finishTempoRun(run, opts());
    publish(run, prev);
    finishRun(run, open);
  }

  function step(frame: BeatFrame): void {
    if (!run || run.status !== 'running') return;
    const prev = run;
    run = tempoFrame(run, frame, opts());
    publish(run, prev);
    if (run.status !== 'finished') return;
    if (draining) {
      clearDrain();
      stopListening();
      finishRun(run, true);
    } else finishRun(run, false); // the loop changed under the run: saved, Results on stop
  }

  /** A backward beat jump: loop B → A. */
  function wrap(frame: BeatFrame): void {
    if (run && run.status === 'running') {
      const prev = run;
      const lastStart = run.notes.at(-1)?.startBeat ?? -Infinity;
      // A loop set mid-run never reached the run's later notes: that run is discarded.
      if (lastBeat !== null && lastBeat >= lastStart - EPS) {
        run = finishTempoRun(run, opts());
        publish(run, prev);
        finishRun(run, false);
      } else {
        run = discardTempoRun(run);
        publish(run, prev);
      }
    }
    newRun(transport.passNotes(), snapshot?.offsets ?? null);
    lastBeat = frame.beat;
    step(frame);
  }

  function onFrame(frame: PitchFrame): void {
    if (!run || !snapshot) return;
    const at = transport.beatAt(align(frame.t, snapshot.offsets.micOffsetMs));
    if (!at) return;
    const beatFrame: BeatFrame = { t: frame.t, beat: at.beat, msPerBeat: at.msPerBeat, midi: frame.midi };
    if (lastBeat !== null && at.beat < lastBeat - EPS && !draining) return wrap(beatFrame);
    lastBeat = Math.max(lastBeat ?? -Infinity, at.beat);
    step(beatFrame);
  }

  function start(): void {
    finishDrain(false);
    newRun(transport.runNotes());
    if (!unsubscribe) unsubscribe = source.pitch.subscribe(onFrame);
  }

  function startDrain(): void {
    if (!run || run.status !== 'running' || !snapshot) {
      stopListening();
      if (pendingResults) openPending();
      return;
    }
    draining = true;
    drainTimer = timers.set(() => {
      drainTimer = null;
      finishDrain(true);
    }, Math.max(0, snapshot.offsets.micOffsetMs) + DRAIN_EXTRA_MS);
  }

  function openPending(): void {
    pendingResults = false;
    if (usePracticeStore.getState().summary) {
      set({ sheetOpen: true });
      markLatencyHintShown(deps.latencyHint);
    }
  }

  /** Pause, stop or seek before the end: the run is discarded (its colouring stays until the next run). */
  function endRun(stopped: boolean): void {
    if (draining) return finishDrain(true);
    stopListening();
    if (run && run.status === 'running') {
      const prev = run;
      run = discardTempoRun(run);
      publish(run, prev);
    }
    if (stopped && pendingResults) openPending();
  }

  /** Mode or song change: everything goes, colouring included. */
  function clear(): void {
    clearDrain();
    stopListening();
    run = null;
    snapshot = null;
    lastBeat = null;
    pendingResults = false;
    usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  }

  function follow(s: TransportState, prev: TransportState | null): void {
    if (prev && (s.mode !== prev.mode || s.scoreId !== prev.scoreId)) clear();
    if (s.mode !== 'tempo') return;
    if (s.playing) {
      if (!prev || !prev.playing || s.mode !== prev.mode) start();
    } else if (s.ended) {
      if (!prev || !prev.ended) startDrain();
    } else endRun(!s.paused);
  }

  const off = transportStore.subscribe((s, prev) => {
    if (s.mode === prev.mode && s.scoreId === prev.scoreId && s.playing === prev.playing && s.paused === prev.paused && s.ended === prev.ended) return;
    follow(s, prev);
  });
  follow(transportStore.getState(), null);

  return {
    dispose() {
      off();
      if (transportStore.getState().mode === 'tempo') clear();
      else {
        clearDrain();
        stopListening();
      }
    },
  };
}
