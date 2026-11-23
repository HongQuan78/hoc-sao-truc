/**
 * `useTransportStore` (AD-7): the one position owner. Mutated only by the
 * transport actions in `./transport`; the sheet cursor and the transport bar
 * are read-only projections of it. Position updates are low-rate (a new
 * current note, or a whole-beat step), never every animation frame.
 */
import { create } from 'zustand';
import type { AppError } from '../../core/errors';
import type { TimelineBar } from '../../core/musicxml';
import type { NoteKey } from '../../core/schemas';
import { TEMPO_DEFAULT_PCT, type BarLoop } from '../../core/timing';

/**
 * Song modes (EXPERIENCE.md → Mode switch): Nghe (`listen`) plays the song on
 * the clock; Chờ (`wait`, story 8) has no clock — the position moves only
 * through `advance()`, `seek` and `step`, and `playing` means "listening".
 * Theo nhịp arrives in story 10.
 */
export type TransportMode = 'listen' | 'wait';

export type TransportState = {
  scoreId: string | null;
  /** The loaded song: its unrolled bars (for loop labels). */
  bars: TimelineBar[];
  songStatus: 'empty' | 'loading' | 'ready' | 'error';
  /** Quarter beats on the unrolled axis (coarse while playing). */
  positionBeat: number;
  currentNoteKey: NoteKey | null;
  /** 25–150 in 5% steps; session-only, reset to 100 when a song opens. */
  tempoPct: number;
  /** A whole-bar loop by timeline index, A ≤ B. */
  loop: BarLoop | null;
  /** Loop point A set, waiting for B (timeline index). */
  loopA: number | null;
  mode: TransportMode;
  playing: boolean;
  /** Stopped by pause (resume has no count-in), as opposed to stopped. */
  paused: boolean;
  /** Play was pressed; the context / samples are getting ready. */
  preparing: boolean;
  countingIn: boolean;
  metronome: boolean;
  /** The audio context was interrupted while playing; a tap resumes. */
  interrupted: boolean;
  error: AppError | null;
};

export const INITIAL_TRANSPORT_STATE: TransportState = {
  scoreId: null,
  bars: [],
  songStatus: 'empty',
  positionBeat: 0,
  currentNoteKey: null,
  tempoPct: TEMPO_DEFAULT_PCT,
  loop: null,
  loopA: null,
  mode: 'listen',
  playing: false,
  paused: false,
  preparing: false,
  countingIn: false,
  metronome: false,
  interrupted: false,
  error: null,
};

export const useTransportStore = create<TransportState>()(() => ({ ...INITIAL_TRANSPORT_STATE }));
