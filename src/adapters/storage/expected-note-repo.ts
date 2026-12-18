import { appError } from '../../core/errors';
import type { ExpectedNoteKey, ExpectedNoteRepo } from '../../core/ports';
import { err, ok } from '../../core/result';
import { validateExpectedNote, type ExpectedNote } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** The port, re-exported for the adapter tests. */
export type { ExpectedNoteKey, ExpectedNoteRepo };

const sameKey = (row: ExpectedNote, key: ExpectedNoteKey) =>
  row.scoreId === key.scoreId && row.revision === key.revision && row.transpose === key.transpose && row.parserVersion === key.parserVersion;

const byTime = (a: ExpectedNote, b: ExpectedNote) => a.startBeat - b.startBeat;

export function createExpectedNoteRepo(db: FlutePracticeDb): ExpectedNoteRepo {
  return {
    async get(key) {
      try {
        const rows = await db.ExpectedNote.where('[scoreId+revision+transpose+parserVersion]')
          .equals([key.scoreId, key.revision, key.transpose, key.parserVersion])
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
