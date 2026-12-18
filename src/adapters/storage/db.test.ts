import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DEVICE_SETTINGS,
  DEFAULT_SETTINGS,
  validateScore,
  validateSettings,
  type ExpectedNote,
  type InstrumentProfile,
  type LessonProgress,
  type NoteResult,
  type PracticeSession,
  type Score,
} from '../../core/schemas';
import { openDb, SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_VERSION, toStorageError, toWriteError, upgrades } from './db';
import { createDeviceSettingsRepo } from './device-settings-repo';
import { createExpectedNoteRepo } from './expected-note-repo';
import { createSettingsRepo } from './settings-repo';

let counter = 0;
const freshName = () => `flutepractice-test-${++counter}`;
const opened: Dexie[] = [];

afterEach(async () => {
  for (const db of opened.splice(0)) db.close();
});

const profile: InstrumentProfile = { id: 'p1', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 };
const baseScore: Score = {
  id: 'starter:trong-com',
  title: 'Trống cơm',
  source: 'starter',
  musicXml: '<score-partwise/>',
  transpose: 0,
  originalTempoBpm: 100,
  timeSignature: { beats: 2, beatType: 4 },
  keyFifths: 0,
  importedAt: 1,
  contentVersion: 1,
};
const { contentVersion: _starterOnly, ...scoreFields } = baseScore;
const importScore: Score = { ...scoreFields, id: 'imp-1', title: 'Bài nhập', source: 'musicxml', transpose: 2, importedAt: 2 };
/** A version-1/2 cache row (no revision): the v3 upgrade drops these. */
const oldNote = { scoreId: 'imp-1', transpose: 2, parserVersion: 1, noteKey: '0:0:0', measureIndex: 0, measureLabel: '1', beatInMeasure: 0, startBeat: 0, durationBeat: 1, passIndex: 0, midi: 76 };
const session: PracticeSession = {
  id: 's1',
  scoreId: 'imp-1',
  profileId: 'p1',
  at: 1000,
  mode: 'wait',
  tempoPct: 80,
  abSection: null,
  snapshot: {
    profile,
    scoringConfig: { rightNoteCents: 50, zones: { in: 10, near: 25 }, heldMinMs: 300, durationRatio: 0.7 },
    offsets: { micOffsetMs: 0, tapOffsetMs: 0 },
    transpose: 2,
    tempoPct: 80,
  },
  pctCorrect: 50,
  meanCents: 5,
  pctOnTime: null,
};
const result = (i: number): NoteResult => ({ sessionId: 's1', noteKey: `${i}:0:0`, measureIndex: i, expectedMidi: 76, measuredMidi: 76.1, centsFromTarget: 10, state: 'correct', onsetMs: null });
const lesson: LessonProgress = { lessonId: 'note-names', currentStep: 2, done: false, updatedAt: 5 };

const note: ExpectedNote = { ...oldNote, revision: 1 };
/** Settings as versions 1 and 2 stored them, with the per-device values nested. */
const oldSettings = (device?: Record<string, unknown>) => ({
  ...DEFAULT_SETTINGS,
  activeProfileId: 'p1',
  largeText: true,
  ...(device ? { device } : {}),
});

/** One row of each version-1 kind: settings, a profile, a starter, an import with a session and note results, lesson progress. */
const SEED = {
  settings: { ...DEFAULT_SETTINGS, activeProfileId: 'p1', largeText: true },
  profile,
  starter: baseScore,
  import: importScore,
  note: oldNote,
  session,
  results: [result(0), result(1)],
  lesson,
};

