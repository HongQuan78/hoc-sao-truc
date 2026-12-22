/**
 * The data layer (AD-8): the only owner of the IndexedDB handle, the storage
 * adapters and the data mode. Stores and app modules reach user data through
 * `data.run(op)`, which stamps the epoch and drops a result that finishes
 * after a mode switch (`auth.sessionChanged`). Features may read the mode
 * (`useDataMode`) but never touch adapters or the handle.
 */
import { create } from 'zustand';
import { openDb, type FlutePracticeDb, type StorageEvents } from '../../adapters/storage/db';
import { createDeviceSettingsRepo } from '../../adapters/storage/device-settings-repo';
import { createExpectedNoteRepo } from '../../adapters/storage/expected-note-repo';
import { createLessonRepo } from '../../adapters/storage/lesson-repo';
import { createPracticeRepo } from '../../adapters/storage/practice-repo';
import { createProfileRepo } from '../../adapters/storage/profile-repo';
import { createScoreRepo } from '../../adapters/storage/score-repo';
import { createSettingsRepo } from '../../adapters/storage/settings-repo';
import { createSongPrefRepo } from '../../adapters/storage/song-pref-repo';
import type { AppError } from '../../core/errors';
import type { AdapterSet, DataMode, Epoch } from '../../core/ports';
import { ok, type Result } from '../../core/result';
import { DEFAULT_DEVICE_SETTINGS, DEFAULT_SETTINGS, type DeviceSettings } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { useStorageStore } from '../stores/storage-store';
import { createMemoryAdapterSet, type MemorySeed } from './memory';
import { chooseBootMode, createModeMachine, DATA_CHANNEL, type Channel } from './mode';

export type { AdapterSet, DataMode, Epoch } from '../../core/ports';
export type { MemorySeed } from './memory';

/** What a data call runs: one operation on the current adapter set. */
export type DataOp<T> = (repos: AdapterSet) => Promise<Result<T, AppError>>;

/** The current data mode, for screens that differ by mode (e.g. Library in `unknown`). */
export const useDataModeStore = create<{ mode: DataMode }>()(() => ({ mode: 'guest' }));

export const useDataMode = (): DataMode => useDataModeStore((s) => s.mode);

let db: FlutePracticeDb | null = null;
let unknownSeed: () => MemorySeed = () => ({ settings: DEFAULT_SETTINGS, profiles: [] });

function dexieAdapters(handle: FlutePracticeDb): AdapterSet {
  return {
    profiles: createProfileRepo(handle),
    scores: createScoreRepo(handle),
    songPrefs: createSongPrefRepo(handle),
    lessons: createLessonRepo(handle),
    practice: createPracticeRepo(handle),
    expectedNotes: createExpectedNoteRepo(handle),
    settings: createSettingsRepo(handle),
    device: createDeviceSettingsRepo(handle),
  };
}

const machine = createModeMachine({
  adapters: (mode) => {
    if (!db) return null;
    switch (mode) {
      case 'guest':
      case 'migrating':
        return dexieAdapters(db);
      case 'unknown':
        return createMemoryAdapterSet(createDeviceSettingsRepo(db), unknownSeed());
      case 'remote':
        // adapters/remote arrives with story 42; nothing enters this mode yet.
        return null;
    }
  },
  reload: () => globalThis.location?.reload(),
  onChange: (epoch, repos) => {
    useDataModeStore.setState({ mode: epoch.mode });
    useStorageStore.getState().setReady(repos !== null);
  },
});

export const data = {
  /** Runs `op` on the current adapters; `storage.write` without a database, `auth.sessionChanged` if the epoch moved meanwhile. */
  run: <T>(op: DataOp<T>): Promise<Result<T, AppError>> => machine.run(op),
  /** The current adapter set, or null while no database is open. */
  repos: (): AdapterSet | null => machine.repos(),
  epoch: (): Epoch => machine.epoch(),
  mode: (): DataMode => machine.epoch().mode,
  /**
   * Switches the data mode: bumps the epoch, swaps the adapters and makes the
   * other tabs reload. Accepts every mode; only `guest` and `unknown` have adapters in this phase.
   */
  switchMode: (mode: DataMode, userId: string | null = null): void => machine.switchTo(mode, userId),
  /**
   * Settles this tab's mode once the session is known, e.g. `unknown` → `guest` when an
   * offline start comes online. Bumps the epoch but never makes the other tabs reload.
   */
  settleMode: (mode: DataMode, userId: string | null = null): void => machine.start(mode, userId),
};

export type OpenDataOptions = {
  /** Test seam: a unique database per test file. */
  dbName?: string;
  /** `navigator.onLine` at boot. */
  online: boolean;
  /** The default profile and settings the `unknown` mode starts from. */
  unknownSeed?: () => MemorySeed;
};

export type OpenedData = { mode: DataMode; device: DeviceSettings };

function openChannel(): Channel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const channel = new BroadcastChannel(DATA_CHANNEL);
  // Node (tests) keeps the process alive while a channel is open.
  (channel as { unref?: () => void }).unref?.();
  return channel as unknown as Channel;
}

/**
 * Opens the database, reads this device's settings and picks the boot mode
 * (AD-8): `unknown` for a device last used signed in that starts offline,
 * else `guest`. Never throws. A database open before (tests re-boot) is closed first.
 */
export async function openData(events: StorageEvents, options: OpenDataOptions): Promise<Result<OpenedData, AppError>> {
  closeData();
  if (options.unknownSeed) unknownSeed = options.unknownSeed;
  const opened = await openDb(
    {
      onBlocked: events.onBlocked,
      onVersionChange: () => {
        // The connection is already closed: drop the adapters so nothing uses it.
        if (db === handle) machine.replace(null);
        events.onVersionChange?.();
      },
    },
    options.dbName,
  );
  if (!opened.ok) return opened;
  const handle = opened.value;
  db = handle;

  const stored = await createDeviceSettingsRepo(handle).get();
  if (!stored.ok) recordErrorCode(stored.error.code);
  const device = stored.ok ? stored.value : DEFAULT_DEVICE_SETTINGS;
  const mode = chooseBootMode({ lastSignedIn: device.lastSignedIn, online: options.online });
  machine.start(mode);
  const channel = openChannel();
  if (channel) machine.connect(channel);
  return ok({ mode, device });
}

/** Closes the database and drops the adapters (tests, or before a re-open). */
export function closeData(): void {
  db?.close();
  db = null;
  machine.close();
  if (machine.repos() !== null) machine.replace(null);
  useDataModeStore.setState({ mode: 'guest' });
}

/**
 * Test seam: takes the adapters away as if no database were open, and returns
 * the function that puts the same ones back.
 */
export function suspendData(): () => void {
  const repos = machine.repos();
  machine.replace(null);
  return () => machine.replace(repos);
}
