/**
 * The finished-run path both sessions share (CAP-10, AD-14): the Results are
 * published to `usePracticeStore` as `summary` (and the sheet opened when
 * `open`), then the run is saved; the verdict and any save error are merged
 * in when the save lands.
 */
import type { ExpectedNote, NoteResult } from '../../core/schemas';
import { mostMissedBars, type RunMetrics } from '../../core/scoring';
import { looksLate } from '../../core/timing';
import type { TransportState } from '../transport';
import type { SaveRun } from './save-run';
import { usePracticeStore, type PracticeState, type RunSnapshot, type RunSummary } from './store';

/** The transport store (zustand's `getState` / `subscribe`). */
export type TransportStoreLike = {
  getState(): TransportState;
  subscribe(fn: (state: TransportState, prev: TransportState) => void): () => void;
};

/** A once-per-device hint flag in `DeviceSettings` (headphone hint, latency hint). */
export type HintFlag = { seen(): boolean; markSeen(): void };

export type PublishDeps = {
  transportStore: TransportStoreLike;
  saveRun: SaveRun;
  /** `DeviceSettings.latencyHintSeen`: written when the suggestion is shown (story 17). */
  latencyHint?: HintFlag;
};

/**
 * A finished Theo nhịp pass looks consistently late (core/timing.looksLate)
 * and the suggestion was never shown on this device.
 */
export function wantsLatencyHint(flag: HintFlag | undefined, snapshot: RunSnapshot, rows: readonly NoteResult[]): boolean {
  return snapshot.mode === 'tempo' && !!flag && !flag.seen() && looksLate(rows.map((r) => r.onsetMs));
}

/** The Results sheet is now showing `summary`: a latency suggestion in it is marked seen, once. */
export function markLatencyHintShown(flag: HintFlag | undefined): void {
  const summary = usePracticeStore.getState().summary;
  if (summary?.latencyHint && flag && !flag.seen()) flag.markSeen();
}

export type FinishedPass = {
  runId: string;
  notes: readonly ExpectedNote[];
  rows: NoteResult[];
  metrics: RunMetrics;
  snapshot: RunSnapshot;
};

const set = (patch: Partial<PracticeState>) => usePracticeStore.setState(patch);

export function publishResults(deps: PublishDeps, pass: FinishedPass, open: boolean): void {
  const { runId, notes, rows, metrics, snapshot } = pass;
  const scoreId = deps.transportStore.getState().scoreId;
  const summary: RunSummary = {
    runId,
    mode: snapshot.mode,
    metrics,
    bars: mostMissedBars(notes, rows),
    abSection: snapshot.abSection,
    verdict: null,
    notSaved: null,
    saveError: null,
  };
  if (wantsLatencyHint(deps.latencyHint, snapshot, rows)) summary.latencyHint = true;
  set(open ? { summary, sheetOpen: true } : { summary });
  // Shown now; a loop pass's Results open later (on stop), and are marked then.
  if (open) markLatencyHintShown(deps.latencyHint);
  if (!scoreId) return;
  void deps.saveRun({ runId, scoreId, notes, rows, snapshot, metrics }).then((outcome) => {
    const state = usePracticeStore.getState();
    // Ignore a save that lands after the song or mode changed (the store was cleared).
    if (deps.transportStore.getState().scoreId !== scoreId) return;
    const patch: Partial<PracticeState> = {};
    if (outcome.saved) patch.historyVersion = state.historyVersion + 1;
    if (state.summary?.runId === runId) patch.summary = { ...state.summary, verdict: outcome.verdict, notSaved: outcome.notSaved, saveError: outcome.error };
    if (Object.keys(patch).length > 0) set(patch);
  });
}
