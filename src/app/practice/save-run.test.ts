import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appError, type AppError } from '../../core/errors';
import type { AdapterSet } from '../../core/ports';
import { err, ok, type Result } from '../../core/result';
import { DEFAULT_DEVICE_SETTINGS, type ExpectedNote, type InstrumentProfile, type NoteResult, type NoteState } from '../../core/schemas';
import { validateNoteResult, validatePracticeSession } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG, runMetrics } from '../../core/scoring';
import { createMemoryAdapterSet } from '../data/memory';
import { resetPersistRequest } from '../storage/persist';
import { abSectionOf, createRunSaver, type FinishedRun } from './save-run';

/** The ports are storage-agnostic: the saver runs against the in-memory adapter set. */
let repos: AdapterSet;
const run = <T>(op: (r: AdapterSet) => Promise<Result<T, AppError>>) => op(repos);

const device = { get: async () => ok(DEFAULT_DEVICE_SETTINGS), put: async () => ok(DEFAULT_DEVICE_SETTINGS) };

beforeEach(() => {
  resetPersistRequest();
  repos = createMemoryAdapterSet(device);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function sessions() {
  const r = await repos.practice.listForScore('song');
  return r.ok ? r.value : [];
}

/** Stubs navigator.storage.persist and returns the spy. */
function stubPersist() {
  const persist = vi.fn(async () => true);
  vi.stubGlobal('navigator', { ...navigator, storage: { persist, persisted: async () => false } });
  return persist;
}

const profile: InstrumentProfile = { id: 'p1', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 };

const notes: ExpectedNote[] = Array.from({ length: 4 }, (_, i) => ({
  scoreId: 'song',
  transpose: 0,
  revision: 1,
  parserVersion: 1,
  noteKey: `${i}:0:0`,
  measureIndex: i,
  measureLabel: String(i + 1),
  beatInMeasure: 0,
  startBeat: i * 2,
  durationBeat: 2,
  passIndex: 0,
  midi: 74,
}));

function runOf(runId: string, states: NoteState[], extra: Partial<FinishedRun['snapshot']> = {}): FinishedRun {
  const rows: NoteResult[] = notes.map((n, i) => ({
    sessionId: runId,
    noteKey: n.noteKey,
    measureIndex: n.measureIndex,
    expectedMidi: 74,
    measuredMidi: 74.05,
    centsFromTarget: 5,
    state: states[i],
    onsetMs: null,
  }));
  return {
    runId,
    scoreId: 'song',
    notes,
    rows,
    snapshot: { mode: 'wait', profile, scoring: DEFAULT_SCORING_CONFIG, transpose: 0, tempoPct: 80, abSection: null, offsets: { micOffsetMs: 0, tapOffsetMs: 12 }, ...extra },
    metrics: runMetrics(notes.length, rows),
  };
}

const saver = () => createRunSaver({ canSave: () => true, run, now: () => 1234 });

describe('app/practice save-run', () => {
  it('stores exactly one valid PracticeSession and one valid NoteResult per run note', async () => {
    const persist = stubPersist();
    const out = await saver()(runOf('r1', ['correct', 'offpitch', 'wrong', 'correct']));
    expect(out).toEqual({ verdict: { kind: 'first' }, saved: true, notSaved: null, error: null });
    const stored = await sessions();
    expect(stored).toHaveLength(1);
    expect(validatePracticeSession(stored[0]).ok).toBe(true);
    expect(stored[0]).toMatchObject({
      id: 'r1',
      scoreId: 'song',
      profileId: 'p1',
      at: 1234,
      mode: 'wait',
      tempoPct: 80,
      abSection: null,
      pctCorrect: 75,
      meanCents: 5,
      pctOnTime: null,
      snapshot: { offsets: { micOffsetMs: 0, tapOffsetMs: 12 }, scoringConfig: { rightNoteCents: 50, heldMinMs: 300 } },
    });
    const r = await repos.practice.rowsFor('r1');
    const rows = r.ok ? r.value : [];
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => validateNoteResult(r).ok)).toBe(true);
    expect(persist).toHaveBeenCalledOnce(); // persistent storage is requested after the first saved session
  });

  it('a run nobody may save touches no storage and has no verdict', async () => {
    const unused = vi.fn(run);
    const out = await createRunSaver({ run: unused as typeof run, canSave: () => false })(runOf('r1', ['correct', 'correct', 'correct', 'correct']));
    expect(out).toEqual({ verdict: null, saved: false, notSaved: 'guest', error: null });
    expect(unused).not.toHaveBeenCalled();
  });

  it('personal best compares only the same section; queued saves see each other', async () => {
    const save = saver();
    const loop = { abSection: { fromMeasure: 2, toMeasure: 3 } };
    const [a, b] = await Promise.all([save(runOf('r1', ['correct', 'correct', 'correct', 'wrong'], loop)), save(runOf('r2', ['correct', 'correct', 'correct', 'correct'], loop))]);
    expect(a.verdict).toEqual({ kind: 'first' });
    expect(b.verdict).toEqual({ kind: 'best', previousBest: 75 });
    const full = await save(runOf('r3', ['correct', 'wrong', 'wrong', 'wrong']));
    expect(full.verdict).toEqual({ kind: 'first' });
    const again = await save(runOf('r4', ['correct', 'wrong', 'wrong', 'wrong']));
    expect(again.verdict).toEqual({ kind: 'other', previousBest: 25 });
  });

  it('a tempo run ignores Chờ history of the same score and section; it is stored as tempo', async () => {
    const save = saver();
    await save(runOf('w1', ['correct', 'correct', 'correct', 'correct']));
    const tempo = await save(runOf('t1', ['correct', 'wrong', 'wrong', 'wrong'], { mode: 'tempo' }));
    expect(tempo.verdict).toEqual({ kind: 'first' });
    expect((await sessions()).find((x) => x.id === 't1')).toMatchObject({ mode: 'tempo' });
  });

  it('without a flute profile nothing is stored, but the verdict still comes back', async () => {
    const persist = stubPersist();
    const out = await saver()(runOf('r1', ['correct', 'correct', 'correct', 'correct'], { profile: null }));
    expect(out).toEqual({ verdict: { kind: 'first' }, saved: false, notSaved: null, error: null });
    expect(await sessions()).toHaveLength(0);
    expect(persist).not.toHaveBeenCalled();
  });

  it('a failed write returns an error and leaves nothing half-written', async () => {
    const save = saver();
    await save(runOf('r1', ['correct', 'correct', 'correct', 'correct']));
    resetPersistRequest();
    const persist = stubPersist();
    const out = await save(runOf('r1', ['correct', 'correct', 'correct', 'correct'])); // same id: the add rejects
    expect(out.saved).toBe(false);
    expect(out.error?.code).toBe('storage.write');
    expect(await sessions()).toHaveLength(1);
    const rows = await repos.practice.rowsFor('r1');
    expect(rows.ok && rows.value).toHaveLength(4);
    expect(persist).not.toHaveBeenCalled();
    const noDatabase = async () => err(appError('storage.write', 'no database'));
    const none = await createRunSaver({ canSave: () => true, run: noDatabase })(runOf('r9', ['correct', 'correct', 'correct', 'correct']));
    expect(none.error?.code).toBe('storage.write');
  });

  it('a run that ends after a data-mode switch is dropped (auth.sessionChanged), not saved', async () => {
    const switched = async () => err(appError('auth.sessionChanged', 'epoch 1 → 2'));
    const out = await createRunSaver({ canSave: () => true, run: switched })(runOf('r1', ['correct', 'correct', 'correct', 'correct']));
    expect(out).toEqual({ verdict: null, saved: false, notSaved: null, error: { code: 'auth.sessionChanged', detail: 'epoch 1 → 2' } });
    expect(await sessions()).toHaveLength(0);
  });

  it('abSectionOf: the loop bars\' measureIndex range; null without a loop', () => {
    const bars = [{ measureIndex: 0 }, { measureIndex: 1 }, { measureIndex: 0 }, { measureIndex: 2 }];
    expect(abSectionOf(bars, null)).toBeNull();
    expect(abSectionOf(bars, { startMeasure: 1, endMeasure: 1 })).toEqual({ fromMeasure: 1, toMeasure: 1 });
    expect(abSectionOf(bars, { startMeasure: 1, endMeasure: 3 })).toEqual({ fromMeasure: 0, toMeasure: 2 });
  });
});
