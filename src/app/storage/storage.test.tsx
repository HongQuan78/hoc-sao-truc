import 'fake-indexeddb/auto';
import { act, render, screen } from '@testing-library/react';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { clearErrorCodes, recentErrorCodes } from '../error-boundary/diagnostics';
import { useLibraryStore } from '../stores/library-store';
import { useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';
import { bootStorage } from './boot';
import { StorageNotice } from './StorageNotice';
import { closeData, data, useDataModeStore } from '../data';
import { useDeviceSettingsStore } from '../stores/device-settings-store';
import { useTheoryStore } from '../stores/theory-store';
import { useToastStore } from '../toast/toast-store';

/**
 * Raw IndexedDB layouts for seeding (only app/data may import the storage
 * adapters, AD-8). Version 1 as shipped; version 3 is the current one.
 */
const SCHEMA_V1 = {
  InstrumentProfile: 'id',
  Score: 'id, source, importedAt',
  ExpectedNote: '[scoreId+transpose+parserVersion+noteKey], [scoreId+transpose+parserVersion], scoreId',
  PracticeSession: 'id, scoreId, profileId, at, [scoreId+at]',
  NoteResult: '[sessionId+noteKey], sessionId',
  LessonProgress: 'lessonId',
  Settings: 'id',
};
const SCHEMA_VERSION = 3;
const SCHEMA_V3 = {
  ...SCHEMA_V1,
  SongPref: 'scoreId',
  ExpectedNote: '[scoreId+revision+transpose+parserVersion+noteKey], [scoreId+revision+transpose+parserVersion], scoreId',
  DeviceSettings: 'id',
};

afterEach(() => {
  closeData();
  useStorageStore.setState({ issue: null });
  clearErrorCodes();
});

describe('bootStorage', () => {
  it('opens the DB and hydrates default settings', async () => {
    await bootStorage('boot-test-1');
    expect(useStorageStore.getState().ready).toBe(true);
    expect(useSettingsStore.getState().loaded).toBe(true);
    expect(useSettingsStore.getState().settings.language).toBe('vi');
  });

  it('a newer tab triggers an i18n reload prompt instead of a crash', async () => {
    await bootStorage('boot-test-2');
    render(<StorageNotice />);
    expect(screen.queryByRole('alert')).toBeNull();

    const newer = new Dexie('boot-test-2');
    newer.version(SCHEMA_VERSION + 1).stores({ ...SCHEMA_V3, Extra: 'id' });
    await act(async () => {
      await newer.open();
    });
    newer.close();

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Tải lại trang')).toBeTruthy();
    expect(recentErrorCodes()).toContain('storage.blocked');
    expect(useStorageStore.getState().ready).toBe(false);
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
    expect(useStorageStore.getState().ready).toBe(true);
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
    newer.version(SCHEMA_VERSION + 1).stores({ ...SCHEMA_V3, Extra: 'id' });
    await newer.open();
    await newer.table('Settings').put({ ...DEFAULT_SETTINGS, largeText: true });
    newer.close();
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
    await bootStorage('boot-test-newer');
    render(<StorageNotice />);
    expect(useStorageStore.getState().issue?.code).toBe('storage.version');
    expect(useStorageStore.getState().ready).toBe(false);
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
    expect(useStorageStore.getState().ready).toBe(false);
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
    closeData();
    const raw = new Dexie('boot-test-7');
    raw.version(SCHEMA_VERSION).stores(SCHEMA_V3);
    await raw.open();
    expect(await raw.table('Settings').get('settings')).toEqual(badRow);
    raw.close();
  });
});

describe('boot data mode (AD-8)', () => {
  const setOnline = (online: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  afterEach(() => vi.restoreAllMocks());

  async function seedDevice(name: string, lastSignedIn: boolean) {
    const seed = new Dexie(name);
    seed.version(SCHEMA_VERSION).stores(SCHEMA_V3);
    await seed.table('DeviceSettings').put({ id: 'device', micOffsetMs: 30, tapOffsetMs: 5, headphoneHintSeen: true, latencyHintSeen: false, lastSignedIn });
    seed.close();
  }

  async function userRows(name: string) {
    const raw = new Dexie(name);
    raw.version(SCHEMA_VERSION).stores(SCHEMA_V3);
    await raw.open();
    const out: Record<string, unknown[]> = {};
    for (const t of Object.keys(SCHEMA_V3)) out[t] = await raw.table(t).toArray();
    raw.close();
    return out;
  }

  it('a fresh guest online boots in guest mode', async () => {
    setOnline(true);
    await bootStorage('boot-mode-guest');
    expect(data.mode()).toBe('guest');
    expect(useDataModeStore.getState().mode).toBe('guest');
    expect(useProfileStore.getState().profiles).toEqual([]);
  });

  it('lastSignedIn online stays guest (until accounts exist)', async () => {
    setOnline(true);
    await seedDevice('boot-mode-online', true);
    await bootStorage('boot-mode-online');
    expect(data.mode()).toBe('guest');
  });

  it('lastSignedIn offline boots unknown: Sáo Rê in memory, starters listed, device row read, no user rows written', async () => {
    setOnline(false);
    await seedDevice('boot-mode-unknown', true);
    const before = await userRows('boot-mode-unknown');
    useProfileStore.setState({ profiles: [], loaded: false });
    useLibraryStore.setState({ scores: [], starters: {}, loaded: false });

    await bootStorage('boot-mode-unknown');

    expect(data.mode()).toBe('unknown');
    expect(useDataModeStore.getState().mode).toBe('unknown');
    const profiles = useProfileStore.getState().profiles;
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({ name: 'Sáo Rê', tong: 'D', holes: 6, a4Hz: 440 });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(profiles[0].id);
    expect(useDeviceSettingsStore.getState().device).toMatchObject({ micOffsetMs: 30, tapOffsetMs: 5, lastSignedIn: true });
    const starters = Object.keys(useLibraryStore.getState().starters);
    expect(starters.length).toBeGreaterThan(0);
    expect(useLibraryStore.getState().scores.map((s) => s.id).sort()).toEqual([...starters].sort());

    // Session changes apply in memory, with no save-failed toast and no IndexedDB write.
    expect((await useSettingsStore.getState().update({ largeText: true })).ok).toBe(true);
    expect((await useProfileStore.getState().setA4(profiles[0].id, 442)).ok).toBe(true);
    expect(useProfileStore.getState().profiles[0].a4Hz).toBe(442);
    expect((await useTheoryStore.getState().saveStep('mi-fa-sol', 2)).ok).toBe(true);
    expect(useTheoryStore.getState().progress['mi-fa-sol']).toMatchObject({ currentStep: 2 });
    // Device settings stay local in every mode: this write does reach IndexedDB.
    expect((await useDeviceSettingsStore.getState().update({ latencyHintSeen: true })).ok).toBe(true);
    expect(useToastStore.getState().queue).toEqual([]);
    closeData();
    const after = await userRows('boot-mode-unknown');
    expect(after.DeviceSettings).toEqual([expect.objectContaining({ latencyHintSeen: true, lastSignedIn: true })]);
    const { DeviceSettings: _afterDevice, ...afterUser } = after;
    const { DeviceSettings: _beforeDevice, ...beforeUser } = before;
    expect(afterUser).toEqual(beforeUser);
  });
});
