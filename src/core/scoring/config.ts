import type { NoteState, ScoringConfigSnapshot } from '../schemas';

/** The one scoring config (AD-6). `onTimeMs` is a function of tempo, so it is never persisted. */
export type ScoringConfig = ScoringConfigSnapshot & {
  onTimeMs: (tempoPct: number) => number;
};

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  rightNoteCents: 50,
  zones: { in: 10, near: 25 },
  heldMinMs: 300,
  durationRatio: 0.7,
  onTimeMs: (tempoPct) => Math.max(100, (100 * 100) / tempoPct),
};

/** Result of every evaluator (AD-6). */
export type NoteEvaluation = {
  state: NoteState;
  cents?: number;
  octaveDir?: 1 | -1;
  onsetMs?: number;
};

/** The Tuner's zone vocabulary (AD-6): in ±10c, near ±10–25c, far beyond. */
export type TuneZone = 'in' | 'near' | 'far';
