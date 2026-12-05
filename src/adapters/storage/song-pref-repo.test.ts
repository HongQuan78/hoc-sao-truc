import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { validateSongPref } from '../../core/schemas';
import { openDb, type FlutePracticeDb } from './db';
import { createScoreRepo } from './score-repo';
import { createSongPrefRepo } from './song-pref-repo';

let counter = 0;
const opened: FlutePracticeDb[] = [];

async function freshDb(): Promise<FlutePracticeDb> {
  const r = await openDb({}, `song-pref-repo-test-${++counter}`);
  if (!r.ok) throw new Error('open failed');
  opened.push(r.value);
  return r.value;
}

afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

describe('core/schemas SongPref', () => {
  it('needs a non-empty scoreId; tempoPct is a positive number and hidden a boolean, both optional; nothing else', () => {
    expect(validateSongPref({ scoreId: 'a' }).ok).toBe(true);
    expect(validateSongPref({ scoreId: 'a', tempoPct: 70, hidden: true }).ok).toBe(true);
    expect(validateSongPref({ scoreId: '' }).ok).toBe(false);
    expect(validateSongPref({ scoreId: 'a', tempoPct: 0 }).ok).toBe(false);
    expect(validateSongPref({ scoreId: 'a', tempoPct: Number.NaN }).ok).toBe(false);
    expect(validateSongPref({ scoreId: 'a', hidden: 'yes' }).ok).toBe(false);
    expect(validateSongPref({ scoreId: 'a', extra: 1 }).ok).toBe(false);
  });
});

describe('adapters/storage song-pref-repo', () => {
  it('patch merges into the stored row and validates; list skips invalid rows', async () => {
    const db = await freshDb();
    const repo = createSongPrefRepo(db);
    expect(await repo.list()).toEqual({ ok: true, value: [] });

    expect(await repo.patch('a', { tempoPct: 70 })).toEqual({ ok: true, value: { scoreId: 'a', tempoPct: 70 } });
    expect(await repo.patch('a', { hidden: true })).toEqual({ ok: true, value: { scoreId: 'a', tempoPct: 70, hidden: true } });
    expect(await repo.patch('a', { tempoPct: 85 })).toEqual({ ok: true, value: { scoreId: 'a', tempoPct: 85, hidden: true } });

    const bad = await repo.patch('a', { tempoPct: -5 });
    expect(!bad.ok && bad.error.code).toBe('content.schema');
    expect(await db.SongPref.get('a')).toEqual({ scoreId: 'a', tempoPct: 85, hidden: true });

    await db.SongPref.put({ scoreId: 'broken', tempoPct: 'fast' } as never);
    const list = await repo.list();
    expect(list.ok && list.value).toEqual([{ scoreId: 'a', tempoPct: 85, hidden: true }]);
  });

  it('a row left with neither field is deleted; clearing one field keeps the other', async () => {
    const db = await freshDb();
    const repo = createSongPrefRepo(db);
    await repo.patch('a', { tempoPct: 70, hidden: true });
    expect(await repo.patch('a', { hidden: undefined })).toEqual({ ok: true, value: { scoreId: 'a', tempoPct: 70 } });
    expect(await db.SongPref.get('a')).toEqual({ scoreId: 'a', tempoPct: 70 });
    expect(await repo.patch('a', { tempoPct: undefined })).toEqual({ ok: true, value: null });
    expect(await db.SongPref.get('a')).toBeUndefined();
  });

  it('an invalid stored row is replaced by the patch rather than merged', async () => {
    const db = await freshDb();
    await db.SongPref.put({ scoreId: 'a', tempoPct: 'fast', hidden: true } as never);
    expect(await createSongPrefRepo(db).patch('a', { tempoPct: 60 })).toEqual({ ok: true, value: { scoreId: 'a', tempoPct: 60 } });
  });

  it('a write on a closed database is storage.write, not a throw', async () => {
    const db = await freshDb();
    db.close();
    const r = await createSongPrefRepo(db).patch('a', { tempoPct: 60 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('storage.write');
  });

  it('deleting a song deletes its SongPref in the same transaction, and only its own', async () => {
    const db = await freshDb();
    const scores = createScoreRepo(db);
    const base = { title: 'x', source: 'musicxml' as const, musicXml: '<score-partwise/>', transpose: 0, originalTempoBpm: 100, timeSignature: { beats: 2, beatType: 4 }, keyFifths: 0, importedAt: 1 };
    await scores.put({ ...base, id: 'a' });
    await scores.put({ ...base, id: 'b' });
    const prefs = createSongPrefRepo(db);
    await prefs.patch('a', { tempoPct: 70 });
    await prefs.patch('b', { tempoPct: 80 });
    expect((await scores.remove('a')).ok).toBe(true);
    expect(await db.SongPref.toArray()).toEqual([{ scoreId: 'b', tempoPct: 80 }]);
  });
});
