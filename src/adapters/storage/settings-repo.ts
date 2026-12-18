import type { AppError } from '../../core/errors';
import type { SyncedSettingsRepo } from '../../core/ports';
import { err, ok, type Result } from '../../core/result';
import { isRecord } from '../../core/schemas/validate';
import { DEFAULT_SETTINGS, SETTINGS_ID, validateSettings, type Settings } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/**
 * A stored row over `DEFAULT_SETTINGS`; nested `naming` is merged field by
 * field, so a row written before a field existed reads it as its default (no
 * Dexie version bump). A leftover `device` (moved to DeviceSettings in v3) is dropped.
 */
export function withDefaults(row: unknown): unknown {
  if (!isRecord(row)) return row;
  const { device: _device, ...rest } = row;
  const naming = isRecord(rest.naming) ? { ...DEFAULT_SETTINGS.naming, ...rest.naming } : (rest.naming ?? DEFAULT_SETTINGS.naming);
  return { ...DEFAULT_SETTINGS, ...rest, naming };
}

export function createSettingsRepo(db: FlutePracticeDb): SyncedSettingsRepo {
  return {
    async get() {
      try {
        const row = await db.Settings.get(SETTINGS_ID);
        return row === undefined ? ok(DEFAULT_SETTINGS) : validateSettings(withDefaults(row));
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async put(settings: Settings): Promise<Result<Settings, AppError>> {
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
