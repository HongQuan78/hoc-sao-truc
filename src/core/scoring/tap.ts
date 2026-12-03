/**
 * Pure tap evaluator (AD-6) for the Gõ nhịp exercise. A tap (already
 * aligned through `core/timing.align()` by app/practice) is matched to the
 * nearest expected onset not yet taken and graded `early | ontime | late`
 * against the on-time window.
 */

/** The tap vocabulary (AD-6). */
export type TapTiming = 'early' | 'ontime' | 'late';

export type TapEvaluation = {
  timing: TapTiming;
  /** Index of the matched onset. */
  index: number;
  /** Tap time minus onset time (ms); negative = early. */
  onsetMs: number;
};

/** The tempo (quarter bpm) a tap step is graded against as 100%; slower steps get a wider window. */
export const TAP_REFERENCE_BPM = 100;

/** The step's tempo as a percentage of the reference, for `ScoringConfig.onTimeMs`. */
export const tapTempoPct = (bpm: number): number => (100 * bpm) / TAP_REFERENCE_BPM;

/**
 * A tap further than this many windows from every free onset is a stray tap
 * and is ignored, so one extra tap doesn't steal the next onset.
 */
export const STRAY_WINDOWS = 3;

/**
 * Grades one tap. `onsets` are expected times (s, ascending); `taken[i]` is
 * true once onset i has a tap. Returns null for a stray tap.
 */
export function evaluateTap(tapS: number, onsets: readonly number[], taken: readonly boolean[], windowMs: number): TapEvaluation | null {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < onsets.length; i++) {
    if (taken[i]) continue;
    const d = Math.abs(tapS - onsets[i]);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  if (best < 0 || bestDist * 1000 > STRAY_WINDOWS * windowMs) return null;
  const onsetMs = Math.round((tapS - onsets[best]) * 1000);
  const timing: TapTiming = Math.abs(onsetMs) <= windowMs ? 'ontime' : onsetMs < 0 ? 'early' : 'late';
  return { timing, index: best, onsetMs };
}

export type TapSummary = { onTime: number; total: number; early: number; late: number; missed: number };

/** On-time taps out of all expected onsets; onsets without a tap are missed. */
export function summariseTaps(evaluations: readonly (TapEvaluation | null)[], total: number): TapSummary {
  let onTime = 0;
  let early = 0;
  let late = 0;
  for (const e of evaluations) {
    if (!e) continue;
    if (e.timing === 'ontime') onTime++;
    else if (e.timing === 'early') early++;
    else late++;
  }
  return { onTime, total, early, late, missed: Math.max(0, total - onTime - early - late) };
}
