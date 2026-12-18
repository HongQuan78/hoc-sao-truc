import Dexie, { type Table, type Transaction } from 'dexie';
import { appError, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import {
  DEFAULT_DEVICE_SETTINGS,
  DEVICE_SETTINGS_ID,
  SETTINGS_ID,
  type DeviceSettings,
  type ExpectedNote,
  type InstrumentProfile,
  type LessonProgress,
  type NoteResult,
  type PracticeSession,
  type Score,
  type Settings,
  type SongPref,
} from '../../core/schemas';
import { isRecord } from '../../core/schemas/validate';

export const DB_NAME = 'flutepractice';

/**
 * Version 1 index layout, one table per data-model.md entity (AD-8).
 * Later changes are additive `version(n).upgrade()` steps with a migration test.
 */
export const SCHEMA_V1 = {
  InstrumentProfile: 'id',
  Score: 'id, source, importedAt',
  ExpectedNote:
    '[scoreId+transpose+parserVersion+noteKey], [scoreId+transpose+parserVersion], scoreId',
  PracticeSession: 'id, scoreId, profileId, at, [scoreId+at]',
  NoteResult: '[sessionId+noteKey], sessionId',
  LessonProgress: 'lessonId',
  Settings: 'id',
} as const;

/**
 * Version 2 adds the SongPref table (per-song tempo and hidden flag). No v1 row
 * changes, so there is no `upgrade()` step, and a v1 build can still open a v2
 * database and simply ignore the new table.
 */
export const SCHEMA_V2 = { ...SCHEMA_V1, SongPref: 'scoreId' } as const;

/**
 * Version 3 (AD-8): the per-device settings move out of `Settings.device` into
 * their own single-row `DeviceSettings` table, and the ExpectedNote key gains
 * the score `revision`. The old cache is dropped; it rebuilds on first use.
 */
export const SCHEMA_V3 = {
  ...SCHEMA_V2,
  ExpectedNote:
    '[scoreId+revision+transpose+parserVersion+noteKey], [scoreId+revision+transpose+parserVersion], scoreId',
  DeviceSettings: 'id',
} as const;

/**
 * IndexedDB can't change a primary key in place (Dexie refuses to), so this
 * intermediate step drops the version-2 ExpectedNote store and version 3
 * creates it again with the new key. Both run in the one upgrade transaction.
 */
const DROP_EXPECTED_NOTE_VERSION = 2.5;

/** The newest schema this build knows. A database on disk that is newer is refused (`storage.version`). */
export const SCHEMA_VERSION = 3;

/**
 * The version-3 content upgrade: `Settings.device` (merged over the defaults)
 * becomes the DeviceSettings row and is stripped from Settings. No other row changes.
 */
export async function upgradeToV3(tx: Transaction): Promise<void> {
  const settings = tx.table('Settings');
  const row: unknown = await settings.get(SETTINGS_ID);
  const device = isRecord(row) && isRecord(row.device) ? row.device : {};
  const moved: DeviceSettings = { ...DEFAULT_DEVICE_SETTINGS, ...device, id: DEVICE_SETTINGS_ID, lastSignedIn: false };
  await tx.table('DeviceSettings').put(moved);
  if (isRecord(row) && Object.hasOwn(row, 'device')) {
    const { device: _moved, ...rest } = row;
    await settings.put(rest);
  }
}

/** The content upgrades, called through this object so a test can make one fail. */
export const upgrades = { v3: upgradeToV3 };

/** Dexie stores its version × 10 as the native IndexedDB version. */
const NATIVE_VERSION_FACTOR = 10;

export class FlutePracticeDb extends Dexie {
  InstrumentProfile!: Table<InstrumentProfile, string>;
  Score!: Table<Score, string>;
  ExpectedNote!: Table<ExpectedNote, [string, number, number, number, string]>;
  PracticeSession!: Table<PracticeSession, string>;
  NoteResult!: Table<NoteResult, [string, string]>;
  LessonProgress!: Table<LessonProgress, string>;
  Settings!: Table<Settings, string>;
  SongPref!: Table<SongPref, string>;
  DeviceSettings!: Table<DeviceSettings, string>;
  /** Set when the version-3 content upgrade threw, so the open failure reads as `storage.write`. */
  upgradeFailure: unknown = null;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    this.version(2).stores(SCHEMA_V2);
    this.version(DROP_EXPECTED_NOTE_VERSION).stores({ ExpectedNote: null });
    this.version(SCHEMA_VERSION)
      .stores(SCHEMA_V3)
      .upgrade(async (tx) => {
        try {
          await upgrades.v3(tx);
        } catch (e) {
          this.upgradeFailure = e;
          throw e;
        }
      });
  }
}

export type StorageEvents = {
  /** Another tab opened a newer schema: this connection is already closed; prompt a reload. */
  onVersionChange?: () => void;
  /** Our open/upgrade is waiting on another tab holding an older version. */
  onBlocked?: () => void;
};

/** Maps a Dexie / IndexedDB failure to the AD-12 registry. */
export function toStorageError(e: unknown): AppError {
  const name = e instanceof Error ? e.name : '';
  const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  return name === 'VersionError' ? appError('storage.version', detail) : appError('storage.blocked', detail);
}

/** Maps a failed write to the registry: a superseded schema stays `storage.version`, anything else is `storage.write`. */
export function toWriteError(e: unknown): AppError {
  const mapped = toStorageError(e);
  return mapped.code === 'storage.version' ? mapped : appError('storage.write', mapped.detail);
}

/**
 * Opens the database. Never throws: failures come back as a Result (AD-12).
 * A database written by a newer build is closed again before any read or write
 * and reported as `storage.version`: Dexie 4 opens it and reports our own verno.
 */
export async function openDb(
  events: StorageEvents = {},
  name: string = DB_NAME,
): Promise<Result<FlutePracticeDb, AppError>> {
  const db = new FlutePracticeDb(name);
  db.on('versionchange', () => {
    db.close();
    events.onVersionChange?.();
    return false;
  });
  db.on('blocked', () => {
    events.onBlocked?.();
  });
  try {
    await db.open();
    // Floored: Dexie may bump the native version within one schema version (e.g. 21) to patch its own state.
    const onDisk = Math.floor(db.backendDB().version / NATIVE_VERSION_FACTOR);
    if (onDisk > SCHEMA_VERSION) {
      db.close();
      return err(appError('storage.version', `database version ${onDisk} is newer than ${SCHEMA_VERSION}`));
    }
    return ok(db);
  } catch (e) {
    db.close();
    // A failed content upgrade rolls the whole upgrade back; it reads as a failed write.
    if (db.upgradeFailure !== null) return err(toWriteError(db.upgradeFailure));
    return err(toStorageError(e));
  }
}
