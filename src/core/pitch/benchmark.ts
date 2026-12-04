import { DEFAULT_PITCH_CONFIG, detectFrame, HOP_SIZE, WINDOW_SIZE, type PitchConfig } from './frame';
import { midiToHz } from './note-math';

/** The AudioWorklet render quantum: one detection must fit inside one `process()` call. */
export const RENDER_QUANTUM = 128;

export type BenchmarkOptions = {
  /** Millisecond clock (the caller passes `performance.now`; core stays pure, AD-1). */
  readonly now: () => number;
  readonly sampleRate?: number;
  /** Lowest accepted pitch: sets the largest lag range searched. */
  readonly minHz: number;
  readonly runs?: number;
};

export type BenchmarkResult = {
  readonly meanMs: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  /** One render quantum at `sampleRate`, in ms (2.67 ms at 48 kHz). */
  readonly budgetMs: number;
  /** Mean detection time as a percentage of the hop time (512 samples). */
  readonly loadPct: number;
  /** True when p95 fits inside the budget. */
  readonly ok: boolean;
};

const WARMUP_RUNS = 20;

/**
 * Deterministic flute-like window: C4 with falling harmonics 2–5 and 1 %
 * LCG noise. Built inline because app code must not import test-signals.
 */
function benchWindow(sampleRate: number): Float32Array {
  const hz = midiToHz(60);
  const partials = [1, 0.45, 0.25, 0.12, 0.06];
  const norm = partials.reduce((s, a) => s + a, 0);
  const amp = 0.3;
  const out = new Float32Array(WINDOW_SIZE);
  let seed = 12345;
  for (let i = 0; i < WINDOW_SIZE; i++) {
    let v = 0;
    for (let h = 0; h < partials.length; h++) v += partials[h] * Math.sin(2 * Math.PI * hz * (h + 1) * (i / sampleRate));
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out[i] = (amp * v) / norm + amp * 0.01 * ((seed / 4294967296) * 2 - 1);
  }
  return out;
}

/** The exact window and config `benchmarkDetector` times (exported so tests can check it is real work). */
export function benchmarkInput(sampleRate: number, minHz: number): { buf: Float32Array; config: PitchConfig } {
  const config: PitchConfig = { ...DEFAULT_PITCH_CONFIG, acceptHz: { min: minHz, max: DEFAULT_PITCH_CONFIG.acceptHz.max } };
  return { buf: benchWindow(sampleRate), config };
}

/**
 * Times `detectFrame` on one window with the given lowest pitch, after a short
 * warm-up. The verdict compares p95 with one render quantum (story 19).
 */
export function benchmarkDetector({ now, sampleRate = 48000, minHz, runs = 400 }: BenchmarkOptions): BenchmarkResult {
  const { buf, config } = benchmarkInput(sampleRate, minHz);
  for (let i = 0; i < WARMUP_RUNS; i++) detectFrame(buf, sampleRate, 0, config);

  const n = Math.max(1, Math.floor(runs));
  const times = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t0 = now();
    detectFrame(buf, sampleRate, 0, config);
    times[i] = now() - t0;
  }

  let sum = 0;
  for (let i = 0; i < n; i++) sum += times[i];
  const sorted = times.slice().sort();
  const meanMs = sum / n;
  const p95Ms = sorted[Math.min(n - 1, Math.ceil(0.95 * n) - 1)];
  const maxMs = sorted[n - 1];
  const budgetMs = (RENDER_QUANTUM / sampleRate) * 1000;
  const hopMs = (HOP_SIZE / sampleRate) * 1000;
  return { meanMs, p95Ms, maxMs, budgetMs, loadPct: (meanMs / hopMs) * 100, ok: p95Ms <= budgetMs };
}
