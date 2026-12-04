import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { openDb, SCHEMA_V1, toStorageError, toWriteError } from './db';
import { createSettingsRepo } from './settings-repo';

let counter = 0;
const freshName = () => `flutepractice-test-${++counter}`;
const opened: Dexie[] = [];

afterEach(async () => {
  for (const db of opened.splice(0)) db.close();
});

describe('adapters/storage/db', () => {
  it('opens version 1 with a table for each data-model.md entity', async () => {
    const r = await openDb({}, freshName());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    opened.push(r.value);
    expect(r.value.verno).toBe(1);
    expect(r.value.tables.map((t) => t.name).sort()).toEqual(Object.keys(SCHEMA_V1).sort());
    expect(Object.keys(SCHEMA_V1)).toHaveLength(7);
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

  it('settings repo reads an old row (no headphoneHintSeen / latencyHintSeen) with those fields at their default', async () => {
    const r = await openDb({}, freshName());
    if (!r.ok) throw new Error('open failed');
    opened.push(r.value);
    const { headphoneHintSeen: _seen, latencyHintSeen: _late, ...oldDevice } = DEFAULT_SETTINGS.device;
    const { holeDiagram: _hole, ...oldNaming } = DEFAULT_SETTINGS.naming;
    await r.value.Settings.put({ ...DEFAULT_SETTINGS, largeText: true, device: { ...oldDevice, micOffsetMs: 42 }, naming: oldNaming } as never);
    const got = await createSettingsRepo(r.value).get();
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.value.device).toEqual({ micOffsetMs: 42, tapOffsetMs: 0, headphoneHintSeen: false, latencyHintSeen: false });
    expect(got.value.naming.holeDiagram).toBe(true);
    expect(got.value.largeText).toBe(true);
  });

  it('closes and notifies on versionchange from a newer tab', async () => {
    const name = freshName();
    const onVersionChange = vi.fn();
    const r = await openDb({ onVersionChange }, name);
    if (!r.ok) throw new Error('open failed');

    const newer = new Dexie(name);
    newer.version(2).stores({ ...SCHEMA_V1, Extra: 'id' });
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

  it('never throws when the stored DB is newer than this build', async () => {
    const name = freshName();
    const newer = new Dexie(name);
    newer.version(5).stores({ ...SCHEMA_V1, Extra: 'id' });
    await newer.open();
    newer.close();

    // Dexie 4 may open a newer DB as-is; either way the caller gets a Result.
    const r = await openDb({}, name);
    expect(typeof r.ok).toBe('boolean');
    if (r.ok) opened.push(r.value);
    else expect(['storage.version', 'storage.blocked']).toContain(r.error.code);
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
