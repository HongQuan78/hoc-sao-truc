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

export class FlutePracticeDb extends Dexie {
  InstrumentProfile!: Table<InstrumentProfile, string>;
  Score!: Table<Score, string>;
  ExpectedNote!: Table<ExpectedNote, [string, number, number, string]>;
  PracticeSession!: Table<PracticeSession, string>;
  NoteResult!: Table<NoteResult, [string, string]>;
  LessonProgress!: Table<LessonProgress, string>;
  Settings!: Table<Settings, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);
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

/** Opens the database. Never throws: failures come back as a Result (AD-12). */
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
    return ok(db);
  } catch (e) {
    db.close();
    return err(toStorageError(e));
  }
}
