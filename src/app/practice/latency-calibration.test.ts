import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appError } from '../../core/errors';
import { err, ok } from '../../core/result';
import type { PatternRun } from '../theory/lesson-audio';
import { createLatencyCalibration, INITIAL_CALIBRATION_STATE, useCalibrationStore, type CalibrationOffsets } from './latency-calibration';

/** 4 lead-in + 8 counted clicks at 100 BPM; t0 = the first counted click. */
const T0 = 20;
const SPB = 0.6;

function harness(opts: { inputLatencyS?: number | null; saveFails?: boolean; startFails?: boolean } = {}) {
  const clock = { now: T0 - 4 * SPB - 0.15 };
  const timers = new Map<number, { at: number; fn: () => void }>();
  let nextId = 1;
  const stop = vi.fn();
  let resolveStart: ((r: PatternRun) => void) | null = null;
  const audio = {
    startPattern: vi.fn(
      () =>
        new Promise<PatternRun>((resolve, reject) => {
          if (opts.startFails) reject(new Error('no audio'));
          else resolveStart = resolve;
        }),
    ),
    now: () => clock.now,
    release: vi.fn(),
  };
  const save = vi.fn(async (_o: CalibrationOffsets) => (opts.saveFails ? err(appError('storage.write')) : ok(undefined)));
  const calibration = createLatencyCalibration({
    audio,
    timing: () => (opts.inputLatencyS === null ? null : { inputLatencyS: opts.inputLatencyS ?? 0.012 }),
    timers: {
      set: (fn, ms) => {
        const id = nextId++;
        timers.set(id, { at: clock.now + ms / 1000, fn });
        return id;
      },
      clear: (id) => void timers.delete(id as number),
    },
    save,
  });
  /** Starts a run and lets startPattern resolve. */
  const begin = async () => {
    const p = calibration.start();
    resolveStart?.({ t0: T0, stop });
    await p;
  };
  /** Moves the clock to `t`, firing due timers. */
  const advanceTo = async (t: number) => {
    clock.now = t;
    for (const [id, timer] of [...timers]) {
      if (timer.at <= t + 1e-9) {
        timers.delete(id);
        timer.fn();
      }
    }
    await Promise.resolve();
    await Promise.resolve();
  };
  const tapAt = (t: number) => {
    clock.now = t;
    calibration.tap();
  };
  const click = (k: number) => T0 + k * SPB;
  return { calibration, audio, save, stop, begin, advanceTo, tapAt, click, clock, timers, resolve: (r: PatternRun) => resolveStart?.(r) };
}

const phase = () => useCalibrationStore.getState().phase;
const END = T0 + 7 * SPB + 0.25;

beforeEach(() => {
  useCalibrationStore.setState({ ...INITIAL_CALIBRATION_STATE });
});

