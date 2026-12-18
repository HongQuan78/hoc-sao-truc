import type { AppError } from '../errors';
import type { Result } from '../result';
import type { Score } from '../schemas';

/** Score rows (AD-8). */
export interface ScoreRepo {
  /** Every stored score that passes the schema; invalid rows are skipped. */
  list(): Promise<Result<Score[], AppError>>;
  /** The score, or null when there is none (or it no longer validates). */
  get(id: string): Promise<Result<Score | null, AppError>>;
  /** Validates against the core schema before writing. */
  put(score: Score): Promise<Result<Score, AppError>>;
  /** Deletes the score with its cached ExpectedNotes, practice history and SongPref, atomically. */
  remove(id: string): Promise<Result<void, AppError>>;
}
