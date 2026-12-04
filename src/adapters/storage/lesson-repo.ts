import type { AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { validateLessonProgress, type LessonProgress } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

export type LessonRepo = {
  /** One lesson's progress, or null when none is stored (or the row no longer validates). */
  get(lessonId: string): Promise<Result<LessonProgress | null, AppError>>;
  /** Every valid progress row, keyed by lesson slug; invalid rows are skipped. */
  all(): Promise<Result<Record<string, LessonProgress>, AppError>>;
  /** Validates against the core schema before writing (AD-8). */
  put(progress: LessonProgress): Promise<Result<LessonProgress, AppError>>;
};

export function createLessonRepo(db: FlutePracticeDb): LessonRepo {
  return {
    async get(lessonId) {
      try {
        const row = await db.LessonProgress.get(lessonId);
        if (row === undefined) return ok(null);
        const r = validateLessonProgress(row);
        return ok(r.ok ? r.value : null);
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async all() {
      try {
        const out: Record<string, LessonProgress> = {};
        for (const row of await db.LessonProgress.toArray()) {
          const r = validateLessonProgress(row);
          if (r.ok) out[r.value.lessonId] = r.value;
        }
        return ok(out);
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async put(progress) {
      const valid = validateLessonProgress(progress);
      if (!valid.ok) return valid;
      try {
        await db.LessonProgress.put(valid.value);
        return valid;
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
