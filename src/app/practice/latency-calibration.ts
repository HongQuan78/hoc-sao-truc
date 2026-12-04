/**
 * Latency calibration (CAP-13, story 17): one tap-along over the lesson
 * click scheduler sets both device offsets (decision Option A). Four
 * lead-in clicks, then eight counted clicks at 100 BPM; each tap is stamped
 * with the lesson-audio clock. The run ends 250 ms after the last click and
 * the pure `core/timing.calibrateTaps` decides: a valid run writes
 * `device.micOffsetMs` and `device.tapOffsetMs`, anything else asks for
 * another try and writes nothing. Cancel (or leaving Settings) stops the
 * clicks and writes nothing; the audio lease is always released.
 *
 * Calibration only measures; compensation stays in `core/timing.align()`.
 */
import { create } from 'zustand';
import type { AppError } from '../../core/errors';
import type { Result } from '../../core/result';
import { CALIBRATION_CLICKS, CALIBRATION_MATCH_MS, CALIBRATION_PATTERN, calibrateTaps, matchTaps, secondsPerBeat } from '../../core/timing';
import { engine, type EngineTiming } from '../audio-engine';
import { useSettingsStore } from '../stores/settings-store';
import { lessonAudio, type LessonAudio, type PatternRun } from '../theory/lesson-audio';
import { micOffsetOf, type Timers } from './timed-session';

export type CalibrationPhase =
  | { kind: 'idle' }
  /** `taps`: the counted clicks matched so far (lead-in and extra taps excluded). */
  | { kind: 'running'; taps: number }
  | { kind: 'result'; tapOffsetMs: number; micOffsetMs: number }
  | { kind: 'retry'; reason: 'tooFew' | 'uneven' };

export type CalibrationState = {
  phase: CalibrationPhase;
  /** The pulse of the click sounding now (index < 0 in the lead-in), for the pad. */
  beat: { index: number; accent: boolean } | null;
  /** Saving the offsets failed: the card shows it. */
  error: AppError | null;
  /** Results' "Hiệu chỉnh" asked Settings to open the Độ trễ panel. */
  openRequested: boolean;
};

export const INITIAL_CALIBRATION_STATE: CalibrationState = { phase: { kind: 'idle' }, beat: null, error: null, openRequested: false };

export const useCalibrationStore = create<CalibrationState>()(() => ({ ...INITIAL_CALIBRATION_STATE }));

export type CalibrationOffsets = { micOffsetMs: number; tapOffsetMs: number };

export type LatencyCalibrationDeps = {
  audio: Pick<LessonAudio, 'startPattern' | 'now' | 'release'>;
  timing: () => Pick<EngineTiming, 'inputLatencyS'> | null;
  timers: Timers;
  /** Writes both offsets (through `useSettingsStore.update`). */
  save: (offsets: CalibrationOffsets) => Promise<Result<unknown, AppError>>;
};

export type LatencyCalibration = {
  /** Gesture ("Bắt đầu" / "Thử lại"): starts the clicks. Ignored while a run is going. */
  start(): Promise<void>;
  /** Gesture: stamps a tap with the lesson-audio clock. Ignored outside a run. */
  tap(): void;
  /** Stops the clicks, writes nothing, back to idle. */
  cancel(): void;
  /** Results' "Hiệu chỉnh": the Độ trễ card opens its panel when it mounts. */
  requestOpen(): void;
  /** The card took the request: true when there was one. */
  consumeOpen(): boolean;
};

const set = (patch: Partial<CalibrationState>) => useCalibrationStore.setState(patch);
const isRunning = () => useCalibrationStore.getState().phase.kind === 'running';

export function createLatencyCalibration(deps: LatencyCalibrationDeps): LatencyCalibration {
  const { audio, timers } = deps;
  /** Bumped by every start and cancel, so a stale startPattern or timer never acts. */
  let token = 0;
  let run: PatternRun | null = null;
  let clicks: number[] = [];
  let taps: number[] = [];
  let endTimer: unknown = null;

  function stopClicks(): void {
    if (endTimer !== null) timers.clear(endTimer);
    endTimer = null;
    run?.stop();
    run = null;
    audio.release();
  }

  async function finish(my: number): Promise<void> {
    if (my !== token) return;
    endTimer = null;
    stopClicks();
    const r = calibrateTaps(clicks, taps, deps.timing()?.inputLatencyS);
    if (!r.ok) {
      set({ phase: { kind: 'retry', reason: r.reason }, beat: null });
      return;
    }
    const offsets = { micOffsetMs: r.micOffsetMs, tapOffsetMs: r.tapOffsetMs };
    const saved = await deps.save(offsets);
    if (my !== token) return;
    set(saved.ok ? { phase: { kind: 'result', ...offsets }, beat: null, error: null } : { phase: { kind: 'idle' }, beat: null, error: saved.error });
  }

  return {
    async start() {
      if (isRunning()) return;
      const my = ++token;
      clicks = [];
      taps = [];
      set({ phase: { kind: 'running', taps: 0 }, beat: null, error: null });
      let r: PatternRun;
      try {
        r = await audio.startPattern(CALIBRATION_PATTERN, (index, accent) => {
          if (my === token) set({ beat: { index, accent } });
        });
      } catch {
        if (my === token) {
          audio.release();
          set({ phase: { kind: 'idle' }, beat: null });
        }
        return;
      }
      if (my !== token) {
        r.stop();
        return;
      }
      run = r;
      const spb = secondsPerBeat(CALIBRATION_PATTERN.bpm, 100);
      clicks = Array.from({ length: CALIBRATION_CLICKS }, (_, k) => r.t0 + k * spb);
      const endS = clicks[clicks.length - 1] + CALIBRATION_MATCH_MS / 1000;
      endTimer = timers.set(() => void finish(my), Math.max(0, (endS - audio.now()) * 1000));
    },

    tap() {
      if (!isRunning()) return;
      taps.push(audio.now());
      if (clicks.length === 0) return; // still in the lead-in: never matched
      const n = matchTaps(clicks, taps).length;
      const phase = useCalibrationStore.getState().phase;
      if (phase.kind === 'running' && phase.taps !== n) set({ phase: { kind: 'running', taps: n } });
    },

    cancel() {
      token++;
      const wasRunning = isRunning();
      if (run || endTimer !== null || wasRunning) stopClicks();
      clicks = [];
      taps = [];
      set({ phase: { kind: 'idle' }, beat: null, error: null });
    },

    requestOpen() {
      set({ openRequested: true });
    },

    consumeOpen() {
      if (!useCalibrationStore.getState().openRequested) return false;
      set({ openRequested: false });
      return true;
    },
  };
}

/** The mic offset a Theo nhịp run would use now without calibration (outputLatency + baseLatency), or null before the context exists. */
export function defaultMicOffsetMs(): number | null {
  const timing = engine.timing();
  return timing ? Math.round(micOffsetOf({ micOffsetMs: null }, timing)) : null;
}

/** The app's calibration controller: lesson-audio clicks, the engine's input latency, Settings writes. */
export const latencyCalibration: LatencyCalibration = createLatencyCalibration({
  audio: lessonAudio,
  timing: () => engine.timing(),
  timers: {
    set: (fn, ms) => globalThis.setTimeout(fn, ms),
    clear: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  },
  save: (offsets) => {
    const { settings, update } = useSettingsStore.getState();
    return update({ device: { ...settings.device, ...offsets } });
  },
});
