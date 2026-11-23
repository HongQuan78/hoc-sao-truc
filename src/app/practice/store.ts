/**
 * `usePracticeStore` (AD-3, AD-14): the low-rate facts of the Wait run for
 * the sheet colouring, the mic card, the chips and the live region. Written
 * only by app/practice, on result changes and advances —
 * never per frame. Rows have the `NoteResult` shape so story 9 can save a
 * finished run as is.
 */
import { create } from 'zustand';
import type { AppError } from '../../core/errors';
import type { InstrumentProfile, NoteKey, NoteResult } from '../../core/schemas';
import type { BarKey, ScoringConfig, WaitLive } from '../../core/scoring';

/** `idle`: no run yet (or cleared by a mode or song change). */
export type PracticeRunStatus = 'idle' | 'running' | 'finished' | 'discarded';

/** Captured when a run starts (AD-14). Offsets arrive with Theo nhịp (story 10). */
export type RunSnapshot = {
  profile: InstrumentProfile | null;
  scoring: ScoringConfig;
  transpose: number;
  tempoPct: number;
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
};

export const usePracticeStore = create<PracticeState>()(() => ({ ...INITIAL_PRACTICE_STATE }));
