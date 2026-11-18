/**
 * McLeod Pitch Method (NSDF + key maxima), ported from the UX prototype's
 * `detectPitch` (mockups/prototype.html §5). Pure: no DOM, no Web Audio (AD-1).
 *
 * Differences from the prototype: the lag range comes from the caller
 * (`acceptHz`), the clarity threshold is applied by `makeFrame` (> 0.9), and the
 * NSDF and peak buffers are preallocated and reused, so the per-sample and
 * per-lag work allocates nothing; each call still returns one small result
 * object.
 */

export type Detection = {
  /** Fundamental in Hz, or null when no periodic peak was found. */
  readonly hz: number | null;
  /** NSDF peak height, 0..1. */
  readonly clarity: number;
  /** Root-mean-square level of the window. */
  readonly rms: number;
};

/** Key-maximum threshold from McLeod & Wyvill (k = 0.9 of the highest peak). */
const KEY_MAX_K = 0.9;
/** Below this the window is digital silence; skip the O(N·lag) NSDF. */
const SILENCE_RMS = 1e-4;

let nsdf = new Float32Array(0);
const peaks = new Int32Array(512);

/** Root-mean-square level of `buf`. */
export function rmsOf(buf: ArrayLike<number>): number {
  let ss = 0;
  for (let i = 0; i < buf.length; i++) ss += buf[i] * buf[i];
  return buf.length > 0 ? Math.sqrt(ss / buf.length) : 0;
}

/**
 * Finds the fundamental of `buf` between `minHz` and `maxHz`.
 * Returns `hz: null` (clarity 0) when the window is silent or aperiodic.
 */
export function detectPitch(buf: ArrayLike<number>, sampleRate: number, minHz: number, maxHz: number): Detection {
  const n = buf.length;
  const rms = rmsOf(buf);
  if (rms < SILENCE_RMS || n < 4) return { hz: null, clarity: 0, rms };

  const maxLag = Math.min(n >> 1, Math.ceil(sampleRate / minHz) + 2);
  const minLag = Math.max(1, Math.floor(sampleRate / maxHz));
  if (nsdf.length < maxLag + 1) nsdf = new Float32Array(maxLag + 1);

  for (let tau = 0; tau <= maxLag; tau++) {
    let acf = 0;
    let m = 0;
    const lim = n - tau;
    for (let i = 0; i < lim; i++) {
      const a = buf[i];
      const b = buf[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Skip the initial positive lobe around lag 0, then collect one key maximum per positive lobe.
  let tau = 1;
  while (tau < maxLag && nsdf[tau] > 0) tau++;
  let count = 0;
  let inPos = false;
  let curMax = -Infinity;
  let curTau = -1;
  for (; tau < maxLag; tau++) {
    const v = nsdf[tau];
    if (v > 0) {
      if (!inPos) {
        inPos = true;
        curMax = -Infinity;
        curTau = -1;
      }
      if (v > curMax && tau >= minLag) {
        curMax = v;
        curTau = tau;
      }
    } else if (inPos) {
      inPos = false;
      if (curTau > 0 && count < peaks.length) peaks[count++] = curTau;
    }
  }
  if (inPos && curTau > 0 && curTau < maxLag - 1 && count < peaks.length) peaks[count++] = curTau;
  if (count === 0) return { hz: null, clarity: 0, rms };

  let gmax = 0;
  for (let i = 0; i < count; i++) if (nsdf[peaks[i]] > gmax) gmax = nsdf[peaks[i]];
  const threshold = KEY_MAX_K * gmax;
  let pt = peaks[0];
  for (let i = 0; i < count; i++) {
    if (nsdf[peaks[i]] >= threshold) {
      pt = peaks[i];
      break;
    }
  }

  // Parabolic interpolation around the chosen lag.
  const y0 = nsdf[pt - 1];
  const y1 = nsdf[pt];
  const y2 = nsdf[pt + 1];
  const den = y0 - 2 * y1 + y2;
  const shift = den !== 0 ? Math.max(-1, Math.min(1, (0.5 * (y0 - y2)) / den)) : 0;
  const clarity = Math.min(1, y1 - 0.25 * (y0 - y2) * shift);
  return { hz: sampleRate / (pt + shift), clarity, rms };
}
