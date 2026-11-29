/**
 * Run results (CAP-10, pitch-and-scoring.md → Run metrics), pure:
 *
 * - % correct = (correct + offpitch) / run notes;
 * - mean cents = mean |centsFromTarget| over correct + offpitch (null if none);
 * - % on time is Theo nhịp only (a Chờ run has null): notes whose |onsetMs| is
 *   within `onTimeMs(tempoPct)` over notes with an onset (null when none);
 * - most-missed bars: misses (wrong + octave + missed) grouped by unrolled bar,
 *   top 3 with ≥ 1 miss, by misses, then miss share, then play order;
 * - the verdict compares only earlier sessions of the same score, mode and
 *   abSection (AD-14).
 */
import type { AbSection, ExpectedNote, NoteResult, NoteState, PracticeMode, PracticeSession } from '../schemas';
import { DEFAULT_SCORING_CONFIG } from './config';
import { barKeyOf, type BarKey } from './wait-run';

export type RunCounts = Record<NoteState, number>;

export type RunMetrics = {
  /** The run's notes (the denominator of % correct). */
  total: number;
  counts: RunCounts;
  /** 0..100, unrounded. */
  pctCorrect: number;
  meanCents: number | null;
  pctOnTime: number | null;
};

const isRight = (s: NoteState) => s === 'correct' || s === 'offpitch';
const isMiss = (s: NoteState) => s === 'wrong' || s === 'octave' || s === 'missed';

/** On time (AD-6): the onset within ±onTimeMs(tempoPct). */
export const isOnTime = (onsetMs: number, tempoPct: number): boolean => Math.abs(onsetMs) <= DEFAULT_SCORING_CONFIG.onTimeMs(tempoPct);

/**
 * Metrics of a run over its `total` notes and its first-attempt rows.
 * `tempoPct` (Theo nhịp only) turns on % on time.
 */
export function runMetrics(total: number, rows: readonly NoteResult[], tempoPct?: number): RunMetrics {
  const counts: RunCounts = { correct: 0, offpitch: 0, wrong: 0, missed: 0, octave: 0 };
  let centsSum = 0;
  let centsN = 0;
  let onsets = 0;
  let onTime = 0;
  for (const r of rows) {
    if (tempoPct !== undefined && r.onsetMs !== null) {
      onsets++;
      if (isOnTime(r.onsetMs, tempoPct)) onTime++;
    }
    counts[r.state]++;
    if (isRight(r.state) && r.centsFromTarget !== null) {
      centsSum += Math.abs(r.centsFromTarget);
      centsN++;
    }
  }
  const right = counts.correct + counts.offpitch;
  return {
    total,
    counts,
    pctCorrect: total > 0 ? (100 * right) / total : 0,
    meanCents: centsN > 0 ? centsSum / centsN : null,
    pctOnTime: tempoPct !== undefined && onsets > 0 ? (100 * onTime) / onsets : null,
  };
}

/** A bar of the "Các ô nhịp hay sai" list. */
export type MissedBar = {
  bar: BarKey;
  measureIndex: number;
  passIndex: number;
  measureLabel: string;
  /** Where "Luyện lại" puts the cursor. */
  firstNoteKey: string;
  misses: number;
  notes: number;
};

export const MOST_MISSED_LIMIT = 3;

/** The bars with the most first-attempt misses, best first; at most `limit`. */
export function mostMissedBars(notes: readonly ExpectedNote[], rows: readonly NoteResult[], limit = MOST_MISSED_LIMIT): MissedBar[] {
  const byBar = new Map<BarKey, MissedBar & { order: number }>();
  notes.forEach((n, i) => {
    const key = barKeyOf(n);
    const bar = byBar.get(key);
    if (bar) bar.notes++;
    else
      byBar.set(key, {
        bar: key,
        measureIndex: n.measureIndex,
        passIndex: n.passIndex,
        measureLabel: n.measureLabel,
        firstNoteKey: n.noteKey,
        misses: 0,
        notes: 1,
        order: i,
      });
  });
  for (const r of rows) {
    if (!isMiss(r.state)) continue;
    // noteKey = measureIndex:beatInMeasure:passIndex
    const [measure, , pass] = r.noteKey.split(':');
    const bar = byBar.get(`${measure}:${pass}`);
    if (bar) bar.misses++;
  }
  return [...byBar.values()]
    .filter((b) => b.misses > 0)
    .sort((a, b) => b.misses - a.misses || b.misses / b.notes - a.misses / a.notes || a.order - b.order)
    .slice(0, limit)
    .map(({ order: _order, ...bar }) => bar);
}

export type Verdict =
  /** No earlier session to compare with. */
  | { kind: 'first' }
  /** Strictly above the earlier best, as displayed (whole percent). */
  | { kind: 'best'; previousBest: number }
  | { kind: 'other'; previousBest: number };

export const sameSection = (a: AbSection | null, b: AbSection | null): boolean =>
  a === null || b === null ? a === b : a.fromMeasure === b.fromMeasure && a.toMeasure === b.toMeasure;

/** Compares `pctCorrect` with the earlier sessions of the same score, mode and section. */
export function verdictOf(
  pctCorrect: number,
  run: { scoreId: string; mode: PracticeMode; abSection: AbSection | null },
  earlier: readonly Pick<PracticeSession, 'scoreId' | 'mode' | 'abSection' | 'pctCorrect'>[],
): Verdict {
  const comparable = earlier.filter((s) => s.scoreId === run.scoreId && s.mode === run.mode && sameSection(s.abSection, run.abSection));
  if (comparable.length === 0) return { kind: 'first' };
  const previousBest = Math.max(...comparable.map((s) => s.pctCorrect));
  // Compared as shown ("79%"), so a run that reads the same as the best is never a new best.
  return Math.round(pctCorrect) > Math.round(previousBest) ? { kind: 'best', previousBest } : { kind: 'other', previousBest };
}
