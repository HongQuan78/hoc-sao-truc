import 'fake-indexeddb/auto';
import { act, render, screen } from '@testing-library/react';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { SCHEMA_V1, SCHEMA_V2, SCHEMA_VERSION } from '../../adapters/storage/db';
import { clearErrorCodes, recentErrorCodes } from '../error-boundary/diagnostics';
import { useLibraryStore } from '../stores/library-store';
import { useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';
import { bootStorage } from './boot';
import { StorageNotice } from './StorageNotice';

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null, issue: null });
  clearErrorCodes();
});

describe('bootStorage', () => {
  it('opens the DB and hydrates default settings', async () => {
    await bootStorage('boot-test-1');
    expect(useStorageStore.getState().db?.verno).toBe(SCHEMA_VERSION);
    expect(useSettingsStore.getState().loaded).toBe(true);
    expect(useSettingsStore.getState().settings.language).toBe('vi');
  });

  it('a newer tab triggers an i18n reload prompt instead of a crash', async () => {
    await bootStorage('boot-test-2');
    render(<StorageNotice />);
    expect(screen.queryByRole('alert')).toBeNull();

    const newer = new Dexie('boot-test-2');
    newer.version(SCHEMA_VERSION + 1).stores({ ...SCHEMA_V2, Extra: 'id' });
    await act(async () => {
      await newer.open();
    });
    newer.close();

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Tải lại trang')).toBeTruthy();
    expect(recentErrorCodes()).toContain('storage.blocked');
    expect(useStorageStore.getState().db).toBeNull();
  });

  it('clears the blocked prompt once the blocking tab lets go', async () => {
    const raw = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('boot-test-3', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const booting = bootStorage('boot-test-3');
    await vi.waitFor(() => expect(useStorageStore.getState().issue?.code).toBe('storage.blocked'));
    raw.close();
    await booting;
    expect(useStorageStore.getState().issue).toBeNull();
    expect(useStorageStore.getState().db?.verno).toBe(SCHEMA_VERSION);
  });

  it('falls back to default settings when the stored row is invalid', async () => {
    const seed = new Dexie('boot-test-4');
    seed.version(1).stores(SCHEMA_V1);
    await seed.table('Settings').put({ ...DEFAULT_SETTINGS, language: 'fr' });
    seed.close();
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });

    await bootStorage('boot-test-4');

    expect(useSettingsStore.getState().loaded).toBe(true);
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
    expect(recentErrorCodes()).toContain('content.schema');
  });

  it('hydrates the stored profiles and repairs a dangling active profile id', async () => {
    const seed = new Dexie('boot-test-5');
    seed.version(1).stores(SCHEMA_V1);
    const p = { id: 'p1', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 442 };
    await seed.table('InstrumentProfile').bulkPut([p, { ...p, id: 'bad', holes: 8 }]);
    await seed.table('Settings').put({ ...DEFAULT_SETTINGS, activeProfileId: 'bad' });
    seed.close();
    useProfileStore.setState({ profiles: [], loaded: false });

    await bootStorage('boot-test-5');

    expect(useProfileStore.getState().loaded).toBe(true);
    expect(useProfileStore.getState().profiles).toEqual([p]);
    expect(useSettingsStore.getState().settings.activeProfileId).toBe('p1');
  });

  it('marks profiles loaded (empty) when the database cannot open', async () => {
    const newer = new Dexie('boot-test-6');
    newer.version(9).stores({ ...SCHEMA_V1, Extra: 'id' });
    await newer.open();
    newer.close();
    useProfileStore.setState({ profiles: [], loaded: false });
    await bootStorage('boot-test-6');
    expect(useProfileStore.getState().loaded).toBe(true);
  });

  it('a database newer than this build shows the storage.version reload notice and hydrates defaults', async () => {
    const newer = new Dexie('boot-test-newer');
    newer.version(SCHEMA_VERSION + 1).stores({ ...SCHEMA_V2, Extra: 'id' });
    await newer.open();
    await newer.table('Settings').put({ ...DEFAULT_SETTINGS, largeText: true });
    newer.close();
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
    await bootStorage('boot-test-newer');
    render(<StorageNotice />);
    expect(useStorageStore.getState().issue?.code).toBe('storage.version');
    expect(useStorageStore.getState().db).toBeNull();
    expect(recentErrorCodes()).toContain('storage.version');
    expect(screen.getByText('Dữ liệu đã được cập nhật ở tab khác')).toBeTruthy();
    expect(screen.getByText('Tải lại trang')).toBeTruthy();
    expect(useSettingsStore.getState()).toMatchObject({ loaded: true, settings: DEFAULT_SETTINGS });
  });

  it('hydrates an empty library when the database open fails', async () => {
    const real = Dexie.dependencies.indexedDB;
    Dexie.dependencies.indexedDB = {
      ...real,
      open: () => {
        throw Object.assign(new Error('denied'), { name: 'SecurityError' });
      },
    } as IDBFactory;
    useProfileStore.setState({ profiles: [], loaded: false });
    useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
    try {
      await bootStorage('boot-test-8');
    } finally {
      Dexie.dependencies.indexedDB = real;
    }
    expect(useStorageStore.getState().db).toBeNull();
    expect(useProfileStore.getState().loaded).toBe(true);
    expect(useLibraryStore.getState().loaded).toBe(true);
    expect(useLibraryStore.getState().scores).toEqual([]);
    expect(useLibraryStore.getState().starters).toEqual({});
  });

  it('does not repair (or overwrite) Settings when the stored row failed validation', async () => {
    const seed = new Dexie('boot-test-7');
    seed.version(1).stores(SCHEMA_V1);
    const p = { id: 'p1', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 };
    await seed.table('InstrumentProfile').put(p);
    const badRow = { ...DEFAULT_SETTINGS, language: 'fr', activeProfileId: 'gone' };
    await seed.table('Settings').put(badRow);
    seed.close();

    await bootStorage('boot-test-7');

    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
    expect(await useStorageStore.getState().db!.Settings.get('settings')).toEqual(badRow);
  });
});
