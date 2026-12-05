import type { AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { validateScore, type Score } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';
import { deleteSessionsOf } from './practice-repo';

export type ScoreRepo = {
  /** Every stored score that passes the schema; invalid rows are skipped. */
  list(): Promise<Result<Score[], AppError>>;
  /** The score, or null when there is none (or it no longer validates). */
  get(id: string): Promise<Result<Score | null, AppError>>;
  /** Validates against the core schema before writing (AD-8). */
  put(score: Score): Promise<Result<Score, AppError>>;
  /** Deletes the score, every cached ExpectedNote row, its practice history (sessions + rows) and its SongPref, atomically. */
  remove(id: string): Promise<Result<void, AppError>>;
};

export function createScoreRepo(db: FlutePracticeDb): ScoreRepo {
  return {
    async list() {
      try {
        const rows = await db.Score.toArray();
        const valid: Score[] = [];
        for (const row of rows) {
          const r = validateScore(row);
          if (r.ok) valid.push(r.value);
        }
        return ok(valid);
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async get(id) {
      try {
        const row = await db.Score.get(id);
        if (row === undefined) return ok(null);
        const r = validateScore(row);
        return ok(r.ok ? r.value : null);
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async put(score) {
      const valid = validateScore(score);
      if (!valid.ok) return valid;
      try {
        await db.Score.put(valid.value);
        return valid;
      } catch (e) {
        return err(toWriteError(e));
      }
    },
    async remove(id) {
      try {
        await db.transaction('rw', [db.Score, db.ExpectedNote, db.PracticeSession, db.NoteResult, db.SongPref], async () => {
          await db.ExpectedNote.where('scoreId').equals(id).delete();
          await deleteSessionsOf(db, id);
          await db.SongPref.delete(id);
          await db.Score.delete(id);
        });
        return ok(undefined);
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
