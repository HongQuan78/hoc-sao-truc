import type { AppError } from '../../core/errors';
import { appError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { validateNoteResult, validatePracticeSession, type NoteResult, type PracticeSession } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** What a Library card shows for a song with history. */
export type PracticeSummary = { scoreId: string; bestPct: number; lastAt: number };

export type PracticeRepo = {
  /** Validates the session and every row, then writes them in one transaction (AD-8). */
  saveRun(session: PracticeSession, rows: readonly NoteResult[]): Promise<Result<PracticeSession, AppError>>;
  /** The score's sessions, newest first; invalid rows are skipped. */
  listForScore(scoreId: string): Promise<Result<PracticeSession[], AppError>>;
  /** The rows of one session. */
  rowsFor(sessionId: string): Promise<Result<NoteResult[], AppError>>;
  /** Best % correct and last session date per score that has history. */
  summaries(): Promise<Result<Record<string, PracticeSummary>, AppError>>;
  /** Deletes the score's sessions and their rows, atomically. */
  removeForScore(scoreId: string): Promise<Result<void, AppError>>;
};

/**
 * Deletes a score's sessions and rows. Call inside a transaction that covers
 * PracticeSession and NoteResult (score-repo's `remove` cascades through it).
 */
export async function deleteSessionsOf(db: FlutePracticeDb, scoreId: string): Promise<void> {
  const ids = (await db.PracticeSession.where('scoreId').equals(scoreId).primaryKeys()) as string[];
  if (ids.length > 0) await db.NoteResult.where('sessionId').anyOf(ids).delete();
  await db.PracticeSession.where('scoreId').equals(scoreId).delete();
}

export function createPracticeRepo(db: FlutePracticeDb): PracticeRepo {
  return {
    async saveRun(session, rows) {
      const valid = validatePracticeSession(session);
      if (!valid.ok) return valid;
      const checked: NoteResult[] = [];
      for (const row of rows) {
        const r = validateNoteResult(row);
        if (!r.ok) return r;
        if (r.value.sessionId !== session.id) return err(appError('content.schema', `NoteResult.sessionId: expected ${session.id}`));
        checked.push(r.value);
      }
      try {
        await db.transaction('rw', db.PracticeSession, db.NoteResult, async () => {
          await db.PracticeSession.add(valid.value);
          await db.NoteResult.bulkAdd(checked);
        });
        return valid;
      } catch (e) {
        return err(toWriteError(e));
      }
    },

    async listForScore(scoreId) {
      try {
        const rows = await db.PracticeSession.where('[scoreId+at]')
          .between([scoreId, -Infinity], [scoreId, Infinity])
          .reverse()
          .toArray();
        const valid: PracticeSession[] = [];
        for (const row of rows) {
          const r = validatePracticeSession(row);
          if (r.ok) valid.push(r.value);
        }
        return ok(valid);
      } catch (e) {
        return err(toStorageError(e));
      }
    },

    async rowsFor(sessionId) {
      try {
        const rows = await db.NoteResult.where('sessionId').equals(sessionId).toArray();
        const valid: NoteResult[] = [];
        for (const row of rows) {
          const r = validateNoteResult(row);
          if (r.ok) valid.push(r.value);
        }
        return ok(valid);
      } catch (e) {
        return err(toStorageError(e));
      }
    },

    async summaries() {
      try {
        const out: Record<string, PracticeSummary> = {};
        for (const row of await db.PracticeSession.toArray()) {
          const r = validatePracticeSession(row);
          if (!r.ok) continue;
          const s = r.value;
          const prev = out[s.scoreId];
          out[s.scoreId] = prev
            ? { scoreId: s.scoreId, bestPct: Math.max(prev.bestPct, s.pctCorrect), lastAt: Math.max(prev.lastAt, s.at) }
            : { scoreId: s.scoreId, bestPct: s.pctCorrect, lastAt: s.at };
        }
        return ok(out);
      } catch (e) {
        return err(toStorageError(e));
      }
    },

    async removeForScore(scoreId) {
      try {
        await db.transaction('rw', db.PracticeSession, db.NoteResult, () => deleteSessionsOf(db, scoreId));
        return ok(undefined);
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
