import Dexie, { type Table } from 'dexie';
import { appError, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import type {
  ExpectedNote,
  InstrumentProfile,
  LessonProgress,
  NoteResult,
  PracticeSession,
  Score,
  Settings,
  SongPref,
} from '../../core/schemas';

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

/** The newest schema this build knows. A database on disk that is newer is refused (`storage.version`). */
export const SCHEMA_VERSION = 2;

/** Dexie stores its version × 10 as the native IndexedDB version. */
const NATIVE_VERSION_FACTOR = 10;

export class FlutePracticeDb extends Dexie {
  InstrumentProfile!: Table<InstrumentProfile, string>;
  Score!: Table<Score, string>;
  ExpectedNote!: Table<ExpectedNote, [string, number, number, string]>;
  PracticeSession!: Table<PracticeSession, string>;
  NoteResult!: Table<NoteResult, [string, string]>;
  LessonProgress!: Table<LessonProgress, string>;
  Settings!: Table<Settings, string>;
  SongPref!: Table<SongPref, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    this.version(SCHEMA_VERSION).stores(SCHEMA_V2);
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
    return err(toStorageError(e));
  }
}
