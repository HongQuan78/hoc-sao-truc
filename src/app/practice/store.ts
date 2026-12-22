/**
 * `usePracticeStore` (AD-3, AD-14): the low-rate facts of the Chờ or Theo nhịp run for
 * the sheet colouring, the mic card, the chips and the live region. Written
 * only by app/practice, on result changes and advances —
 * never per frame. Rows have the `NoteResult` shape, so a finished run is
 * saved as is; its Results (CAP-10) are published here as `summary`.
 */
import { create } from 'zustand';
import type { AppError } from '../../core/errors';
import type { AbSection, InstrumentProfile, NoteKey, NoteResult, PracticeMode } from '../../core/schemas';
import type { BarKey, MissedBar, RunMetrics, ScoringConfig, Verdict, WaitLive } from '../../core/scoring';

/** `idle`: no run yet (or cleared by a mode or song change). */
export type PracticeRunStatus = 'idle' | 'running' | 'finished' | 'discarded';

/** Captured when a run starts (AD-14), latency offsets included. */
export type RunSnapshot = {
  mode: PracticeMode;
  profile: InstrumentProfile | null;
  scoring: ScoringConfig;
  transpose: number;
  tempoPct: number;
  /** The loop bars' measureIndex range when the run started; null without a loop (AD-14). */
  abSection: AbSection | null;
  /**
   * micOffsetMs = DeviceSettings.micOffsetMs, else outputLatency + baseLatency
   * when the run started; applied only through `core/timing.align`.
   */
  offsets: { micOffsetMs: number; tapOffsetMs: number };
};

/** The Results of the last finished run (CAP-10). */
export type RunSummary = {
  runId: string;
  mode: PracticeMode;
  metrics: RunMetrics;
  /** Most-missed bars, best first (at most 3). */
  bars: readonly MissedBar[];
  abSection: AbSection | null;
  /** Null while the save (and the history lookup) is pending, when history could not be read, or for a guest. */
  verdict: Verdict | null;
  /** `guest`: nobody is signed in, so the run was not saved; Results say so and offer signing up. */
  notSaved: 'guest' | null;
  /** Saving failed: Results still show, with an ErrorNotice. */
  saveError: AppError | null;
  /** A Theo nhịp run that looks consistently late, first time on this device: Results suggest calibrating (story 17). */
  latencyHint?: boolean;
};

/** A bar showing the "Thử chậm hơn?" chip. */
export type ChipBar = { bar: BarKey; measureIndex: number; measureLabel: string };

export type PracticeState = {
  runId: string | null;
  status: PracticeRunStatus;
  snapshot: RunSnapshot | null;
  /** First attempt per note of the current (or last) run. */
  results: Readonly<Record<NoteKey, NoteResult>>;
  /** The run's notes, in play order (for summaries and bar announcements). */
  noteKeys: readonly NoteKey[];
  /** The latest wrong / octave attempt on the current note. */
  live: WaitLive | null;
  chips: readonly ChipBar[];
  /** Opening the mic failed (denied, no device…): the mic card shows it. */
  micError: AppError | null;
  /** The last finished run's Results; replaced by every finished pass. */
  summary: RunSummary | null;
  /** The Results sheet is open (song end, or a stop after a finished loop pass). */
  sheetOpen: boolean;
  /** Bumped after each saved session, so the history list reloads. */
  historyVersion: number;
  /** The Theo nhịp headphone hint is showing (first Theo nhịp play on this device). */
  headphoneHint: boolean;
};

export const INITIAL_PRACTICE_STATE: PracticeState = {
  runId: null,
  status: 'idle',
  snapshot: null,
  results: {},
  noteKeys: [],
  live: null,
  chips: [],
  micError: null,
  summary: null,
  sheetOpen: false,
  historyVersion: 0,
  headphoneHint: false,
};

export const usePracticeStore = create<PracticeState>()(() => ({ ...INITIAL_PRACTICE_STATE }));
