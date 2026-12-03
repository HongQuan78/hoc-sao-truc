import { create } from 'zustand';
import { createLessonRepo } from '../../adapters/storage/lesson-repo';
import { appError, type AppError } from '../../core/errors';
import { resumeStep as resumeStepOf } from '../../core/lessons';
import { err, type Result } from '../../core/result';
import type { Lesson, LessonProgress } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { useStorageStore } from './storage-store';

export type TheoryState = {
  /** Saved progress by lesson slug (AD-8: `LessonProgress`, keyed by the stable slug). */
  progress: Record<string, LessonProgress>;
  /**
   * True once the stored progress has been read, or storage has definitely
   * failed (an open failure or a blocked database). Never while the database
   * is still booting, so a deep link after a reload resumes at the saved step.
   */
  loaded: boolean;
  /** Reads every progress row through the repository (a no-op until the database is open or has failed). */
  load: () => Promise<void>;
  /** Saves the current step (0-based); a finished lesson stays finished. */
  saveStep: (lessonId: string, step: number) => Promise<Result<LessonProgress, AppError>>;
  /** Marks the lesson done; the next visit starts from the first step. */
  markDone: (lessonId: string) => Promise<Result<LessonProgress, AppError>>;
  /** Where opening `lesson` starts. */
  resumeStep: (lesson: Lesson) => number;
};

export const useTheoryStore = create<TheoryState>()((set, get) => {
  /** Writes run one after another so a quick step change never lands before an older one. */
  let queue: Promise<unknown> = Promise.resolve();

  function write(next: LessonProgress): Promise<Result<LessonProgress, AppError>> {
    // The store updates at once (the card and "Học tiếp" follow even if the write fails).
    set({ progress: { ...get().progress, [next.lessonId]: next } });
    const run = queue.then(async () => {
      const db = useStorageStore.getState().db;
      if (!db) return err(appError('storage.write', 'no database'));
      const r = await createLessonRepo(db).put(next);
      if (!r.ok) recordErrorCode(r.error.code);
      return r;
    });
    queue = run;
    return run;
  }

  return {
    progress: {},
    loaded: false,
    load: async () => {
      const { db, issue } = useStorageStore.getState();
      if (!db) {
        // Still booting: wait for the next call (screens call load again when db or issue changes).
        if (issue) set({ loaded: true });
        return;
      }
      const r = await createLessonRepo(db).all();
      if (!r.ok) recordErrorCode(r.error.code);
      // Rows written while the read was in flight win over what was read.
      set({ progress: { ...(r.ok ? r.value : {}), ...get().progress }, loaded: true });
    },
    saveStep: (lessonId, step) => {
      const prev = get().progress[lessonId];
      return write({ lessonId, currentStep: Math.max(0, Math.floor(step)), done: prev?.done ?? false, updatedAt: Date.now() });
    },
    markDone: (lessonId) => write({ lessonId, currentStep: 0, done: true, updatedAt: Date.now() }),
    resumeStep: (lesson) => resumeStepOf(lesson, get().progress[lesson.slug]),
  };
});
