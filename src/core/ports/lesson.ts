import type { AppError } from '../errors';
import type { Result } from '../result';
import type { LessonProgress } from '../schemas';

/** LessonProgress rows (AD-8). */
export interface LessonRepo {
  /** One lesson's progress, or null when none is stored (or the row no longer validates). */
  get(lessonId: string): Promise<Result<LessonProgress | null, AppError>>;
  /** Every valid progress row, keyed by lesson slug; invalid rows are skipped. */
  all(): Promise<Result<Record<string, LessonProgress>, AppError>>;
  /** Validates against the core schema before writing. */
  put(progress: LessonProgress): Promise<Result<LessonProgress, AppError>>;
}
