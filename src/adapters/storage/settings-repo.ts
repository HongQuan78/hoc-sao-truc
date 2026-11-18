import type { AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { DEFAULT_SETTINGS, SETTINGS_ID, validateSettings, type Settings } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

export type SettingsRepo = {
  /** The stored record, or the defaults when nothing has been saved yet. */
  get(): Promise<Result<Settings, AppError>>;
  /** Validates against the core schema before writing (AD-8). */
  put(settings: Settings): Promise<Result<Settings, AppError>>;
};

export function createSettingsRepo(db: FlutePracticeDb): SettingsRepo {
  return {
    async get() {
      try {
        const row = await db.Settings.get(SETTINGS_ID);
        return row === undefined ? ok(DEFAULT_SETTINGS) : validateSettings(row);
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
