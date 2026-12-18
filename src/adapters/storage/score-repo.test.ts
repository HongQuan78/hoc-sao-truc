import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { ExpectedNote, Score } from '../../core/schemas';
import { openDb, type FlutePracticeDb } from './db';
import { createExpectedNoteRepo } from './expected-note-repo';
import { createScoreRepo } from './score-repo';

let counter = 0;
const opened: FlutePracticeDb[] = [];

async function freshDb(): Promise<FlutePracticeDb> {
  const r = await openDb({}, `score-repo-test-${++counter}`);
  if (!r.ok) throw new Error('open failed');
  opened.push(r.value);
  return r.value;
}

afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

const score = (id: string, extra: Partial<Score> = {}): Score => ({
  id,
  title: 'Lý cây đa',
  source: 'musicxml',
  musicXml: '<score-partwise/>',
  transpose: 0,
  originalTempoBpm: 100,
  timeSignature: { beats: 2, beatType: 4 },
  keyFifths: 0,
  importedAt: 1,
  ...extra,
});

const note = (scoreId: string, transpose: number, parserVersion: number, i: number): ExpectedNote => ({
  scoreId,
  revision: 1,
  transpose,
  parserVersion,
  noteKey: `${i}:0:0`,
  measureIndex: i,
  measureLabel: String(i + 1),
  beatInMeasure: 0,
  startBeat: i * 2,
  durationBeat: 2,
  passIndex: 0,
  midi: 74 + i,
});

describe('adapters/storage score-repo', () => {
  it('puts, gets and lists scores; rejects invalid writes; skips invalid rows', async () => {
    const db = await freshDb();
    const repo = createScoreRepo(db);
    expect(await repo.get('none')).toEqual({ ok: true, value: null });
    expect((await repo.put(score('a'))).ok).toBe(true);
    expect((await repo.put(score('b', { source: 'starter', contentVersion: 1 }))).ok).toBe(true);
    const bad = await repo.put({ ...score('c'), extra: 1 } as Score);
    expect(!bad.ok && bad.error.code).toBe('content.schema');
    await db.Score.put({ ...score('d'), keyFifths: 9 });
    const list = await repo.list();
    expect(list.ok && list.value.map((s) => s.id).sort()).toEqual(['a', 'b']);
    expect(await repo.get('d')).toEqual({ ok: true, value: null });
    expect(await repo.get('a')).toEqual({ ok: true, value: score('a') });
  });

  it('remove cascades to every ExpectedNote row of the score only', async () => {
    const db = await freshDb();
    const scores = createScoreRepo(db);
    const notes = createExpectedNoteRepo(db);
    await scores.put(score('a'));
    await scores.put(score('b'));
    await notes.replace({ scoreId: 'a', revision: 1, transpose: 0, parserVersion: 1 }, [note('a', 0, 1, 0), note('a', 0, 1, 1)]);
    await db.ExpectedNote.put(note('a', 2, 1, 0)); // a stale cache under another key
    await notes.replace({ scoreId: 'b', revision: 1, transpose: 0, parserVersion: 1 }, [note('b', 0, 1, 0)]);

    expect((await scores.remove('a')).ok).toBe(true);
    expect(await db.Score.get('a')).toBeUndefined();
    expect(await db.ExpectedNote.where('scoreId').equals('a').count()).toBe(0);
    expect(await db.ExpectedNote.where('scoreId').equals('b').count()).toBe(1);
  });
});

describe('adapters/storage expected-note-repo', () => {
  it('gets by exact cache key in time order, and misses on another transpose or parser version', async () => {
    const db = await freshDb();
    const repo = createExpectedNoteRepo(db);
    const key = { scoreId: 's', revision: 1, transpose: 2, parserVersion: 1 };
    expect(await repo.get(key)).toEqual({ ok: true, value: null });
    const rows = [note('s', 2, 1, 1), note('s', 2, 1, 0), note('s', 2, 1, 10)];
    expect((await repo.replace(key, rows)).ok).toBe(true);
    const hit = await repo.get(key);
    expect(hit.ok && hit.value?.map((n) => n.startBeat)).toEqual([0, 2, 20]);
    expect(await repo.get({ ...key, transpose: 0 })).toEqual({ ok: true, value: null });
    expect(await repo.get({ ...key, parserVersion: 2 })).toEqual({ ok: true, value: null });
  });

  it('replace drops the old key for that score and refuses rows that do not carry the key', async () => {
    const db = await freshDb();
    const repo = createExpectedNoteRepo(db);
    await repo.replace({ scoreId: 's', revision: 1, transpose: 0, parserVersion: 1 }, [note('s', 0, 1, 0)]);
    await repo.replace({ scoreId: 's', revision: 1, transpose: 2, parserVersion: 1 }, [note('s', 2, 1, 0)]);
    expect(await db.ExpectedNote.count()).toBe(1);
    const wrong = await repo.replace({ scoreId: 's', revision: 1, transpose: 0, parserVersion: 1 }, [note('s', 2, 1, 0)]);
    expect(wrong.ok).toBe(false);
    expect(await db.ExpectedNote.count()).toBe(1);
  });

  it('a cache holding an invalid row is a miss', async () => {
    const db = await freshDb();
    const repo = createExpectedNoteRepo(db);
    await db.ExpectedNote.put({ ...note('s', 0, 1, 0), durationBeat: 0 });
    expect(await repo.get({ scoreId: 's', revision: 1, transpose: 0, parserVersion: 1 })).toEqual({ ok: true, value: null });
    expect((await repo.removeForScore('s')).ok).toBe(true);
    expect(await db.ExpectedNote.count()).toBe(0);
  });
});
