/**
 * Saving a finished run (CAP-10, AD-8, AD-14): the verdict is worked out
 * against the score's earlier sessions, then the `PracticeSession` and its
 * `NoteResult` rows go through the practice repository in one transaction.
 * Saves are queued, so a quick second loop pass compares against the first.
 * Never throws: failures come back as `error`, and Results show anyway.
 */
import type { FlutePracticeDb } from '../../adapters/storage/db';
import { createPracticeRepo } from '../../adapters/storage/practice-repo';
import { appError, type AppError } from '../../core/errors';
import type { BarLoop } from '../../core/timing';
import type { AbSection, DeviceSettings, ExpectedNote, NoteResult, PracticeSession } from '../../core/schemas';
import { verdictOf, type RunMetrics, type Verdict } from '../../core/scoring';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { requestPersistentStorage } from '../storage/persist';
import type { RunSnapshot } from './store';

export type FinishedRun = {
  runId: string;
  scoreId: string;
  notes: readonly ExpectedNote[];
  rows: readonly NoteResult[];
  snapshot: RunSnapshot;
  metrics: RunMetrics;
};

export type SaveOutcome = {
  verdict: Verdict | null;
  /** True when the session was stored (false without a flute profile, or on failure). */
  saved: boolean;
  error: AppError | null;
};

export type SaveRun = (run: FinishedRun) => Promise<SaveOutcome>;

export type RunSaverDeps = {
  db: () => FlutePracticeDb | null;
  device: () => DeviceSettings;
  now?: () => number;
};

/** The loop bars' measureIndex range (repeats can make a later bar an earlier measure). */
export function abSectionOf(bars: readonly { measureIndex: number }[], loop: BarLoop | null): AbSection | null {
  if (!loop) return null;
  const inLoop = bars.slice(loop.startMeasure, loop.endMeasure + 1).map((b) => b.measureIndex);
  if (inLoop.length === 0) return null;
  return { fromMeasure: Math.min(...inLoop), toMeasure: Math.max(...inLoop) };
}

export function sessionOf(run: FinishedRun, profile: NonNullable<RunSnapshot['profile']>, device: DeviceSettings, at: number): PracticeSession {
  const { scoring, transpose, tempoPct, abSection } = run.snapshot;
  return {
    id: run.runId,
    scoreId: run.scoreId,
    profileId: profile.id,
    at,
    mode: 'wait',
    tempoPct,
    abSection,
    snapshot: {
      profile,
      scoringConfig: {
        rightNoteCents: scoring.rightNoteCents,
        zones: { in: scoring.zones.in, near: scoring.zones.near },
        heldMinMs: scoring.heldMinMs,
        durationRatio: scoring.durationRatio,
      },
      offsets: { micOffsetMs: device.micOffsetMs ?? 0, tapOffsetMs: device.tapOffsetMs },
      transpose,
      tempoPct,
    },
    pctCorrect: run.metrics.pctCorrect,
    meanCents: run.metrics.meanCents,
    pctOnTime: run.metrics.pctOnTime,
  };
}

function report(error: AppError): AppError {
  recordErrorCode(error.code);
  return error;
}

export function createRunSaver(deps: RunSaverDeps): SaveRun {
  const now = deps.now ?? Date.now;
  let queue: Promise<unknown> = Promise.resolve();

  async function save(run: FinishedRun): Promise<SaveOutcome> {
    const db = deps.db();
    if (!db) return { verdict: null, saved: false, error: report(appError('storage.write', 'no database')) };
    const repo = createPracticeRepo(db);
    const earlier = await repo.listForScore(run.scoreId);
    const section = { scoreId: run.scoreId, mode: 'wait' as const, abSection: run.snapshot.abSection };
    const verdict = earlier.ok ? verdictOf(run.metrics.pctCorrect, section, earlier.value) : null;
    const profile = run.snapshot.profile;
    // No flute profile: the session can't be stored (it needs one); Results still show.
    if (!profile) return { verdict, saved: false, error: null };
    const stored = await repo.saveRun(sessionOf(run, profile, deps.device(), now()), run.rows);
    if (!stored.ok) return { verdict, saved: false, error: report(stored.error) };
    void requestPersistentStorage();
    return { verdict, saved: true, error: null };
  }

  return (run) => {
    const next = queue.then(
      () => save(run),
      () => save(run),
    );
    queue = next;
    return next.catch((e: unknown) => ({ verdict: null, saved: false, error: report(appError('app.unknown', String(e))) }));
  };
}
