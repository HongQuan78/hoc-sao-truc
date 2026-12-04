/**
 * Lesson sound (CAP-12): flute notes for tappable staff notes and Nghe & nhận,
 * plus the click / count-in scheduler and the clock Gõ nhịp taps are stamped
 * with. It uses the engine's one AudioContext (AD-2) and the Tone voices,
 * which are imported lazily here, so Tone.js loads only on lesson routes
 * (AD-10). Features call this module; they never touch adapters.
 */
import type { Voices } from '../../adapters/audio/voices';
import { appError, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { LISTEN_DEFAULT_BPM } from '../../core/schemas';
import { secondsPerBeat } from '../../core/timing';
import { engine } from '../audio-engine';
import { recordErrorCode } from '../error-boundary/diagnostics';
import type { TapPattern } from '../practice/tap-session';
import { sampleUrls } from '../transport/samples';

/** Slot of each note of an untimed sequence (s). */
const NOTE_S = 0.7;
/** A detached note sounds for this share of its slot, leaving a clear gap. */
const DETACHED = 0.9;
/** A legato (luyến) note overlaps the next by this much (s), so there is no gap. */
const LEGATO_OVERLAP_S = 0.04;
/** Lead time before the first scheduled sound (s). */
const LEAD_S = 0.15;

/** How a played sequence is timed: per-slot beats at `bpm`, and whether notes run into each other. */
export type NoteTiming = {
  /** Length of each slot in beats (one per note or rest); without it every slot is 0.7 s. */
  beats?: readonly number[];
  /** Tempo of `beats` (default 80). */
  bpm?: number;
  /** Luyến: each note lasts its full slot plus a short overlap; otherwise 90% of the slot. */
  legato?: boolean;
};

export type ScheduledNote = { midi: number; at: number; dur: number };

/**
 * Pure schedule of a sequence from `start` (s): rests (`null`) are silent
 * slots, a legato note overlaps the next slot slightly, a detached one stops
 * at 90% of its slot.
 */
export function scheduleNotes(midis: readonly (number | null)[], start: number, timing: NoteTiming = {}): ScheduledNote[] {
  const spb = 60 / (timing.bpm ?? LISTEN_DEFAULT_BPM);
  const out: ScheduledNote[] = [];
  let at = start;
  midis.forEach((m, i) => {
    const slot = timing.beats ? timing.beats[i] * spb : NOTE_S;
    if (m !== null) out.push({ midi: m, at, dur: timing.legato ? slot + LEGATO_OVERLAP_S : slot * DETACHED });
    at += slot;
  });
  return out;
}

export type PatternRun = {
  /** Clock time (s) of the first tapped bar's downbeat, after the count-in. */
  t0: number;
  stop(): void;
};

export type LessonAudio = {
  /**
   * Plays written-to-sounding notes in sequence. Call from a user gesture:
   * the context is created or resumed synchronously here (AD-2).
   */
  playNotes(midis: readonly (number | null)[], timing?: NoteTiming): Promise<Result<void, AppError>>;
  /**
   * One count-in bar then `bars` bars of clicks; `onBeat` fires on every beat
   * (count-in included, `index` < 0 during it) for the visual pulse. Call from
   * a user gesture. Clicks are silent if sound fails; the pulse still runs.
   */
  startPattern(pattern: Pick<TapPattern, 'bpm' | 'beatsPerBar' | 'bars'>, onBeat: (index: number, accent: boolean) => void): Promise<PatternRun>;
  /** The clock taps are stamped with (s): the AudioContext time once it exists. */
  now(): number;
  /** Silences everything and releases the playback lease (leaving a lesson). */
  release(): void;
};

let voices: Voices | null = null;
/** The context `voices` were built on; a different one from startOutput means rebuild. */
let voicesCtx: BaseAudioContext | null = null;
let loading: Promise<Result<Voices, AppError>> | null = null;
let lease: (() => void) | null = null;
let ctxTime: (() => number) | null = null;

function loadVoices(): Promise<Result<Voices, AppError>> {
  const pending = engine.startOutput(); // inside the gesture (AD-2)
  if (!lease) lease = engine.holdOutput();
  if (!loading) {
    // A failed chunk import or voice creation resolves to an Err (never a
    // rejection) and resets `loading`, so the next gesture can try again.
    const attempt: Promise<Result<Voices, AppError>> = (async () => {
      try {
        const r = await pending;
        if (!r.ok) return r;
        const ctx = r.value;
        ctxTime = () => ctx.currentTime;
        if (voices && voicesCtx === ctx) return ok(voices);
        // The engine replaced its context: voices on the old one would be silent.
        if (voices) {
          voices.dispose();
          voices = null;
          voicesCtx = null;
        }
        const { createVoices } = await import('../../adapters/audio/voices');
        const v = await createVoices(ctx, sampleUrls());
        if (v.ok) {
          voices = v.value;
          voicesCtx = ctx;
        }
        return v;
      } catch (e) {
        return err(appError('playback.samples', `voices: ${String(e)}`));
      } finally {
        loading = null;
      }
    })();
    loading = attempt;
    void attempt.then((r) => {
      if (!r.ok) recordErrorCode(r.error.code);
    });
    return attempt;
  }
  return loading;
}

const clock = (): number => ctxTime?.() ?? performance.now() / 1000;

export const lessonAudio: LessonAudio = {
  async playNotes(midis, timing) {
    const r = await loadVoices();
    if (!r.ok) return r;
    // A replay never overlaps the previous sequence.
    r.value.stopAll();
    for (const n of scheduleNotes(midis, clock() + LEAD_S, timing)) r.value.playNote(n.midi, n.at, n.dur);
    return ok(undefined);
  },

  async startPattern(pattern, onBeat) {
    const r = await loadVoices();
    const spb = secondsPerBeat(pattern.bpm, 100);
    const start = clock() + LEAD_S;
    const total = pattern.beatsPerBar * (pattern.bars + 1);
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let k = 0; k < total; k++) {
      const at = start + k * spb;
      const accent = k % pattern.beatsPerBar === 0;
      if (r.ok) r.value.click(at, accent);
      const index = k - pattern.beatsPerBar;
      timers.push(setTimeout(() => onBeat(index, accent), Math.max(0, (at - clock()) * 1000)));
    }
    return {
      t0: start + pattern.beatsPerBar * spb,
      stop() {
        timers.forEach(clearTimeout);
        voices?.stopAll();
      },
    };
  },

  now: clock,

  release() {
    voices?.stopAll();
    lease?.();
    lease = null;
  },
};
