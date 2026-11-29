/**
 * Range check for a parsed score against the active flute (CAP-5, AD-4).
 * The range always comes from `rangeOf(chart)`; it is never stored.
 */
import type { MidiRange } from './index';

const inRange = (midi: number, range: MidiRange): boolean => {
  const n = Math.round(midi);
  return n >= range.low && n <= range.high;
};

export type RangeDirection = 'low' | 'high';

export type OutOfRange<T> = { note: T; direction: RangeDirection };

export type RangeCheck<T> = {
  /** Every note outside the range, in score order. */
  outOfRange: OutOfRange<T>[];
  low: number;
  high: number;
};

/** The notes the flute can't play, each marked lower or higher than its range. */
export function checkRange<T extends { midi: number }>(notes: readonly T[], range: MidiRange): RangeCheck<T> {
  const outOfRange: OutOfRange<T>[] = [];
  let low = 0;
  let high = 0;
  for (const note of notes) {
    if (inRange(note.midi, range)) continue;
    const direction: RangeDirection = Math.round(note.midi) < range.low ? 'low' : 'high';
    if (direction === 'low') low++;
    else high++;
    outOfRange.push({ note, direction });
  }
  return { outOfRange, low, high };
}

export const MAX_TRANSPOSE = 12;

/**
 * The smallest |k| in −12..+12 (ties → positive) that puts every note in range:
 * 0 when the score already fits, null when no shift fits.
 */
export function suggestTranspose(notes: readonly { midi: number }[], range: MidiRange): number | null {
  if (notes.length === 0) return 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const n of notes) {
    const m = Math.round(n.midi);
    lo = Math.min(lo, m);
    hi = Math.max(hi, m);
  }
  for (let d = 0; d <= MAX_TRANSPOSE; d++) {
    for (const k of d === 0 ? [0] : [d, -d]) {
      if (lo + k >= range.low && hi + k <= range.high) return k;
    }
  }
  return null;
}
