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
 * Theo nhịp (`tempo`, story 10) plays like Nghe while app/practice grades
 * the learner; every play from stop or pause has a one-bar count-in whose
 * clicks always sound, and a seek stops playback.
 */
export type TransportMode = 'listen' | 'wait' | 'tempo';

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
  /**
   * Read-only, for the count-in pill: the count-in beat sounding (1-based; 0
   * when not counting in), the count-in bar's beats and its tempo (whole BPM
   * at the current %). Updated once per beat, never per frame.
   */
  countInBeat: number;
  countInBeats: number;
  countInBpm: number;
  /** Read-only: the pass through the A–B loop in this run (1 = the first pass; 0 = no loop run). */
  loopPass: number;
  metronome: boolean;
  /** Flute samples sound in Theo nhịp (off after "Chỉ dùng máy đếm nhịp"); session-only. */
  flute: boolean;
  /** The last run reached the song end by itself; cleared by play, stop, seek and load. */
  ended: boolean;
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
  countInBeat: 0,
  countInBeats: 0,
  countInBpm: 0,
  loopPass: 0,
  metronome: false,
  flute: true,
  ended: false,
  interrupted: false,
  error: null,
};

export const useTransportStore = create<TransportState>()(() => ({ ...INITIAL_TRANSPORT_STATE }));
