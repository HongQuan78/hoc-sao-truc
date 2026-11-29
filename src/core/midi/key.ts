/**
 * Key guess (CAP-4): Krumhansl–Schmuckler major-profile correlation over
 * duration-weighted pitch classes, mapped to a circle-of-fifths position.
 */

/** Krumhansl–Kessler major key profile, tonic first. */
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];

const EPSILON = 1e-9;

function correlation(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

/** The fifths position (−7..7) of a major tonic pitch class, fewest accidentals (F♯ over G♭ on a tie). */
export function fifthsOfTonic(pc: number): number {
  let best = 0;
  let found = false;
  for (let f = -7; f <= 7; f++) {
    if ((((f * 7) % 12) + 12) % 12 !== pc) continue;
    if (!found || Math.abs(f) < Math.abs(best) || (Math.abs(f) === Math.abs(best) && f > best)) best = f;
    found = true;
  }
  return best;
}

/** Guessed major key as fifths (−7..7); 0 for no notes. Correlation ties prefer fewer accidentals. */
export function guessKeyFifths(notes: readonly { midi: number; duration: number }[]): number {
  const weights = new Array<number>(12).fill(0);
  for (const n of notes) weights[((n.midi % 12) + 12) % 12] += Math.max(0, n.duration);
  if (weights.every((w) => w === 0)) return 0;
  let bestFifths = 0;
  let bestScore = -Infinity;
  for (let tonic = 0; tonic < 12; tonic++) {
    const profile = MAJOR_PROFILE.map((_, i) => MAJOR_PROFILE[(i - tonic + 12) % 12]);
    const score = correlation(weights, profile);
    const fifths = fifthsOfTonic(tonic);
    if (score > bestScore + EPSILON || (Math.abs(score - bestScore) <= EPSILON && Math.abs(fifths) < Math.abs(bestFifths))) {
      bestScore = score;
      bestFifths = fifths;
    }
  }
  return bestFifths;
}
