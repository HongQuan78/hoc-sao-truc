import type { LessonRepo } from '../../core/ports';
import { err, ok } from '../../core/result';
import { validateLessonProgress, type LessonProgress } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** The port, re-exported for the adapter tests. */
export type { LessonRepo };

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
