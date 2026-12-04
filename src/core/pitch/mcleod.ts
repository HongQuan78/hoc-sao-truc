/**
 * McLeod Pitch Method (NSDF + key maxima), ported from the UX prototype's
 * `detectPitch` (mockups/prototype.html §5). Pure: no DOM, no Web Audio (AD-1).
 *
 * Differences from the prototype: the lag range comes from the caller
 * (`acceptHz`), the clarity threshold is applied by `makeFrame` (> 0.9), and the
 * NSDF and peak buffers are preallocated and reused, so the per-sample and
 * per-lag work allocates nothing; each call still returns one small result
 * object. A DC offset is removed first (story 19): with one the
 * NSDF tends to 1 at every lag, the lobe after lag 0 never ends and no pitch
 * is found.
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

/** A window mean at or above this share of its RMS is treated as a DC offset and removed. */
const DC_MIN_RATIO = 0.05;

let nsdf = new Float32Array(0);
let centred = new Float32Array(0);
const peaks = new Int32Array(512);

/** Subtracts the mean of `buf` from every sample, in place (removes a DC offset). */
export function removeMean(buf: Float32Array): void {
  const n = buf.length;
  if (n === 0) return;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += buf[i];
  const mean = sum / n;
  if (mean === 0) return;
  for (let i = 0; i < n; i++) buf[i] -= mean;
}

/** Root-mean-square level of `buf`. */
export function rmsOf(buf: ArrayLike<number>): number {
  let ss = 0;
  for (let i = 0; i < buf.length; i++) ss += buf[i] * buf[i];
  return buf.length > 0 ? Math.sqrt(ss / buf.length) : 0;
}

/**
 * Finds the fundamental of `input` between `minHz` and `maxHz` on a centred
 * copy (mean removed, so `rms` is the AC level). Returns `hz: null`
 * (clarity 0) when the window is silent or aperiodic. `input` is not modified.
 *
 * A mean below DC_MIN_RATIO of the window's RMS is left in: it is the tone's
 * own partial cycle, not a DC offset, and far too small to stop the NSDF from
 * crossing zero (that needs a DC of about half the tone's amplitude). It
 * changes `rms` by at most 0.13 %.
 */
export function detectPitch(input: ArrayLike<number>, sampleRate: number, minHz: number, maxHz: number): Detection {
  const n = input.length;
  if (centred.length !== n) centred = new Float32Array(n);
  const buf = centred;
  let sum = 0;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const v = input[i];
    buf[i] = v;
    sum += v;
    ss += v * v;
  }
  if (n > 0) {
    const mean = sum / n;
    if (mean * mean > DC_MIN_RATIO * DC_MIN_RATIO * (ss / n)) removeMean(buf);
  }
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
