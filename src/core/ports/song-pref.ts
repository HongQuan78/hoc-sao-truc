import type { AppError } from '../errors';
import type { Result } from '../result';
import type { SongPref } from '../schemas';

/** The fields a learner can change; `undefined` clears that field. */
export type SongPrefPatch = Partial<Pick<SongPref, 'tempoPct' | 'hidden'>>;

/** SongPref rows (AD-8). */
export interface SongPrefRepo {
  /** Every stored preference that passes the schema; invalid rows are skipped. */
  list(): Promise<Result<SongPref[], AppError>>;
  /**
   * Reads the stored row, merges the patch, validates and writes it. A row
   * left with neither field is deleted. Returns the stored row, or null when deleted.
   */
  patch(scoreId: string, patch: SongPrefPatch): Promise<Result<SongPref | null, AppError>>;
}
