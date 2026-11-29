import type { AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { isRecord } from '../../core/schemas/validate';
import { DEFAULT_SETTINGS, SETTINGS_ID, validateSettings, type Settings } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

export type SettingsRepo = {
  /**
   * The stored record merged over the defaults (deep for `device` and
   * `naming`), so a row written before a field existed reads it as its
   * default (no Dexie version bump); the defaults when nothing is stored.
   */
  get(): Promise<Result<Settings, AppError>>;
  /** Validates against the core schema before writing (AD-8). */
  put(settings: Settings): Promise<Result<Settings, AppError>>;
};

/** A stored row over `DEFAULT_SETTINGS`; nested `device` and `naming` are merged field by field. */
export function withDefaults(row: unknown): unknown {
  if (!isRecord(row)) return row;
  const nested = (key: 'device' | 'naming') => (isRecord(row[key]) ? { ...DEFAULT_SETTINGS[key], ...row[key] } : (row[key] ?? DEFAULT_SETTINGS[key]));
  return { ...DEFAULT_SETTINGS, ...row, device: nested('device'), naming: nested('naming') };
}

export function createSettingsRepo(db: FlutePracticeDb): SettingsRepo {
  return {
    async get() {
      try {
        const row = await db.Settings.get(SETTINGS_ID);
        return row === undefined ? ok(DEFAULT_SETTINGS) : validateSettings(withDefaults(row));
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async put(settings) {
      const valid = validateSettings(settings);
      if (!valid.ok) return valid;
      try {
        await db.Settings.put(valid.value);
        return valid;
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
