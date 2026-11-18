import { appError, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { validateExpectedNote, type ExpectedNote } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** The cache key for derived notes (AD-5). */
export type ExpectedNoteKey = { scoreId: string; transpose: number; parserVersion: number };

export type ExpectedNoteRepo = {
  /**
   * The cached rows for exactly this key, in time order, or null on a miss.
   * A cache with any invalid row counts as a miss so it gets rebuilt.
   */
  get(key: ExpectedNoteKey): Promise<Result<ExpectedNote[] | null, AppError>>;
  /** Replaces every cached row of the score with `rows` (all of which must carry `key`). */
  replace(key: ExpectedNoteKey, rows: readonly ExpectedNote[]): Promise<Result<ExpectedNote[], AppError>>;
  /** Drops every cached row of the score (any transpose or parser version). */
  removeForScore(scoreId: string): Promise<Result<void, AppError>>;
};

const sameKey = (row: ExpectedNote, key: ExpectedNoteKey) =>
  row.scoreId === key.scoreId && row.transpose === key.transpose && row.parserVersion === key.parserVersion;

const byTime = (a: ExpectedNote, b: ExpectedNote) => a.startBeat - b.startBeat;

export function createExpectedNoteRepo(db: FlutePracticeDb): ExpectedNoteRepo {
  return {
    async get(key) {
      try {
        const rows = await db.ExpectedNote.where('[scoreId+transpose+parserVersion]')
          .equals([key.scoreId, key.transpose, key.parserVersion])
          .toArray();
        if (rows.length === 0) return ok(null);
        if (!rows.every((row) => validateExpectedNote(row).ok)) return ok(null);
        return ok(rows.sort(byTime));
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async replace(key, rows) {
      for (const row of rows) {
        const r = validateExpectedNote(row);
        if (!r.ok) return r;
        if (!sameKey(row, key)) return err(appError('content.schema', `row ${row.noteKey} does not carry the cache key`));
      }
      try {
        await db.transaction('rw', db.ExpectedNote, async () => {
          await db.ExpectedNote.where('scoreId').equals(key.scoreId).delete();
          await db.ExpectedNote.bulkPut([...rows]);
        });
        return ok([...rows].sort(byTime));
      } catch (e) {
        return err(toWriteError(e));
      }
    },
    async removeForScore(scoreId) {
      try {
        await db.ExpectedNote.where('scoreId').equals(scoreId).delete();
        return ok(undefined);
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
