import type { AppError } from '../errors';
import type { Result } from '../result';
import type { ExpectedNote } from '../schemas';

/** The cache key for derived notes (AD-5, AD-8). */
export type ExpectedNoteKey = { scoreId: string; revision: number; transpose: number; parserVersion: number };

/** The derived ExpectedNote cache (AD-5, AD-13). */
export interface ExpectedNoteRepo {
  /**
   * The cached rows for exactly this key, in time order, or null on a miss.
   * A cache with any invalid row counts as a miss so it gets rebuilt.
   */
  get(key: ExpectedNoteKey): Promise<Result<ExpectedNote[] | null, AppError>>;
  /** Replaces every cached row of the score with `rows` (all of which must carry `key`). */
  replace(key: ExpectedNoteKey, rows: readonly ExpectedNote[]): Promise<Result<ExpectedNote[], AppError>>;
  /** Drops every cached row of the score (any revision, transpose or parser version). */
  removeForScore(scoreId: string): Promise<Result<void, AppError>>;
}