describe('adapters/storage/db', () => {
  it('opens version 3 with a table for each data-model.md entity', async () => {
    const r = await openDb({}, freshName());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    opened.push(r.value);
    expect(SCHEMA_VERSION).toBe(3);
    expect(r.value.verno).toBe(3);
    expect(r.value.backendDB().version).toBe(30);
    expect(r.value.tables.map((t) => t.name).sort()).toEqual(Object.keys(SCHEMA_V3).sort());
    expect(Object.keys(SCHEMA_V1)).toHaveLength(7);
    expect(Object.keys(SCHEMA_V2)).toEqual([...Object.keys(SCHEMA_V1), 'SongPref']);
    expect(Object.keys(SCHEMA_V3)).toEqual([...Object.keys(SCHEMA_V2), 'DeviceSettings']);
    expect(SCHEMA_V3.ExpectedNote).toMatch(/^\[scoreId\+revision\+transpose\+parserVersion\+noteKey\]/);
  });

  it('v1 → v3: every v1 row but Settings and the ExpectedNote cache reads back unchanged; DeviceSettings defaults; SongPref empty', async () => {
    const name = freshName();
    const v1 = new Dexie(name);
    v1.version(1).stores(SCHEMA_V1);
    await v1.open();
    await v1.table('Settings').put(SEED.settings);
    await v1.table('InstrumentProfile').put(SEED.profile);
    await v1.table('Score').bulkPut([SEED.starter, SEED.import]);
    await v1.table('ExpectedNote').put(SEED.note);
    await v1.table('PracticeSession').put(SEED.session);
    await v1.table('NoteResult').bulkPut(SEED.results);
    await v1.table('LessonProgress').put(SEED.lesson);
    const before: Record<string, unknown[]> = {};
    for (const t of Object.keys(SCHEMA_V1)) before[t] = await v1.table(t).toArray();
    v1.close();

    const r = await openDb({}, name);
    if (!r.ok) throw new Error(`open failed: ${r.error.code}`);
    opened.push(r.value);
    expect(r.value.verno).toBe(3);
    expect(r.value.backendDB().version).toBe(30);
    for (const t of ['InstrumentProfile', 'Score', 'PracticeSession', 'NoteResult', 'LessonProgress']) {
      expect(await r.value.table(t).toArray()).toEqual(before[t]);
    }
    expect(before.Score).toHaveLength(2);
    expect(before.NoteResult).toHaveLength(2);
    // Settings had no `device` in this row: unchanged; the device row is the defaults.
    expect(await r.value.Settings.toArray()).toEqual(before.Settings);
    expect(await r.value.DeviceSettings.toArray()).toEqual([DEFAULT_DEVICE_SETTINGS]);
    expect(await r.value.ExpectedNote.count()).toBe(0);
    expect(await r.value.SongPref.count()).toBe(0);
  });

  it('v2 → v3: Settings.device moves to DeviceSettings (over the defaults), Settings loses it, the cache is cleared', async () => {
    const name = freshName();
    const v2 = new Dexie(name);
    v2.version(1).stores(SCHEMA_V1);
    v2.version(2).stores(SCHEMA_V2);
    await v2.open();
    await v2.table('Settings').put(oldSettings({ micOffsetMs: 42, tapOffsetMs: 10, headphoneHintSeen: true }));
    await v2.table('InstrumentProfile').put(SEED.profile);
    await v2.table('Score').bulkPut([SEED.starter, SEED.import]);
    await v2.table('ExpectedNote').put(SEED.note);
    await v2.table('PracticeSession').put(SEED.session);
    await v2.table('NoteResult').bulkPut(SEED.results);
    await v2.table('LessonProgress').put(SEED.lesson);
    await v2.table('SongPref').put({ scoreId: SEED.import.id, tempoPct: 70 });
    const before: Record<string, unknown[]> = {};
    for (const t of Object.keys(SCHEMA_V2)) before[t] = await v2.table(t).toArray();
    v2.close();

    const r = await openDb({}, name);
    if (!r.ok) throw new Error(`open failed: ${r.error.code}`);
    opened.push(r.value);
    expect(r.value.verno).toBe(3);
    expect(await r.value.DeviceSettings.toArray()).toEqual([
      { id: 'device', micOffsetMs: 42, tapOffsetMs: 10, headphoneHintSeen: true, latencyHintSeen: false, lastSignedIn: false },
    ]);
    const settings = await r.value.Settings.toArray();
    expect(settings).toEqual([SEED.settings]);
    expect(settings[0]).not.toHaveProperty('device');
    expect(validateSettings(settings[0]).ok).toBe(true);
    expect(await r.value.ExpectedNote.count()).toBe(0);
    for (const t of ['InstrumentProfile', 'Score', 'PracticeSession', 'NoteResult', 'LessonProgress', 'SongPref']) {
      expect(await r.value.table(t).toArray()).toEqual(before[t]);
    }
    // The repos read the moved rows back.
    expect(await createDeviceSettingsRepo(r.value).get()).toMatchObject({ ok: true, value: { micOffsetMs: 42, tapOffsetMs: 10 } });
    expect(await createSettingsRepo(r.value).get()).toEqual({ ok: true, value: SEED.settings });
  });

  it('v3 ExpectedNote cache is keyed by revision: a different revision is a miss', async () => {
    const r = await openDb({}, freshName());
    if (!r.ok) throw new Error('open failed');
    opened.push(r.value);
    const repo = createExpectedNoteRepo(r.value);
    const key = { scoreId: 'imp-1', revision: 1, transpose: 2, parserVersion: 1 };
    expect((await repo.replace(key, [note])).ok).toBe(true);
    expect(await repo.get(key)).toEqual({ ok: true, value: [note] });
    expect(await repo.get({ ...key, revision: 2 })).toEqual({ ok: true, value: null });
    const wrong = await repo.replace({ ...key, revision: 2 }, [note]);
    expect(wrong).toMatchObject({ ok: false, error: { code: 'content.schema' } });
  });

  it('a failed v3 content upgrade rolls back and reads as storage.write; the v2 database is untouched', async () => {
    const name = freshName();
    const v2 = new Dexie(name);
    v2.version(1).stores(SCHEMA_V1);
    v2.version(2).stores(SCHEMA_V2);
    await v2.open();
    await v2.table('Settings').put(oldSettings({ micOffsetMs: 42, tapOffsetMs: 10 }));
    v2.close();

    vi.spyOn(upgrades, 'v3').mockRejectedValueOnce(Object.assign(new Error('disk full'), { name: 'QuotaExceededError' }));
    const r = await openDb({}, name);
    vi.restoreAllMocks();
    expect(r).toMatchObject({ ok: false, error: { code: 'storage.write' } });

    const check = new Dexie(name);
    check.version(1).stores(SCHEMA_V1);
    check.version(2).stores(SCHEMA_V2);
    opened.push(check);
    await check.open();
    expect(check.backendDB().version).toBe(20);
    expect((await check.table('Settings').toArray())[0]).toHaveProperty('device');
  });

  it('an older (version-2) build refuses a version-3 database with storage.version', async () => {
    const name = freshName();
    const r = await openDb({}, name);
    if (!r.ok) throw new Error('open failed');
    r.value.close();

    // The version-2 build's openDb: open with its own schema, then compare the native version.
    const v2 = new Dexie(name);
    v2.version(1).stores(SCHEMA_V1);
    v2.version(2).stores(SCHEMA_V2);
    opened.push(v2);
    let code: string;
    try {
      await v2.open();
      code = Math.floor(v2.backendDB().version / 10) > 2 ? 'storage.version' : 'ok';
    } catch (e) {
      code = toStorageError(e).code;
    }
    expect(code).toBe('storage.version');
  });

  it('an older (version-1) build opens a version-2 database: rows still validate, a Settings write keeps SongPref', async () => {
    const name = freshName();
    const v2db = new Dexie(name);
    v2db.version(1).stores(SCHEMA_V1);
    v2db.version(2).stores(SCHEMA_V2);
    await v2db.open();
    await v2db.table('Settings').put(SEED.settings);
    await v2db.table('Score').bulkPut([SEED.starter, SEED.import]);
    await v2db.table('SongPref').bulkPut([
      { scoreId: SEED.import.id, tempoPct: 70 },
      { scoreId: SEED.starter.id, hidden: true },
    ]);
    v2db.close();

    const v1 = new Dexie(name);
    v1.version(1).stores(SCHEMA_V1);
    opened.push(v1);
    await v1.open();
    const scores = await v1.table('Score').toArray();
    expect(scores).toHaveLength(2);
    for (const s of scores) expect(validateScore(s).ok).toBe(true);
    const settings = await v1.table('Settings').toArray();
    expect(settings).toHaveLength(1);
    expect(validateSettings(settings[0]).ok).toBe(true);
    await v1.table('Settings').put({ ...settings[0], largeText: false });
    v1.close();

    const again = await openDb({}, name);
    if (!again.ok) throw new Error('reopen failed');
    opened.push(again.value);
    expect((await again.value.Settings.toArray())[0]).toMatchObject({ largeText: false });
    expect(await again.value.SongPref.toArray()).toEqual([
      { scoreId: SEED.import.id, tempoPct: 70 },
      { scoreId: SEED.starter.id, hidden: true },
    ]);
  });

  it('settings repo returns defaults, then validates and persists writes', async () => {
    const r = await openDb({}, freshName());
    if (!r.ok) throw new Error('open failed');
    opened.push(r.value);
    const repo = createSettingsRepo(r.value);

    const first = await repo.get();
    expect(first).toEqual({ ok: true, value: DEFAULT_SETTINGS });
    expect(DEFAULT_SETTINGS.language).toBe('vi');
    expect(DEFAULT_SETTINGS.theme).toBe('system');

    const bad = await repo.put({ ...DEFAULT_SETTINGS, language: 'fr' } as never);
    expect(bad.ok).toBe(false);

    await repo.put({ ...DEFAULT_SETTINGS, largeText: true });
    const again = await repo.get();
    expect(again.ok && again.value.largeText).toBe(true);
  });

  it('settings repo reads an old row (no holeDiagram, a leftover device) with naming at its default and device dropped', async () => {
    const r = await openDb({}, freshName());
    if (!r.ok) throw new Error('open failed');
    opened.push(r.value);
    const { holeDiagram: _hole, ...oldNaming } = DEFAULT_SETTINGS.naming;
    await r.value.Settings.put({ ...DEFAULT_SETTINGS, largeText: true, device: { micOffsetMs: 42 }, naming: oldNaming } as never);
    const got = await createSettingsRepo(r.value).get();
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.value).not.toHaveProperty('device');
    expect(got.value.naming.holeDiagram).toBe(true);
    expect(got.value.largeText).toBe(true);
  });

  it('device settings repo: defaults, an old row reads new fields at their default, writes validate', async () => {
    const r = await openDb({}, freshName());
    if (!r.ok) throw new Error('open failed');
    opened.push(r.value);
    const repo = createDeviceSettingsRepo(r.value);
    expect(await repo.get()).toEqual({ ok: true, value: DEFAULT_DEVICE_SETTINGS });
    await r.value.DeviceSettings.put({ id: 'device', micOffsetMs: 42, tapOffsetMs: 0 } as never);
    expect(await repo.get()).toEqual({ ok: true, value: { ...DEFAULT_DEVICE_SETTINGS, micOffsetMs: 42 } });
    expect((await repo.put({ ...DEFAULT_DEVICE_SETTINGS, lastSignedIn: 'yes' } as never)).ok).toBe(false);
    expect((await repo.put({ ...DEFAULT_DEVICE_SETTINGS, lastSignedIn: true })).ok).toBe(true);
    expect(await repo.get()).toMatchObject({ ok: true, value: { lastSignedIn: true } });
  });

  it('closes and notifies on versionchange from a newer tab', async () => {
    const name = freshName();
    const onVersionChange = vi.fn();
    const r = await openDb({ onVersionChange }, name);
    if (!r.ok) throw new Error('open failed');

    const newer = new Dexie(name);
    newer.version(SCHEMA_VERSION + 1).stores({ ...SCHEMA_V3, Extra: 'id' });
    opened.push(newer);
    await newer.open();

    expect(onVersionChange).toHaveBeenCalledOnce();
    expect(r.value.isOpen()).toBe(false);
  });

  it('reports blocked while another connection holds an older version', async () => {
    const name = freshName();
    const raw = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const onBlocked = vi.fn();
    const pending = openDb({ onBlocked }, name);
    await vi.waitFor(() => expect(onBlocked).toHaveBeenCalled());
    raw.close();
    const r = await pending;
    expect(r.ok).toBe(true);
    if (r.ok) opened.push(r.value);
  });

  it('refuses a database newer than this build with storage.version, without reading or writing it', async () => {
    const name = freshName();
    const newer = new Dexie(name);
    newer.version(SCHEMA_VERSION + 1).stores({ ...SCHEMA_V3, Extra: 'id' });
    await newer.open();
    await newer.table('Settings').put({ ...SEED.settings });
    await newer.table('Extra').put({ id: 'x', v: 1 });
    newer.close();

    const r = await openDb({}, name);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe('storage.version');

    // Untouched: same native version, same rows, and the newer table is still there.
    const check = new Dexie(name);
    check.version(SCHEMA_VERSION + 1).stores({ ...SCHEMA_V3, Extra: 'id' });
    opened.push(check);
    await check.open();
    expect(check.backendDB().version).toBe((SCHEMA_VERSION + 1) * 10);
    expect(await check.table('Extra').toArray()).toEqual([{ id: 'x', v: 1 }]);
    expect(await check.table('Settings').toArray()).toEqual([SEED.settings]);
  });

  it('opens a database Dexie patched within version 3 (native 31): only a newer schema version is refused', async () => {
    const name = freshName();
    const first = await openDb({}, name);
    if (!first.ok) throw new Error('open failed');
    first.value.close();
    const raw = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 31);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    raw.close();

    const r = await openDb({}, name);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    opened.push(r.value);
    expect(r.value.backendDB().version).toBe(31);
  });

  it('maps IndexedDB errors to the error registry', () => {
    const versionError = Object.assign(new Error('too new'), { name: 'VersionError' });
    expect(toStorageError(versionError).code).toBe('storage.version');
    expect(toStorageError(new Error('closed')).code).toBe('storage.blocked');
  });

  it('maps write failures: VersionError stays storage.version, anything else is storage.write', () => {
    const versionError = Object.assign(new Error('too new'), { name: 'VersionError' });
    expect(toWriteError(versionError).code).toBe('storage.version');
    expect(toWriteError(Object.assign(new Error('full'), { name: 'QuotaExceededError' }))).toEqual({
      code: 'storage.write',
      detail: 'QuotaExceededError: full',
    });
    expect(toWriteError('boom').code).toBe('storage.write');
  });
});
