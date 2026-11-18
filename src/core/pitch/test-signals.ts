/**
 * Deterministic synthetic signals for the pitch harness (Vitest only; never
 * imported by app code).
 */

/** Mulberry32: small seeded PRNG so noise is identical on every run. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type ToneOptions = {
  hz: number;
  sampleRate: number;
  samples: number;
  amplitude?: number;
  /** Relative amplitudes of harmonics 2, 3, … (fundamental is 1). */
  harmonics?: readonly number[];
  /** White-noise amplitude relative to `amplitude` (0.01 = 1 %). */
  noise?: number;
  seed?: number;
  phase?: number;
};

export function tone(opts: ToneOptions): Float32Array {
  const { hz, sampleRate, samples, amplitude = 0.3, harmonics = [], noise = 0, seed = 1, phase = 0.37 } = opts;
  const rand = seededRandom(seed);
  const partials = [1, ...harmonics];
  const norm = partials.reduce((s, a) => s + a, 0);
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    let v = 0;
    for (let h = 0; h < partials.length; h++) {
      v += partials[h] * Math.sin(2 * Math.PI * hz * (h + 1) * (i / sampleRate) + phase * (h + 1));
    }
    out[i] = (amplitude * v) / norm + (noise ? amplitude * noise * (rand() * 2 - 1) : 0);
  }
  return out;
}

export function whiteNoise(samples: number, amplitude: number, seed = 7): Float32Array {
  const rand = seededRandom(seed);
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i++) out[i] = amplitude * (rand() * 2 - 1);
  return out;
}

/** Flute-like spectrum: harmonics 2–5 falling off, as in the I/O matrix. */
export const FLUTE_HARMONICS = [0.45, 0.25, 0.12, 0.06] as const;

/** Every equal-tempered semitone from C4 (261.63 Hz) to C7 (2093 Hz). */
export const FLUTE_TEST_MIDIS: readonly number[] = Array.from({ length: 37 }, (_, i) => 60 + i);
