import { DEFAULT_PITCH_CONFIG, detectFrame, HOP_SIZE, makeFrame, WINDOW_SIZE, type PitchConfig, type PitchFrame } from './frame';
import { removeMean, rmsOf } from './mcleod';
import { createMedianFilter } from './median';

export type PitchPipeline = {
  /**
   * Feeds one block of mono samples. `startFrame` is the context sample index
   * of `samples[0]` (the worklet's `currentFrame`). Calls `emit` once per hop
   * after the median window has filled.
   */
  process(samples: ArrayLike<number>, startFrame: number): void;
  /** Changes parameters and clears the median window (old frames used the old config). */
  configure(config: PitchConfig): void;
  /** Forgets all buffered audio, median history and the onset tag (input stopped). */
  reset(): void;
  readonly config: PitchConfig;
};

/**
 * The streaming pitch pipeline run inside the AudioWorklet (AD-3): a 2048
 * window every 512 samples → McLeod → gate / clarity / range → 5-frame median.
 * Pure, so Vitest drives exactly what ships. Per-sample work allocates nothing;
 * each hop allocates one frame object (and postMessage clones it).
 *
 * Timestamps: a frame's `t` is the context time of its window centre; the
 * median filter returns the centre frame of its window, so the median delay is
 * already subtracted.
 */
export function createPitchPipeline(
  sampleRate: number,
  emit: (frame: PitchFrame) => void,
  initial: PitchConfig = DEFAULT_PITCH_CONFIG,
  windowSize: number = WINDOW_SIZE,
  hopSize: number = HOP_SIZE,
): PitchPipeline {
  let config = initial;
  const ring = new Float32Array(windowSize);
  const win = new Float32Array(windowSize);
  const median = createMedianFilter();
  let write = 0;
  let filled = 0;
  let sinceHop = 0;
  /** Context sample index of the first above-gate sample of the current sound. */
  let onsetFrame: number | null = null;

  /**
   * Onset tag for the latency harness, driven by the same RMS gate as the
   * frames: a hop whose RMS is below the gate re-arms it; the first hop at or
   * above the gate sets it to the first sample ≥ gateRms within that hop and
   * the one before (a sound starting late in a hop is still tagged exactly;
   * on a noisy mic a floor peak can make it at most two hops early).
   * A single noise-floor peak never arms it.
   */
  function updateOnset(endFrame: number): void {
    const g = config.gateRms;
    let ss = 0;
    for (let i = windowSize - hopSize; i < windowSize; i++) ss += win[i] * win[i];
    if (Math.sqrt(ss / hopSize) < g) {
      onsetFrame = null;
      return;
    }
    if (onsetFrame !== null) return;
    for (let i = Math.max(0, windowSize - 2 * hopSize); i < windowSize; i++) {
      if (win[i] >= g || win[i] <= -g) {
        onsetFrame = endFrame - windowSize + i;
        return;
      }
    }
  }

  function analyse(endFrame: number): void {
    // Unroll the ring into chronological order.
    const tail = windowSize - write;
    win.set(ring.subarray(write), 0);
    win.set(ring.subarray(0, write), tail);
    // Remove the DC offset so the gate, the detector and the onset tag all see the AC signal.
    removeMean(win);

    const t = (endFrame - windowSize / 2) / sampleRate;
    const rms = rmsOf(win);
    const raw =
      rms >= config.gateRms ? detectFrame(win, sampleRate, t, config) : makeFrame({ hz: null, clarity: 0, rms }, t, config);
    updateOnset(endFrame);

    const out = median.push(raw);
    if (out) emit({ ...out, debug: { onsetT: onsetFrame === null ? null : onsetFrame / sampleRate } });
  }

  return {
    get config() {
      return config;
    },
    configure(next) {
      config = next;
      median.reset();
    },
    reset() {
      ring.fill(0);
      write = 0;
      filled = 0;
      sinceHop = 0;
      median.reset();
      onsetFrame = null;
    },
    process(samples, startFrame) {
      for (let i = 0; i < samples.length; i++) {
        const x = samples[i];
        ring[write] = x;
        write = write + 1 === windowSize ? 0 : write + 1;
        if (filled < windowSize) filled++;
        sinceHop++;
        if (filled === windowSize && sinceHop >= hopSize) {
          sinceHop = 0;
          analyse(startFrame + i + 1);
        }
      }
    },
  };
}
