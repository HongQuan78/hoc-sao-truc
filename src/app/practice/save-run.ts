/**
 * Saving a finished run (CAP-10, AD-8, AD-14): the verdict is worked out
 * against the score's earlier sessions, then the `PracticeSession` and its
 * `NoteResult` rows go through the practice repository in one transaction
 * (via `app/data`, so a run that ends after a data-mode switch is dropped).
 * A guest's run is not saved and gets no verdict (`notSaved: 'guest'`).
 * Saves are queued, so a quick second loop pass compares against the first.
 * Never throws: failures come back as `error`, and Results show anyway.
 */
import { appError, type AppError } from '../../core/errors';
import type { AdapterSet } from '../../core/ports';
import type { Result } from '../../core/result';
import type { BarLoop } from '../../core/timing';
import type { AbSection, ExpectedNote, NoteResult, PracticeSession } from '../../core/schemas';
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
  /** True when the session was stored (false for a guest, without a flute profile, or on failure). */
  saved: boolean;
  /** Set when saving was never tried because nobody is signed in. */
  notSaved: 'guest' | null;
  error: AppError | null;
};

export type SaveRun = (run: FinishedRun) => Promise<SaveOutcome>;

/** Runs one operation on the current adapter set (`data.run` in the app). */
export type RunData = <T>(op: (repos: AdapterSet) => Promise<Result<T, AppError>>) => Promise<Result<T, AppError>>;

export type RunSaverDeps = {
  run: RunData;
  /** May this run be saved (signed in, or the in-memory `unknown` mode)? Asked when the run ends. */
  canSave: () => boolean;
  now?: () => number;
};

/** The loop bars' measureIndex range (repeats can make a later bar an earlier measure). */
export function abSectionOf(bars: readonly { measureIndex: number }[], loop: BarLoop | null): AbSection | null {
  if (!loop) return null;
  const inLoop = bars.slice(loop.startMeasure, loop.endMeasure + 1).map((b) => b.measureIndex);
  if (inLoop.length === 0) return null;
  return { fromMeasure: Math.min(...inLoop), toMeasure: Math.max(...inLoop) };
}

export function sessionOf(run: FinishedRun, profile: NonNullable<RunSnapshot['profile']>, at: number): PracticeSession {
  const { mode, scoring, transpose, tempoPct, abSection, offsets } = run.snapshot;
  return {
    id: run.runId,
    scoreId: run.scoreId,
    profileId: profile.id,
    at,
    mode,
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
      offsets: { micOffsetMs: offsets.micOffsetMs, tapOffsetMs: offsets.tapOffsetMs },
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
    if (!deps.canSave()) return { verdict: null, saved: false, notSaved: 'guest', error: null };
    const earlier = await deps.run((repos) => repos.practice.listForScore(run.scoreId));
    // No database, or the data mode switched: nothing can be saved. A failed read only loses the verdict.
    if (!earlier.ok && (earlier.error.code === 'storage.write' || earlier.error.code === 'auth.sessionChanged')) {
      return { verdict: null, saved: false, notSaved: null, error: report(earlier.error) };
    }
    const section = { scoreId: run.scoreId, mode: run.snapshot.mode, abSection: run.snapshot.abSection };
    const verdict = earlier.ok ? verdictOf(run.metrics.pctCorrect, section, earlier.value) : null;
    const profile = run.snapshot.profile;
    // No flute profile: the session can't be stored (it needs one); Results still show.
    if (!profile) return { verdict, saved: false, notSaved: null, error: null };
    const stored = await deps.run((repos) => repos.practice.saveRun(sessionOf(run, profile, now()), run.rows));
    if (!stored.ok) return { verdict, saved: false, notSaved: null, error: report(stored.error) };
    void requestPersistentStorage();
    return { verdict, saved: true, notSaved: null, error: null };
  }

  return (run) => {
    const next = queue.then(
      () => save(run),
      () => save(run),
    );
    queue = next;
    return next.catch((e: unknown) => ({ verdict: null, saved: false, notSaved: null, error: report(appError('app.unknown', String(e))) }));
  };
}
