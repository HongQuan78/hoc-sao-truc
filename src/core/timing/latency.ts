/**
 * Latency calibration maths (CAP-13, story 17). Pure: callers pass every
 * time in. Calibration only measures offsets; compensation happens solely in
 * `align()` at scoring time (AD-7).
 */

/** A tap belongs to a click when it lands within ±this of it (ms). */
export const CALIBRATION_MATCH_MS = 250;
/** At least this many matched taps make a valid calibration. */
export const CALIBRATION_MIN_TAPS = 6;
/** The matched lags must spread (max − min) less than this (ms). */
export const CALIBRATION_MAX_SPREAD_MS = 60;
/** The calibration pattern: 4 lead-in clicks, then 8 counted clicks at 100 BPM. */
export const CALIBRATION_PATTERN = { bpm: 100, beatsPerBar: 4, bars: 2 } as const;
/** Counted clicks in the pattern. */
export const CALIBRATION_CLICKS = CALIBRATION_PATTERN.beatsPerBar * CALIBRATION_PATTERN.bars;

/** A Theo nhịp run "looks late" when the median onset is at least this (ms)… */
export const LATE_MEDIAN_MS = 60;
/** …over at least this many detected onsets. */
export const LATE_MIN_ONSETS = 8;

export type CalibrationResult =
  | { ok: true; tapOffsetMs: number; micOffsetMs: number; matched: number }
  | { ok: false; reason: 'tooFew' | 'uneven'; matched: number };

/** The median of a non-empty list (mean of the middle two for an even length). */
export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * The signed lag (ms, tap − click) of each counted click's first tap within
 * ±250 ms. Each tap is used at most once; lead-in and unmatched taps are ignored.
 */
export function matchTaps(clickTimesS: readonly number[], tapTimesS: readonly number[]): number[] {
  const taps = [...tapTimesS].filter(Number.isFinite).sort((a, b) => a - b);
  const used = new Set<number>();
  const lags: number[] = [];
  for (const click of clickTimesS) {
    for (let i = 0; i < taps.length; i++) {
      if (used.has(i)) continue;
      const lagMs = (taps[i] - click) * 1000;
      if (lagMs < -CALIBRATION_MATCH_MS) continue;
      if (lagMs > CALIBRATION_MATCH_MS) break;
      used.add(i);
      lags.push(lagMs);
      break;
    }
  }
  return lags;
}

/**
 * One tap-along (decision Option A): `tapOffsetMs` = round(median lag),
 * `micOffsetMs` = round(median + input latency); a missing or non-finite
 * input latency counts as 0. Fewer than 6 matched taps, or a spread of
 * 60 ms or more, asks for another try.
 */
export function calibrateTaps(clickTimesS: readonly number[], tapTimesS: readonly number[], inputLatencyS: number | null | undefined): CalibrationResult {
  const lags = matchTaps(clickTimesS, tapTimesS);
  const matched = lags.length;
  if (matched < CALIBRATION_MIN_TAPS) return { ok: false, reason: 'tooFew', matched };
  if (Math.max(...lags) - Math.min(...lags) >= CALIBRATION_MAX_SPREAD_MS) return { ok: false, reason: 'uneven', matched };
  const m = median(lags);
  const input = typeof inputLatencyS === 'number' && Number.isFinite(inputLatencyS) ? inputLatencyS : 0;
  return { ok: true, tapOffsetMs: Math.round(m), micOffsetMs: Math.round(m + input * 1000), matched };
}

/** A Theo nhịp run looks consistently late: ≥ 8 detected onsets with a median ≥ 60 ms. */
export function looksLate(onsetsMs: readonly (number | null)[]): boolean {
  const onsets = onsetsMs.filter((o): o is number => o !== null && Number.isFinite(o));
  return onsets.length >= LATE_MIN_ONSETS && median(onsets) >= LATE_MEDIAN_MS;
}
