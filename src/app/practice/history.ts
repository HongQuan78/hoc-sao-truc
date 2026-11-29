/**
 * Practice history reads for features (CAP-10): the Song "Lần luyện" list and
 * the Library card's best score. Imported by path (not through
 * `app/practice`'s index) so the Library chunk doesn't pull in the transport.
 */
import { createPracticeRepo, type PracticeSummary } from '../../adapters/storage/practice-repo';
import { appError, type AppError } from '../../core/errors';
import { err, type Result } from '../../core/result';
import type { AbSection, PracticeSession } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { useStorageStore } from '../stores/storage-store';

export type { PracticeSummary };

function noDb<T>(): Result<T, AppError> {
  return err(appError('storage.write', 'no database'));
}

function reported<T>(r: Result<T, AppError>): Result<T, AppError> {
  if (!r.ok) recordErrorCode(r.error.code);
  return r;
}

/** The song's sessions, newest first. */
export async function loadSessions(scoreId: string): Promise<Result<PracticeSession[], AppError>> {
  const db = useStorageStore.getState().db;
  if (!db) return noDb();
  return reported(await createPracticeRepo(db).listForScore(scoreId));
}

/** Best % correct and last practised date per song with history. */
export async function loadPracticeSummaries(): Promise<Result<Record<string, PracticeSummary>, AppError>> {
  const db = useStorageStore.getState().db;
  if (!db) return noDb();
  return reported(await createPracticeRepo(db).summaries());
}

/**
 * Display labels of a section's first and last bar: their MusicXML numbers
 * when the song's bars are known, else 1-based indices.
 */
export function sectionLabels(section: AbSection, bars: readonly { measureIndex: number; measureLabel: string }[]): { a: string; b: string } {
  const label = (i: number) => bars.find((bar) => bar.measureIndex === i)?.measureLabel ?? String(i + 1);
  return { a: label(section.fromMeasure), b: label(section.toMeasure) };
}
