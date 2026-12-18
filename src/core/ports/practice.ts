import type { AppError } from '../errors';
import type { Result } from '../result';
import type { NoteResult, PracticeSession } from '../schemas';

/** What a Library card shows for a song with history. */
export type PracticeSummary = { scoreId: string; bestPct: number; lastAt: number };

/** PracticeSession and NoteResult rows (AD-8). */
export interface PracticeRepo {
  /** Validates the session and every row, then writes them atomically. */
  saveRun(session: PracticeSession, rows: readonly NoteResult[]): Promise<Result<PracticeSession, AppError>>;
  /** The score's sessions, newest first; invalid rows are skipped. */
  listForScore(scoreId: string): Promise<Result<PracticeSession[], AppError>>;
  /** The rows of one session. */
  rowsFor(sessionId: string): Promise<Result<NoteResult[], AppError>>;
  /** Best % correct and last session date per score that has history. */
  summaries(): Promise<Result<Record<string, PracticeSummary>, AppError>>;
  /** Deletes the score's sessions and their rows, atomically. */
  removeForScore(scoreId: string): Promise<Result<void, AppError>>;
}
