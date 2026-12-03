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
import { secondsPerBeat } from '../../core/timing';
import { engine } from '../audio-engine';
import { recordErrorCode } from '../error-boundary/diagnostics';
import type { TapPattern } from '../practice/tap-session';
import { sampleUrls } from '../transport/samples';

/** Gap between notes of a played sequence, and each note's length (s). */
const NOTE_S = 0.7;
/** Lead time before the first scheduled sound (s). */
const LEAD_S = 0.15;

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
  playNotes(midis: readonly number[]): Promise<Result<void, AppError>>;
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
let loading: Promise<Result<Voices, AppError>> | null = null;
let lease: (() => void) | null = null;
let ctxTime: (() => number) | null = null;

function loadVoices(): Promise<Result<Voices, AppError>> {
  const pending = engine.startOutput(); // inside the gesture (AD-2)
  if (!lease) lease = engine.holdOutput();
  if (voices) return pending.then((r) => (r.ok ? ok(voices as Voices) : r));
  if (!loading) {
    // A failed chunk import or voice creation resolves to an Err (never a
    // rejection) and resets `loading`, so the next gesture can try again.
    const attempt: Promise<Result<Voices, AppError>> = (async () => {
      try {
        const r = await pending;
        if (!r.ok) return r;
        const ctx = r.value;
        ctxTime = () => ctx.currentTime;
        const { createVoices } = await import('../../adapters/audio/voices');
        const v = await createVoices(ctx, sampleUrls());
        if (v.ok) voices = v.value;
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
  async playNotes(midis) {
    const r = await loadVoices();
    if (!r.ok) return r;
    // A replay never overlaps the previous sequence.
    r.value.stopAll();
    const start = clock() + LEAD_S;
    midis.forEach((m, i) => r.value.playNote(m, start + i * NOTE_S, NOTE_S * 0.9));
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