describe('latency calibration run (story 17)', () => {
  it('steady tapper: both offsets saved, result shown, clicks stopped and lease released', async () => {
    const h = harness();
    await h.begin();
    expect(h.audio.startPattern).toHaveBeenCalledWith({ bpm: 100, beatsPerBar: 4, bars: 2 }, expect.any(Function));
    [80, 85, 90, 95, 95, 100, 105, 110].forEach((lag, k) => h.tapAt(h.click(k) + lag / 1000));
    expect(phase()).toEqual({ kind: 'running', taps: 8 });
    await h.advanceTo(END - 0.01);
    expect(h.save).not.toHaveBeenCalled();
    await h.advanceTo(END);
    expect(h.save).toHaveBeenCalledWith({ micOffsetMs: 107, tapOffsetMs: 95 });
    expect(phase()).toEqual({ kind: 'result', micOffsetMs: 107, tapOffsetMs: 95 });
    expect(h.stop).toHaveBeenCalled();
    expect(h.audio.release).toHaveBeenCalled();
  });

  it('lead-in taps and a double tap are ignored; the live count follows matched taps', async () => {
    const h = harness({ inputLatencyS: null });
    const p = h.calibration.start();
    h.calibration.tap(); // before the clicks are known: never matched
    h.resolve({ t0: T0, stop: h.stop });
    await p;
    [-4, -3, -2, -1].forEach((k) => h.tapAt(h.click(k) + 0.09));
    expect(phase()).toEqual({ kind: 'running', taps: 0 });
    h.tapAt(h.click(0) + 0.09);
    h.tapAt(h.click(0) + 0.2); // double tap on click 0
    expect(phase()).toEqual({ kind: 'running', taps: 1 });
    for (let k = 1; k < 8; k++) h.tapAt(h.click(k) + 0.09);
    await h.advanceTo(END);
    expect(h.save).toHaveBeenCalledWith({ micOffsetMs: 90, tapOffsetMs: 90 }); // no input latency: mic = tap
  });

  it('too few taps: try again (tooFew), nothing written', async () => {
    const h = harness();
    await h.begin();
    for (let k = 0; k < 5; k++) h.tapAt(h.click(k) + 0.09);
    await h.advanceTo(END);
    expect(phase()).toEqual({ kind: 'retry', reason: 'tooFew' });
    expect(h.save).not.toHaveBeenCalled();
    expect(h.audio.release).toHaveBeenCalled();
  });

  it('uneven taps: try again (uneven), nothing written', async () => {
    const h = harness();
    await h.begin();
    [20, 30, 40, 50, 60, 70, 80, 85].forEach((lag, k) => h.tapAt(h.click(k) + lag / 1000));
    await h.advanceTo(END);
    expect(phase()).toEqual({ kind: 'retry', reason: 'uneven' });
    expect(h.save).not.toHaveBeenCalled();
  });

  it('cancel mid-run stops the clicks, releases audio and writes nothing', async () => {
    const h = harness();
    await h.begin();
    for (let k = 0; k < 6; k++) h.tapAt(h.click(k) + 0.09);
    h.calibration.cancel();
    expect(h.stop).toHaveBeenCalled();
    expect(h.audio.release).toHaveBeenCalled();
    expect(h.timers.size).toBe(0);
    await h.advanceTo(END + 1);
    expect(h.save).not.toHaveBeenCalled();
    expect(phase()).toEqual({ kind: 'idle' });
    h.calibration.tap();
    expect(phase()).toEqual({ kind: 'idle' });
  });

  it('cancel before the clicks start: the late startPattern is stopped', async () => {
    const h = harness();
    const p = h.calibration.start();
    h.calibration.cancel();
    h.resolve({ t0: T0, stop: h.stop });
    await p;
    expect(h.stop).toHaveBeenCalled();
    expect(h.timers.size).toBe(0);
    expect(phase()).toEqual({ kind: 'idle' });
  });

  it('a second start while running is ignored', async () => {
    const h = harness();
    await h.begin();
    await h.calibration.start();
    expect(h.audio.startPattern).toHaveBeenCalledTimes(1);
  });

  it('a failed save shows the error and keeps the stored offsets', async () => {
    const h = harness({ saveFails: true });
    await h.begin();
    for (let k = 0; k < 8; k++) h.tapAt(h.click(k) + 0.09);
    await h.advanceTo(END);
    await Promise.resolve();
    expect(useCalibrationStore.getState().error?.code).toBe('storage.write');
    expect(phase()).toEqual({ kind: 'idle' });
  });

  it('startPattern failing returns to idle and releases audio', async () => {
    const h = harness({ startFails: true });
    await h.calibration.start();
    expect(phase()).toEqual({ kind: 'idle' });
    expect(h.audio.release).toHaveBeenCalled();
  });

  it('requestOpen / consumeOpen hand the request over once', () => {
    const h = harness();
    expect(h.calibration.consumeOpen()).toBe(false);
    h.calibration.requestOpen();
    expect(useCalibrationStore.getState().openRequested).toBe(true);
    expect(h.calibration.consumeOpen()).toBe(true);
    expect(h.calibration.consumeOpen()).toBe(false);
  });
});
