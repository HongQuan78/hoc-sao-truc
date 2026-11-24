import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { NoteResult, PracticeSession, Score } from '../../core/schemas';
import { openDb, type FlutePracticeDb } from './db';
import { createPracticeRepo } from './practice-repo';
import { createScoreRepo } from './score-repo';

let counter = 0;
const opened: FlutePracticeDb[] = [];

async function freshDb(): Promise<FlutePracticeDb> {
  const r = await openDb({}, `practice-repo-test-${++counter}`);
  if (!r.ok) throw new Error('open failed');
  opened.push(r.value);
  return r.value;
}

afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

const session = (id: string, extra: Partial<PracticeSession> = {}): PracticeSession => ({
  id,
  scoreId: 'a',
  profileId: 'p',
  at: 1000,
  mode: 'wait',
  tempoPct: 100,
  abSection: null,
  snapshot: {
    profile: { id: 'p', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 },
    scoringConfig: { rightNoteCents: 50, zones: { in: 10, near: 25 }, heldMinMs: 300, durationRatio: 0.7 },
    offsets: { micOffsetMs: 0, tapOffsetMs: 0 },
    transpose: 0,
    tempoPct: 100,
  },
  pctCorrect: 80,
  meanCents: 5,
  pctOnTime: null,
  ...extra,
});

const row = (sessionId: string, i: number, extra: Partial<NoteResult> = {}): NoteResult => ({
  sessionId,
  noteKey: `${i}:0:0`,
  measureIndex: i,
  expectedMidi: 74,
  measuredMidi: 74.02,
  centsFromTarget: 2,
  state: 'correct',
  onsetMs: null,
  ...extra,
});

const score = (id: string): Score => ({
  id,
  title: 'x',
  source: 'musicxml',
  musicXml: '<score-partwise/>',
  transpose: 0,
  originalTempoBpm: 100,
  timeSignature: { beats: 2, beatType: 4 },
  keyFifths: 0,
  importedAt: 1,
});

describe('adapters/storage practice-repo', () => {
  it('saves a session with one row per note, and lists a score newest first', async () => {
    const db = await freshDb();
    const repo = createPracticeRepo(db);
    expect((await repo.saveRun(session('s1', { at: 1 }), [row('s1', 0), row('s1', 1)])).ok).toBe(true);
    expect((await repo.saveRun(session('s2', { at: 3 }), [row('s2', 0)])).ok).toBe(true);
    expect((await repo.saveRun(session('s3', { at: 2, scoreId: 'b' }), [row('s3', 0)])).ok).toBe(true);
    const list = await repo.listForScore('a');
    expect(list.ok && list.value.map((s) => s.id)).toEqual(['s2', 's1']);
    const rows = await repo.rowsFor('s1');
    expect(rows.ok && rows.value).toHaveLength(2);
  });

  it('refuses an invalid session or row, and writes nothing', async () => {
    const db = await freshDb();
    const repo = createPracticeRepo(db);
    const bad = await repo.saveRun(session('s1', { pctCorrect: 120 }), [row('s1', 0)]);
    expect(!bad.ok && bad.error.code).toBe('content.schema');
    const badRow = await repo.saveRun(session('s1'), [row('s1', 0), row('s1', 1, { state: 'meh' as NoteResult['state'] })]);
    expect(badRow.ok).toBe(false);
    const foreign = await repo.saveRun(session('s1'), [row('other', 0)]);
    expect(foreign.ok).toBe(false);
    expect(await db.PracticeSession.count()).toBe(0);
    expect(await db.NoteResult.count()).toBe(0);
  });

  it('is atomic: a failing row write leaves no session behind', async () => {
    const db = await freshDb();
    const repo = createPracticeRepo(db);
    // Two rows with the same (sessionId, noteKey) make bulkAdd reject inside the transaction.
    const r = await repo.saveRun(session('s1'), [row('s1', 0), row('s1', 0)]);
    expect(!r.ok && r.error.code).toBe('storage.write');
    expect(await db.PracticeSession.count()).toBe(0);
    expect(await db.NoteResult.count()).toBe(0);
  });

  it('summaries: best % and last date per score', async () => {
    const db = await freshDb();
    const repo = createPracticeRepo(db);
    await repo.saveRun(session('s1', { at: 10, pctCorrect: 72 }), []);
    await repo.saveRun(session('s2', { at: 20, pctCorrect: 91 }), []);
    await repo.saveRun(session('s3', { at: 30, pctCorrect: 50 }), []);
    await repo.saveRun(session('s4', { scoreId: 'b', at: 5, pctCorrect: 40 }), []);
    expect(await repo.summaries()).toEqual({
      ok: true,
      value: { a: { scoreId: 'a', bestPct: 91, lastAt: 30 }, b: { scoreId: 'b', bestPct: 40, lastAt: 5 } },
    });
  });

  it('removeForScore, and deleting a song, drop its sessions and rows only', async () => {
    const db = await freshDb();
    const repo = createPracticeRepo(db);
    const scores = createScoreRepo(db);
    await scores.put(score('a'));
    await scores.put(score('b'));
    await repo.saveRun(session('s1'), [row('s1', 0)]);
    await repo.saveRun(session('s2', { scoreId: 'b' }), [row('s2', 0)]);
    await repo.saveRun(session('s3', { scoreId: 'c' }), [row('s3', 0)]);
    expect((await scores.remove('a')).ok).toBe(true);
    expect(await db.PracticeSession.where('scoreId').equals('a').count()).toBe(0);
    expect(await db.NoteResult.where('sessionId').equals('s1').count()).toBe(0);
    expect(await db.PracticeSession.count()).toBe(2);
    expect((await repo.removeForScore('b')).ok).toBe(true);
    expect(await db.PracticeSession.count()).toBe(1);
    expect(await db.NoteResult.count()).toBe(1);
  });
});
